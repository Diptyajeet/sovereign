import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS } from '../shared/foods.js';
import { ALLERGENS, LIMITS, PLAN_FOODS, allowed, asFoods, dayFits, dayTotal, makePlan, shopping, splitList, swapMeal } from '../shared/diet.js';
import { checkRecord } from '../shared/records.js';
import { sleepMinutes, sleepText, weekSummary } from '../shared/summary.js';
import { lastSets, newRecords, progress, setText } from '../shared/lifts.js';

const goal = { kcal: 2000, protein: 98 };
const eat = (o = {}) => ({ type: 'vegetarian', meals: 3, allergies: [], dislikes: [], ...o });
const names = (p) => p.days.flatMap((d) => d.meals).flatMap((m) => m.items).map((i) => i.name);

test('every planned food is in the food list, and tags are complete', () => {
  assert.equal(new Set(PLAN_FOODS.map((f) => f.name)).size, PLAN_FOODS.length);
  const known = ALLERGENS.map(([id]) => id);
  for (const f of PLAN_FOODS) {
    assert.match(f.use, /^[bcpvmdfs]+$/, f.name); assert.match(f.type, /^[gven]$/, f.name);
    assert.ok(f.allergens === null || f.allergens.every((a) => known.includes(a)), f.name);
    if (f.type === 'g') assert.ok(!f.allergens?.some((a) => ['milk', 'egg', 'fish', 'shellfish'].includes(a)), f.name);
    // The words in a dish have to agree with its tags.
    const text = `${f.name} ${f.needs}`.toLowerCase();
    if (/chicken|mutton|fish|prawn|salmon|tuna|pomfret|rohu|mackerel/.test(text)) assert.equal(f.type, 'n', f.name);
    if (/\begg\b/.test(text) && f.type !== 'n') assert.equal(f.type, 'e', f.name);
    if (f.allergens) {
      if (/curd|milk\b|ghee|paneer|butter|cream|yogurt/.test(text.replace('coconut milk', ''))) assert.ok(f.allergens.includes('milk'), f.name);
      if (/wheat|semolina|vermicelli/.test(text)) assert.ok(f.allergens.includes('wheat'), f.name);
      for (const a of ['egg', 'peanut', 'mustard', 'coconut']) if (new RegExp(`\\b${a}\\b`).test(text)) assert.ok(f.allergens.includes(a), `${f.name} ${a}`);
      if (/almond|cashew/.test(text)) assert.ok(f.allergens.includes('nuts'), f.name);
      if (/tofu|soya/.test(text)) assert.ok(f.allergens.includes('soy'), f.name);
    }
  }
});

test('food type, allergies and dislikes are never broken', () => {
  for (const [type, bad] of [['vegan', 'ven'], ['vegetarian', 'en'], ['eggetarian', 'n']]) assert.ok(allowed(eat({ type })).every((f) => !bad.includes(f.type)), type);
  for (const [a] of ALLERGENS) for (const f of allowed(eat({ type: 'nonveg', allergies: [a] }))) assert.ok(f.allergens && !f.allergens.includes(a), `${a}: ${f.name}`);
  assert.ok(allowed(eat()).some((f) => f.allergens === null)); assert.ok(!allowed(eat({ allergies: ['peanut'] })).some((f) => f.allergens === null), 'unknown allergens are left out');
  const no = allowed(eat({ type: 'nonveg', dislikes: splitList('Potato, FISH,, ') })); assert.ok(!no.some((f) => /potato|fish/i.test(`${f.name} ${f.also} ${f.needs}`)));
  const p = makePlan(goal, eat({ type: 'nonveg', allergies: ['milk'], dislikes: ['potato'] }), 7, 5); const ok = new Set(allowed(eat({ type: 'nonveg', allergies: ['milk'], dislikes: ['potato'] })).map((f) => f.name));
  assert.ok(names(p).every((n) => ok.has(n)));
});

test('a plan reaches the calories and protein, and its totals add up from the food list', () => {
  for (const type of ['vegetarian', 'nonveg']) for (const meals of [3, 4, 5]) {
    const p = makePlan(goal, eat({ type, meals }), 7, 11); assert.ok(p.ok, `${type} ${meals}`); assert.equal(p.days.length, 7);
    for (const d of p.days) {
      let kcal = 0; let protein = 0;
      for (const i of d.meals.flatMap((m) => m.items)) { const f = FOODS.find((x) => x.name === i.name); kcal += f.kcal * i.qty; protein += f.protein * i.qty; }
      assert.ok(Math.abs(kcal - dayTotal(d.meals).kcal) < 0.01); assert.ok(Math.abs(kcal - 2000) <= 2000 * LIMITS.kcal); assert.ok(protein >= 98 * LIMITS.protein);
      assert.equal(d.meals.length, meals); const all = d.meals.flatMap((m) => m.items.map((i) => i.name)); assert.equal(new Set(all).size, all.length, 'no dish twice in a day');
    }
    checkRecord('plan', 'me', { start: '2027-01-01', kcal: 2000, protein: 98, days: p.days });
  }
  assert.deepEqual(makePlan(goal, eat(), 2, 3), makePlan(goal, eat(), 2, 3));
  assert.ok(new Set(names(makePlan(goal, eat(), 7, 4))).size > 20, 'varied');
});

