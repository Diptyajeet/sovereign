// Runs the phone app's real diary and sync code against the real server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { createEngine, shift } from '../android-app/src/engine.js';
import { download, syncOnce } from '../android-app/src/sync-loop.js';

let server; let base; let db; let people = 0;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TODAY = iso(new Date());
const profile = { name: 'Test', sex: 'male', age: 30, height_cm: 180, weight_kg: 80, aim: 'maintain', steps_goal: 5000, workout_goal: 1, water_goal: 2, calorie_goal: 2000, training_days: [0, 1, 2, 3, 4, 5, 6], favorites: ['squat'] };
const rice = (name = 'Rice', kcal = 200) => ({ meal: 'Lunch', source: 'manual', items: [{ name, kcal }] });

before(async () => {
  db = await openDb(':memory:');
  server = createApp(db, { mail: async () => {} }).listen(0); await new Promise((r) => { server.once('listening', r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); db.close(); });

async function send(method, path, body, cookie = '') {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return { data, cookie: r.headers.getSetCookie().find((c) => c.startsWith('sovereign_session='))?.split(';')[0] };
}
/** An account and a browser signed in to it. */
async function account(setUp = true) {
  await db.run('DELETE FROM limits'); // these tests sign up far more often than one address may
  const email = `sync${++people}@example.com`; const password = 'example-pass';
  const { cookie } = await send('POST', '/auth/register', { name: 'Test', email, password });
  const web = async (method, path, body) => (await send(method, path, body, cookie)).data;
  if (setUp) await web('PUT', '/profile', { ...profile, today: TODAY });
  return { web, signIn: async () => { const r = await send('POST', '/auth/login', { email, password }); return { address: 'x', email, cookie: r.cookie, account: r.data.id }; } };
}
/** A phone with its own storage and clock. `net.drop` loses the request, `net.lose` loses the answer. */
function phone({ clock = () => new Date() } = {}) {
  const disk = { text: null }; const net = {}; const it = { disk, net, clock };
  it.restart = () => { it.api = createEngine({ load: async () => disk.text, save: async (t) => { if (net.kill) throw new Error('killed'); disk.text = t; }, now: () => it.clock() }); };
  it.restart();
  const call = async (_address, path, body, cookie) => {
    if (net.drop) throw new Error('offline');
    const r = await send('POST', path, body, cookie);
    if (net.lose) throw new Error('offline');
    return r;
  };
  it.sync = () => syncOnce(it.api, call);
  it.plan = async (link) => { const got = await download(call, link); return { ...got, link, plan: await it.api('GET', '/sync/plan', { changes: got.changes }) }; };
  it.join = async (acc) => { const p = await it.plan(await acc.signIn()); await it.api('POST', '/sync/start', p); await it.sync(); return p.plan; };
  it.day = (d = TODAY) => it.api('GET', `/day/${d}`);
  return it;
}
async function pair() {
  const acc = await account(); const a = phone(); const b = phone();
  await a.join(acc); await b.join(acc);
  return { acc, a, b };
}
const names = (d) => d.foods.map((f) => f.name).sort();
// Longer than a slow request: a phone corrects its clock by asking the server, and can be off by the time that takes.
const pause = () => new Promise((r) => { setTimeout(r, 150); });
const settle = async (...phones) => { for (let i = 0; i < 2; i++) for (const p of phones) await p.sync(); };

test('nothing is sent before sync is turned on, and looking at the account changes neither side', async () => {
  const acc = await account(); const p = phone();
  await p.api('PUT', '/profile', profile); await p.api('POST', `/day/${TODAY}/foods`, rice());
  assert.equal(await p.api('GET', '/sync/next'), null); assert.equal(await p.sync(), 0);
  const before = p.disk.text; const online = await acc.web('GET', '/export');
  const { plan } = await p.plan(await acc.signIn());
  assert.equal(plan.phone.foods, 1); assert.equal(plan.account.foods, 0); assert.equal(plan.after.foods, 1);
  assert.equal(p.disk.text, before);
  assert.deepEqual((await acc.web('GET', '/export')).foods, online.foods);
});

test('an empty account receives the whole phone diary, with its goals and history', async () => {
  const acc = await account(false); const p = phone(); const old = shift(TODAY, -40);
  await p.api('PUT', '/profile', { ...profile, name: 'Phone', steps_goal: 7000 });
  await p.api('POST', `/day/${old}/steps`, { delta: 1200 }); await p.api('POST', `/day/${old}/water`, { delta: 3 });
  await p.api('POST', '/steps/sync', { days: { [TODAY]: 4000 } }); await p.api('POST', `/day/${TODAY}/workouts`, { type: 'squat', minutes: 10 });
  await p.api('POST', `/day/${TODAY}/foods`, rice());
  assert.equal((await p.join(acc)).goals, 'phone');
  const me = await acc.web('GET', '/me'); assert.equal(me.onboarded, true); assert.equal(me.name, 'Phone'); assert.equal(me.steps_goal, 7000); assert.equal(me.weight_kg, 80);
  const was = await acc.web('GET', `/day/${old}`); assert.equal(was.steps, 1200); assert.equal(was.water, 3);
  const now = await acc.web('GET', `/day/${TODAY}`); assert.equal(now.steps, 4000); assert.equal(now.workouts[0].kcal, 70); assert.deepEqual(names(now), ['Rice']);
  assert.equal((await p.api('GET', '/sync')).waiting, 0);
});

test('offline edits on two phones and the website all arrive everywhere, once', async () => {
  const { acc, a, b } = await pair();
  a.net.drop = b.net.drop = true;
  await a.api('POST', `/day/${TODAY}/foods`, rice('From A')); await b.api('POST', `/day/${TODAY}/foods`, rice('From B'));
  await acc.web('POST', `/day/${TODAY}/foods`, rice('From web')); await b.api('POST', `/day/${TODAY}/workouts`, { type: 'squat', minutes: 10 });
  await assert.rejects(a.sync()); await assert.rejects(b.sync());
  a.net.drop = b.net.drop = false;
  await settle(a, b);
  const all = ['From A', 'From B', 'From web'];
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) { assert.deepEqual(names(d), all); assert.equal(d.workouts.length, 1); }
});

test('the latest edit wins, whichever phone syncs first and even when a phone clock is wrong', async () => {
  const { acc, a, b } = await pair();
  const early = Date.now() - 5 * 3600_000; a.clock = () => new Date(early + 5 * 3600_000 - 3 * 3600_000 + (Date.now() - early - 5 * 3600_000)); // three hours slow
  await b.api('POST', `/day/${TODAY}/water`, { delta: 1 }); await pause();
  await a.api('POST', `/day/${TODAY}/water`, { delta: 5 }); // later, though its clock says earlier
  await a.sync(); await settle(b, a);
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) assert.equal(d.water, 5);
  await a.api('POST', `/day/${TODAY}/water`, { delta: 1 }); await pause();
  await acc.web('POST', `/day/${TODAY}/water`, { delta: 3 }); await settle(a, b);
  assert.equal((await a.day()).water, 8); assert.equal((await b.day()).water, 8);
});

