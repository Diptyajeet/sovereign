import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { createApp } from './app.js';
import { openDb } from './db.js';

const ORIGIN = 'http://localhost:4600';
const { privateKey: appleKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
Object.assign(process.env, {
  APP_URL: ORIGIN, GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret',
  APPLE_CLIENT_ID: 'a-id', APPLE_TEAM_ID: 'team', APPLE_KEY_ID: 'kid', APPLE_PRIVATE_KEY: appleKey.export({ type: 'pkcs8', format: 'pem' }),
});

let server; let base; let db; let claims; const sent = []; const exchanges = [];
before(async () => {
  db = await openDb(':memory:');
  const app = createApp(db, {
    canMail: () => true, mail: async (m) => { sent.push(m); },
    http: async (url, { body }) => {
      exchanges.push(body);
      return { ok: true, json: async () => ({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` }) };
    },
  });
  server = app.listen(0); await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); });

/** A tiny browser: keeps cookies, does not follow redirects. */
async function agent() {
  await db.run('DELETE FROM limits');
  const jar = new Map();
  const call = async (method, url, body, form) => {
    const r = await fetch(base + url, {
      method, redirect: 'manual',
      headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
      body: form ? new URLSearchParams(form) : body && JSON.stringify(body),
    });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); }
    return { status: r.status, to: r.headers.get('location'), cookies: r.headers.getSetCookie(), body: await r.json().catch(() => null) };
  };
  call.jar = jar;
  return call;
}
const join = async (email, password = 'example-pass') => { const c = await agent(); assert.equal((await c('POST', '/auth/register', { name: 'Test', email, password })).status, 200); return c; };
const linkToken = () => sent.at(-1).text.match(/#reset=([\w-]+)/)[1];

async function google(c, who, { connect, tamper = {} } = {}) {
  const start = new URL((await c('GET', `/auth/google/start${connect ? '?connect=1' : ''}`)).to, ORIGIN);
  const q = start.searchParams;
  claims = { iss: 'https://accounts.google.com', aud: 'g-id', exp: Date.now() / 1000 + 600, nonce: q.get('nonce'), email_verified: true, ...who, ...tamper };
  return c('GET', `/auth/google/callback?code=abc&state=${q.get('state')}`);
}

test('reset link sets a new password once and signs out other devices', async () => {
  const other = await join('r@example.com');
  const c = await agent();
  assert.equal((await c('POST', '/auth/forgot', { email: ' R@Example.com ' })).status, 200);
  assert.equal(sent.at(-1).to, 'r@example.com');
  assert.ok(sent.at(-1).text.includes(`${ORIGIN}/#reset=`));
  const token = linkToken();
  assert.equal((await c('POST', '/auth/reset/check', { token })).body.email, 'r@example.com');
  assert.equal((await c('POST', '/auth/reset', { token, password: 'short' })).status, 400);
  assert.equal((await c('POST', '/auth/reset', { token, password: 'brand-new-pass' })).status, 200);
  assert.equal((await c('GET', '/me')).status, 200);
  assert.equal((await other('GET', '/me')).status, 401);
  assert.equal((await c('POST', '/auth/reset', { token, password: 'another-pass' })).status, 410);
  const again = await agent();
  assert.equal((await again('POST', '/auth/login', { email: 'r@example.com', password: 'example-pass' })).status, 401);
  assert.equal((await again('POST', '/auth/login', { email: 'r@example.com', password: 'brand-new-pass' })).status, 200);
});

test('reset hides unknown emails, limits requests, and refuses old links', async () => {
  await join('s@example.com');
  const c = await agent(); const before = sent.length;
  const unknown = await c('POST', '/auth/forgot', { email: 'nobody@example.com' });
  assert.deepEqual([unknown.status, unknown.body, sent.length], [200, { ok: true }, before]);
  for (let i = 0; i < 3; i++) assert.equal((await c('POST', '/auth/forgot', { email: 's@example.com' })).status, 200);
  assert.equal((await c('POST', '/auth/forgot', { email: 's@example.com' })).status, 429);
  const token = linkToken();
  await db.run('UPDATE tokens SET expires = 1');
  assert.equal((await c('POST', '/auth/reset/check', { token })).status, 410);
  assert.equal((await c('POST', '/auth/reset', { token, password: 'brand-new-pass' })).status, 410);
});

test('a session renews while in use and still ends when it expires', async () => {
  const c = await join('t@example.com');
  assert.equal((await c('GET', '/me')).cookies.length, 0);
  await db.run('UPDATE sessions SET expires = ?', Date.now() + 5 * 864e5);
  const r = await c('GET', '/me');
  assert.match(r.cookies[0], /^sovereign_session=.*Max-Age=2592000/);
  assert.equal('session_expires' in r.body, false);
  assert.ok((await db.get('SELECT MAX(expires) AS e FROM sessions')).e > Date.now() + 29 * 864e5);
  await db.run('UPDATE sessions SET expires = 1');
  assert.equal((await c('GET', '/me')).status, 401);
});

test('Google creates an account, finds it again, and it can be deleted without a password', async () => {
  const who = { sub: 'g1', email: 'new@gmail.com', given_name: 'Asha' };
  const a = await agent();
  assert.equal((await google(a, who)).to, '/');
  const me = (await a('GET', '/me')).body;
  assert.deepEqual([me.name, me.email, me.has_password], ['Asha', 'new@gmail.com', false]);
  assert.ok(exchanges.at(-1).get('code_verifier'));
  const b = await agent();
  await google(b, who);
  assert.equal((await b('GET', '/me')).body.id, me.id);
  assert.equal((await b('POST', '/auth/login', { email: 'new@gmail.com', password: '' })).status, 401);
  assert.equal((await b('DELETE', '/account', {})).status, 403);
  assert.equal((await b('DELETE', '/account', { email: 'new@gmail.com' })).status, 200);
  assert.equal((await db.all('SELECT * FROM identities WHERE user_id = ?', me.id)).length, 0);
});

test('Google does not take over an unproven account, but joins a proven one', async () => {
  await join('v@gmail.com');
  const who = { sub: 'g2', email: 'v@gmail.com' };
  const c = await agent();
  assert.equal((await google(c, who)).to, '/#signin=link-first');
  assert.equal((await c('GET', '/me')).status, 401);
  await c('POST', '/auth/forgot', { email: 'v@gmail.com' });
  await c('POST', '/auth/reset', { token: linkToken(), password: 'brand-new-pass' });
  const d = await agent();
  assert.equal((await google(d, who)).to, '/');
  assert.equal((await d('GET', '/me')).body.has_password, true);
  // Google does not vouch for addresses it does not host.
  await join('w@example.com'); await db.run("INSERT INTO identities SELECT 'email', email, id FROM users WHERE email = 'w@example.com'");
  assert.equal((await google(await agent(), { sub: 'g3', email: 'w@example.com' })).to, '/#signin=link-first');
});

test('Google can be connected from settings, but not to two accounts', async () => {
  const c = await join('x@example.com');
  assert.equal((await google(c, { sub: 'g4', email: 'other@gmail.com' }, { connect: true })).to, '/#settings');
  assert.equal((await c('GET', '/signin-methods')).body.google, true);
  assert.equal((await google(await join('y@example.com'), { sub: 'g4', email: 'other@gmail.com' }, { connect: true })).to, '/#signin=taken');
  assert.equal((await (await agent())('GET', '/auth/google/start?connect=1')).to, '/#signin=failed');
});

test('forged provider replies are refused', async () => {
  const who = { sub: 'g5', email: 'z@gmail.com' };
  for (const tamper of [{ aud: 'someone-else' }, { nonce: 'wrong' }, { iss: 'https://evil.example' }, { exp: 1 }]) {
    const c = await agent();
    assert.equal((await google(c, who, { tamper })).to, '/#signin=failed');
    assert.equal((await c('GET', '/me')).status, 401);
  }
  // A state started in one browser cannot finish in another.
  const attacker = await agent(); const victim = await agent();
  const state = new URL((await attacker('GET', '/auth/google/start')).to).searchParams.get('state');
  assert.equal((await victim('GET', `/auth/google/callback?code=abc&state=${state}`)).to, '/#signin=failed');
  assert.equal((await attacker('GET', '/auth/google/callback?error=access_denied')).to, '/#signin=cancelled');
  assert.equal((await attacker('GET', '/auth/nope/start')).to, '/#signin=unavailable');
});

test('Apple signs in through its form reply with a signed client secret', async () => {
  const c = await agent();
  const start = await c('GET', '/auth/apple/start');
  assert.match(start.cookies[0], /Secure; SameSite=None/);
  const q = new URL(start.to).searchParams;
  assert.equal(q.get('response_mode'), 'form_post');
  claims = { iss: 'https://appleid.apple.com', aud: 'a-id', exp: Date.now() / 1000 + 600, nonce: q.get('nonce'), sub: 'a1', email: 'p@privaterelay.appleid.com', email_verified: 'true' };
  const r = await c('POST', '/auth/apple/callback', null, { code: 'abc', state: q.get('state'), user: JSON.stringify({ name: { firstName: 'Ravi' } }) });
  assert.equal(r.to, '/');
  assert.equal((await c('GET', '/me')).body.name, 'Ravi');
  assert.equal(exchanges.at(-1).get('client_secret').split('.').length, 3);
});

// ---- Passkeys, using a software authenticator
const sha = (v) => createHash('sha256').update(v).digest();
const u64 = (v) => Buffer.from(v).toString('base64url');
const num32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function authenticator(origin = ORIGIN) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const id = Buffer.from(sha(x)); let count = 0;
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const head = (flags) => Buffer.concat([sha('localhost'), Buffer.from([flags]), num32(++count)]);
  const wrap = (response) => ({ id: u64(id), rawId: u64(id), type: 'public-key', clientExtensionResults: {}, response });
  return {
    create({ challenge }) {
      const cose = isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(x, 'base64url'))], [-3, new Uint8Array(Buffer.from(y, 'base64url'))]]));
      const authData = Buffer.concat([head(0x45), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      return wrap({ clientDataJSON: u64(client('webauthn.create', challenge)), attestationObject: u64(isoCBOR.encode(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(authData)]]))) });
    },
    get({ challenge }, flags = 0x05) {
      const data = client('webauthn.get', challenge); const authData = head(flags);
      return wrap({ clientDataJSON: u64(data), authenticatorData: u64(authData), signature: u64(sign('sha256', Buffer.concat([authData, sha(data)]), privateKey)) });
    },
  };
}