test('says so when nothing fits', () => {
  const p = makePlan({ kcal: 1300, protein: 220 }, eat({ type: 'vegan' }), 1, 1); assert.equal(p.ok, false); assert.equal(p.days[0].ok, false);
  const none = makePlan(goal, eat({ type: 'vegan', dislikes: ['a', 'e', 'i', 'o', 'u'] }), 1, 1); assert.deepEqual([none.ok, none.days.length, none.foods], [false, 0, 0]);
});

test('swapping a meal keeps the rest of the day and the limits', () => {
  const set = eat({ meals: 4 }); const { days } = makePlan(goal, set, 1, 21); const day = days[0].meals; let done = 0;
  day.forEach((m, i) => { const n = swapMeal(day, i, goal, set, 77 + i); if (!n) return; done++; assert.ok(dayFits(n, goal)); assert.notDeepEqual(n[i], m); assert.equal(n[i].meal, m.meal); n.forEach((x, j) => { if (j !== i) assert.deepEqual(x, day[j]); }); });
  assert.ok(done >= 3);
});

test('diary entries and the shopping list match the plan', () => {
  const [f] = asFoods([{ name: 'Roti / chapati', qty: 3 }]); assert.deepEqual([f.kcal, f.portion], [330, '3 × 1 medium']);
  const days = [{ meals: [{ meal: 'Lunch', items: [{ name: 'Aloo gobi', qty: 1.5 }, { name: 'Apple', qty: 1 }] }] }, { meals: [{ meal: 'Dinner', items: [{ name: 'Aloo gobi', qty: 1 }] }] }];
  assert.deepEqual(shopping(days).map((x) => [x.name, x.qty, x.needs]), [['Aloo gobi', 2.5, 'cauliflower, potato'], ['Apple', 1, '']]);
});

test('personal records and progress', () => {
  const s = (date, name, sets, mode = 'reps', ex = '') => ({ date, name: 'Push day', items: [{ ex, name, mode, sets }] });
  const lifts = { a: s('2026-12-01', 'Bench press', [{ n: 8, kg: 40 }, { n: 6, kg: 45 }]), b: s('2026-12-08', 'bench press ', [{ n: 8, kg: 45 }]), c: s('2026-12-08', 'Plank', [{ n: 60, kg: 0 }], 'time', 'plank') };
  const p = progress(lifts); const bench = p.find((x) => x.id === 'bench press');
  assert.equal(p.length, 2); assert.deepEqual(bench.best, { n: 8, kg: 45, date: '2026-12-08' }); assert.deepEqual(bench.points.map((x) => x.kg), [45, 45]); assert.equal(Math.round(bench.oneRep), 57);
  assert.deepEqual(newRecords(lifts, s('2027-01-01', 'Bench press', [{ n: 5, kg: 50 }])).map((r) => [r.kg, r.old.kg]), [[50, 45]]);
  assert.deepEqual(newRecords(lifts, s('2027-01-01', 'Bench press', [{ n: 8, kg: 45 }])), []); assert.deepEqual(newRecords(lifts, s('2027-01-01', 'Squat', [{ n: 8, kg: 45 }])), []);
  assert.deepEqual(lastSets(lifts, { ex: '', name: 'Bench Press', mode: 'reps' }), [{ n: 8, kg: 45 }]); assert.equal(lastSets(lifts, { ex: '', name: 'Row', mode: 'reps' }), null);
  assert.deepEqual([setText({ n: 5, kg: 50 }, 'reps'), setText({ n: 12, kg: 0 }, 'reps'), setText({ n: 40, kg: 0 }, 'time')], ['50 kg × 5', '12 reps', '40 s']);
  checkRecord('lift', 'a'.repeat(32), lifts.a); assert.throws(() => checkRecord('routine', 'a'.repeat(32), { name: 'x', items: [] })); checkRecord('week', 'me', { days: [{ day: 1, routine: 'r-foundation' }] });
});

test('sleep and the weekly summary', () => {
  assert.equal(sleepMinutes({ bed: '23:15', up: '07:00' }), 465); assert.equal(sleepMinutes({ bed: '00:30', up: '06:30' }), 360); assert.deepEqual([sleepText(465), sleepText(480)], ['7 h 45 min', '8 h']);
  for (const bad of [{ bed: '7:00', up: '08:00' }, { bed: '07:00', up: '07:00' }, { bed: '24:00', up: '07:00' }]) assert.throws(() => checkRecord('sleep', '2027-01-01', bad)); checkRecord('sleep', '2027-01-01', { bed: '23:00', up: '07:00' });
  const day = (date, o) => ({ date, steps: 0, steps_goal: 8000, workouts: 0, minutes: 0, kcal: 0, water: 0, done: 0, logged: true, ...o });
  const series = [day('2026-12-20', { steps: 4000 }), day('2026-12-25', { steps: 8000, kcal: 2000, workouts: 1, minutes: 20, done: 4 }), day('2026-12-26', { steps: 6000 }), day('2026-12-27', { logged: false }), day('2027-01-01', { steps: 99999 })];
  const { now, before } = weekSummary({ series, weights: [{ date: '2026-12-19', kg: 62 }, { date: '2026-12-30', kg: 61.4 }], sleep: { '2026-12-31': { bed: '23:00', up: '07:00' } }, today: '2027-01-01' });
  assert.deepEqual([now.from, now.to, now.logged, now.steps, now.walked, now.workouts, now.kcal, now.fed, now.perfect, now.sleep, now.weight], ['2026-12-25', '2026-12-31', 2, 7000, 1, 1, 2000, 1, 1, 480, -0.6]);
  assert.deepEqual([before.steps, before.kcal, before.sleep], [4000, null, null]);
});
