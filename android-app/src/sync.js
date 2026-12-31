// Optional sync with a Sovereign account. The password is used once to sign in and is not stored.
import { api, edits, phone } from './lib.js';
import { cleanAddress } from './address.js';
import { call } from './server.js';
import { download, syncOnce } from './sync-loop.js';

export const WEBSITE = 'https://sovereign-fitness.vercel.app';

const linkFrom = (address, r) => {
  if (!r.cookie) throw new Error('Something answered at that address, but it is not a Sovereign server.');
  return { address, email: r.data.email, cookie: r.cookie, account: r.data.id };
};
/** Returns `{ link }`, or `{ address, token }` when the account asks for a two-step code. */
export async function signIn({ address, email, password }) {
  const at = cleanAddress(address, (await phone.about()).http);
  const r = await call(at, '/auth/login', { email: email.trim(), password });
  return r.data.two_step ? { address: at, token: r.data.two_step } : { link: linkFrom(at, r) };
}
export const sendCode = async ({ address, token }, code) => ({ link: linkFrom(address, await call(address, '/auth/two-step', { token, code })) });
export const signOut = (key) => key && call(key.address, '/auth/logout', {}, key.cookie).catch(() => {});

/** Looks at both diaries and says what joining them would do. */
export async function preview(link) {
  const account = await download(call, link);
  return { link, ...account, plan: await api('GET', '/sync/plan', { changes: account.changes }) };
}

let running = null; let again = false; let timer = null; let due = 0; let problem = '';
const watchers = new Set();
export const watchSync = (f) => { watchers.add(f); return () => watchers.delete(f); };
const tell = async (got = 0) => { const s = await syncStatus(); watchers.forEach((f) => f(s, got)); return s; };
export const syncStatus = async () => ({ ...await api('GET', '/sync'), busy: !!running, problem });

/** Syncs now. If a sync is running, another one follows it, so nothing edited meanwhile is left behind. */
export function syncNow() {
  clearTimeout(timer); timer = null;
  if (running) { again = true; return running; }
  let got = 0;
  running = (async () => {
    try { do { again = false; got += await syncOnce(api, call); } while (again); problem = ''; }
    catch (e) { problem = e.status === 401 ? '' : e.message; }
  })().finally(() => { running = null; tell(got).catch(() => {}); });
  tell().catch(() => {});
  return running;
}
function soon(ms) {
  const at = Date.now() + ms;
  if (timer && due <= at) return;
  clearTimeout(timer); due = at; timer = setTimeout(syncNow, ms);
}
// Steps change with every stride, so on their own they wait a little longer.
edits.add((kinds) => { soon([...kinds].every((k) => k === 'count' || k === 'goals') ? 60_000 : 2500); tell().catch(() => {}); });

export async function start({ link, cursor, now, changes }) { await api('POST', '/sync/start', { link, cursor, now, changes }); return syncNow(); }
export async function signInAgain(link) { try { await api('POST', '/sync/link', link); } catch (e) { signOut(link); throw e; } return syncNow(); }
/** Everything stays on the phone and in the account. They just stop following each other. */
export async function stop() {
  const key = await api('GET', '/sync/key');
  await api('DELETE', '/sync'); problem = ''; await tell(); signOut(key);
}
