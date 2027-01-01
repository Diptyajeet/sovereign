import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { HEADERS, HSTS } from './headers.js';
import { FoodAIError } from './food-ai.js';
import { deviceName } from './auth.js';
import { mailReady, sendMail } from './mail.js';
import { base32, codeAt, matchStep, seal, stepAt, unseal } from './two-step.js';

Object.assign(process.env, { APP_URL: 'http://localhost:4600', TWO_STEP_KEY: 'ab'.repeat(32), GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret' });
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const PHOTO = { mediaType: 'image/jpeg', data: 'A'.repeat(200) };
const today = new Date().toISOString().slice(0, 10);

let server; let base; let db; let claims; let analyzed = 0; let mailFails = false; const sent = [];
before(async () => {
  db = await openDb(':memory:');
  const app = createApp(db, {
    canMail: () => true, mail: async (m) => { if (mailFails) throw new Error('refused'); sent.push(m); },
    http: async () => ({ ok: true, json: async () => ({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` }) }),
    analyze: async ({ note }) => { if (note) throw new FoodAIError(note, note, 503); analyzed++; await new Promise((r) => { setTimeout(r, 5); }); return { is_food: true, items: [] }; },
  });
  server = app.listen(0); await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); });
beforeEach(async () => { await db.run('DELETE FROM limits'); await db.run('DELETE FROM delays'); await db.run('DELETE FROM photo_uses'); mailFails = false; for (const k of ['PHOTO_DAILY_PER_USER', 'PHOTO_DAILY_SITE', 'PHOTO_MONTHLY_SITE', 'SIGNUPS']) delete process.env[k]; });

function agent(userAgent = CHROME) {
  const jar = new Map();
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); }
    return { status: r.status, to: r.headers.get('location'), headers: r.headers, body: await r.json().catch(() => null) };
  };
  call.jar = jar;
  return call;
}
const join = async (email, password = 'example-pass') => { const c = agent(); assert.equal((await c('POST', '/auth/register', { name: 'Test', email, password })).status, 200); return c; };
const login = (c, email, password = 'example-pass') => c('POST', '/auth/login', { email, password });
const linkFrom = (kind) => sent.at(-1).text.match(new RegExp(`#${kind}=([\\w-]+)`))[1];
const verified = async (email) => { const c = await join(email); assert.equal((await c('POST', '/verify', { token: linkFrom('verify') })).status, 200); return c; };
/** Turns on two-step login. Codes are worked out for a later step each time, because each step's code works once. */
async function withTwoStep(email) {
  const c = await verified(email);
  const { key } = (await c('POST', '/two-step/setup', { password: 'example-pass' })).body;
  const bytes = unseal((await db.get('SELECT secret FROM two_step t JOIN users u ON u.id = t.user_id WHERE email = ?', email)).secret, (await c('GET', '/me')).body.id);
  assert.equal(base32(bytes), key);
  const code = (shift = 0) => codeAt(bytes, stepAt() + shift);
  const { codes } = (await c('POST', '/two-step/on', { code: code(-1) })).body;
  return { c, code, codes };
}
async function google(c, who) {
  const q = new URL((await c('GET', '/auth/google/start')).to).searchParams;
  claims = { iss: 'https://accounts.google.com', aud: 'g-id', exp: Date.now() / 1000 + 600, nonce: q.get('nonce'), email_verified: true, ...who };
  return (await c('GET', `/auth/google/callback?code=abc&state=${q.get('state')}`)).to;
}

// ---- Guessing passwords
test('guessing at one account gets slower, for real and unknown emails alike, and never locks for good', async () => {
  await join('slow@example.com');
  for (const email of ['slow@example.com', 'nobody@example.com']) {
    const seen = [];
    for (let i = 0; i < 6; i++) seen.push(await login(agent(), email, 'wrong-pass'));
    assert.deepEqual(seen.map((r) => r.status), [401, 401, 401, 401, 401, 429]);
    assert.equal(seen[0].body.error, 'That email and password do not match.');
    assert.match(seen[5].body.error, /^Too many wrong tries\. Wait [45] seconds/);
  }
  // Even the right password waits its turn, then works and clears the count.
  assert.equal((await login(agent(), 'slow@example.com')).status, 429);
  await db.run('UPDATE delays SET next = 0');
  assert.equal((await login(agent(), 'slow@example.com')).status, 200);
  assert.equal((await login(agent(), 'slow@example.com', 'wrong-pass')).status, 401);
});
test('the wait grows, stops growing at 15 minutes, and a quiet day clears it', async () => {
  const waits = [];
  for (let i = 0; i < 20; i++) {
    await db.run('DELETE FROM limits'); await db.run('UPDATE delays SET next = 0');
    await login(agent(), 'grow@example.com', 'wrong-pass');
    waits.push(Math.max(0, Math.round(((await db.get('SELECT next FROM delays')).next - Date.now()) / 1000)));
  }
  assert.deepEqual(waits.slice(0, 7), [0, 0, 0, 0, 5, 10, 20]);
  assert.equal(Math.max(...waits), 900);
  await db.run('UPDATE delays SET next = 0, seen = seen - 90000000');
  await login(agent(), 'grow@example.com', 'wrong-pass');
  assert.equal((await db.get('SELECT fails FROM delays')).fails, 1);
});
test('a burst sent all at once gets no extra guesses', async () => {
  await join('burst@example.com');
  const r = await Promise.all(Array.from({ length: 15 }, () => login(agent(), 'burst@example.com', 'wrong-pass')));
  assert.equal(r.filter((x) => x.status === 401).length, 5);
});
test('a stranger cannot slow down a browser the owner has used before', async () => {
  const owner = await join('owner@example.com');
  await owner('POST', '/auth/logout');
  for (let i = 0; i < 7; i++) await login(agent(), 'owner@example.com', 'wrong-pass');
  assert.equal((await login(agent(), 'owner@example.com')).status, 429);
  assert.equal((await login(owner, 'owner@example.com')).status, 200);
  // Knowing one account gives nothing on another.
  await join('else@example.com');
  for (let i = 0; i < 6; i++) await login(agent(), 'else@example.com', 'wrong-pass');
  assert.equal((await login(owner, 'else@example.com')).status, 429);
});

// ---- Email
test('a new account is asked to confirm its email, and the link works once', async () => {
  const c = await join('v@example.com');
  assert.equal(sent.at(-1).to, 'v@example.com');
  assert.equal((await c('GET', '/me')).body.verified, false);
  const token = linkFrom('verify');
  assert.equal((await db.all('SELECT * FROM tokens WHERE hash = ?', token)).length, 0); // only a hash is stored
  assert.equal((await agent()('POST', '/verify', { token })).status, 401);
  assert.equal((await (await join('other@example.com'))('POST', '/verify', { token })).status, 410); // someone else's link
  assert.equal((await c('POST', '/verify', { token })).body.verified, true);
  assert.equal((await c('POST', '/verify', { token })).status, 410);
  const count = sent.length;
  assert.equal((await c('POST', '/verify/send')).status, 200);
  assert.equal(sent.length, count); // nothing to confirm
});
test('confirmation links expire and are limited', async () => {
  const c = await join('w@example.com');
  for (let i = 0; i < 2; i++) assert.equal((await c('POST', '/verify/send')).status, 200);
  assert.equal((await c('POST', '/verify/send')).status, 429);
  await db.run("UPDATE tokens SET expires = 1 WHERE kind = 'verify'");
  assert.equal((await c('POST', '/verify', { token: linkFrom('verify') })).status, 410);
});
test('a sending failure never reveals which emails have accounts, and does not block sign-up', async () => {
  mailFails = true;
  await join('x@example.com');
  const real = await agent()('POST', '/auth/forgot', { email: 'x@example.com' });
  const none = await agent()('POST', '/auth/forgot', { email: 'ghost@example.com' });
  assert.deepEqual([real.status, real.body], [none.status, none.body]);
});
test('emails are printed on your own computer and never on a live site', async (t) => {
  const lines = []; t.mock.method(console, 'log', (l) => lines.push(l));
  const env = { ...process.env }; delete process.env.GMAIL_USER; delete process.env.VERCEL; delete process.env.NODE_ENV;
  assert.equal(mailReady(), true);
  await sendMail({ to: 'a@example.com', subject: 's', text: 'link', html: '' });
  assert.equal(lines.length, 1);
  process.env.VERCEL = '1'; assert.equal(mailReady(), false); delete process.env.VERCEL;
  process.env.NODE_ENV = 'production'; assert.equal(mailReady(), false);
  Object.assign(process.env, env); if (!env.NODE_ENV) delete process.env.NODE_ENV;
});

// ---- Passwords and devices
test('changing the password needs the old one and signs out other devices', async () => {
  const a = await join('p@example.com'); const b = agent(); await login(b, 'p@example.com');
  assert.equal((await a('POST', '/password', { current: 'nope', password: 'brand-new-pass' })).status, 403);
  assert.equal((await a('POST', '/password', { current: 'example-pass', password: 'short' })).status, 400);
  assert.equal((await a('POST', '/password', { current: 'example-pass', password: 'brand-new-pass' })).status, 200);
  assert.equal((await a('GET', '/me')).status, 200);
  assert.equal((await b('GET', '/me')).status, 401);
  assert.equal((await login(agent(), 'p@example.com')).status, 401);
  assert.equal((await login(agent(), 'p@example.com', 'brand-new-pass')).status, 200);
});
test('devices are listed and can be signed out one by one or all together', async () => {
  const a = await join('d@example.com'); const phone = agent('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) AppleWebKit/605 Version/19.0 Safari/604'); await login(phone, 'd@example.com');
  const list = (await a('GET', '/devices')).body;
  assert.deepEqual(list.map((d) => [d.name, d.current]).sort(), [['Chrome on Windows', true], ['Safari on iPhone', false]]);
  const target = list.find((d) => !d.current).id;
  assert.equal(await db.get('SELECT 1 AS x FROM sessions WHERE token = ?', target), undefined); // ids are not the stored tokens
  const stranger = await join('e@example.com');
  await stranger('DELETE', `/devices/${target}`);
  assert.equal((await phone('GET', '/me')).status, 200);
  assert.equal((await a('DELETE', `/devices/${target}`)).body.length, 1);
  assert.equal((await phone('GET', '/me')).status, 401);
  await login(phone, 'd@example.com');
  assert.equal((await a('DELETE', '/devices')).status, 200);
  assert.equal((await a('GET', '/me')).status, 401); assert.equal((await phone('GET', '/me')).status, 401);
  assert.equal((await stranger('GET', '/me')).status, 200);
});
test('a session made by version 1.1.0 keeps working and gets a name', async () => {
  const a = await join('f@example.com');
  await db.run("DELETE FROM devices WHERE user_id = (SELECT id FROM users WHERE email = 'f@example.com')");
  assert.equal((await a('GET', '/me')).status, 200);
  assert.equal((await a('GET', '/devices')).body[0].name, 'Chrome on Windows');
  assert.equal(deviceName(''), 'Unknown device');
});

// ---- Two-step login
test('authenticator codes match the published examples (RFC 6238)', () => {
  const secret = Buffer.from('12345678901234567890');
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]) assert.equal(codeAt(secret, stepAt(seconds * 1000)), code);
  assert.equal(base32(secret), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(matchStep(secret, '287082', 89_000), 1); assert.equal(matchStep(secret, '287082', 120_000), null);
});
test('the stored secret is encrypted and tied to its account', () => {
  const box = seal(Buffer.from('hello'), 1);
  assert.equal(unseal(box, 1).toString(), 'hello'); assert.equal(unseal(box, 2), null);
  const saved = process.env.TWO_STEP_KEY;
  process.env.TWO_STEP_KEY = 'cd'.repeat(32); assert.equal(unseal(box, 1), null);
  process.env.TWO_STEP_KEY = 'too-short'; assert.equal(unseal(box, 1), null);
  process.env.TWO_STEP_KEY = saved;
});
test('two-step login asks for a code, and each code works once', async () => {
  const { c, code, codes } = await withTwoStep('t@example.com');
  assert.equal(codes.length, 10); assert.equal((await c('GET', '/me')).body.two_step, true);
  const n = agent();
  const first = (await login(n, 't@example.com')).body;
  assert.deepEqual(Object.keys(first), ['two_step']); // nothing about the account yet
  assert.equal((await n('GET', '/me')).status, 401);
  assert.equal((await n('POST', '/auth/two-step', { token: first.two_step, code: '000000' })).status, 401);
  assert.equal((await n('POST', '/auth/two-step', { token: first.two_step, code: code(-1) })).status, 401); // used when it was turned on
  const now = code(0);
  assert.equal((await n('POST', '/auth/two-step', { token: first.two_step, code: now })).body.email, 't@example.com');
  assert.equal((await n('GET', '/me')).status, 200);
  const again = (await login(agent(), 't@example.com')).body.two_step;
  assert.equal((await agent()('POST', '/auth/two-step', { token: again, code: now })).status, 401); // replay
  assert.equal((await agent()('POST', '/auth/two-step', { token: first.two_step, code: code(1) })).status, 410); // finished sign-in
});
test('recovery codes work once, without the server key, and can be replaced', async () => {
  const { c, code, codes } = await withTwoStep('r@example.com');
  const start = async () => (await login(agent(), 'r@example.com')).body.two_step;
  assert.equal((await db.all('SELECT * FROM recovery_codes WHERE hash = ?', codes[0])).length, 0);
  const saved = process.env.TWO_STEP_KEY; delete process.env.TWO_STEP_KEY;
  const token = await start();
  assert.equal((await agent()('POST', '/auth/two-step', { token, code: code(0) })).status, 503);
  assert.equal((await agent()('POST', '/auth/two-step', { token, code: ` ${codes[0].toLowerCase()} ` })).status, 200);
  process.env.TWO_STEP_KEY = saved;
  assert.equal((await agent()('POST', '/auth/two-step', { token: await start(), code: codes[0] })).status, 401);
  const fresh = (await c('POST', '/two-step/codes', { code: code(0) })).body.codes;
  assert.equal((await agent()('POST', '/auth/two-step', { token: await start(), code: codes[1] })).status, 401);
  assert.equal((await agent()('POST', '/auth/two-step', { token: await start(), code: fresh[1] })).status, 200);
});
test('guessing codes is slowed down, and the code step expires', async () => {
  await withTwoStep('g@example.com');
  const { two_step: token } = (await login(agent(), 'g@example.com')).body;
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => agent()('POST', '/auth/two-step', { token, code: String(100000 + i) })));
  assert.ok(r.filter((x) => x.status === 401).length <= 5); assert.ok(r.some((x) => x.status === 429));
  await db.run("UPDATE tokens SET expires = 1 WHERE kind = 'two-step'");
  assert.equal((await agent()('POST', '/auth/two-step', { token, code: '123456' })).status, 410);
});
test('Google and a password reset also ask for the code', async () => {
  const { code, codes } = await withTwoStep('h@gmail.com');
  const n = agent();
  const to = await google(n, { sub: 'h1', email: 'h@gmail.com' });
  assert.match(to, /^\/#two-step=/); assert.equal((await n('GET', '/me')).status, 401);
  assert.equal((await n('POST', '/auth/two-step', { token: to.split('=')[1], code: code(0) })).status, 200);
  await agent()('POST', '/auth/forgot', { email: 'h@gmail.com' });
  const m = agent();
  const r = await m('POST', '/auth/reset', { token: linkFrom('reset'), password: 'brand-new-pass' });
  assert.deepEqual(Object.keys(r.body), ['two_step']); assert.equal((await m('GET', '/me')).status, 401);
  assert.equal((await m('POST', '/auth/two-step', { token: r.body.two_step, code: codes[0] })).status, 200);
});
test('setting up needs the password, and turning off needs a code', async () => {
  const c = await verified('i@example.com');
  assert.equal((await c('POST', '/two-step/setup', { password: 'wrong' })).status, 403);
  assert.equal((await c('POST', '/two-step/setup', { password: 'example-pass' })).status, 200);
  assert.equal((await c('POST', '/two-step/on', { code: 'abcdef' })).status, 400);
  assert.ok((await login(agent(), 'i@example.com')).body.email); // half-finished setup changes nothing
  const t = await withTwoStep('j@example.com');
  assert.equal((await t.c('POST', '/two-step/setup', { password: 'example-pass' })).status, 409);
  assert.equal((await t.c('POST', '/two-step/off', { code: '000000' })).status, 401);
  assert.equal((await t.c('POST', '/two-step/off', { code: t.codes[3] })).status, 200);
  assert.ok((await login(agent(), 'j@example.com')).body.email);
});
test('someone squatting on an address cannot use two-step login to lock the real owner out', async () => {
  const squatter = await join('k@example.com');
  const { key } = (await squatter('POST', '/two-step/setup', { password: 'example-pass' })).body;
  assert.ok(key);
  await db.run("UPDATE two_step SET enabled = 1 WHERE user_id = (SELECT id FROM users WHERE email = 'k@example.com')");
  await agent()('POST', '/auth/forgot', { email: 'k@example.com' });
  const owner = agent();
  assert.equal((await owner('POST', '/auth/reset', { token: linkFrom('reset'), password: 'brand-new-pass' })).body.email, 'k@example.com');
  assert.equal((await owner('GET', '/me')).body.two_step, false);
});

// ---- Photo cost cap
test('photo estimates need a confirmed email', async () => {
  const c = await join('m@example.com'); const n = analyzed;
  const r = await c('POST', '/food/analyze', PHOTO);
  assert.deepEqual([r.status, r.body.code, analyzed], [403, 'verify_email', n]);
});
test('requests sent together cannot pass the daily limit', async () => {
  process.env.PHOTO_DAILY_PER_USER = '3';
  const c = await verified('n@example.com'); const n = analyzed;
  const r = await Promise.all(Array.from({ length: 12 }, () => c('POST', '/food/analyze', PHOTO)));
  assert.equal(r.filter((x) => x.status === 200).length, 3); assert.equal(analyzed - n, 3);
  assert.match(r.find((x) => x.status === 429).body.error, /all your photo estimates for today/);
  assert.equal((await c('GET', '/foods/search?q=rice')).status, 200);
  await db.run("UPDATE photo_uses SET day = '2020-01-01'");
  assert.equal((await c('POST', '/food/analyze', PHOTO)).status, 200);
});
test('the whole site has a daily and a monthly limit that deleting accounts does not reset', async () => {
  process.env.PHOTO_DAILY_SITE = '2';
  const a = await verified('o@example.com'); const b = await verified('q@example.com');
  await a('POST', '/food/analyze', PHOTO); await a('POST', '/food/analyze', PHOTO);
  await a('DELETE', '/account', { password: 'example-pass' });
  assert.match((await b('POST', '/food/analyze', PHOTO)).body.error, /whole site/);
  Object.assign(process.env, { PHOTO_DAILY_SITE: '100', PHOTO_MONTHLY_SITE: '2' });
  assert.equal((await b('POST', '/food/analyze', PHOTO)).status, 429);
  Object.assign(process.env, { PHOTO_MONTHLY_SITE: '100', PHOTO_DAILY_PER_USER: '0' }); // the off switch
  assert.equal((await b('POST', '/food/analyze', PHOTO)).status, 429);
  process.env.PHOTO_DAILY_PER_USER = 'lots'; // a typing mistake falls back to the default, not to unlimited
  for (let i = 0; i < 10; i++) assert.equal((await b('POST', '/food/analyze', PHOTO)).status, 200);
  assert.equal((await b('POST', '/food/analyze', PHOTO)).status, 429);
});
test('an estimate that never reached the AI service is not counted', async () => {
  const c = await verified('s@example.com');
  await c('POST', '/food/analyze', { ...PHOTO, note: 'busy' });
  assert.equal((await db.all('SELECT * FROM photo_uses')).length, 0);
  await c('POST', '/food/analyze', { ...PHOTO, note: 'failed' });
  assert.equal((await db.all('SELECT * FROM photo_uses')).length, 1);
});

// ---- Everything else
test('one user cannot reach another user\'s data', async () => {
  const a = await verified('ua@example.com'); const b = await verified('ub@example.com');
  await a('POST', `/day/${today}/steps`, { delta: 1234 }); await a('POST', '/weight', { date: today, kg: 71 });
  const food = (await a('POST', `/day/${today}/foods`, { meal: 'Lunch', source: 'manual', items: [{ name: 'Private dal', kcal: 200 }] })).body.foods[0].id;
  assert.equal((await b('DELETE', `/foods/${food}`)).status, 404);
  for (const url of [`/day/${today}`, `/stats?to=${today}`, '/export', '/me', '/devices', '/signin-methods']) {
    const text = JSON.stringify((await b('GET', url)).body);
    assert.ok(!/Private dal|1234|ua@example\.com|:71[,}]/.test(text), url);
  }
  for (const url of [`/day/${today}`, '/export', '/me', '/devices', '/signin-methods']) assert.equal((await agent()('GET', url)).status, 401, url);
  for (const [m, url] of [['POST', '/password'], ['POST', '/verify'], ['POST', '/two-step/setup'], ['POST', '/two-step/off'], ['DELETE', '/devices'], ['DELETE', '/account'], ['POST', '/food/analyze']]) assert.equal((await agent()(m, url, {})).status, 401, url);
});
test('export has no secrets, and deleting an account leaves nothing personal', async () => {
  const { c } = await withTwoStep('z@example.com'); const { id } = (await c('GET', '/me')).body;
  await c('POST', '/food/analyze', PHOTO);
  const out = (await c('GET', '/export')).body;
  assert.equal(out.devices.length, 1); assert.equal(out.photos[0].estimates, 1);
  assert.ok(!/"(pass|secret|token|hash)"/.test(JSON.stringify(out)));
  assert.equal((await c('DELETE', '/account', { password: 'example-pass' })).status, 200);
  const tables = (await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).map((t) => t.name);
  for (const t of tables) if ((await db.all(`PRAGMA table_info(${t})`)).some((k) => k.name === 'user_id')) assert.equal((await db.all(`SELECT * FROM ${t} WHERE user_id = ?`, id)).length, 0, t);
});
test('sign-ups can be paused while sign-in keeps working', async () => {
  await join('y@example.com'); process.env.SIGNUPS = 'off';
  assert.equal((await agent()('GET', '/auth/options')).body.signups, false);
  assert.equal((await agent()('POST', '/auth/register', { name: 'New', email: 'new@example.com', password: 'example-pass' })).status, 403);
  assert.equal(await google(agent(), { sub: 'new1', email: 'new1@gmail.com' }), '/#signin=paused');
  assert.equal((await login(agent(), 'y@example.com')).status, 200);
});
test('security headers are sent, and match what Vercel sends for static files', async () => {
  const { headers } = await agent()('GET', '/auth/options');
  for (const [k, v] of Object.entries(HEADERS)) assert.equal(headers.get(k), v);
  assert.equal(headers.get(HSTS[0]), null); // plain HTTP on your own computer
  process.env.COOKIE_SECURE = '1';
  assert.equal((await agent()('GET', '/auth/options')).headers.get(HSTS[0]), HSTS[1]);
  delete process.env.COOKIE_SECURE;
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url))).headers[0].headers;
  assert.deepEqual(Object.fromEntries(vercel.map((h) => [h.key, h.value])), { ...HEADERS, [HSTS[0]]: HSTS[1] });
});
test('the Android app\'s copies of shared files are identical', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const [web, phone] of [['../shared/exercises.js', 'exercises.js'], ['../shared/goals.js', 'goals.js'], ['../shared/foods.js', 'foods.js'], ['../shared/diet.js', 'diet.js'], ['../shared/records.js', 'records.js'], ['../shared/lifts.js', 'lifts.js'], ['../shared/summary.js', 'summary.js']]) assert.equal(read(`../android-app/shared/${phone}`), read(web), phone);
  for (const f of ['Budget.jsx', 'Meals.jsx', 'MealPlan.jsx', 'Routines.jsx', 'Sleep.jsx']) assert.equal(read(`../android-app/src/${f}`), read(`../src/${f}`), f);
});
