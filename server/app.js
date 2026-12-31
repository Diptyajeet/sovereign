import express from 'express';
import { z } from 'zod';
import { endSession, limiter, overHttps, requireUser } from './auth.js';
import { signIn } from './signin.js';
import { HEADERS, HSTS } from './headers.js';
import { photosOn, returnPhoto, takePhoto } from './photo-limits.js';
import { analyzeMeal, FoodAIError } from './food-ai.js';
import { syncOn, syncer } from './sync.js';
import { records } from './records.js';
import { searchFoods } from '../shared/foods.js';
import { OWN, ALL_WORKOUTS, findWorkout, burnKcal, stepKcal } from '../shared/exercises.js';
import { progressOf } from '../shared/goals.js';

const isoDate = (d) => d.toISOString().slice(0, 10);
const shift = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return isoDate(d); };
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

// Dates are the user's local calendar day. One day of slack covers time zones ahead of the server.
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && isoDate(d) === s && s >= '2000-01-01' && s <= shift(isoDate(new Date()), 1);
}, 'That date is not available.');

const WORKOUT_IDS = ALL_WORKOUTS.map((w) => w.id);
const Profile = z.object({
  name: z.string().trim().min(1).max(40),
  sex: z.enum(['male', 'female', 'unspecified']),
  age: z.number().int().min(13, 'Age must be 13 or over.').max(100),
  height_cm: z.number().min(100, 'Height must be 100 cm or more.').max(250),
  weight_kg: z.number().min(25, 'Weight must be 25 kg or more.').max(350),
  aim: z.enum(['lose', 'maintain', 'build']),
  steps_goal: z.number().int().min(1000).max(50000),
  workout_goal: z.number().int().min(1).max(6),
  water_goal: z.number().int().min(1).max(20),
  calorie_goal: z.number().int().min(1200, 'Calorie goal must be 1,200 or more.').max(6000),
  training_days: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one training day.').max(7),
  favorites: z.array(z.enum(WORKOUT_IDS)).min(1, 'Pick at least one workout.').max(20),
  today: DateStr,
});
const grams = z.number().min(0).max(1000).default(0);
const Meal = z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
const Source = z.enum(['photo', 'search', 'manual']);
const Food = z.object({
  name: z.string().trim().min(1, 'Name the food.').max(80),
  portion: z.string().trim().max(80).default(''),
  kcal: z.number().min(0).max(5000), protein: grams, carbs: grams, fat: grams,
});
const Foods = z.object({ meal: Meal, source: Source, items: z.array(Food).min(1).max(20) });
const Workout = z.object({
  type: z.enum([...WORKOUT_IDS, OWN.id]),
  minutes: z.number().positive('Enter how many minutes it took.').max(600),
  detail: z.string().trim().max(80).default(''),
});
const Photo = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.string().min(100).max(7_000_000).regex(/^[A-Za-z0-9+/]+=*$/),
  note: z.string().trim().max(200).default(''),
});

const SAVE_WEIGHT = 'INSERT INTO weights VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET kg = excluded.kg';

