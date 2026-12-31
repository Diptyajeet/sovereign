import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, shift } from '../src/engine.js';
import { cleanAddress } from '../src/address.js';
import { isLocked, lockBackup, unlockBackup } from '../src/locked-backup.js';

const TODAY = '2026-03-11'; // a Wednesday
const ALL = [0, 1, 2, 3, 4, 5, 6];
const profile = { name: 'Test', sex: 'male', age: 30, height_cm: 180, weight_kg: 80, aim: 'maintain', steps_goal: 5000, workout_goal: 1, water_goal: 2, calorie_goal: 2000, training_days: ALL, favorites: ['squat'] };
async function fresh(over = {}) {
  const disk = { text: null, saves: 0, broken: false };
  const clock = { now: new Date(2026, 2, 11, 12) };
  const open = () => createEngine({ load: async () => disk.text, save: async (t) => { if (disk.broken) throw new Error('full'); disk.text = t; disk.saves++; }, now: () => clock.now });
  const api = open();
  await api('PUT', '/profile', { ...profile, ...over });
  return { api, disk, clock, open };
}
const squat = { type: 'squat', minutes: 10 };

test('a full day completes all four goals, and overeating undoes the food goal', async () => {
  const { api } = await fresh();
  await api('POST', '/steps/sync', { days: { [TODAY]: 5000 } });
  await api('POST', `/day/${TODAY}/water`, { delta: 2 });
  await api('POST', `/day/${TODAY}/workouts`, squat);
  const d = await api('POST', `/day/${TODAY}/foods`, { meal: 'Lunch', source: 'manual', items: [{ name: 'Rice', kcal: 1900 }] });
  assert.ok(Object.values(d.progress).every((p) => p.done));
  assert.equal(d.workouts[0].kcal, 70);
  assert.equal((await api('GET', `/stats/${TODAY}`)).streak, 1);
  const over = await api('POST', `/day/${TODAY}/foods`, { meal: 'Snack', source: 'manual', items: [{ name: 'Cake', kcal: 900 }] });
  assert.equal(over.progress.food.done, false); assert.equal(over.progress.food.over, true);
});

test('food goal is met from 80% to 110% of target', async () => {
  for (const [kcal, done] of [[1599, false], [1600, true], [2200, true], [2201, false]]) {
    const { api } = await fresh();
    const d = await api('POST', `/day/${TODAY}/foods`, { meal: 'Lunch', source: 'manual', items: [{ name: 'x', kcal }] });
    assert.equal(d.progress.food.done, done, `${kcal} kcal`);
  }
});

test('streak spans days, tolerates an unfinished today, breaks on a gap, and keeps the best', async () => {
  const { api } = await fresh();
  for (const n of [-1, -2, -3, -5, -6, -7, -8]) {
    await api('POST', '/steps/sync', { days: { [shift(TODAY, n)]: 6000 } });
    await api('POST', `/day/${shift(TODAY, n)}/workouts`, squat);
  }
  const s = await api('GET', `/stats/${TODAY}`);
  assert.equal(s.streak, 3); assert.equal(s.best, 4);
});

test('streak continues over a month end and is lost after a whole missed day', async () => {
  const { api, clock } = await fresh();
  for (const d of ['2026-02-27', '2026-02-28', '2026-03-01']) { await api('POST', `/day/${d}/steps`, { delta: 5000 }); await api('POST', `/day/${d}/workouts`, squat); }
  assert.equal((await api('GET', '/stats/2026-03-01')).streak, 3);
  assert.equal((await api('GET', '/stats/2026-03-02')).streak, 3);
  assert.equal((await api('GET', '/stats/2026-03-03')).streak, 0);
  clock.now = new Date(2026, 2, 12, 0, 1);
  assert.equal((await api('GET', '/day/2026-03-12')).steps, 0);
});

test('a rest day keeps the streak with walking alone', async () => {
  const { api } = await fresh({ training_days: [1, 2, 3, 4, 5] });
  const sunday = '2026-03-08';
  await api('POST', '/steps/sync', { days: { [sunday]: 5000 } });
  assert.equal((await api('GET', `/day/${sunday}`)).workout_goal, 0);
  assert.equal((await api('GET', `/stats/${sunday}`)).streak, 1);
});

