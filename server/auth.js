import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
const COOKIE = 'sovereign_session';
const KNOWN = 'sovereign_known';
// Only a hash of the token is stored, so a leaked database cannot be used to sign in.
export const digest = (t) => createHash('sha256').update(t).digest('hex');

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(pw, salt, 64)).toString('hex')}`;
}

export async function checkPassword(pw, stored) {
  // Do the same work for unknown accounts so timing does not reveal which emails exist.
  const [salt, key] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const actual = await derive(pw, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(actual, Buffer.from(key, 'hex')) && Boolean(stored);
}

export const overHttps = () => process.env.COOKIE_SECURE === '1' || Boolean(process.env.VERCEL);
const cookieOptions = (path = '/') => ({ httpOnly: true, sameSite: 'strict', secure: overHttps(), path });
const readCookie = (req, name) => req.headers.cookie?.match(new RegExp(`(?:^|; )${name}=([a-f0-9]{64})`))?.[1];
const setCookie = (res, token) => res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MONTH });

/** A readable name for a browser, such as "Chrome on Windows". Nothing else about the device is kept. */
export function deviceName(agent = '') {
  if (/^Sovereign app/.test(agent)) return 'Sovereign app on Android';
  const pick = (list) => list.find(([, test]) => test.test(agent))?.[0];
  const browser = pick([['Edge', /Edg/], ['Opera', /OPR\//], ['Samsung Internet', /SamsungBrowser/], ['Firefox', /Firefox|FxiOS/], ['Chrome', /Chrome|CriOS/], ['Safari', /Safari/]]);
  const system = pick([['Android', /Android/], ['iPhone', /iPhone/], ['iPad', /iPad/], ['Windows', /Windows/], ['Mac', /Mac OS X/], ['ChromeOS', /CrOS/], ['Linux', /Linux/]]);
  return browser && system ? `${browser} on ${system}` : browser ?? system ?? 'Unknown device';
}

export async function startSession(db, req, res, userId) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  const known = await knownBrowser(db, req, userId) ? null : randomBytes(32).toString('hex');
  await db.batch([
    ['DELETE FROM sessions WHERE expires < ?', now],
    ['DELETE FROM limits WHERE until < ?', now],
    ['DELETE FROM delays WHERE seen < ?', now - DAY],
    ['INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)', digest(token), userId, now + MONTH],
    ['INSERT INTO devices (token, user_id, name, created, seen) VALUES (?, ?, ?, ?, ?)', digest(token), userId, deviceName(req.headers['user-agent']), now, now],
    ...(known ? [["INSERT INTO tokens (hash, kind, user_id, data, expires) VALUES (?, 'known', ?, '{}', ?)", digest(known), userId, now + YEAR]] : []),
  ]);
  if (known) res.cookie(KNOWN, known, { ...cookieOptions('/api/auth'), maxAge: YEAR });
  setCookie(res, token);
}

/** Whether this browser has signed in to the account before. It gets its own count of wrong passwords, so a stranger's guesses never slow the owner down. */
export async function knownBrowser(db, req, userId) {
  const token = readCookie(req, KNOWN);
  if (!token || !userId) return null;
  const row = await db.get("SELECT hash FROM tokens WHERE hash = ? AND kind = 'known' AND user_id = ? AND expires > ?", digest(token), userId, Date.now());
  return row?.hash ?? null;
}

export async function endSession(db, req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await db.run('DELETE FROM sessions WHERE token = ?', digest(token));
  res.clearCookie(COOKIE, cookieOptions());
}

/** Selects an account with what the browser needs to know about it. Add a WHERE on `u`. */
const USER_COLUMNS = `u.*,
    EXISTS (SELECT 1 FROM identities i WHERE i.provider = 'email' AND i.subject = LOWER(u.email) AND i.user_id = u.id) AS verified,
    EXISTS (SELECT 1 FROM two_step t WHERE t.user_id = u.id AND t.enabled = 1) AS two_step`;
export const USER = `SELECT ${USER_COLUMNS} FROM users u`;

export async function findUser(db, req) {
  const token = readCookie(req, COOKIE);
  if (!token) return undefined;
  const row = await db.get(`SELECT ${USER_COLUMNS}, s.expires AS session_expires, d.seen AS session_seen FROM sessions s
    JOIN users u ON u.id = s.user_id LEFT JOIN devices d ON d.token = s.token WHERE s.token = ? AND s.expires > ?`, digest(token), Date.now());
  if (!row) return undefined;
  const { session_expires: expires, session_seen: seen, ...user } = row;
  return { user, session: { token: digest(token), expires, seen } };
}

export function requireUser(db) {
  return async (req, res, next) => {
    const found = await findUser(db, req);
    if (!found) return res.status(401).json({ error: 'Please sign in.' });
    const { user, session } = found;
    const now = Date.now();
    const writes = [];
    // Each day of use restarts the 30 days, so people who keep coming back stay signed in.
    if (session.expires < now + MONTH - DAY) {
      writes.push(['UPDATE sessions SET expires = ? WHERE token = ?', now + MONTH, session.token]);
      setCookie(res, readCookie(req, COOKIE));
    }
    // Sessions from before devices were listed get their name here. The WHERE stops a session that has just been ended from coming back.
    if (!session.seen || session.seen < now - HOUR) {
      writes.push([`INSERT INTO devices (token, user_id, name, created, seen) SELECT token, user_id, ?, ?, ? FROM sessions WHERE token = ?
        ON CONFLICT (token) DO UPDATE SET seen = excluded.seen, name = excluded.name`, deviceName(req.headers['user-agent']), now, now, session.token]);
    }
    if (writes.length) await db.batch(writes);
    req.user = user;
    req.session = session.token;
    next();
  };
}

/** Counts one use. False once more than `max` happened in the window. Counts live in the database because hosted copies of the server share no memory. */
export async function allow(db, name, key, max, windowMs) {
  const now = Date.now();
  const { n } = await db.get(`INSERT INTO limits (key, n, until) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET
    n = CASE WHEN until < ? THEN 1 ELSE n + 1 END,
    until = CASE WHEN until < ? THEN excluded.until ELSE until END
    RETURNING n`, digest(`${name}:${key}`), now + windowMs, now, now);
  return n <= max;
}
/** Allows `max` requests per window for each key. */
export const limiter = (db, name, max, windowMs, keyOf) => async (req, res, next) => {
  if (await allow(db, name, keyOf(req), max, windowMs)) return next();
  return res.status(429).json({ error: 'Too many attempts. Wait a few minutes and try again.' });
};

/**
 * Slows down guessing at one account, however many addresses the guesses come from. The first tries are free, then the
 * wait doubles from 5 seconds up to 15 minutes. It is never a permanent lock, and a day without tries clears it.
 * The try is counted before the password is checked, so a burst sent all at once gets no extra guesses.
 * Returns 0 to go ahead, or how many milliseconds to wait.
 */
export async function startTry(db, name) {
  const key = digest(`try:${name}`); const now = Date.now(); const quiet = now - DAY;
  const row = await db.get(`INSERT INTO delays (key, fails, next, seen) VALUES (?, 1, 0, ?) ON CONFLICT (key) DO UPDATE SET
      fails = CASE WHEN seen < ? THEN 1 ELSE fails + 1 END,
      next = CASE WHEN seen < ? OR fails < 4 THEN 0 ELSE ? + MIN(900000, 5000 * (1 << MIN(fails - 4, 10))) END,
      seen = excluded.seen
    WHERE next <= ? RETURNING fails`, key, now, quiet, quiet, now, now);
  if (row) return 0;
  return Math.max(1000, ((await db.get('SELECT next FROM delays WHERE key = ?', key))?.next ?? now) - now);
}
export const clearTries = (db, name) => db.run('DELETE FROM delays WHERE key = ?', digest(`try:${name}`));
