import { photoAI } from './food-ai.js';
import { randomBytes } from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { USER, allow, checkPassword, clearTries, digest, endSession, findUser, hashPassword, knownBrowser, limiter, startSession, startTry } from './auth.js';
import { PROVIDERS, authorizeUrl, exchange } from './providers.js';
import { later, mailReady, resetMail, sendMail, verifyMail } from './mail.js';
import { base32, matchStep, newRecoveryCodes, plainCode, seal, twoStepReady, unseal } from './two-step.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const STATE = 'sovereign_signin';
const secret = () => randomBytes(32).toString('base64url');
/** The public address, taken from settings and never from the request, so a forged Host header cannot redirect reset links. */
const origin = () => (process.env.APP_URL || `http://localhost:${process.env.PORT || 4600}`).replace(/\/+$/, '');
const rpID = () => new URL(origin()).hostname;

const signUpsOpen = () => !/^(off|0|false|no)$/i.test((process.env.SIGNUPS ?? '').trim());

/** Everything about accounts and signing in. Public routes go in `open`, the rest in `account`. */
export function signIn(db, { route, fail, publicUser, http = fetch, mail = sendMail, canMail = mailReady }) {
  const authLimit = limiter(db, 'auth', 20, 10 * 60_000, (r) => r.ip);
  const shown = async (id) => publicUser(await db.get(`${USER} WHERE u.id = ?`, id));
  /** Refuses with a clear wait when someone is guessing at one account. */
  const slowDown = async (name) => {
    const ms = await startTry(db, name);
    if (!ms) return;
    const s = Math.ceil(ms / 1000);
    throw fail(429, `Too many wrong tries. Wait ${s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`} and try again.`);
  };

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

  /** Signs in, or asks for an authenticator code first when the account has two-step login. */
  const enter = async (req, res, userId) => {
    const on = await db.get('SELECT 1 FROM two_step WHERE user_id = ? AND enabled = 1', userId);
    if (on) return { two_step: await issue('two-step', secret(), { userId, ttl: 10 * 60_000 }) };
    await startSession(db, req, res, userId);
    return shown(userId);
  };
  /** Checks an authenticator or recovery code. Each works once. */
  const checkCode = async (userId, typed) => {
    await slowDown(`code:${userId}`);
    const code = plainCode(typed);
    let ok;
    if (/^\d{6}$/.test(code)) {
      const row = await db.get('SELECT secret FROM two_step WHERE user_id = ?', userId);
      const key = row && unseal(row.secret, userId);
      if (row && !key) { await clearTries(db, `code:${userId}`); throw fail(503, 'Authenticator codes are not available right now. Use one of your recovery codes.'); }
      const step = key ? matchStep(key, code) : null;
      ok = step !== null && await db.get('UPDATE two_step SET last_step = ? WHERE user_id = ? AND last_step < ? RETURNING user_id', step, userId, step);
    } else ok = await db.get('DELETE FROM recovery_codes WHERE hash = ? AND user_id = ? RETURNING user_id', digest(`${userId}:${code}`), userId);
    if (!ok) throw fail(401, 'That code is not right, or was already used. Try the newest one.');
    await clearTries(db, `code:${userId}`);
  };
  /** Sends a link to confirm an address. Capped per address and for the whole site, so sign-ups cannot be used to flood inboxes. */
  const sendVerification = async (user) => {
    if (!canMail() || await emailProven(user.email)) return 'skipped';
    if (!(await allow(db, 'verify', user.email.toLowerCase(), 3, HOUR)) || !(await allow(db, 'verify-site', 'all', 200, DAY))) return 'limited';
    const token = await issue('verify', secret(), { userId: user.id, data: { email: user.email }, ttl: DAY });
    await later(mail({ to: user.email, ...verifyMail(`${origin()}/#verify=${token}`) }));
    return 'sent';
  };

  const Password = z.string().min(8, 'Use at least 8 characters for your password.').max(200);
  const Token = z.string().min(20).max(200);
  const mailLimit = limiter(db, 'reset', 3, HOUR, (r) => String(r.body?.email ?? '').trim().toLowerCase());
  const expired = () => fail(410, 'This reset link has expired or was already used. Ask for a new one.');

  const open = express.Router();
  open.get('/options', (_req, res) => res.json({ google: PROVIDERS.google.ready(), apple: PROVIDERS.apple.ready(), passkey: true, reset: canMail(), signups: signUpsOpen(), two_step: twoStepReady(), photo_ai: photoAI() }));

  // ---- Email and password
  const Register = z.object({
    name: z.string().trim().min(1, 'Enter your name.').max(40),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).pipe(z.string().max(200)),
    password: Password,
  });
  open.post('/register', authLimit, route(async (req, res) => {
    if (!signUpsOpen()) throw fail(403, 'New accounts are paused right now. Existing accounts can still sign in.');
    const b = Register.parse(req.body);
    const pass = await hashPassword(b.password);
    const u = await db.get('INSERT INTO users (email, name, pass) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING id, email', b.email, b.name, pass);
    if (!u) throw fail(409, 'An account with this email already exists. Sign in instead.');
    await startSession(db, req, res, u.id);
    await sendVerification(u);
    return shown(u.id);
  }));
  open.post('/login', authLimit, route(async (req, res) => {
    const b = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }).parse(req.body);
    const u = await db.get('SELECT id, pass FROM users WHERE email = ?', b.email);
    // The same delay and the same words apply whether or not the account exists.
    const tries = `login:${b.email}:${await knownBrowser(db, req, u?.id) ?? ''}`;
    await slowDown(tries);
    if (!(await checkPassword(b.password, u?.pass))) throw fail(401, 'That email and password do not match.');
    await clearTries(db, tries);
    return enter(req, res, u.id);
  }));
  open.post('/two-step', authLimit, route(async (req, res) => {
    const b = z.object({ token: Token, code: z.string().max(40) }).parse(req.body);
    const ended = () => fail(410, 'That took too long. Sign in again.');
    const row = await db.get("SELECT user_id FROM tokens WHERE hash = ? AND kind = 'two-step' AND expires > ?", digest(b.token), Date.now());
    if (!row) throw ended();
    await checkCode(row.user_id, b.code);
    if (!(await take('two-step', b.token))) throw ended();
    await startSession(db, req, res, row.user_id);
    return shown(row.user_id);
  }));
  open.post('/logout', route(async (req, res) => { await endSession(db, req, res); }));

  // ---- Password reset
  open.post('/forgot', authLimit, mailLimit, route(async (req) => {
    const { email } = z.object({ email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')) }).parse(req.body);
    if (!canMail()) throw fail(503, 'Password reset is not set up on this server.');
    const user = await db.get('SELECT id, email FROM users WHERE email = ?', email);
    if (!user) return; // Same reply either way, so this page does not reveal who has an account.
    const token = await issue('reset', secret(), { userId: user.id, ttl: HOUR });
    // After the #, so the token stays out of server logs and referrers. Sent after the reply, so neither the time taken
    // nor a sending problem reveals that the account exists.
    await later(mail({ to: user.email, ...resetMail(`${origin()}/#reset=${token}`) }));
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
      ...(known ? [] : [['DELETE FROM two_step WHERE user_id = ?', user.id], ['DELETE FROM recovery_codes WHERE user_id = ?', user.id], ['DELETE FROM passkeys WHERE user_id = ?', user.id], ['DELETE FROM identities WHERE user_id = ?', user.id]]),
      provesEmail(user.email, user.id),
    ]);
    return enter(req, res, user.id);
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
      userId = (await findUser(db, req))?.user.id;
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
    const signedIn = async (id) => { const r = await enter(req, res, id); return back(res, r.two_step ? `two-step=${r.two_step}` : ''); };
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
      if (linked) return await signedIn(linked.user_id);
      if (!z.email().max(200).safeParse(email).success) return back(res, 'signin=no-email');

      const existing = await db.get('SELECT id FROM users WHERE email = ?', email);
      if (existing) {
        // Join the two only when both sides have proved they own the address. Otherwise someone could
        // register another person's email first and wait for them to arrive through Google.
        if (!owns || !(await emailProven(email))) return back(res, 'signin=link-first');
        await db.batch([link(existing.id)]);
        return await signedIn(existing.id);
      }
      if (!signUpsOpen()) return back(res, 'signin=paused');
      let given = who.given_name || who.name;
      if (!given && typeof appleUser === 'string') { try { given = JSON.parse(appleUser).name?.firstName; } catch { /* The name is optional. */ } }
      const fresh = await db.get("INSERT INTO users (email, name, pass) VALUES (?, ?, '') ON CONFLICT DO NOTHING RETURNING id", email, String(given || 'Friend').trim().slice(0, 40) || 'Friend');
      if (!fresh) return back(res, 'signin=failed');
      await db.batch([link(fresh.id), ...(owns ? [provesEmail(email, fresh.id)] : [])]);
      return await signedIn(fresh.id);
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
    // No second step here: a passkey already needs both the device and a fingerprint, face or PIN.
    await startSession(db, req, res, key.user_id);
    return shown(key.user_id);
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

  // ---- Confirming the email address
  account.post('/verify/send', authLimit, route(async (req) => {
    if (!canMail()) throw fail(503, 'Emails are not set up on this server.');
    if (await sendVerification(req.user) === 'limited') throw fail(429, 'Several links were sent already. Check your spam folder, or try again in an hour.');
  }));
  // Needs a signed-in browser. Otherwise someone could sign up with another person's address, wait for them to click
  // the link, and keep an account that looks proven.
  account.post('/verify', authLimit, route(async (req) => {
    const { token } = z.object({ token: Token }).parse(req.body);
    const row = await db.get("DELETE FROM tokens WHERE hash = ? AND kind = 'verify' AND user_id = ? AND expires > ? RETURNING data", digest(token), req.user.id, Date.now());
    if (!row || JSON.parse(row.data).email !== req.user.email) throw fail(410, 'This link has expired, was already used, or is for another account. Send a new one from Settings.');
    await db.batch([provesEmail(req.user.email, req.user.id)]);
    return shown(req.user.id);
  }));

  // ---- Password, devices and two-step login
  /** Asks for the password again before a sensitive change. Accounts made with Google or Apple have none. */
  const confirmPassword = async (user, password) => {
    if (!user.pass) return;
    await slowDown(`confirm:${user.id}`);
    if (!(await checkPassword(password, user.pass))) throw fail(403, 'That password is not right.');
    await clearTries(db, `confirm:${user.id}`);
  };
  const Confirm = z.object({ password: z.string().max(200).default('') });
  account.post('/password', authLimit, route(async (req, res) => {
    const b = z.object({ current: z.string().max(200), password: Password }).parse(req.body);
    if (!req.user.pass) throw fail(409, 'This account has no password yet. Sign out and use Forgot password to add one.');
    await confirmPassword(req.user, b.current);
    await db.batch([
      ['UPDATE users SET pass = ? WHERE id = ?', await hashPassword(b.password), req.user.id],
      ['DELETE FROM sessions WHERE user_id = ?', req.user.id],
      ['DELETE FROM tokens WHERE user_id = ?', req.user.id],
    ]);
    await startSession(db, req, res, req.user.id);
  }));

  const devices = async (req) => (await db.all(`SELECT s.token, d.name, d.created, d.seen FROM sessions s LEFT JOIN devices d ON d.token = s.token
    WHERE s.user_id = ? AND s.expires > ? ORDER BY d.seen DESC`, req.user.id, Date.now()))
    .map(({ token, name, ...d }) => ({ id: digest(token), name: name ?? 'Unknown device', ...d, current: token === req.session }));
  account.get('/devices', route(devices));
  account.delete('/devices/:id', route(async (req) => {
    const rows = await db.all('SELECT token FROM sessions WHERE user_id = ?', req.user.id);
    const found = rows.find((r) => digest(r.token) === req.params.id);
    if (found) await db.run('DELETE FROM sessions WHERE token = ?', found.token);
    return devices(req);
  }));
  account.delete('/devices', route(async (req, res) => {
    await db.batch([['DELETE FROM sessions WHERE user_id = ?', req.user.id], ['DELETE FROM tokens WHERE user_id = ?', req.user.id]]);
    await endSession(db, req, res);
  }));

  const saveRecoveryCodes = async (id, first = []) => {
    const codes = newRecoveryCodes();
    await db.batch([...first, ['DELETE FROM recovery_codes WHERE user_id = ?', id],
      ...codes.map((c) => ['INSERT INTO recovery_codes (hash, user_id) VALUES (?, ?)', digest(`${id}:${plainCode(c)}`), id])]);
    return { codes };
  };
  const Code = z.object({ code: z.string().trim().min(1, 'Enter the code.').max(40) });
  account.post('/two-step/setup', authLimit, route(async (req) => {
    if (!twoStepReady()) throw fail(503, 'Two-step login is not set up on this server.');
    if (req.user.two_step) throw fail(409, 'Two-step login is already on.');
    await confirmPassword(req.user, Confirm.parse(req.body ?? {}).password);
    const key = randomBytes(20);
    await db.run('INSERT INTO two_step (user_id, secret) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, last_step = 0 WHERE enabled = 0', req.user.id, seal(key, req.user.id));
    const text = base32(key);
    return { key: text, link: `otpauth://totp/${encodeURIComponent(`Sovereign:${req.user.email}`)}?secret=${text}&issuer=Sovereign` };
  }));
  account.post('/two-step/on', authLimit, route(async (req) => {
    const { code } = Code.parse(req.body);
    if (req.user.two_step) throw fail(409, 'Two-step login is already on.');
    if (!/^\d{6}$/.test(plainCode(code))) throw fail(400, 'Enter the 6 digits from your authenticator app.');
    await checkCode(req.user.id, code);
    return saveRecoveryCodes(req.user.id, [['UPDATE two_step SET enabled = 1 WHERE user_id = ?', req.user.id]]);
  }));
  account.post('/two-step/codes', authLimit, route(async (req) => {
    if (!req.user.two_step) throw fail(409, 'Two-step login is off.');
    await checkCode(req.user.id, Code.parse(req.body).code);
    return saveRecoveryCodes(req.user.id);
  }));
  account.post('/two-step/off', authLimit, route(async (req) => {
    if (!req.user.two_step) throw fail(409, 'Two-step login is off.');
    await checkCode(req.user.id, Code.parse(req.body).code);
    await db.batch([['DELETE FROM two_step WHERE user_id = ?', req.user.id], ['DELETE FROM recovery_codes WHERE user_id = ?', req.user.id]]);
  }));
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
  return { open, account, authLimit, confirmPassword, shown };
}
