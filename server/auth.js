import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const MONTH = 30 * 24 * 3600 * 1000;
const COOKIE = 'sovereign_session';
// Only a hash of the token is stored, so a leaked database cannot be used to sign in.
const digest = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(pw, salt, 64)).toString('hex')}`;
}

export async function checkPassword(pw, stored) {
  // Do the same work for unknown accounts so timing does not reveal which emails exist.
  const [salt, key] = (stored ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const actual = await derive(pw, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(key, 'hex')) && Boolean(stored);
}

const cookieOptions = () => ({ httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1', path: '/' });

export function startSession(db, res, userId) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), userId, Date.now() + MONTH);
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MONTH });
}

const readToken = (req) => req.headers.cookie?.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`))?.[1];

export function endSession(db, req, res) {
  const token = readToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token));
  res.clearCookie(COOKIE, cookieOptions());
}

export function requireUser(db) {
  const find = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?');
  return (req, res, next) => {
    const token = readToken(req);
    const user = token && find.get(digest(token), Date.now());
    if (!user) return res.status(401).json({ error: 'Please sign in.' });
    req.user = user;
    next();
  };
}

/** Small in-memory limiter: `max` hits per window for each key. */
export function limiter(max, windowMs, keyOf) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const key = keyOf(req);
    const h = hits.get(key);
    if (!h || h.until < now) hits.set(key, { n: 1, until: now + windowMs });
    else if (++h.n > max) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
    next();
  };
}