test('a phone with a fast clock cannot win every later conflict', async () => {
  const { a, b } = await pair();
  a.clock = () => new Date(Date.now() + 5 * 3600_000 > new Date(`${shift(TODAY, 1)}T00:00:00`) ? Date.now() + 60_000 : Date.now() + 5 * 3600_000);
  await a.api('POST', `/day/${TODAY}/water`, { delta: 9 }); await a.sync(); await pause();
  await b.sync(); await b.api('POST', `/day/${TODAY}/water`, { delta: -5 }); await settle(b, a);
  assert.equal((await a.day()).water, 4);
});

test('a deleted entry stays deleted on every device', async () => {
  const { acc, a, b } = await pair();
  await a.api('POST', `/day/${TODAY}/foods`, rice()); await a.api('POST', `/day/${TODAY}/workouts`, { type: 'squat', minutes: 10 }); await settle(a, b);
  await b.api('DELETE', `/foods/${(await b.day()).foods[0].id}`);
  await acc.web('DELETE', `/workouts/${(await acc.web('GET', `/day/${TODAY}`)).workouts[0].id}`);
  await settle(b, a);
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) { assert.equal(d.foods.length, 0); assert.equal(d.workouts.length, 0); }
  // A new phone, and a phone that stops and joins again with the old entries, do not bring it back.
  const c = phone(); await c.join(acc); assert.equal((await c.day()).foods.length, 0);
});

