import { randomBytes } from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { digest, findUser, hashPassword, limiter, startSession } from './auth.js';
import { PROVIDERS, authorizeUrl, exchange } from './providers.js';
import { mailReady, resetMail, sendMail } from './mail.js';

const HOUR = 3600_000;
const STATE = 'sovereign_signin';
const secret = () => randomBytes(32).toString('base64url');
/** The public address, taken from settings and never from the request, so a forged Host header cannot redirect reset links. */
const origin = () => (process.env.APP_URL || `http://localhost:${process.env.PORT || 4600}`).replace(/\/+$/, '');
const rpID = () => new URL(origin()).hostname;

/** Reset links, provider sign-in and passkeys. Public routes go in `open`, the rest in `account`. */
export function signIn(db, { route, fail, publicUser, authLimit, http = fetch, mail = sendMail, canMail = mailReady }) {
  // One-time tokens: only a hash is stored, and taking one deletes it.
  const issue = async (kind, token, { userId = null, data = {}, ttl }) => {
    await db.batch([
      ['DELETE FROM tokens WHERE expires < ?', Date.now()],
      ['INSERT INTO tokens (hash, kind, user_id, data, expires) VALUES (?, ?, ?, ?, ?)', digest(token), kind, userId, JSON.stringify(data), Date.now() + ttl],
    ]);
    return token;
  };
  const take = async (kind, token) => {
    const row = await db.get('DELETE FROM tokens WHERE hash = ? AND kind = ? AND expires > ? RETURNING user_id, data', digest(String(token)), kind, Date.now());
    return row && { userId: row.user_id, ...JSON.parse(row.data) };
  };
  const provesEmail = (email, userId) => ["INSERT INTO identities VALUES ('email', ?, ?) ON CONFLICT DO NOTHING", email.toLowerCase(), userId];
  const emailProven = async (email) => Boolean(await db.get("SELECT 1 FROM identities WHERE provider = 'email' AND subject = ?", email.toLowerCase()));

  const Password = z.string().min(8, 'Use at least 8 characters for your password.').max(200);
  const Token = z.string().min(20).max(200);
  const mailLimit = limiter(db, 'reset', 3, HOUR, (r) => String(r.body?.email ?? '').trim().toLowerCase());
  const expired = () => fail(410, 'This reset link has expired or was already used. Ask for a new one.');

  const open = express.Router();
  open.get('/options', (_req, res) => res.json({ google: PROVIDERS.google.ready(), apple: PROVIDERS.apple.ready(), passkey: true, reset: canMail() }));

  // ---- Password reset
  open.post('/forgot', authLimit, mailLimit, route(async (req) => {
    const { email } = z.object({ email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')) }).parse(req.body);
    if (!canMail()) throw fail(503, 'Password reset is not set up on this server.');
    const user = await db.get('SELECT id, email FROM users WHERE email = ?', email);
    if (!user) return; // Same reply either way, so this page does not reveal who has an account.
    const token = await issue('reset', secret(), { userId: user.id, ttl: HOUR });
    // After the #, so the token stays out of server logs and referrers.
    try { await mail({ to: user.email, ...resetMail(`${origin()}/#reset=${token}`) }); } catch (e) {
      console.error('Reset email failed:', e.message);
      throw fail(503, 'The email could not be sent. Try again in a few minutes.');
    }
  }));
  open.post('/reset/check', authLimit, route(async (req) => {
    const { token } = z.object({ token: Token }).parse(req.body);
    const row = await db.get("SELECT u.email FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.hash = ? AND t.kind = 'reset' AND t.expires > ?", digest(token), Date.now());
    if (!row) throw expired();
    return row;
  }));
  open.post('/reset', authLimit, route(async (req, res) => {
    const b = z.object({ token: Token, password: Password }).parse(req.body);
    const pass = await hashPassword(b.password);
    const found = await take('reset', b.token);
    const user = found && await db.get('SELECT * FROM users WHERE id = ?', found.userId);
    if (!user) throw expired();
    const known = await emailProven(user.email);
    await db.batch([
      ['UPDATE users SET pass = ? WHERE id = ?', pass, user.id],
      ['DELETE FROM sessions WHERE user_id = ?', user.id],
      ["DELETE FROM tokens WHERE user_id = ?", user.id],
      // First proof of who owns this address: drop sign-ins added by whoever had the account before.
      ...(known ? [] : [['DELETE FROM passkeys WHERE user_id = ?', user.id], ['DELETE FROM identities WHERE user_id = ?', user.id]]),
      provesEmail(user.email, user.id),
    ]);
    await startSession(db, res, user.id);
    return publicUser({ ...user, pass });
  }));

  // ---- Google and Apple
  const redirectFor = (name) => `${origin()}/api/auth/${name}/callback`;
  const stateCookie = (p) => ({ httpOnly: true, path: '/api/auth', secure: p.formPost || origin().startsWith('https:'), sameSite: p.formPost ? 'none' : 'lax' });
  const back = (res, hash) => res.redirect(303, `/${hash ? `#${hash}` : ''}`);

  open.get('/:provider/start', authLimit, async (req, res) => {
    const p = Object.hasOwn(PROVIDERS, req.params.provider) && PROVIDERS[req.params.provider];
    if (!p || !p.ready()) return back(res, 'signin=unavailable');
    let userId = null;
    if (req.query.connect) {
      userId = (await findUser(db, req))?.id;
      if (!userId) return back(res, 'signin=failed');
    }
    const data = { provider: req.params.provider, nonce: secret(), verifier: secret() };
    const state = await issue('state', secret(), { userId, data, ttl: 10 * 60_000 });
    res.cookie(STATE, state, { ...stateCookie(p), maxAge: 10 * 60_000 });
    return res.redirect(303, authorizeUrl(p, { redirect: redirectFor(req.params.provider), state, ...data }));
  });

  const callback = async (req, res) => {
    const name = req.params.provider;
    const p = Object.hasOwn(PROVIDERS, name) && PROVIDERS[name];
    if (!p || !p.ready()) return back(res, 'signin=unavailable');
    const { state, code, error, user: appleUser } = { ...req.query, ...req.body };
    const mine = req.headers.cookie?.match(new RegExp(`(?:^|; )${STATE}=([\\w-]+)`))?.[1];
    res.clearCookie(STATE, stateCookie(p));
    if (error) return back(res, 'signin=cancelled');
    try {
      // The state must match the cookie set in this same browser, so nobody can be signed in to someone else's account.
      const saved = typeof state === 'string' && state === mine ? await take('state', state) : null;
      if (!saved || saved.provider !== name || typeof code !== 'string') return back(res, 'signin=failed');
      const who = await exchange(p, { code, redirect: redirectFor(name), ...saved }, http);
      const linked = await db.get('SELECT user_id FROM identities WHERE provider = ? AND subject = ?', name, who.sub);
      const email = String(who.email ?? '').trim().toLowerCase();
      const owns = Boolean(email) && p.ownsEmail(who);
      const link = (id) => ['INSERT INTO identities VALUES (?, ?, ?)', name, who.sub, id];

      if (saved.userId) {
        if (linked) return back(res, linked.user_id === saved.userId ? 'settings' : 'signin=taken');
        const me = await db.get('SELECT email FROM users WHERE id = ?', saved.userId);
        if (!me) return back(res, 'signin=failed');
        await db.batch([link(saved.userId), ...(owns && me.email.toLowerCase() === email ? [provesEmail(email, saved.userId)] : [])]);
        return back(res, 'settings');
      }
      if (linked) { await startSession(db, res, linked.user_id); return back(res); }
      if (!z.email().max(200).safeParse(email).success) return back(res, 'signin=no-email');

      const existing = await db.get('SELECT id FROM users WHERE email = ?', email);
      if (existing) {
        // Join the two only when both sides have proved they own the address. Otherwise someone could
        // register another person's email first and wait for them to arrive through Google.
        if (!owns || !(await emailProven(email))) return back(res, 'signin=link-first');
        await db.batch([link(existing.id)]);
        await startSession(db, res, existing.id);
        return back(res);
      }
      let given = who.given_name || who.name;
      if (!given && typeof appleUser === 'string') { try { given = JSON.parse(appleUser).name?.firstName; } catch { /* The name is optional. */ } }
      const fresh = await db.get("INSERT INTO users (email, name, pass) VALUES (?, ?, '') ON CONFLICT DO NOTHING RETURNING id", email, String(given || 'Friend').trim().slice(0, 40) || 'Friend');
      if (!fresh) return back(res, 'signin=failed');
      await db.batch([link(fresh.id), ...(owns ? [provesEmail(email, fresh.id)] : [])]);
      await startSession(db, res, fresh.id);
      return back(res);
    } catch (e) {
      console.error(`${name} sign-in failed:`, e.message);
      return back(res, 'signin=failed');
    }
  };
  open.get('/:provider/callback', callback);
  open.post('/:provider/callback', express.urlencoded({ extended: false, limit: '20kb' }), callback);

  // ---- Passkeys
  const challenge = (kind, userId) => async (value) => { const t = await take(kind, value); return Boolean(t) && t.userId === userId; };
  const refused = () => fail(401, 'That passkey was not accepted. Try again, or sign in another way.');
  const Credential = z.object({ id: z.string().min(1).max(1500), response: z.looseObject({}) }).loose();

  open.post('/passkey/options', authLimit, route(async () => {
    const options = await generateAuthenticationOptions({ rpID: rpID(), userVerification: 'required' });
    await issue('passkey-in', options.challenge, { ttl: 5 * 60_000 });
    return options;
  }));
  open.post('/passkey', authLimit, route(async (req, res) => {
    const response = Credential.parse(req.body);
    const key = await db.get('SELECT * FROM passkeys WHERE id = ?', response.id);
    if (!key) throw refused();
    const result = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge('passkey-in', null), expectedOrigin: origin(), expectedRPID: rpID(), requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.public_key, 'base64url')), counter: key.counter },
    }).catch(() => null);
    if (!result?.verified) throw refused();
    await db.run('UPDATE passkeys SET counter = ? WHERE id = ?', result.authenticationInfo.newCounter, key.id);
    await startSession(db, res, key.user_id);
    return publicUser(await db.get('SELECT * FROM users WHERE id = ?', key.user_id));
  }));

  const account = express.Router();
  const methods = async (user) => {
    const [ids, passkeys] = await db.batch([
      ['SELECT provider FROM identities WHERE user_id = ?', user.id],
      ['SELECT id, created_at FROM passkeys WHERE user_id = ? ORDER BY created_at', user.id],
    ]);
    return { password: Boolean(user.pass), google: ids.some((i) => i.provider === 'google'), apple: ids.some((i) => i.provider === 'apple'), passkeys };
  };
  account.get('/signin-methods', route((req) => methods(req.user)));
  account.post('/passkeys/options', authLimit, route(async (req) => {
    const have = await db.all('SELECT id FROM passkeys WHERE user_id = ?', req.user.id);
    const options = await generateRegistrationOptions({
      rpName: 'Sovereign', rpID: rpID(), userName: req.user.email, userDisplayName: req.user.name,
      userID: new Uint8Array(Buffer.from(digest(`user:${req.user.id}`), 'hex')),
      excludeCredentials: have, authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await issue('passkey-new', options.challenge, { userId: req.user.id, ttl: 5 * 60_000 });
    return options;
  }));
  account.post('/passkeys', authLimit, route(async (req) => {
    const response = Credential.parse(req.body);
    const result = await verifyRegistrationResponse({
      response, expectedChallenge: challenge('passkey-new', req.user.id), expectedOrigin: origin(), expectedRPID: rpID(), requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified) throw fail(400, 'That passkey could not be saved. Try again.');
    const { id, publicKey, counter } = result.registrationInfo.credential;
    const saved = await db.get('INSERT INTO passkeys (id, user_id, public_key, counter) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id', id, req.user.id, Buffer.from(publicKey).toString('base64url'), counter);
    if (!saved) throw fail(409, 'That passkey is already saved.');
    return methods(req.user);
  }));
  account.delete('/passkeys/:id', route(async (req) => {
    const m = await methods(req.user);
    if (!m.password && !m.google && !m.apple && m.passkeys.length < 2) throw fail(409, 'This is your only way to sign in. Add another before removing it.');
    await db.run('DELETE FROM passkeys WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
    return methods(req.user);
  }));
  return { open, account };
}
