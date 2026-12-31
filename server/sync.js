import { z } from 'zod';
import { readRecord } from '../shared/records.js';

const MAX_CHANGES = 100;
const PAGE = 400;
const MAX_STEPS = 100000;

export const syncOn = () => !/^(off|0|false|no)$/i.test((process.env.SYNC ?? '').trim());

/**
 * One round of sync. A phone sends its changes and the number of the last change it has seen, and gets back everything
 * newer. All of it happens in one transaction, and sending the same round again changes nothing.
 *
 * Who wins: the latest edit. Phones send their own clock too, so edit times can be moved to the server's clock.
 * Entries with an ID (workouts and food, but not records) are only added or deleted, and a deletion always wins.
 */
export function syncer(db, { DateStr, Profile, Workout, Food, Meal, Source, goalsFor }) {
  const Uid = z.string().regex(/^[0-9a-f]{32}$/);
  const at = z.number().int().min(0);
  const count = (min, max) => z.number().int().min(min).max(max);
  const Kcal = z.number().min(0).max(20000);
  const Goals = z.object({ steps_goal: count(0, 100000), workout_goal: count(0, 20), water_goal: count(0, 100), calorie_goal: count(0, 20000) });
  const Change = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('profile'), key: z.literal(''), at, value: Profile.omit({ today: true, weight_kg: true }) }),
    z.object({ kind: z.literal('goals'), key: DateStr, at, value: Goals }),
    z.object({ kind: z.literal('water'), key: DateStr, at, value: count(0, 40) }),
    z.object({ kind: z.literal('typed'), key: DateStr, at, value: count(-MAX_STEPS, MAX_STEPS) }),
    z.object({ kind: z.literal('count'), key: DateStr, at, value: count(0, MAX_STEPS) }),
    z.object({ kind: z.literal('weight'), key: DateStr, at, value: Profile.shape.weight_kg }),
    z.object({ kind: z.literal('workout'), key: Uid, at, value: Workout.extend({ date: DateStr, kcal: Kcal }).nullable() }),
    z.object({ kind: z.literal('food'), key: Uid, at, value: Food.extend({ date: DateStr, meal: Meal, source: Source }).nullable() }),
    z.object({ kind: z.literal('record'), key: z.string().max(40), at, value: z.unknown() })
      .refine((c) => c.value === null || readRecord(c.key, c.value) !== null, 'This website cannot store that entry yet.')
      .transform((c) => (c.value === null ? c : { ...c, value: readRecord(c.key, c.value) })),
  ]);
  const Round = z.object({
    device: Uid, since: z.number().int().min(0), now: z.number().int().min(0), seen: z.number().int().min(0),
    changes: z.array(z.object({ kind: z.string().max(20), key: z.string().max(40) }).loose()).max(MAX_CHANGES),
  });

  /** The statements that store one change. */
  function apply(u, device, c, t) {
    const id = u.id; const { kind, key, value: v } = c;
    const next = '(SELECT COALESCE(MAX(seq), 0) + 1 FROM sync_log WHERE user_id = ?)';
    const newer = 'EXISTS (SELECT 1 FROM sync_log WHERE user_id = ? AND kind = ? AND key = ? AND at > ?)';
    const lost = [id, kind, key, t];
    // Runs last, with the same test as the change itself, so the two always agree.
    const claim = [`INSERT INTO sync_log (user_id, kind, key, seq, at) VALUES (?, ?, ?, ${next}, ?)
      ON CONFLICT DO UPDATE SET seq = excluded.seq, at = excluded.at, gone = 0 WHERE excluded.at >= at`, id, kind, key, id, t];
    const day = (date, g = goalsFor(u, date)) => [
      ['INSERT INTO days (user_id, date, steps_goal, workout_goal, water_goal, calorie_goal) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', id, date, g.steps_goal, g.workout_goal, g.water_goal, g.calorie_goal],
      [`INSERT INTO sync_log (user_id, kind, key, seq, at) VALUES (?, 'goals', ?, ${next}, 1) ON CONFLICT DO NOTHING`, id, date, id],
    ];
    const setDay = (set, ...args) => [`UPDATE days SET ${set} WHERE user_id = ? AND date = ? AND NOT ${newer}`, ...args, id, key, ...lost];
    const counted = '(SELECT COALESCE(MAX(steps), 0) FROM day_counted WHERE user_id = ? AND date = ?)';
    const highest = '(SELECT COALESCE(MAX(steps), 0) FROM step_counts WHERE user_id = ? AND date = ?)';
    const total = (sql) => `steps = MIN(${MAX_STEPS}, MAX(0, ${sql}))`;

    if (kind === 'profile') {
      return [[`UPDATE users SET name=?, sex=?, age=?, height_cm=?, aim=?, steps_goal=?, workout_goal=?, water_goal=?, calorie_goal=?, training_days=?, favorites=?, onboarded=1
        WHERE id = ? AND NOT ${newer}`, v.name, v.sex, v.age, v.height_cm, v.aim, v.steps_goal, v.workout_goal, v.water_goal, v.calorie_goal,
      JSON.stringify([...new Set(v.training_days)].sort()), JSON.stringify(v.favorites), id, ...lost], claim];
    }
    // Time 0 marks goals a phone copied onto a new day. They only fill a gap.
    if (kind === 'goals') return c.at === 0 ? day(key, v) : [...day(key, v), setDay('steps_goal=?, workout_goal=?, water_goal=?, calorie_goal=?', v.steps_goal, v.workout_goal, v.water_goal, v.calorie_goal), claim];
    if (kind === 'water') return [...day(key), setDay('water = ?', v), claim];
    if (kind === 'typed') return [...day(key), setDay(total(`${counted} + ?`), id, key, v), claim];
    if (kind === 'count') {
      return [...day(key),
        ['INSERT INTO step_counts (user_id, date, device, steps) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET steps = excluded.steps', id, key, device, v],
        [`UPDATE days SET ${total(`steps - ${counted} + ${highest}`)} WHERE user_id = ? AND date = ?`, id, key, id, key, id, key],
        [`INSERT INTO sync_log (user_id, kind, key, seq, at) SELECT ?, 'count', ?, ${next}, ? WHERE ${counted} <> ${highest}
          ON CONFLICT DO UPDATE SET seq = excluded.seq, at = excluded.at`, id, key, id, t, id, key, id, key],
        [`INSERT INTO day_counted (user_id, date, steps) VALUES (?, ?, ${highest}) ON CONFLICT DO UPDATE SET steps = excluded.steps`, id, key, id, key],
      ];
    }
    if (kind === 'weight') return [[`INSERT INTO weights (user_id, date, kg) SELECT ?, ?, ? WHERE NOT ${newer} ON CONFLICT DO UPDATE SET kg = excluded.kg`, id, key, v, ...lost], claim];

    if (kind === 'record') {
      const part = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      if (v === null) {
        return [[`DELETE FROM records WHERE user_id = ? AND kind = ? AND key = ? AND NOT ${newer}`, id, ...part, ...lost],
          [`INSERT INTO sync_log (user_id, kind, key, seq, at, gone) VALUES (?, ?, ?, ${next}, ?, 1)
            ON CONFLICT DO UPDATE SET seq = excluded.seq, at = excluded.at, gone = 1 WHERE excluded.at >= at`, id, kind, key, id, t]];
      }
      return [[`INSERT INTO records (user_id, kind, key, value) SELECT ?, ?, ?, ? WHERE NOT ${newer} ON CONFLICT DO UPDATE SET value = excluded.value`, id, ...part, JSON.stringify(v), ...lost], claim];
    }

    const table = `${kind}s`;
    if (v === null) {
      return [[`DELETE FROM ${table} WHERE user_id = ? AND id = (SELECT row_id FROM sync_log WHERE user_id = ? AND kind = ? AND key = ?)`, id, id, kind, key],
        [`INSERT INTO sync_log (user_id, kind, key, seq, at, gone) VALUES (?, ?, ?, ${next}, ?, 1)
          ON CONFLICT DO UPDATE SET gone = 1, row_id = NULL, seq = excluded.seq, at = excluded.at WHERE gone = 0`, id, kind, key, id, t]];
    }
    const columns = kind === 'workout' ? ['date', 'type', 'minutes', 'detail', 'kcal'] : ['date', 'meal', 'name', 'portion', 'kcal', 'protein', 'carbs', 'fat', 'source'];
    return [...day(v.date),
      [`INSERT INTO ${table} (user_id, ${columns.join(', ')}) SELECT ?, ${columns.map(() => '?').join(', ')}
        WHERE NOT EXISTS (SELECT 1 FROM sync_log WHERE user_id = ? AND kind = ? AND key = ?)`, id, ...columns.map((k) => v[k]), id, kind, key],
      // When the row above was added, it is this person's newest. When it was not, this ID is known and nothing happens here either.
      [`INSERT INTO sync_log (user_id, kind, key, row_id, seq, at) VALUES (?, ?, ?, (SELECT MAX(id) FROM ${table} WHERE user_id = ?), ${next}, ?) ON CONFLICT DO NOTHING`, id, kind, key, id, id, t],
    ];
  }

  const SELECT = `SELECT l.kind, l.key, l.seq, l.gone, d.steps, d.water, d.steps_goal, d.workout_goal, d.water_goal, d.calorie_goal, COALESCE(c.steps, 0) AS counted, k.kg,
      w.date AS w_date, w.type, w.minutes, w.detail, w.kcal AS w_kcal, f.date AS f_date, f.meal, f.name, f.portion, f.kcal, f.protein, f.carbs, f.fat, f.source, x.value AS record
    FROM sync_log l
    LEFT JOIN days d ON l.kind IN ('goals', 'water', 'typed', 'count') AND d.user_id = l.user_id AND d.date = l.key
    LEFT JOIN day_counted c ON l.kind IN ('typed', 'count') AND c.user_id = l.user_id AND c.date = l.key
    LEFT JOIN weights k ON l.kind = 'weight' AND k.user_id = l.user_id AND k.date = l.key
    LEFT JOIN workouts w ON l.kind = 'workout' AND w.id = l.row_id AND w.user_id = l.user_id
    LEFT JOIN foods f ON l.kind = 'food' AND f.id = l.row_id AND f.user_id = l.user_id
    LEFT JOIN records x ON l.kind = 'record' AND x.user_id = l.user_id AND x.kind = substr(l.key, 1, instr(l.key, ':') - 1) AND x.key = substr(l.key, instr(l.key, ':') + 1)
    WHERE l.user_id = ? AND (l.seq > ? OR l.kind || ':' || l.key IN (SELECT value FROM json_each(?))) ORDER BY l.seq LIMIT ${PAGE}`;

  function valueOf(r, u) {
    if (r.gone) return null;
    switch (r.kind) {
      case 'profile': {
        const { name, sex, age, height_cm, aim, steps_goal, workout_goal, water_goal, calorie_goal } = u;
        return { name, sex, age, height_cm, aim, steps_goal, workout_goal, water_goal, calorie_goal, training_days: JSON.parse(u.training_days), favorites: JSON.parse(u.favorites) };
      }
      case 'goals': return { steps_goal: r.steps_goal, workout_goal: r.workout_goal, water_goal: r.water_goal, calorie_goal: r.calorie_goal };
      case 'water': return r.water;
      case 'typed': return r.steps - r.counted;
      case 'count': return r.counted;
      case 'weight': return r.kg;
      case 'record': return r.record === null ? null : JSON.parse(r.record);
      case 'workout': return r.type && { date: r.w_date, type: r.type, minutes: r.minutes, detail: r.detail, kcal: r.w_kcal };
      default: return r.name === null ? null : { date: r.f_date, meal: r.meal, name: r.name, portion: r.portion, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, source: r.source };
    }
  }

  return async (u, body) => {
    const b = Round.parse(body);
    const now = Date.now();
    // A phone's clock can be wrong or can be corrected between an edit and its sync. No edit is later than now, or
    // earlier than the last round that phone finished.
    const serverTime = (t) => Math.max(2, Math.min(now, Math.max(b.seen, t + now - b.now)));
    const good = []; const refused = [];
    for (const raw of b.changes) {
      const c = Change.safeParse(raw);
      if (c.success) good.push(c.data); else refused.push({ kind: raw.kind, key: raw.key, reason: c.error.issues[0].message });
    }
    const writes = good.flatMap((c) => apply(u, b.device, c, serverTime(c.at)));
    if (writes.length) {
      writes.unshift(['INSERT INTO sync_busy VALUES (?) ON CONFLICT DO NOTHING', u.id]);
      if (good.some((c) => c.kind === 'weight')) writes.push(['UPDATE users SET weight_kg = (SELECT kg FROM weights WHERE user_id = users.id ORDER BY date DESC LIMIT 1) WHERE id = ?', u.id]);
      writes.push(['DELETE FROM sync_busy WHERE user_id = ?', u.id]);
    }
    // Rows for what was just sent come back too, so the phone learns when its own edit lost.
    const [[me], rows] = (await db.batch([...writes, ['SELECT * FROM users WHERE id = ?', u.id],
      [SELECT, u.id, b.since, JSON.stringify(good.map((c) => `${c.kind}:${c.key}`))]])).slice(-2);
    return {
      now, refused, more: rows.length === PAGE, cursor: rows.reduce((n, r) => Math.max(n, r.seq), b.since),
      changes: rows.map((r) => ({ kind: r.kind, key: r.key, value: valueOf(r, me) })),
    };
  };
}
