const setting = (name, fallback) => { const v = process.env[name]; const n = Number(v); return v?.trim() && Number.isInteger(n) && n >= 0 ? n : fallback; };
/** `PHOTOS=off` stops all photo estimates, for example when they cost too much. */
export const photosOn = () => !/^(off|0|false|no)$/i.test((process.env.PHOTOS ?? '').trim());
export const photoCaps = () => ({ user: setting('PHOTO_DAILY_PER_USER', 10), day: setting('PHOTO_DAILY_SITE', 50), month: setting('PHOTO_MONTHLY_SITE', 500) });

/**
 * Takes one photo estimate from the allowance. Returns its id, or which cap is full.
 * Counting and saving happen in a single statement, so requests sent together cannot slip past a cap.
 */
export async function takePhoto(db, userId, now = new Date()) {
  const day = now.toISOString().slice(0, 10); const month = `${day.slice(0, 7)}-01`; const caps = photoCaps();
  const row = await db.get(`INSERT INTO photo_uses (user_id, day) SELECT ?, ?
    WHERE (SELECT COUNT(*) FROM photo_uses WHERE day = ? AND user_id = ?) < ?
      AND (SELECT COUNT(*) FROM photo_uses WHERE day = ?) < ?
      AND (SELECT COUNT(*) FROM photo_uses WHERE day >= ?) < ? RETURNING id`,
  userId, day, day, userId, caps.user, day, caps.day, month, caps.month);
  if (row) return { id: row.id };
  const { mine } = await db.get('SELECT COUNT(*) AS mine FROM photo_uses WHERE day = ? AND user_id = ?', day, userId);
  return { full: caps.user > 0 && mine >= caps.user ? 'user' : 'site' };
}
/** Gives an estimate back when the AI service never charged for it. */
export const returnPhoto = (db, id) => db.run('DELETE FROM photo_uses WHERE id = ?', id);
