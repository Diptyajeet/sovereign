import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY, maintenance, suggestCalories, trendTarget } from '../shared/goals.js';
import { FOODS, searchFoods } from '../shared/foods.js';

const add = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const today = '2026-12-31';
const person = { sex: 'male', age: 30, height_cm: 180, weight_kg: 80, aim: 'maintain', calorie_goal: 2500 };
/** `n` days up to yesterday, eating `kcal`, with weight changing by `perWeek` kg. */
function diary({ n = 27, kcal = 2500, perWeek = 0, goal = 2500, start = 80 } = {}) {
  const series = Array.from({ length: 84 }, (_, i) => { const back = 83 - i; return { date: add(today, -back), kcal: back >= 1 && back <= n ? kcal : 0, calorie_goal: goal, logged: back <= n }; });
  const weights = Array.from({ length: Math.floor(n / 3) + 1 }, (_, i) => { const back = n - i * 3; return { date: add(today, -back), kg: start + ((n - back) / 7) * perWeek }; });
  return { series, weights };
}
const ask = (d, u = {}, rest = {}) => trendTarget({ ...d, user: { ...person, ...u }, activity: 'light', today, ...rest });

test('the default activity level keeps every earlier calorie suggestion', () => {
  assert.equal(ACTIVITY.light, 1.4);
  const old = ({ sex, weight_kg, height_cm, age, aim }) => {
    const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
    const delta = aim === 'build' ? 250 : aim === 'lose' && age >= 18 ? -400 : 0;
    return Math.round(Math.max(sex === 'male' ? 1500 : 1300, (10 * weight_kg + 6.25 * height_cm - 5 * age + offset) * 1.4 + delta) / 50) * 50;
  };
  for (const sex of ['male', 'female', 'unspecified']) for (const aim of ['lose', 'maintain', 'build']) for (const age of [13, 17, 18, 40, 90]) for (const weight_kg of [35, 62, 120]) {
    const u = { sex, aim, age, weight_kg, height_cm: 165 };
    assert.equal(suggestCalories(u), old(u)); assert.equal(suggestCalories({ ...u, activity: 'light' }), old(u));
  }
  assert.ok(suggestCalories({ ...person, activity: 'very' }) > suggestCalories(person));
  assert.equal(suggestCalories({ ...person, weight_kg: null }), 2000);
});

test('a suggestion needs two weeks of food and weight entries', () => {
  assert.equal(ask(diary({ n: 13 })).status, 'few');
  assert.equal(ask({ ...diary(), weights: diary().weights.slice(-3) }).status, 'few');
  assert.equal(ask(diary({ kcal: 500 })).status, 'few', 'days with hardly any food are not counted');
  assert.deepEqual(ask({ series: [], weights: [] }).have, { food: 0, weights: 0, span: 0 });
  assert.equal(ask(diary({ n: 16 })).status, 'fits');
});

test('the suggestion follows the real weight trend in steps of at most 150 kcal', () => {
  const gaining = ask(diary({ perWeek: 0.5 }));
  assert.equal(gaining.status, 'offer'); assert.equal(gaining.kcal, 2350); assert.equal(gaining.more, true);
  assert.equal(gaining.why.week, 0.5); assert.equal(gaining.why.steady, 1950);
  const losing = ask(diary({ perWeek: -0.1 }));
  assert.equal(losing.kcal, 2600); assert.equal(losing.more, false);
  assert.equal(ask(diary({ perWeek: 0 })).status, 'fits');
  // Someone who wants to lose weight and is losing it at the planned pace is left alone.
  assert.equal(ask(diary({ kcal: 2100, perWeek: -0.36, goal: 2100 }), { aim: 'lose', calorie_goal: 2100 }).status, 'fits');
});

test('at most one change a week', () => {
  const d = diary({ perWeek: 0.5 }); d.series.at(-4).calorie_goal = 2650;
  assert.equal(ask(d).status, 'wait');
  const last = (days) => ({ last: { date: add(today, -days), answer: 'refused', kcal: 2350 } });
  assert.equal(ask(diary({ perWeek: 0.5 }), {}, last(6)).status, 'wait');
  assert.equal(ask(diary({ perWeek: 0.5 }), {}, last(7)).status, 'offer');
});

test('never below the minimum, and never a deficit under 18 or when underweight', () => {
  const small = { sex: 'female', height_cm: 150, weight_kg: 45, age: 60, aim: 'lose', calorie_goal: 1300 };
  for (const perWeek of [-0.2, 0, 0.2]) { const r = ask(diary({ kcal: 1300, goal: 1300, perWeek, start: 45 }), small); assert.ok(!r.kcal || r.kcal >= 1300, r.status); }
  for (const aim of ['lose', 'maintain', 'build']) for (const age of [13, 15, 17]) for (const perWeek of [-0.6, -0.3, 0, 0.3, 0.6]) for (const kcal of [1800, 2300, 2800]) {
    const r = ask(diary({ kcal, goal: 2400, perWeek, start: 60 }), { aim, age, weight_kg: 60, height_cm: 170, calorie_goal: 2400 });
    if (r.status === 'offer') assert.ok(r.kcal > 2400, 'only ever raised');
  }
  const thin = { aim: 'lose', height_cm: 180, weight_kg: 55, calorie_goal: 2100 };
  const r = ask(diary({ kcal: 2100, goal: 2100, start: 55 }), thin);
  assert.notEqual(r.kcal < 2100, true);
  assert.ok(maintenance(person) > 0);
});

test('entries that cannot be complete give no suggestion', () => {
  assert.equal(ask(diary({ kcal: 1200, perWeek: 0.2 })).status, 'odd');
});

test('every food has a sensible energy value, and new ones name their source', () => {
  assert.equal(new Set(FOODS.map((f) => f.name)).size, FOODS.length);
  for (const f of FOODS) {
    assert.ok(f.portion && f.kcal >= 0 && f.kcal < 900, f.name);
    // Alcohol has energy that is not in protein, carbs or fat.
    if (!/beer|wine/i.test(f.name)) assert.ok(Math.abs(4 * f.protein + 4 * f.carbs + 9 * f.fat - f.kcal) <= Math.max(25, f.kcal * 0.2), f.name);
  }
  const sourced = FOODS.filter((f) => f.from);
  assert.ok(sourced.length > 70); assert.ok(sourced.every((f) => /^INDB [A-Z]{3}\d{3}$/.test(f.from)));
  assert.ok(sourced.some((f) => f.portion.startsWith('1 katori'))); assert.ok(sourced.some((f) => f.portion.startsWith('1 roti')));
  assert.equal(searchFoods('machher jhol')[0].name, 'Bengali fish curry'); assert.equal(searchFoods('payesh')[0].name, 'Rice kheer');
});
