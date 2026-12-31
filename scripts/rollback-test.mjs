// Checks that an older version still works on a database the current version has upgraded. Uses sample data only.
// Usage: npm run test:rollback            (compares with the tag baseline-live)
//        npm run test:rollback -- v1.1.0  (or any other tag)
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tag = process.argv[2] ?? 'baseline-live';
const work = mkdtempSync(path.join(tmpdir(), 'sovereign-rollback-'));
const oldRoot = path.join(work, 'old');
const PORT = String(4710 + (process.pid % 200)); // so several versions can be checked at once
const base = `http://127.0.0.1:${PORT}/api`;
const day = new Date().toISOString().slice(0, 10);
let failures = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures++; };

async function withVersion(cwd, job) {
  const env = { ...process.env, PORT, DB_FILE: path.join(work, 'sample.db'), TWO_STEP_KEY: 'ab'.repeat(32), HOST: '127.0.0.1' };
  for (const k of ['GMAIL_USER', 'GMAIL_APP_PASSWORD', 'VERCEL', 'NODE_ENV', 'TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'APP_URL']) delete env[k];
  let out = '';
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { cwd, env });
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((r) => { p.once('exit', r); });
  try {
    for (let i = 0; !out.includes('is running'); i++) { if (i > 100 || p.exitCode !== null) throw new Error(`Server did not start:\n${out}`); await new Promise((r) => { setTimeout(r, 100); }); }
    await job(() => out);
  } finally { p.kill(); await ended; }
}
function browser() {
  const jar = new Map();
  return async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie: [...jar].map((c) => c.join('=')).join('; ') }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const old = { email: 'before@example.com', password: 'example-pass' }; const added = { email: 'after@example.com', password: 'example-pass' };
const steps = async (b) => (await b('GET', `/day/${day}`)).body?.steps;
const add = (b, n) => b('POST', `/day/${day}/steps`, { delta: n });
// What a phone would send and receive.
const phone = { device: 'a'.repeat(32), since: 0, seen: 0 };
const uid = (c) => c.repeat(32);
const sync = async (b, changes = []) => { const r = await b('POST', '/sync', { ...phone, now: Date.now(), changes }); if (r.status === 200) { phone.since = r.body.cursor; phone.seen = r.body.now; } return r.body?.changes ?? []; };
const phoneFood = (key, name) => ({ kind: 'food', key, at: Date.now(), value: { date: day, meal: 'Dinner', source: 'manual', name, portion: '', kcal: 10, protein: 0, carbs: 0, fat: 0 } });
const food = (b, name) => b('POST', `/day/${day}/foods`, { meal: 'Lunch', source: 'manual', items: [{ name, kcal: 100 }] });

try {
  execFileSync('git', ['worktree', 'add', '--detach', oldRoot, tag], { cwd: root, stdio: 'ignore' });
  symlinkSync(path.join(root, 'node_modules'), path.join(oldRoot, 'node_modules'), 'junction');
  const a = browser(); const b = browser();

  console.log(`\n1. Older version (${tag})`);
  await withVersion(oldRoot, async () => {
    check('sign up', (await a('POST', '/auth/register', { name: 'Old', ...old })).status === 200);
    await add(a, 1000); await food(a, 'First'); check('save entries', await steps(a) === 1000);
  });
  console.log('\n2. Upgrade to the current version');
  await withVersion(root, async (out) => {
    check('still signed in, entries kept', await steps(a) === 1000);
    await add(a, 200); check('save more', await steps(a) === 1200);
    const first = await sync(a, [phoneFood(uid('1'), 'Phone 1'), phoneFood(uid('2'), 'Phone 2'), { kind: 'count', key: day, at: Date.now(), value: 400 }]);
    check('a phone syncs, and gets the entries made before sync existed', first.some((c) => c.value?.name === 'First') && await steps(a) === 1600);
    check('new account', (await b('POST', '/auth/register', { name: 'New', ...added })).status === 200);
    const token = out().match(/#verify=([\w-]+)/)?.[1];
    check('confirm email', (await b('POST', '/verify', { token })).body?.verified === true);
    await add(b, 50); check('two-step setup starts', Boolean((await b('POST', '/two-step/setup', { password: added.password })).body?.key));
  });
  console.log('\n3. Go back to the older version, same database');
  await withVersion(oldRoot, async () => {
    check('both accounts still signed in', await steps(a) === 1600 && await steps(b) === 50);
    const c = browser(); check('sign in to the account made by the newer version', (await c('POST', '/auth/login', added)).status === 200);
    await add(c, 5); await add(a, 30); await food(a, 'Second'); check('save entries', await steps(a) === 1630 && await steps(c) === 55);
    const mine = (await a('GET', `/day/${day}`)).body.foods; check('entries from the phone are shown', mine.some((f) => f.name === 'Phone 1'));
    check('delete an entry from the phone', (await a('DELETE', `/foods/${mine.find((f) => f.name === 'Phone 2').id}`)).status === 200);
    const gone = browser(); await gone('POST', '/auth/register', { name: 'Gone', email: 'gone@example.com', password: 'example-pass' });
    check('delete an account', (await gone('DELETE', '/account', { password: 'example-pass' })).status === 200);
  });
  console.log('\n4. Upgrade again');
  await withVersion(root, async () => {
    check('nothing lost or doubled', await steps(a) === 1630 && await steps(b) === 55);
    const news = await sync(a, [phoneFood(uid('1'), 'Phone 1'), phoneFood(uid('2'), 'Phone 2')]);
    check('the phone hears about what the older version added and deleted', news.some((c) => c.value?.name === 'Second') && news.some((c) => c.key === uid('2') && c.value === null) && news.some((c) => c.kind === 'typed' && c.value === 1230));
    const out = (await a('GET', '/export')).body;
    check('food kept once each', out.foods.map((f) => f.name).join() === 'First,Phone 1,Second' && out.days.length === 1);
    check('email still confirmed', (await b('GET', '/me')).body.verified === true);
    check('sessions from the older version are listed', (await b('GET', '/devices')).body.length === 2);
    const c = browser(); check('sign in', (await c('POST', '/auth/login', old)).status === 200);
  });
} catch (e) { failures++; console.error(e.message); } finally {
  // Remove the link first, so clearing the folder can never reach the real node_modules.
  const link = path.join(oldRoot, 'node_modules'); if (existsSync(link)) unlinkSync(link);
  try { execFileSync('git', ['worktree', 'remove', '--force', oldRoot], { cwd: root, stdio: 'ignore' }); } catch { /* It was never made. */ }
  try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Temporary files; the system clears them. */ }
}
console.log(failures ? `\n${failures} problem(s). This version is not ready to publish.` : '\nRollback works.');
process.exit(failures ? 1 : 0);