test('changing a goal leaves past days alone', async () => {
  const { api } = await fresh();
  const y = shift(TODAY, -1);
  await api('POST', '/steps/sync', { days: { [y]: 5000, [TODAY]: 10 } });
  await api('PUT', '/profile', { ...profile, steps_goal: 9000 });
  assert.equal((await api('GET', `/day/${y}`)).steps_goal, 5000);
  assert.equal((await api('GET', `/day/${y}`)).progress.walk.done, true);
  assert.equal((await api('GET', `/day/${TODAY}`)).steps_goal, 9000);
});

test('phone steps and typed steps add up, and repeating a sync changes nothing', async () => {
  const { api, disk } = await fresh();
  await api('POST', '/steps/sync', { days: { [TODAY]: 3000 } });
  assert.equal((await api('POST', `/day/${TODAY}/steps`, { delta: 1000 })).steps, 4000);
  const saves = disk.saves;
  await api('POST', '/steps/sync', { days: { [TODAY]: 3000 } });
  assert.equal(disk.saves, saves);
  await api('POST', '/steps/sync', { days: { [TODAY]: 3500 } });
  assert.equal((await api('GET', `/day/${TODAY}`)).steps, 4500);
});

test('typed corrections never take a day below zero or hide later walking', async () => {
  const { api } = await fresh();
  await api('POST', '/steps/sync', { days: { [TODAY]: 300 } });
  assert.equal((await api('POST', `/day/${TODAY}/steps`, { delta: -5000 })).steps, 0);
  await api('POST', '/steps/sync', { days: { [TODAY]: 800 } });
  assert.equal((await api('GET', `/day/${TODAY}`)).steps, 500);
});

test('data survives closing the app; a failed save changes nothing', async () => {
  const { api, disk, open } = await fresh();
  await api('POST', `/day/${TODAY}/water`, { delta: 1 });
  disk.broken = true;
  await assert.rejects(api('POST', `/day/${TODAY}/water`, { delta: 1 }), /could not be saved/);
  assert.equal((await api('GET', `/day/${TODAY}`)).water, 1);
  assert.equal((await open()('GET', `/day/${TODAY}`)).water, 1);
});

test('quick taps at the same moment all count', async () => {
  const { api } = await fresh();
  await Promise.all(Array.from({ length: 6 }, () => api('POST', `/day/${TODAY}/water`, { delta: 1 })));
  assert.equal((await api('GET', `/day/${TODAY}`)).water, 6);
});

test('damaged data is reported, not silently replaced', async () => {
  const { disk, open } = await fresh();
  disk.text = '{"version":1,'; const api = open();
  await assert.rejects(api('GET', '/me'), (e) => e.code === 'damaged');
  assert.equal(disk.text, '{"version":1,');
  await api('DELETE', '/everything');
  assert.equal((await api('GET', '/me')).onboarded, false);
});

test('backup restores everything, leaves out the photo sign-in, and refuses other files', async () => {
  const a = await fresh();
  await a.api('POST', `/day/${TODAY}/workouts`, squat);
  await a.api('POST', '/weight', { date: TODAY, kg: 79 });
  await a.api('PUT', '/photo', { address: 'http://192.168.1.5:4600', email: 'a@b.c', cookie: 'secret' });
  const file = JSON.parse(JSON.stringify(await a.api('GET', '/backup')));
  assert.ok(!JSON.stringify(file).includes('secret'));
  const b = await fresh();
  await assert.rejects(b.api('POST', '/restore', { hello: 1 }), /not a Sovereign backup/);
  assert.equal((await b.api('POST', '/restore', file)).weight_kg, 79);
  assert.equal((await b.api('GET', `/day/${TODAY}`)).workouts.length, 1);
  const d = await b.api('POST', `/day/${TODAY}/workouts`, squat);
  assert.notEqual(d.workouts[0].id, d.workouts[1].id);
});

