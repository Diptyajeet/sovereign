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

const cookieOptions = () => ({ httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1' || Boolean(process.env.VERCEL), path: '/' });

export async function startSession(db, res, userId) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await db.batch([
    ['DELETE FROM sessions WHERE expires < ?', now],
    ['DELETE FROM limits WHERE until < ?', now],
    ['INSERT INTO sessions VALUES (?, ?, ?)', digest(token), userId, now + MONTH],
  ]);
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MONTH });
}

const readToken = (req) => req.headers.cookie?.match(new RegExp(`(?:^|; )${COOKIE}=([a-f0-9]{64})`))?.[1];

export async function endSession(db, req, res) {
  const token = readToken(req);
  if (token) await db.run('DELETE FROM sessions WHERE token = ?', digest(token));
  res.clearCookie(COOKIE, cookieOptions());
}

export function requireUser(db) {
  const find = 'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?';
  return async (req, res, next) => {
    const token = readToken(req);
    const user = token && await db.get(find, digest(token), Date.now());
    if (!user) return res.status(401).json({ error: 'Please sign in.' });
    req.user = user;
    next();
  };
}

/** Allows `max` hits per window for each key. Counts live in the database because hosted copies of the server share no memory. */
export function limiter(db, name, max, windowMs, keyOf) {
  return async (req, res, next) => {
    const now = Date.now();
    const { n } = await db.get(`INSERT INTO limits VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET
      n = CASE WHEN until < ? THEN 1 ELSE n + 1 END,
      until = CASE WHEN until < ? THEN excluded.until ELSE until END
      RETURNING n`, digest(`${name}:${keyOf(req)}`), now + windowMs, now, now);
    if (n > max) return res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
    next();
  };
}