export function createApp(db, { analyze = analyzeMeal, ...services } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.VERCEL) app.set('trust proxy', true); // Vercel overwrites X-Forwarded-For, so callers cannot fake it.
  app.use((_req, res, next) => {
    res.set(HEADERS);
    if (overHttps()) res.set(...HSTS);
    next();
  });
  app.use('/api/food/analyze', express.json({ limit: '8mb' }));
  app.use('/api/sync', express.json({ limit: '500kb' }));
  app.use(express.json({ limit: '100kb' }));

  const auth = requireUser(db);
  const photoLimit = limiter(db, 'photo', 40, 60 * 60_000, (r) => r.user.id);

  const publicUser = ({ pass, created_at, ...u }) => ({
    ...u, has_password: !!pass, verified: !!u.verified, two_step: !!u.two_step, onboarded: !!u.onboarded, training_days: JSON.parse(u.training_days), favorites: JSON.parse(u.favorites),
  });
  const goalsFor = (u, date) => ({
    steps_goal: u.steps_goal, water_goal: u.water_goal, calorie_goal: u.calorie_goal,
    workout_goal: JSON.parse(u.training_days).includes(weekday(date)) ? u.workout_goal : 0,
  });
  const newDay = (u, date) => {
    const g = goalsFor(u, date);
    return [`INSERT INTO days (user_id, date, steps_goal, workout_goal, water_goal, calorie_goal)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`, u.id, date, g.steps_goal, g.workout_goal, g.water_goal, g.calorie_goal];
  };

  /** Runs any `writes`, then reads the day back in the same transaction. */
  async function readDay(u, date, writes = []) {
    const results = await db.batch([
      ...writes,
      ['SELECT * FROM days WHERE user_id = ? AND date = ?', u.id, date],
      ['SELECT id, type, minutes, detail, kcal FROM workouts WHERE user_id = ? AND date = ? ORDER BY id', u.id, date],
      ['SELECT id, meal, name, portion, kcal, protein, carbs, fat, source FROM foods WHERE user_id = ? AND date = ? ORDER BY id', u.id, date],
    ]);
    const [[saved], workouts, foods] = results.slice(writes.length);
    const row = saved ?? { steps: 0, water: 0, ...goalsFor(u, date) };
    const sum = (k) => Math.round(foods.reduce((n, f) => n + f[k], 0));
    const totals = { kcal: sum('kcal'), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };
    const { steps, water, steps_goal, workout_goal, water_goal, calorie_goal } = row;
    return {
      date, steps, water, steps_goal, workout_goal, water_goal, calorie_goal, workouts, foods, totals,
      burned: workouts.reduce((n, w) => n + w.kcal, 0) + stepKcal(steps, u.weight_kg ?? 70),
      progress: progressOf({ ...row, workouts: workouts.length, kcal: totals.kcal }),
    };
  }

  const parse = (schema, value) => schema.parse(value);
  const route = (fn) => async (req, res) => { const out = await fn(req, res); if (!res.headersSent) res.json(out ?? { ok: true }); };
  const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });

  // ---- Account
  const { open, account, authLimit, confirmPassword, shown } = signIn(db, { route, fail, publicUser, ...services });
  app.use('/api/auth', open);

  app.use('/api', auth, account);
  app.get('/api/me', route((req) => publicUser(req.user)));
  app.put('/api/profile', route(async (req) => {
    const b = parse(Profile, req.body);
    const id = req.user.id;
    const days = JSON.stringify([...new Set(b.training_days)].sort());
    const u = await db.get(`UPDATE users SET name=?, sex=?, age=?, height_cm=?, weight_kg=?, aim=?, steps_goal=?, workout_goal=?,
      water_goal=?, calorie_goal=?, training_days=?, favorites=?, onboarded=1 WHERE id=? RETURNING *`,
    b.name, b.sex, b.age, b.height_cm, b.weight_kg, b.aim, b.steps_goal, b.workout_goal, b.water_goal, b.calorie_goal, days, JSON.stringify(b.favorites), id);
    const g = goalsFor(u, b.today);
    const writes = [['UPDATE days SET steps_goal=?, workout_goal=?, water_goal=?, calorie_goal=? WHERE user_id=? AND date=?',
      g.steps_goal, g.workout_goal, g.water_goal, g.calorie_goal, id, b.today]];
    if (!req.user.onboarded || req.user.weight_kg !== b.weight_kg) writes.push([SAVE_WEIGHT, id, b.today, b.weight_kg]);
    await db.batch(writes);
    return shown(id);
  }));
  app.delete('/api/account', authLimit, route(async (req, res) => {
    // Accounts made with Google or Apple have no password, so they confirm with their email address.
    const b = parse(z.object({ password: z.string().max(200).default(''), email: z.string().max(200).default('') }), req.body);
    await confirmPassword(req.user, b.password);
    if (!req.user.pass && b.email.trim().toLowerCase() !== req.user.email.toLowerCase()) throw fail(403, 'That email address does not match this account.');
    await endSession(db, req, res);
    // Named one by one, because a hosted database may not apply ON DELETE CASCADE.
    await db.batch([
      ['UPDATE photo_uses SET user_id = NULL WHERE user_id = ?', req.user.id], // the count stays, without the person
      ...['sessions', 'devices', 'tokens', 'two_step', 'recovery_codes', 'passkeys', 'identities', 'days', 'workouts', 'foods', 'weights', 'records', 'sync_log', 'step_counts', 'day_counted'].map((t) => [`DELETE FROM ${t} WHERE user_id = ?`, req.user.id]),
      ['DELETE FROM users WHERE id = ?', req.user.id],
    ]);
  }));

  // ---- Daily log
  app.get('/api/day/:date', route((req) => readDay(req.user, parse(DateStr, req.params.date))));
  const counter = (column, max) => route((req) => {
    const date = parse(DateStr, req.params.date);
    const { delta } = parse(z.object({ delta: z.number().int().min(-max).max(max) }), req.body);
    return readDay(req.user, date, [
      newDay(req.user, date),
      [`UPDATE days SET ${column} = MIN(${max}, MAX(0, ${column} + ?)) WHERE user_id = ? AND date = ?`, delta, req.user.id, date],
    ]);
  });
  app.post('/api/day/:date/steps', counter('steps', 100000));
  app.post('/api/day/:date/water', counter('water', 40));
  app.post('/api/day/:date/workouts', route((req) => {
    const date = parse(DateStr, req.params.date);
    const b = parse(Workout, req.body);
    return readDay(req.user, date, [
      newDay(req.user, date),
      ['INSERT INTO workouts (user_id, date, type, minutes, detail, kcal) VALUES (?, ?, ?, ?, ?, ?)',
        req.user.id, date, b.type, b.minutes, b.detail, burnKcal(findWorkout(b.type).met, req.user.weight_kg ?? 70, b.minutes)],
    ]);
  }));
  app.post('/api/day/:date/foods', route((req) => {
    const date = parse(DateStr, req.params.date);
    const b = parse(Foods, req.body);
    const add = 'INSERT INTO foods (user_id, date, meal, name, portion, kcal, protein, carbs, fat, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
    return readDay(req.user, date, [
      newDay(req.user, date),
      ...b.items.map((f) => [add, req.user.id, date, b.meal, f.name, f.portion, f.kcal, f.protein, f.carbs, f.fat, b.source]),
    ]);
  }));
  for (const table of ['workouts', 'foods']) {
    app.delete(`/api/${table}/:id`, route(async (req) => {
      const row = await db.get(`DELETE FROM ${table} WHERE id = ? AND user_id = ? RETURNING date`, Number(req.params.id) || 0, req.user.id);
      if (!row) throw fail(404, 'That entry is already gone.');
      return readDay(req.user, row.date);
    }));
  }

  // ---- Food
  app.get('/api/foods/search', route((req) => searchFoods(String(req.query.q ?? '').slice(0, 60))));
  app.post('/api/food/analyze', photoLimit, route(async (req) => {
    const photo = parse(Photo, req.body);
    if (!req.user.verified) throw new FoodAIError('verify_email', 'Confirm your email in Settings to use photo estimates. You can still add food by name.', 403);
    if (!photosOn()) throw new FoodAIError('paused', 'Photo estimates are paused on this website. You can still search for food or add it by hand.', 503);
    const { id, full } = await takePhoto(db, req.user.id);
    if (full) {
      throw new FoodAIError('photo_limit', full === 'user' ? 'You have used all your photo estimates for today. You can still search for food or add it by hand.'
        : 'Photo estimates have reached the limit for the whole site. You can still search for food or add it by hand.', 429);
    }
    try { return await analyze(photo); } catch (e) {
      if (['not_configured', 'no_credit', 'busy', 'offline'].includes(e.code)) await returnPhoto(db, id);
      throw e;
    }
  }));

  records(app, db, { route, fail });

  // ---- Sync with the phone app
  const sync = syncer(db, { DateStr, Profile, Workout, Food, Meal, Source, goalsFor });
  app.post('/api/sync', limiter(db, 'sync', 600, 10 * 60_000, (r) => r.user.id), route((req) => {
    if (!syncOn()) throw fail(503, 'Sync is paused on this website. Your phone keeps everything and will catch up later.');
    return sync(req.user, req.body);
  }));

  // ---- Progress
  app.post('/api/weight', route(async (req) => {
    const b = parse(z.object({ date: DateStr, kg: z.number().min(25, 'Weight must be 25 kg or more.').max(350) }), req.body);
    await db.batch([
      [SAVE_WEIGHT, req.user.id, b.date, b.kg],
      ['UPDATE users SET weight_kg = (SELECT kg FROM weights WHERE user_id = users.id ORDER BY date DESC LIMIT 1) WHERE id = ?', req.user.id],
    ]);
  }));
  app.get('/api/stats', route(async (req) => {
    const to = parse(DateStr, req.query.to);
    const u = req.user;
    const [rows, weights] = await db.batch([[`SELECT d.*,
        (SELECT COUNT(*) FROM workouts w WHERE w.user_id = d.user_id AND w.date = d.date) AS workouts,
        (SELECT COALESCE(SUM(minutes), 0) FROM workouts w WHERE w.user_id = d.user_id AND w.date = d.date) AS minutes,
        (SELECT COALESCE(SUM(kcal), 0) FROM foods f WHERE f.user_id = d.user_id AND f.date = d.date) AS kcal
      FROM days d WHERE d.user_id = ? AND d.date <= ? ORDER BY d.date`, u.id, to],
    ['SELECT date, kg FROM weights WHERE user_id = ? AND date <= ? ORDER BY date DESC LIMIT 60', u.id, to]]);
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
      const date = shift(to, i - 83);
      const r = byDate.get(date);
      const g = goalsFor(u, date);
      return {
        date, steps: r?.steps ?? 0, workouts: r?.workouts ?? 0, minutes: Math.round(r?.minutes ?? 0), water: r?.water ?? 0,
        kcal: Math.round(r?.kcal ?? 0), done: r?.done ?? 0, logged: !!r,
        steps_goal: r?.steps_goal ?? g.steps_goal, calorie_goal: r?.calorie_goal ?? g.calorie_goal,
      };
    });
    const total = (k) => Math.round(rows.reduce((n, r) => n + r[k], 0));
    const totals = { steps: total('steps'), workouts: total('workouts'), minutes: total('minutes') };
    const topSteps = Math.max(0, ...rows.map((r) => r.steps));
    const perfect = rows.filter((r) => byDate.get(r.date).done === 4).length;
    const badge = (id, name, how, value, target) => ({ id, name, how, value: Math.min(value, target), target, earned: value >= target });
    return {
      streak, best, totals, series,
      weights: weights.reverse(),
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
  }));
  app.get('/api/export', route(async (req, res) => {
    const [days, workouts, foods, weights, devices, photos, counted_steps, saved] = (await db.batch([
      ...['days', 'workouts', 'foods', 'weights'].map((t) => [`SELECT * FROM ${t} WHERE user_id = ? ORDER BY date`, req.user.id]),
      ['SELECT name, created, seen FROM devices WHERE user_id = ? ORDER BY created', req.user.id],
      ['SELECT day, COUNT(*) AS estimates FROM photo_uses WHERE user_id = ? GROUP BY day ORDER BY day', req.user.id],
      ['SELECT date, device, steps FROM step_counts WHERE user_id = ? ORDER BY date, device', req.user.id],
      ['SELECT kind, key, value FROM records WHERE user_id = ? ORDER BY kind, key', req.user.id],
    ])).map((rows) => rows.map(({ user_id, ...r }) => r));
    res.set('Content-Disposition', 'attachment; filename="sovereign-export.json"');
    const { id, ...profile } = publicUser(req.user);
    return { profile, days, workouts, foods, weights, devices, photos, counted_steps, records: saved.map((x) => ({ ...x, value: JSON.parse(x.value) })) };
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', (err, _req, res, _next) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message });
    if (err instanceof FoodAIError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That photo is too large.' });
    if (err.expose && err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
  });
  return app;
}
