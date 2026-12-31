import { z } from 'zod';
import { KINDS, checkRecord, isKind } from '../shared/records.js';

const SHORT = Object.keys(KINDS).filter((k) => !KINDS[k].long);

/** Settings, saved meals and other small personal data. The rules for each kind are in shared/records.js. */
export function records(app, db, { route, fail }) {
  const known = (kind) => { if (!isKind(kind)) throw fail(404, 'Not found.'); return kind; };
  const list = (rows) => Object.fromEntries(rows.map((r) => [`${r.kind}:${r.key}`, JSON.parse(r.value)]));
  app.get('/api/records', route(async (req) => list(await db.all(`SELECT kind, key, value FROM records WHERE user_id = ? AND kind IN (${SHORT.map(() => '?')})`, req.user.id, ...SHORT))));
  app.get('/api/records/:kind', route(async (req) => list(await db.all('SELECT kind, key, value FROM records WHERE user_id = ? AND kind = ? ORDER BY key', req.user.id, known(req.params.kind)))));
  app.put('/api/records/:kind/:key', route(async (req) => {
    const { kind, key } = req.params;
    const value = checkRecord(known(kind), key, z.object({ value: z.unknown() }).parse(req.body).value);
    const row = await db.get(`INSERT INTO records (user_id, kind, key, value) SELECT ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM records WHERE user_id = ? AND kind = ? AND key <> ?) < ? ON CONFLICT DO UPDATE SET value = excluded.value RETURNING key`,
    req.user.id, kind, key, JSON.stringify(value), req.user.id, kind, key, KINDS[kind].max);
    if (!row) throw fail(400, `You can keep up to ${KINDS[kind].max} of these. Delete one first.`);
    return value;
  }));
  app.delete('/api/records/:kind/:key', route(async (req) => { await db.run('DELETE FROM records WHERE user_id = ? AND kind = ? AND key = ?', req.user.id, known(req.params.kind), req.params.key); }));
}
