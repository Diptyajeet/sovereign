// The whole of Sovereign's data and rules, running on the phone. It answers the same calls the
// web app sends to its server, so both apps count goals, streaks and history the same way.
import { z } from 'zod';
import { OWN, ALL_WORKOUTS, findWorkout, burnKcal, stepKcal } from '../shared/exercises.js';
import { progressOf } from '../shared/goals.js';
import { KINDS, RECORDS_VERSION, checkRecord, isKind, readRecord } from '../shared/records.js';
import { searchFoods } from '../shared/foods.js';
import { MAX_STEPS, clampSteps, counted, ensureDay, goalsFor, newUid, realDate, shift, total } from './state.js';
import { adopt, applyRound, join, mark, nextRound } from './sync-state.js';

export { shift };
const pad = (n) => String(n).padStart(2, '0');
export const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const AnyDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(realDate, 'That date is not available.');

const WORKOUT_IDS = ALL_WORKOUTS.map((w) => w.id);
const Kg = z.number().min(25, 'Weight must be 25 kg or more.').max(350, 'Weight must be 350 kg or less.');
const Profile = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(40),
  sex: z.enum(['male', 'female', 'unspecified']),
  age: z.number().int('Age must be a whole number.').min(13, 'Age must be 13 or over.').max(100, 'Age must be 100 or under.'),
  height_cm: z.number().min(100, 'Height must be 100 cm or more.').max(250, 'Height must be 250 cm or less.'),
  weight_kg: Kg,
  aim: z.enum(['lose', 'maintain', 'build']),
  steps_goal: z.number().int().min(1000).max(50000),
  workout_goal: z.number().int().min(1).max(6),
  water_goal: z.number().int().min(1).max(20),
  calorie_goal: z.number().int().min(1200, 'Calorie goal must be 1,200 or more.').max(6000),
  training_days: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one training day.').max(7),
  favorites: z.array(z.enum(WORKOUT_IDS)).min(1, 'Pick at least one workout.').max(20),
});
const grams = z.number().min(0).max(1000).default(0);
const Meal = z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
const Source = z.enum(['photo', 'search', 'manual']);
const FoodItem = z.object({
  name: z.string().trim().min(1, 'Name the food.').max(80),
  portion: z.string().trim().max(80).default(''),
  kcal: z.number().min(0).max(5000, 'One item can be at most 5,000 kcal.'), protein: grams, carbs: grams, fat: grams,
});
const Foods = z.object({ meal: Meal, source: Source, items: z.array(FoodItem).min(1).max(20) });
const Workout = z.object({ type: z.enum([...WORKOUT_IDS, OWN.id]), minutes: z.number().positive('Enter how many minutes it took.').max(600), detail: z.string().trim().max(80).default('') });

const Count = z.number().int().min(0);
const Id = z.number().int().positive();
const Uid = z.string().regex(/^[0-9a-f]{32}$/);
const Day = z.object({ manual: z.number().int().min(-MAX_STEPS).max(MAX_STEPS), auto: Count.max(MAX_STEPS), water: Count.max(40), steps_goal: Count, workout_goal: Count, water_goal: Count, calorie_goal: Count });
const Backup = z.object({
  app: z.literal('sovereign'), version: z.literal(1), profile: Profile,
  days: z.record(AnyDate, Day),
  workouts: z.array(Workout.extend({ id: Id, uid: Uid.optional(), date: AnyDate, kcal: z.number().min(0) })),
  foods: z.array(FoodItem.extend({ id: Id, uid: Uid.optional(), date: AnyDate, meal: Meal, source: Source })),
  weights: z.record(AnyDate, Kg),
  // Backups from before 1.6.0 have none. Ones that a newer version made and this one cannot use are left out.
  records: z.record(z.string(), z.unknown()).default({}).transform((all) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, readRecord(k, v)]).filter(([, v]) => v !== null))),
});