test('an entry deleted online is also removed when a phone that still has it joins again', async () => {
  const { acc, a } = await pair();
  await a.api('POST', `/day/${TODAY}/foods`, rice()); await a.sync(); await a.api('DELETE', '/sync');
  assert.equal((await a.day()).foods.length, 1);
  await acc.web('DELETE', `/foods/${(await acc.web('GET', `/day/${TODAY}`)).foods[0].id}`);
  assert.equal((await a.join(acc)).removed, 1);
  assert.equal((await a.day()).foods.length, 0); assert.equal((await acc.web('GET', `/day/${TODAY}`)).foods.length, 0);
});

test('a lost answer, a repeated request and an app closed halfway create no duplicates', async () => {
  const { acc, a, b } = await pair();
  await a.api('POST', `/day/${TODAY}/foods`, rice()); await a.api('POST', `/day/${TODAY}/steps`, { delta: 700 });
  a.net.lose = true; await assert.rejects(a.sync()); await assert.rejects(a.sync()); a.net.lose = false;
  a.net.kill = true; await assert.rejects(a.sync()); a.net.kill = false; a.restart();
  assert.ok((await a.api('GET', '/sync')).waiting > 0);
  await settle(a, b);
  const online = await acc.web('GET', `/day/${TODAY}`);
  assert.equal(online.foods.length, 1); assert.equal(online.steps, 700); assert.equal((await b.day()).foods.length, 1); assert.equal((await a.day()).steps, 700);
  // The very same request twice.
  await a.api('POST', `/day/${TODAY}/foods`, rice('Again')); const round = await a.api('GET', '/sync/next');
  for (let i = 0; i < 3; i++) await send('POST', '/sync', round.body, round.cookie);
  await a.sync(); assert.deepEqual(names(await acc.web('GET', `/day/${TODAY}`)), ['Again', 'Rice']);
});

test('an entry made and deleted while its upload is on the way ends up deleted', async () => {
  const { acc, a } = await pair();
  await a.api('POST', `/day/${TODAY}/foods`, rice()); a.net.lose = true; await assert.rejects(a.sync()); a.net.lose = false;
  await a.api('DELETE', `/foods/${(await a.day()).foods[0].id}`); await a.sync();
  assert.equal((await a.day()).foods.length, 0); assert.equal((await acc.web('GET', `/day/${TODAY}`)).foods.length, 0);
});

test('a large diary goes over in rounds, and an interrupted first upload carries on', async () => {
  const acc = await account(); const a = phone(); await a.api('PUT', '/profile', profile);
  for (let d = 0; d < 60; d++) await a.api('POST', `/day/${shift(TODAY, -d)}/foods`, { ...rice(), items: Array.from({ length: 10 }, (_, i) => ({ name: `Food ${d}-${i}`, kcal: 10 })) });
  const link = await acc.signIn(); const p = await a.plan(link); await a.api('POST', '/sync/start', p);
  let left = 3; const real = globalThis.fetch;
  globalThis.fetch = (...x) => { if (!left--) throw new Error('offline'); return real(...x); };
  try { await assert.rejects(a.sync()); } finally { globalThis.fetch = real; }
  const waiting = (await a.api('GET', '/sync')).waiting; assert.ok(waiting > 0 && waiting < p.plan.upload);
  a.restart(); await a.sync();
  assert.equal((await acc.web('GET', '/export')).foods.length, 600);
  const b = phone(); await b.join(acc); assert.equal((await b.api('GET', '/backup')).foods.length, 600);
});