test('a passkey can be added, used once per challenge, and removed', async () => {
  const c = await join('k@example.com'); const device = authenticator();
  const saved = await c('POST', '/passkeys', device.create((await c('POST', '/passkeys/options')).body));
  assert.equal(saved.status, 200); assert.equal(saved.body.passkeys.length, 1);
  const n = await agent();
  const reply = device.get((await n('POST', '/auth/passkey/options')).body);
  assert.equal((await n('POST', '/auth/passkey', reply)).body.email, 'k@example.com');
  assert.equal((await n('GET', '/me')).status, 200);
  assert.equal((await n('POST', '/auth/passkey', reply)).status, 401); // replay
  const unverified = device.get((await n('POST', '/auth/passkey/options')).body, 0x01);
  assert.equal((await n('POST', '/auth/passkey', unverified)).status, 401); // no fingerprint or PIN
  assert.equal((await (await join('l@example.com'))('DELETE', `/passkeys/${saved.body.passkeys[0].id}`)).body.passkeys.length, 0);
  assert.equal((await c('GET', '/signin-methods')).body.passkeys.length, 1); // someone else's delete did nothing
  assert.equal((await c('DELETE', `/passkeys/${saved.body.passkeys[0].id}`)).body.passkeys.length, 0);
});

test('passkeys from another site, or an unknown device, are refused', async () => {
  const c = await join('m@example.com');
  assert.equal((await c('POST', '/passkeys', authenticator('https://evil.example').create((await c('POST', '/passkeys/options')).body))).status, 400);
  assert.equal((await c('POST', '/auth/passkey', authenticator().get((await c('POST', '/auth/passkey/options')).body))).status, 401);
});

test('a first reset removes passkeys added before the address was proven', async () => {
  const squatter = await join('n@example.com');
  await squatter('POST', '/passkeys', authenticator().create((await squatter('POST', '/passkeys/options')).body));
  const owner = await agent();
  await owner('POST', '/auth/forgot', { email: 'n@example.com' });
  await owner('POST', '/auth/reset', { token: linkToken(), password: 'brand-new-pass' });
  assert.equal((await owner('GET', '/signin-methods')).body.passkeys.length, 0);
  assert.equal((await squatter('GET', '/me')).status, 401);
});