// What the server sends. An entry this version does not understand is skipped, never stored.
const Remote = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('profile'), key: z.literal(''), value: Profile.omit({ weight_kg: true }) }),
  z.object({ kind: z.literal('goals'), key: AnyDate, value: Day.pick({ steps_goal: true, workout_goal: true, water_goal: true, calorie_goal: true }) }),
  z.object({ kind: z.literal('water'), key: AnyDate, value: Day.shape.water }),
  z.object({ kind: z.literal('typed'), key: AnyDate, value: Day.shape.manual }),
  z.object({ kind: z.literal('count'), key: AnyDate, value: Day.shape.auto }),
  z.object({ kind: z.literal('weight'), key: AnyDate, value: Kg }),
  z.object({ kind: z.literal('workout'), key: Uid, value: Workout.extend({ date: AnyDate, kcal: z.number().min(0) }).nullable() }),
  z.object({ kind: z.literal('food'), key: Uid, value: FoodItem.extend({ date: AnyDate, meal: Meal, source: Source }).nullable() }),
  z.object({ kind: z.literal('record'), key: z.string(), value: z.unknown() }).refine((c) => c.value === null || readRecord(c.key, c.value) !== null).transform((c) => (c.value === null ? c : { ...c, value: readRecord(c.key, c.value) })),
]);
const Changes = z.array(z.unknown()).transform((list) => list.map((c) => Remote.safeParse(c)).filter((r) => r.success).map((r) => r.data));
const Num = z.number().int().min(0);
const Reply = z.object({ now: Num, cursor: Num, changes: Changes, refused: z.array(z.object({ kind: z.string(), key: z.string() })) });
const Link = z.object({ address: z.string(), email: z.string(), cookie: z.string(), account: z.number() });

const DRAFT = { name: '', sex: 'unspecified', age: null, height_cm: null, weight_kg: null, aim: 'maintain', steps_goal: 8000, workout_goal: 1, water_goal: 8, calorie_goal: 2000, training_days: [1, 2, 3, 4, 5], favorites: ['pushup', 'squat', 'plank'] };
const empty = () => ({ version: 1, onboarded: false, nextId: 1, profile: { ...DRAFT }, days: {}, workouts: [], foods: [], weights: {}, records: {}, photo: null, sync: null });
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

/**
 * @param load  () => Promise<string|null>  the saved text, or null on first run. Throws with code 'damaged' or 'busy' when it cannot be opened.
 * @param save  (text) => Promise<void>     must not resolve until the text is safely stored
 * @param now   () => Date                  replaced in tests
 * @param edited (kinds) => void            called after an edit that sync has to send
 */