test('two phones on the same walk: the higher count is used, never the sum, and typed steps are added once', async () => {
  const { acc, a, b } = await pair();
  await a.api('POST', '/steps/sync', { days: { [TODAY]: 5000 } }); await b.api('POST', '/steps/sync', { days: { [TODAY]: 5200 } });
  await settle(a, b);
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) assert.equal(d.steps, 5200);
  await acc.web('POST', `/day/${TODAY}/steps`, { delta: 300 }); await settle(a, b);
  assert.equal((await a.day()).manual, 300); assert.equal((await a.day()).steps, 5500);
  await a.api('POST', '/steps/sync', { days: { [TODAY]: 6000 } }); await settle(a, b);
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) assert.equal(d.steps, 6300);
  const { counted_steps } = await acc.web('GET', '/export'); assert.deepEqual(counted_steps.map((c) => c.steps).sort(), [5200, 6000]);
});

test('joining two diaries keeps shared entries once, takes the larger number of a day, and is the same when repeated', async () => {
  const acc = await account(); const p = phone();
  await acc.web('POST', `/day/${TODAY}/steps`, { delta: 3000 }); await acc.web('POST', `/day/${TODAY}/water`, { delta: 4 }); await acc.web('POST', `/day/${TODAY}/foods`, rice('Both')); await acc.web('POST', `/day/${TODAY}/foods`, rice('Web'));
  await p.api('PUT', '/profile', { ...profile, steps_goal: 9999 });
  await p.api('POST', '/steps/sync', { days: { [TODAY]: 3500 } }); await p.api('POST', `/day/${TODAY}/water`, { delta: 2 });
  for (const n of ['Both', 'Phone', 'Phone']) await p.api('POST', `/day/${TODAY}/foods`, rice(n));
  const plan = await p.join(acc);
  assert.equal(plan.same, 1); assert.equal(plan.bothDays, 1); assert.equal(plan.goals, 'account'); assert.equal(plan.after.foods, 4);
  for (const again of [false, true]) {
    if (again) { await p.api('DELETE', '/sync'); await p.join(acc); }
    for (const d of [await p.day(), await acc.web('GET', `/day/${TODAY}`)]) {
      assert.equal(d.steps, 3500); assert.equal(d.water, 4); assert.deepEqual(names(d), ['Both', 'Phone', 'Phone', 'Web']); assert.equal(d.steps_goal, 5000);
    }
  }
});

test('midnight: late entries stay on their own day, and a new day never undoes goals', async () => {
  const { acc, a, b } = await pair(); const yesterday = shift(TODAY, -1);
  a.clock = () => new Date(`${yesterday}T23:59:30`);
  await a.api('POST', '/steps/sync', { days: { [yesterday]: 900 } }); await a.api('POST', `/day/${yesterday}/foods`, rice('Late'));
  await b.api('PUT', '/profile', { ...profile, water_goal: 6 }); await b.sync();
  a.clock = () => new Date(`${TODAY}T00:00:30`);
  await a.api('POST', '/steps/sync', { days: { [yesterday]: 950, [TODAY]: 10 } }); // the phone still has the old goals here
  await settle(a, b);
  assert.equal((await acc.web('GET', `/day/${yesterday}`)).steps, 950); assert.equal((await acc.web('GET', `/day/${TODAY}`)).steps, 10);
  assert.deepEqual(names(await b.day(yesterday)), ['Late']); assert.equal((await b.day(TODAY)).foods.length, 0);
  for (const d of [await a.day(), await b.day(), await acc.web('GET', `/day/${TODAY}`)]) assert.equal(d.water_goal, 6);
});

test('phones in different time zones keep each entry on the date it was logged', async () => {
  const { acc, a, b } = await pair(); const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    process.env.TZ = 'Pacific/Kiritimati'; const east = iso(new Date()); await a.api('POST', `/day/${east}/foods`, rice('East')); await a.sync();
    process.env.TZ = 'Pacific/Pago_Pago'; const west = iso(new Date()); await b.api('POST', `/day/${west}/foods`, rice('West')); await b.sync();
    assert.notEqual(east, west);
    process.env.TZ = 'Pacific/Kiritimati'; await a.sync();
    process.env.TZ = 'Pacific/Pago_Pago'; await b.sync();
    for (const p of [a, b]) { const all = (await p.api('GET', '/backup')).foods; assert.equal(all.find((f) => f.name === 'East').date, east); assert.equal(all.find((f) => f.name === 'West').date, west); }
    assert.equal((await acc.web('GET', '/export')).foods.length, 2);
  } finally { process.env.TZ = zone; } // removing it would leave Windows in the last zone
});