test('data that cannot be opened is left alone, and a backup can replace it', async () => {
  const good = await fresh(); await good.api('POST', '/weight', { date: TODAY, kg: 77 });
  const file = await good.api('GET', '/backup');
  for (const code of ['damaged', 'busy']) {
    const disk = { saves: [], fails: true };
    const api = createEngine({ load: async () => { if (disk.fails) throw Object.assign(new Error('x'), { code }); return null; }, save: async (t) => { disk.saves.push(t); }, now: () => new Date(2026, 2, 11, 12) });
    await assert.rejects(api('GET', '/me'), (e) => e.code === code);
    await assert.rejects(api('PUT', '/profile', profile), (e) => e.code === code);
    await assert.rejects(api('POST', '/restore', { hello: 1 }), /not a Sovereign backup/);
    await assert.rejects(api('GET', '/me'), (e) => e.code === code); // a refused file changes nothing
    assert.equal(disk.saves.length, 0);
    assert.equal((await api('POST', '/restore', file)).weight_kg, 77);
    assert.equal((await api('GET', '/me')).weight_kg, 77);
  }
  const later = { fails: true };
  const api = createEngine({ load: async () => { if (later.fails) throw new Error('x'); return good.disk.text; }, save: async () => {}, now: () => new Date(2026, 2, 11, 12) });
  await assert.rejects(api('GET', '/me'), (e) => e.code === 'busy');
  later.fails = false;
  assert.equal((await api('GET', '/me')).weight_kg, 77);
});

test('a damaged diary can be replaced from a backup', async () => {
  const a = await fresh(); const file = await a.api('GET', '/backup');
  a.disk.text = '{"version":1,'; const api = a.open();
  await assert.rejects(api('GET', '/me'), (e) => e.code === 'damaged');
  assert.equal((await api('POST', '/restore', file)).name, 'Test');
});

test('a password-protected backup opens only with its password', async () => {
  const a = await fresh(); const plain = await a.api('GET', '/backup');
  const file = JSON.parse(JSON.stringify(await lockBackup(plain, 'correct horse é')));
  assert.ok(isLocked(file)); assert.ok(!isLocked(plain)); assert.ok(!JSON.stringify(file).includes('Test'));
  await assert.rejects(unlockBackup(file, 'correct horse'), /password does not open/);
  const back = await unlockBackup(file, 'correct horse e\u0301'); // the same letter typed another way
  assert.deepEqual(back, plain);
  const b = await fresh(); await assert.rejects(b.api('POST', '/restore', file), /not a Sovereign backup/);
  assert.equal((await b.api('POST', '/restore', back)).name, 'Test');
  await assert.rejects(lockBackup(plain, 'short'), /at least 8/);
  assert.notEqual((await lockBackup(plain, 'correct horse')).data, (await lockBackup(plain, 'correct horse')).data);
  for (const bad of [{ data: undefined }, { data: '***' }, { rounds: 1e12 }, { rounds: 1 }, { kdf: 'none' }, { salt: '' }, { data: file.data.slice(0, 40) }]) await assert.rejects(unlockBackup({ ...file, ...bad }, 'correct horse é'), /damaged/);
});

test('bad input is refused with a readable message', async () => {
  const { api } = await fresh();
  await assert.rejects(api('GET', '/day/2026-02-31'), /not available/);
  await assert.rejects(api('GET', `/day/${shift(TODAY, 5)}`), /not available/);
  await assert.rejects(api('POST', `/day/${TODAY}/workouts`, { type: 'fly', minutes: 5 }));
  await assert.rejects(api('PUT', '/profile', { ...profile, age: 9 }), /13 or over/);
  await assert.rejects(api('DELETE', '/foods/99'), /already gone/);
  assert.equal((await api('GET', `/foods/search/${encodeURIComponent('masala')}`))[0].name, 'Masala dosa');
});

test('photo server addresses', () => {
  assert.equal(cleanAddress(' 192.168.1.5 '), 'http://192.168.1.5:4600');
  assert.equal(cleanAddress('http://10.0.0.2:8080/x'), 'http://10.0.0.2:8080');
  assert.equal(cleanAddress('fit.example.com'), 'https://fit.example.com');
  assert.throws(() => cleanAddress('http://fit.example.com'), /https/);
  // The release build never uses plain http.
  assert.equal(cleanAddress('fit.example.com', false), 'https://fit.example.com');
  assert.equal(cleanAddress('192.168.1.5', false), 'https://192.168.1.5');
  for (const a of ['http://192.168.1.5', 'http://localhost:4600', 'HTTP://fit.example.com']) assert.throws(() => cleanAddress(a, false), /https/);
  assert.throws(() => cleanAddress('http://192.168.1.5.example.com'), /https/);
  assert.throws(() => cleanAddress('hello there'), /address/);
});
