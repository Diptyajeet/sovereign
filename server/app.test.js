import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { limiter } from './auth.js';
import { FoodAIError } from './food-ai.js';

let server; let base; let db;
const iso = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const today = iso();
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const profile = { name: 'Test', sex: 'male', age: 30, height_cm: 180, weight_kg: 80, aim: 'maintain', steps_goal: 5000, workout_goal: 1, water_goal: 2, calorie_goal: 2000, training_days: ALL_DAYS, favorites: ['squat'], today };

before(async () => {
  db = await openDb(':memory:');
  const app = createApp(db, {
    mail: async () => {},
    analyze: async ({ note }) => { if (note === 'nokey') throw new FoodAIError('not_configured', 'no key', 503); return { is_food: true, items: [] }; },
  });
  server = app.listen(0); await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); });

function agent() {
  let cookie = '';
  return async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    const set = r.headers.getSetCookie().find((c) => c.startsWith('sovereign_session=')); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json() };
  };
}
async function signedUp(email) {
  const call = agent();
  assert.equal((await call('POST', '/auth/register', { name: 'Test', email, password: 'example-pass' })).status, 200);
  assert.equal((await call('PUT', '/profile', profile)).status, 200);
  return call;
}

test('accounts: sign-up, duplicate, wrong password, sign-out', async () => {
  const a = await signedUp('a@example.com');
  assert.equal((await a('GET', '/me')).body.onboarded, true);
  assert.equal('pass' in (await a('GET', '/me')).body, false);
  assert.equal((await agent()('POST', '/auth/register', { name: 'x', email: 'A@example.com', password: 'example-pass' })).status, 409);
  assert.equal((await agent()('POST', '/auth/login', { email: 'a@example.com', password: 'nope' })).status, 401);
  assert.equal((await agent()('POST', '/auth/login', { email: 'ghost@example.com', password: 'nope' })).status, 401);
  await a('POST', '/auth/logout');
  assert.equal((await a('GET', '/me')).status, 401);
});

test('a full day completes all four goals', async () => {
  const c = await signedUp('b@example.com');
  await c('POST', `/day/${today}/steps`, { delta: 5000 });
  await c('POST', `/day/${today}/water`, { delta: 2 });
  await c('POST', `/day/${today}/workouts`, { type: 'squat', minutes: 10 });
  const { body } = await c('POST', `/day/${today}/foods`, { meal: 'Lunch', source: 'manual', items: [{ name: 'Rice', kcal: 1900 }] });
  assert.ok(Object.values(body.progress).every((p) => p.done));
  assert.equal(body.workouts[0].kcal, 70); // 5 MET x 3.5 x 80 / 200 x 10
  assert.equal((await c('GET', `/stats?to=${today}`)).body.streak, 1);
  const over = await c('POST', `/day/${today}/foods`, { meal: 'Snack', source: 'manual', items: [{ name: 'Cake', kcal: 900 }] });
  assert.equal(over.body.progress.food.done, false);
  assert.equal(over.body.progress.food.over, true);
});

test('streak spans days, tolerates an unfinished today, and breaks on a gap', async () => {
  const c = await signedUp('c@example.com');
  for (const n of [-1, -2, -3, -5]) {
    await c('POST', `/day/${iso(n)}/steps`, { delta: 6000 });
    await c('POST', `/day/${iso(n)}/workouts`, { type: 'squat', minutes: 5 });
  }
  const { body } = await c('GET', `/stats?to=${today}`);
  assert.equal(body.streak, 3); assert.equal(body.best, 3);
});

test('changing a goal leaves past days alone; rest days need no workout', async () => {
  const c = await signedUp('d@example.com');
  await c('POST', `/day/${iso(-1)}/steps`, { delta: 5000 });
  const other = ALL_DAYS.filter((d) => d !== new Date(`${today}T00:00:00Z`).getUTCDay());
  await c('PUT', '/profile', { ...profile, steps_goal: 9000, training_days: other });
  assert.equal((await c('GET', `/day/${iso(-1)}`)).body.steps_goal, 5000);
  const t = (await c('GET', `/day/${today}`)).body;
  assert.equal(t.steps_goal, 9000); assert.equal(t.workout_goal, 0); assert.equal(t.progress.train.done, true);
});

test('users cannot touch each other\'s entries; bad input is refused', async () => {
  const a = await signedUp('e@example.com'); const b = await signedUp('f@example.com');
  const id = (await a('POST', `/day/${today}/workouts`, { type: 'squat', minutes: 5 })).body.workouts[0].id;
  assert.equal((await b('DELETE', `/workouts/${id}`)).status, 404);
  assert.equal((await a('DELETE', `/workouts/${id}`)).status, 200);
  assert.equal((await a('GET', '/day/2026-02-31')).status, 400);
  assert.equal((await a('GET', `/day/${iso(5)}`)).status, 400);
  assert.equal((await a('POST', `/day/${today}/workouts`, { type: 'fly', minutes: 5 })).status, 400);
  assert.equal((await a('POST', `/day/${today}/steps`, { delta: -500 })).body.steps, 0);
});

test('photo estimate reports a missing key clearly; account deletion works', async () => {
  const c = await signedUp('g@example.com');
  await db.run("INSERT INTO identities SELECT 'email', email, id FROM users WHERE email = 'g@example.com'");
  const photo = { mediaType: 'image/jpeg', data: 'A'.repeat(200) };
  assert.equal((await c('POST', '/food/analyze', photo)).status, 200);
  const r = await c('POST', '/food/analyze', { ...photo, note: 'nokey' });
  assert.equal(r.status, 503); assert.equal(r.body.code, 'not_configured');
  process.env.PHOTOS = 'off';
  try { const off = await c('POST', '/food/analyze', photo); assert.deepEqual([off.status, off.body.code], [503, 'paused']); } finally { delete process.env.PHOTOS; }
  assert.equal((await c('DELETE', '/account', { password: 'wrong' })).status, 403);
  assert.equal((await c('DELETE', '/account', { password: 'example-pass' })).status, 200);
  assert.equal((await c('GET', '/me')).status, 401);
});

test('deleting an account removes its records; export and weight work', async () => {
  const c = await signedUp('h@example.com');
  await c('POST', `/day/${today}/steps`, { delta: 100 });
  assert.equal((await c('POST', '/weight', { date: today, kg: 77.5 })).status, 200);
  assert.equal((await c('GET', '/me')).body.weight_kg, 77.5);
  const { body } = await c('GET', '/export');
  assert.equal(body.days[0].steps, 100); assert.equal(body.weights[0].kg, 77.5);
  assert.equal('user_id' in body.days[0], false);
  assert.equal((await c('DELETE', '/account', { password: 'example-pass' })).status, 200);
  const again = await signedUp('h@example.com');
  assert.equal((await again('GET', `/day/${today}`)).body.steps, 0);
});

test('repeated sign-in attempts are limited, and the limit expires', async () => {
  const db = await openDb(':memory:');
  let allowed = 0; let status = 200;
  const res = { status: (s) => { status = s; return { json() {} }; } };
  const hit = (limit) => limit({}, res, () => { allowed++; });
  const limit = limiter(db, 'test', 2, 60_000, () => 'someone');
  await hit(limit); await hit(limit); await hit(limit);
  assert.equal(allowed, 2); assert.equal(status, 429);
  await db.run('UPDATE limits SET until = 0');
  await hit(limit);
  assert.equal(allowed, 3);
  db.close();
});