test('goals, body details and weight follow the latest edit', async () => {
  const { acc, a, b } = await pair();
  await a.api('PUT', '/profile', { ...profile, name: 'New', calorie_goal: 2500, weight_kg: 78 }); await settle(a, b);
  const me = await acc.web('GET', '/me'); assert.equal(me.name, 'New'); assert.equal(me.weight_kg, 78);
  const other = await b.api('GET', '/me'); assert.equal(other.calorie_goal, 2500); assert.equal(other.weight_kg, 78); assert.equal((await b.day()).calorie_goal, 2500);
  await acc.web('POST', '/weight', { date: TODAY, kg: 77 }); await a.sync(); assert.equal((await a.api('GET', '/me')).weight_kg, 77);
});

test('stopping keeps both diaries, restoring a backup stops sync, and a signed-out phone loses nothing', async () => {
  const { acc, a, b } = await pair();
  await a.api('POST', `/day/${TODAY}/foods`, rice()); await a.sync(); const backup = await a.api('GET', '/backup');
  await a.api('DELETE', '/sync'); await a.api('POST', `/day/${TODAY}/foods`, rice('Only here')); await a.sync();
  assert.equal((await a.day()).foods.length, 2); assert.equal((await acc.web('GET', `/day/${TODAY}`)).foods.length, 1);
  await b.sync(); await b.api('POST', '/restore', JSON.parse(JSON.stringify(backup))); assert.equal((await b.api('GET', '/sync')).on, false);
  await b.join(acc); assert.equal((await b.day()).foods.length, 1);

  const { devices } = await acc.web('GET', '/export'); assert.ok(devices.length);
  await db.run('DELETE FROM sessions'); await b.api('POST', `/day/${TODAY}/foods`, rice('Waiting'));
  await assert.rejects(b.sync(), (e) => e.status === 401);
  assert.equal((await b.api('GET', '/sync')).expired, true); assert.equal((await b.day()).foods.length, 2);
  const link = await acc.signIn(); await assert.rejects(b.api('POST', '/sync/link', { ...link, account: 99999 }), /syncs with/);
  await b.api('POST', '/sync/link', link); await b.sync(); assert.equal((await b.api('GET', '/sync')).waiting, 0);
});

test('entries added by an older app version while sync was on are still sent', async () => {
  const { acc, a } = await pair(); await a.api('POST', `/day/${TODAY}/foods`, rice()); await a.sync();
  const s = JSON.parse(a.disk.text); s.foods.push({ ...s.foods[0], id: s.nextId++, uid: undefined, name: 'Older app' }); a.disk.text = JSON.stringify(s); a.restart();
  await a.sync(); await a.sync(); a.restart(); await a.sync();
  assert.deepEqual(names(await acc.web('GET', `/day/${TODAY}`)), ['Older app', 'Rice']); assert.equal((await a.day()).foods.length, 2);
});

test('wrong entries are refused one by one, and nobody can reach another account', async () => {
  const one = await account(); const two = await account(); const link = await one.signIn(); const other = await two.signIn();
  const food = { date: TODAY, meal: 'Lunch', source: 'manual', name: 'Mine', portion: '', kcal: 1, protein: 0, carbs: 0, fat: 0 };
  const uid = 'ab'.repeat(16); const round = (changes, cookie, since = 0) => send('POST', '/sync', { device: '1'.repeat(32), since, now: Date.now(), seen: 0, changes }, cookie).then((r) => r.data);
  const r = await round([{ kind: 'food', key: uid, at: Date.now(), value: food }, { kind: 'water', key: TODAY, at: 1, value: 900 }, { kind: 'food', key: 'x', at: 1, value: food }, { kind: 'typed', key: '2999-01-01', at: 1, value: 1 }, { kind: 'nonsense', key: '', at: 1 }], link.cookie);
  assert.equal(r.refused.length, 4); assert.equal((await one.web('GET', `/day/${TODAY}`)).foods.length, 1);
  await round([{ kind: 'food', key: uid, at: Date.now(), value: null }], other.cookie);
  assert.equal((await one.web('GET', `/day/${TODAY}`)).foods.length, 1);
  assert.ok(!(await round([], other.cookie)).changes.some((c) => c.value?.name === 'Mine'));
  await assert.rejects(round([]), (e) => e.status === 401);
});