export function createEngine({ load, save, now = () => new Date(), edited = () => {} }) {
  let state = null;
  const today = () => localDate(now());
  const readDate = (v) => { const d = AnyDate.parse(v); if (d > shift(today(), 1)) throw fail(400, 'That date is not available.'); return d; };

  const user = (s) => ({ ...s.profile, onboarded: s.onboarded });

  function readDay(s, date) {
    const row = s.days[date] ?? { manual: 0, auto: 0, water: 0, ...goalsFor(s, date) };
    const workouts = s.workouts.filter((w) => w.date === date);
    const foods = s.foods.filter((f) => f.date === date);
    const sum = (k) => Math.round(foods.reduce((n, f) => n + f[k], 0));
    const totals = { kcal: sum('kcal'), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };
    const steps = total(row);
    return {
      date, steps, auto: counted(row), manual: steps - counted(row), water: row.water, steps_goal: row.steps_goal, workout_goal: row.workout_goal, water_goal: row.water_goal, calorie_goal: row.calorie_goal,
      workouts, foods, totals,
      burned: workouts.reduce((n, w) => n + w.kcal, 0) + stepKcal(steps, s.profile.weight_kg ?? 70),
      progress: progressOf({ ...row, steps, workouts: workouts.length, kcal: totals.kcal }),
    };
  }

  function stats(s, to) {
    const group = (list, k) => { const m = new Map(); for (const x of list) { const g = m.get(x.date) ?? { n: 0, sum: 0 }; g.n++; g.sum += x[k]; m.set(x.date, g); } return m; };
    const work = group(s.workouts, 'minutes'); const ate = group(s.foods, 'kcal');
    const rows = Object.keys(s.days).filter((d) => d <= to).sort().map((date) => ({
      date, ...s.days[date], steps: total(s.days[date]), workouts: work.get(date)?.n ?? 0, minutes: work.get(date)?.sum ?? 0, kcal: ate.get(date)?.sum ?? 0,
    }));
    const kept = new Set();
    const byDate = new Map(rows.map((r) => {
      const p = progressOf(r);
      if (p.walk.done && p.train.done) kept.add(r.date);
      return [r.date, { ...r, done: Object.values(p).filter((x) => x.done).length }];
    }));
    // Today only counts once it is earned, but an unfinished today never breaks a streak.
    let streak = 0;
    for (let d = kept.has(to) ? to : shift(to, -1); kept.has(d); d = shift(d, -1)) streak++;
    let best = 0; let run = 0; let prev = '';
    for (const d of kept) { run = prev && shift(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }

    const series = Array.from({ length: 84 }, (_, i) => {
      const date = shift(to, i - 83); const r = byDate.get(date); const g = goalsFor(s, date);
      return {
        date, steps: r?.steps ?? 0, workouts: r?.workouts ?? 0, minutes: Math.round(r?.minutes ?? 0), water: r?.water ?? 0,
        kcal: Math.round(r?.kcal ?? 0), done: r?.done ?? 0, logged: !!r, steps_goal: r?.steps_goal ?? g.steps_goal, calorie_goal: r?.calorie_goal ?? g.calorie_goal,
      };
    });
    const all = (k) => Math.round(rows.reduce((n, r) => n + r[k], 0));
    const totals = { steps: all('steps'), workouts: all('workouts'), minutes: all('minutes') };
    const topSteps = rows.reduce((n, r) => Math.max(n, r.steps), 0);
    const perfect = rows.filter((r) => byDate.get(r.date).done === 4).length;
    const badge = (id, name, how, value, target) => ({ id, name, how, value: Math.min(value, target), target, earned: value >= target });
    return {
      streak, best, totals, series,
      weights: Object.keys(s.weights).filter((d) => d <= to).sort().slice(-60).map((date) => ({ date, kg: s.weights[date] })),
      badges: [
        badge('first', 'First rite', 'Log your first workout', totals.workouts, 1),
        badge('march', 'Long march', 'Walk 10,000 steps in one day', topSteps, 10000),
        badge('perfect', 'Full ascent', 'Complete all four goals in a day', perfect, 1),
        badge('week', 'Seven days held', 'Keep a 7-day streak', best, 7),
        badge('forge', 'Forged', 'Finish 25 workouts', totals.workouts, 25),
        badge('month', 'Unbroken', 'Keep a 30-day streak', best, 30),
        badge('realm', 'Cross the realm', 'Walk 250,000 steps in total', totals.steps, 250000),
        badge('hours', 'Ten hours', 'Train for 600 minutes in total', totals.minutes, 600),
      ],
    };
  }

  // Each write receives a private copy. It replaces the live data only after it has been stored.
  const writes = {
    'PUT /profile': (s, _p, body) => {
      const b = Profile.parse(body); const t = today(); const first = !s.onboarded;
      b.training_days = [...new Set(b.training_days)].sort();
      if (first || s.profile.weight_kg !== b.weight_kg) s.weights[t] = b.weight_kg;
      s.profile = b; s.onboarded = true;
      if (s.days[t]) Object.assign(s.days[t], goalsFor(s, t));
      return user(s);
    },
    'POST /day/:/steps': (s, [d], body) => {
      const date = readDate(d); const { delta } = z.object({ delta: z.number().int().min(-MAX_STEPS).max(MAX_STEPS) }).parse(body);
      const day = ensureDay(s, date); day.manual = clampSteps(total(day) + delta) - counted(day);
      return readDay(s, date);
    },
    'POST /day/:/water': (s, [d], body) => {
      const date = readDate(d); const { delta } = z.object({ delta: z.number().int().min(-40).max(40) }).parse(body);
      const day = ensureDay(s, date); day.water = Math.min(40, Math.max(0, day.water + delta));
      return readDay(s, date);
    },
    'POST /day/:/workouts': (s, [d], body) => {
      const date = readDate(d); const b = Workout.parse(body); ensureDay(s, date);
      s.workouts.push({ id: s.nextId++, uid: newUid(), date, ...b, kcal: burnKcal(findWorkout(b.type).met, s.profile.weight_kg ?? 70, b.minutes) });
      return readDay(s, date);
    },
    'POST /day/:/foods': (s, [d], body) => {
      const date = readDate(d); const b = Foods.parse(body); ensureDay(s, date);
      for (const f of b.items) s.foods.push({ id: s.nextId++, uid: newUid(), date, meal: b.meal, source: b.source, ...f });
      return readDay(s, date);
    },
    'DELETE /workouts/:': (s, [id]) => remove(s, 'workouts', id),
    'DELETE /foods/:': (s, [id]) => remove(s, 'foods', id),
    'POST /weight': (s, _p, body) => {
      const b = z.object({ date: AnyDate, kg: Kg }).parse(body);
      s.weights[readDate(b.date)] = b.kg;
      s.profile.weight_kg = s.weights[Object.keys(s.weights).sort().at(-1)];
      return user(s);
    },
    'PUT /records/:/:': (s, [kind, key], body) => {
      if (!isKind(kind)) throw fail(404, 'Not found.');
      const value = checkRecord(kind, key, body.value); const name = `${kind}:${key}`;
      if (!s.records[name] && Object.keys(s.records).filter((k) => k.startsWith(`${kind}:`)).length >= KINDS[kind].max) throw fail(400, `You can keep up to ${KINDS[kind].max} of these. Delete one first.`);
      s.records[name] = value;
      return value;
    },
    'DELETE /records/:/:': (s, [kind, key]) => { delete s.records[`${kind}:${key}`]; return { ok: true }; },
    // The phone's own count for each day. It replaces the previous count, so repeating a sync is harmless.
    'POST /steps/sync': (s, _p, body) => {
      const b = z.object({ days: z.record(AnyDate, Count) }).parse(body);
      for (const [date, n] of Object.entries(b.days)) if (date <= shift(today(), 1) && (n > 0 || s.days[date])) ensureDay(s, date).auto = Math.min(MAX_STEPS, n);
      return { ok: true };
    },
    'PUT /photo': (s, _p, body) => {
      const b = z.union([z.object({ sync: z.literal(true) }), z.object({ address: z.string(), email: z.string(), cookie: z.string() })]).nullable().parse(body);
      if (b?.sync && !s.sync) throw fail(400, 'Sync is off.');
      s.photo = b; return photoLink(s);
    },
    'POST /restore': (s, _p, body) => {
      const r = Backup.safeParse(body);
      if (!r.success) throw fail(400, 'That file is not a Sovereign backup, or it is damaged. Nothing was changed.');
      const { app, ...b } = r.data;
      const ids = [...b.workouts, ...b.foods].map((x) => x.id);
      if (new Set(ids).size !== ids.length) throw fail(400, 'That file is not a Sovereign backup, or it is damaged. Nothing was changed.');
      Object.assign(s, b, { onboarded: true, sync: null, nextId: ids.reduce((n, i) => Math.max(n, i), 0) + 1 });
      return user(s);
    },
    'DELETE /everything': (s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, empty()); return user(s); },

    // ---- Sync. See sync.js for the network side.
    'POST /sync/start': (s, _p, body) => {
      const b = z.object({ link: Link, cursor: Num, now: Num, changes: Changes }).parse(body);
      begin(s, b); join(s, b.changes, today(), +now());
      return syncStatus(s);
    },
    'POST /sync/apply': (s, _p, body) => {
      const b = z.object({ device: z.string(), since: Num, sent: z.record(z.string(), Num), reply: Reply }).parse(body);
      // Sync may have been stopped, or started again, while this answer was on its way.
      if (s.sync?.device === b.device) applyRound(s, b, today(), +now());
      return syncStatus(s);
    },
    'POST /sync/link': (s, _p, body) => {
      const link = Link.parse(body);
      if (!s.sync) throw fail(400, 'Sync is off.');
      if (s.sync.account !== link.account) throw fail(409, `This phone syncs with ${s.sync.email}. Sign in to that account, or stop syncing first.`);
      Object.assign(s.sync, link, { expired: false });
      return syncStatus(s);
    },
    'POST /sync/expired': (s, _p, body) => { if (s.sync && s.sync.cookie === body?.cookie) s.sync.expired = true; return syncStatus(s); },
    'DELETE /sync': (s) => { s.sync = null; if (s.photo?.sync) s.photo = null; return syncStatus(s); },
  };
  /** Photo estimates use their own sign-in, or the one sync has at this moment. */
  const photoLink = (s) => (s.photo?.sync ? (s.sync ? { sync: true, address: s.sync.address, email: s.sync.email, cookie: s.sync.cookie } : null) : s.photo);
  // Each start gets a new device ID, which also tells late answers from an earlier start apart.
  const begin = (s, b) => { s.sync = { ...b.link, device: newUid(), cursor: b.cursor, seen: b.now, last: +now(), records: RECORDS_VERSION, v: 0, dirty: {}, expired: false }; };
  const syncStatus = (s) => (s.sync ? { on: true, address: s.sync.address, email: s.sync.email, last: s.sync.last, expired: s.sync.expired, waiting: Object.keys(s.sync.dirty).length } : { on: false });
  function remove(s, list, id) {
    const i = s[list].findIndex((x) => x.id === Number(id));
    if (i < 0) throw fail(404, 'That entry is already gone.');
    const [{ date }] = s[list].splice(i, 1);
    return readDay(s, date);
  }
  const reads = {
    'GET /me': (s) => user(s),
    'GET /day/:': (s, [d]) => readDay(s, readDate(d)),
    'GET /stats/:': (s, [d]) => stats(s, readDate(d)),
    'GET /foods/search/:': (_s, [q]) => searchFoods(q.slice(0, 60)),
    'GET /records': (s) => Object.fromEntries(Object.entries(s.records).filter(([k]) => !KINDS[k.split(':')[0]]?.long)),
    'GET /records/:': (s, [kind]) => Object.fromEntries(Object.entries(s.records).filter(([k]) => k.startsWith(`${kind}:`)).sort(([a], [b]) => (a < b ? -1 : 1))),
    'GET /photo': (s) => photoLink(s),
    'GET /sync': (s) => syncStatus(s),
    'GET /sync/next': (s, _p, body) => (s.sync && !s.sync.expired ? nextRound(s, +now(), body?.tried) : null),
    'GET /sync/key': (s) => s.sync && { address: s.sync.address, cookie: s.sync.cookie },
    /** What turning on sync would do. Works on a copy. */
    'GET /sync/plan': (s, _p, body) => {
      const copy = structuredClone(s); const changes = Changes.parse(body.changes);
      begin(copy, { link: {}, cursor: 0, now: 0 });
      return join(copy, changes, today(), +now());
    },
    'GET /backup': (s) => ({ app: 'sovereign', version: 1, profile: s.profile, days: Object.fromEntries(Object.entries(s.days).map(([date, { others, ...d }]) => [date, { ...d, auto: counted({ ...d, others }) }])), workouts: s.workouts, foods: s.foods, weights: s.weights, records: s.records }),
  };

  const match = (table, method, path) => {
    const parts = path.split('/');
    for (const key of Object.keys(table)) {
      const [m, pattern] = key.split(' '); const want = pattern.split('/');
      if (m === method && want.length === parts.length && want.every((w, i) => w === ':' || w === parts[i])) return { fn: table[key], params: parts.filter((_, i) => want[i] === ':').map(decodeURIComponent) };
    }
    return null;
  };

  async function run(method, path, body) {
    // Data that cannot be opened is left alone until a restore or an erase has been stored in its place.
    let from = state;
    if (!from) {
      let saved = null; let trouble = null;
      try {
        const text = await load();
        if (text) { try { saved = JSON.parse(text); } catch { /* handled below */ } if (saved?.version !== 1) { saved = null; trouble = 'damaged'; } }
      } catch (e) { trouble = e.code === 'damaged' ? 'damaged' : 'busy'; }
      if (trouble && path !== '/everything' && path !== '/restore') {
        throw trouble === 'damaged' ? fail(500, 'Your saved data could not be read.', 'damaged')
          : fail(503, 'Your phone could not open your diary just now. Nothing was changed. Try again, or restart the phone first.', 'busy');
      }
      from = { ...empty(), ...saved };
      if (from.sync) adopt(from, +now());
      if (!trouble) state = from;
    }
    try {
      const read = match(reads, method, path);
      if (read) return structuredClone(read.fn(from, read.params, body));
      const write = match(writes, method, path);
      if (!write) throw fail(404, 'Not found.');
      const next = structuredClone(from);
      const out = write.fn(next, write.params, body);
      const kinds = from.sync && next.sync && !path.startsWith('/sync/') ? mark(from, next, +now()) : null;
      const text = JSON.stringify(next);
      if (text !== JSON.stringify(from) || path === '/everything') {
        try { await save(text); } catch { throw fail(507, 'That could not be saved. Check that your phone has free storage.'); }
        state = next;
        if (kinds?.size) edited(kinds);
      }
      return structuredClone(out);
    } catch (e) {
      if (e instanceof z.ZodError) throw fail(400, e.issues[0].message);
      throw e;
    }
  }

  // One at a time, so two quick taps can never overwrite each other.
  let queue = Promise.resolve();
  return (method, path, body) => { const r = queue.then(() => run(method, path, body)); queue = r.catch(() => {}); return r; };
}