test('sync can be switched off on the server without touching anything else', async () => {
  const { acc, a } = await pair(); process.env.SYNC = 'off';
  try {
    await a.api('POST', `/day/${TODAY}/foods`, rice()); await assert.rejects(a.sync(), (e) => e.status === 503);
    assert.equal((await acc.web('GET', '/me')).onboarded, true); assert.equal((await a.day()).foods.length, 1);
  } finally { delete process.env.SYNC; }
  await a.sync(); assert.equal((await acc.web('GET', `/day/${TODAY}`)).foods.length, 1);
});

test('deleting the account removes everything sync stored', async () => {
  const acc = await account(); const a = phone(); await a.join(acc); const { account: id } = await acc.signIn();
  await a.api('POST', '/steps/sync', { days: { [TODAY]: 50 } }); await a.sync();
  assert.ok((await db.all('SELECT * FROM step_counts WHERE user_id = ?', id)).length);
  await acc.web('DELETE', '/account', { password: 'example-pass' });
  for (const t of ['sync_log', 'step_counts', 'day_counted', 'sync_busy']) assert.equal((await db.all(`SELECT * FROM ${t} WHERE user_id = ?`, id)).length, 0, t);
  await assert.rejects(a.sync()); assert.equal((await a.day()).steps, 50);
});

test('saved meals and settings: limits, export, deletion and privacy between accounts', async () => {
  const one = await account(); const two = await account(); const key = '0'.repeat(31);
  const meal = { name: 'Usual lunch', items: [{ name: 'Rice', portion: '1 cup', kcal: 205, protein: 4, carbs: 45, fat: 0 }] };
  assert.deepEqual(await one.web('PUT', `/records/meal/${key}1`, { value: { ...meal, extra: 'x' } }), meal);
  await one.web('PUT', '/records/activity/me', { value: { level: 'active' } });
  assert.deepEqual(Object.keys(await one.web('GET', '/records')).sort(), ['activity:me', `meal:${key}1`]);
  assert.deepEqual(await two.web('GET', '/records'), {});
  for (const [path, value] of [['meal/short', meal], ['activity/me', { level: 'lazy' }], [`meal/${key}2`, { name: '', items: [] }]]) await assert.rejects(one.web('PUT', `/records/${path}`, { value }), { status: 400 });
  await assert.rejects(one.web('PUT', '/records/__proto__/me', { value: {} }), { status: 404 });
  assert.equal((await one.web('GET', '/export')).records.length, 2);
  for (let i = 0; i < 99; i++) await one.web('PUT', `/records/meal/${String(i).padStart(32, 'a')}`, { value: meal });
  await assert.rejects(one.web('PUT', `/records/meal/${key}3`, { value: meal }), { status: 400 });
  await one.web('PUT', `/records/meal/${key}1`, { value: { ...meal, name: 'Changed' } });
  await one.web('DELETE', `/records/meal/${key}1`); await one.web('PUT', `/records/meal/${key}3`, { value: meal });
  const id = (await one.web('GET', '/me')).id;
  await one.web('DELETE', '/account', { password: 'example-pass' });
  for (const t of ['records', 'sync_log', 'sync_busy']) assert.equal((await db.get(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, id)).n, 0, t);
  // An older version deletes the person without knowing this table.
  const old = (await two.web('GET', '/me')).id; await two.web('PUT', '/records/activity/me', { value: { level: 'very' } });
  await db.run('DELETE FROM users WHERE id = ?', old);
  for (const t of ['records', 'sync_log', 'sync_busy']) assert.equal((await db.get(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, old)).n, 0, t);
});

test('saved meals and settings sync both ways, the latest edit wins, and deletions travel', async () => {
  const { acc, a, b } = await pair(); const key = 'c'.repeat(32); const value = { name: 'Dal and rice', items: [{ name: 'Dal', portion: '', kcal: 200, protein: 12, carbs: 30, fat: 4 }] };
  await a.api('PUT', `/records/meal/${key}`, { value }); await acc.web('PUT', '/records/activity/me', { value: { level: 'active' } });
  await settle(a, b);
  for (const all of [await a.api('GET', '/records'), await b.api('GET', '/records'), await acc.web('GET', '/records')]) assert.deepEqual(all, { [`meal:${key}`]: value, 'activity:me': { level: 'active' } });
  a.net.drop = true; await a.api('PUT', '/records/activity/me', { value: { level: 'sitting' } }); await a.sync().catch(() => {}); await pause();
  await b.api('PUT', '/records/activity/me', { value: { level: 'very' } }); await b.sync();
  a.net.drop = false; await settle(a, b);
  for (const all of [await a.api('GET', '/records'), await b.api('GET', '/records'), await acc.web('GET', '/records')]) assert.equal(all['activity:me'].level, 'very');
  await acc.web('DELETE', `/records/meal/${key}`); await settle(a, b);
  assert.equal((await a.api('GET', '/records'))[`meal:${key}`], undefined);
  await a.api('DELETE', '/records/activity/me'); await settle(a, b);
  assert.deepEqual(await acc.web('GET', '/records'), {}); assert.deepEqual(await b.api('GET', '/records'), {});
});

test('a phone updated from an older version fetches the records it had skipped', async () => {
  const { acc, a } = await pair(); await acc.web('PUT', '/records/activity/me', { value: { level: 'active' } }); await a.sync();
  const s = JSON.parse(a.disk.text); delete s.records; delete s.sync.records; a.disk.text = JSON.stringify(s); a.restart();
  assert.deepEqual(await a.api('GET', '/records'), {}); await a.sync();
  assert.deepEqual(await a.api('GET', '/records'), { 'activity:me': { level: 'active' } });
});

test('joining keeps the account\'s settings and adds what only the phone has', async () => {
  const acc = await account(); const p = phone(); await p.api('PUT', '/profile', profile); const key = 'd'.repeat(32);
  const value = { name: 'Snack', items: [{ name: 'Nuts', portion: '', kcal: 170, protein: 5, carbs: 7, fat: 15 }] };
  await p.api('PUT', '/records/activity/me', { value: { level: 'sitting' } }); await p.api('PUT', `/records/meal/${key}`, { value });
  await acc.web('PUT', '/records/activity/me', { value: { level: 'very' } });
  await p.join(acc);
  const all = { 'activity:me': { level: 'very' }, [`meal:${key}`]: value };
  assert.deepEqual(await p.api('GET', '/records'), all); assert.deepEqual(await acc.web('GET', '/records'), all);
  // The backup carries them, and a backup from an older version restores without them.
  const backup = await p.api('GET', '/backup'); const other = phone(); await other.api('POST', '/restore', backup);
  assert.deepEqual(await other.api('GET', '/records'), all);
  const { records, ...older } = backup; await other.api('POST', '/restore', older); assert.deepEqual(await other.api('GET', '/records'), {});
  await other.api('POST', '/restore', { ...backup, records: { ...records, 'future:me': { a: 1 }, 'activity:me': { level: 'odd' } } });
  assert.deepEqual(Object.keys(await other.api('GET', '/records')), [`meal:${key}`]);
});

test('photo estimates can use the sign-in that sync has, and end with it', async () => {
  const own = phone(); await assert.rejects(own.api('PUT', '/photo', { sync: true }), /Sync is off/);
  const { acc, a } = await pair(); assert.equal(await a.api('GET', '/photo'), null);
  const link = await a.api('PUT', '/photo', { sync: true });
  assert.equal(link.sync, true); assert.equal(link.email, (await acc.web('GET', '/me')).email); assert.ok(link.cookie);
  a.restart(); assert.deepEqual(await a.api('GET', '/photo'), link);
  assert.ok(!JSON.stringify(await a.api('GET', '/backup')).includes(link.cookie));
  await a.api('DELETE', '/sync'); assert.equal(await a.api('GET', '/photo'), null);
  const separate = { address: 'https://example.com', email: 'a@b.c', cookie: 'x' };
  const other = await pair(); await other.a.api('PUT', '/photo', separate); await other.a.api('DELETE', '/sync');
  assert.deepEqual(await other.a.api('GET', '/photo'), separate);
});
