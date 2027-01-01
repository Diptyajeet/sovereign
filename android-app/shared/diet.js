// Meal plans from plain rules and the app's own food list. No AI and no network, so every total can be checked.
import { FOODS } from './foods.js';

export const FOOD_TYPES = [['vegetarian', 'Vegetarian'], ['eggetarian', 'Eggetarian'], ['nonveg', 'Non-vegetarian'], ['vegan', 'Vegan']];
export const ALLERGENS = [['milk', 'Milk'], ['egg', 'Egg'], ['fish', 'Fish'], ['shellfish', 'Shellfish'], ['peanut', 'Peanut'], ['nuts', 'Tree nuts'], ['wheat', 'Wheat and gluten'], ['soy', 'Soy'], ['sesame', 'Sesame'], ['mustard', 'Mustard'], ['coconut', 'Coconut']];
const LETTER = { M: 'milk', E: 'egg', F: 'fish', S: 'shellfish', P: 'peanut', N: 'nuts', W: 'wheat', Y: 'soy', A: 'sesame', U: 'mustard', C: 'coconut' };

// name | use | type | allergens | main ingredients
// Use: b breakfast dish, c grain or bread, p protein dish, v vegetable dish, m whole meal, d dairy side, f fruit, s snack
// Type: g vegan, v vegetarian, e contains egg, n meat or fish
// Allergens: letters as above, - for none. A ? means the recipe is not known well enough, so the food is left out for
// anyone with an allergy. For databank dishes these follow the listed recipe. Asafoetida counts as wheat, because it
// is usually sold mixed with wheat flour.
const TAGS = `
Apple|fs|g|-|
Banana|fs|g|-|
Orange|fs|g|-|
Mango|fs|g|-|
Grapes|fs|g|-|
Watermelon|fs|g|-|
Strawberries|fs|g|-|
Boiled egg|bsp|e|E|egg
Fried egg|b|e|E|egg, oil
Omelette|b|e|?|egg
Oatmeal, cooked|b|g|W|oats
Muesli with milk|b|v|?|muesli, milk
Whole wheat toast|bs|v|?|bread
Peanut butter|bs|v|?|peanut
Idli|b|g|?|rice, urad dal
Plain dosa|b|g|?|rice, urad dal
Masala dosa|b|v|?|rice, urad dal, potato
Upma|b|v|?|semolina, vegetables
Aloo paratha|b|v|?|wheat flour, potato
Roti / chapati|c|g|W|wheat flour
White rice, cooked|c|g|-|rice
Brown rice, cooked|c|g|-|brown rice
Dal, cooked|p|v|?|lentils
Sambar|p|v|?|toor dal, vegetables
Rajma|p|v|?|kidney beans
Chole|p|v|?|chickpeas
Palak paneer|p|v|?|spinach, paneer
Paneer|p|v|M|paneer
Chicken curry|p|n|?|chicken
Chicken biryani|m|n|?|rice, chicken
Vegetable biryani|m|v|?|rice, vegetables
Vegetable curry|v|v|?|vegetables
Chicken breast, grilled|p|n|-|chicken
Chicken thigh, roasted|p|n|-|chicken
Salmon, cooked|p|n|F|salmon
Tuna, canned in water|p|n|F|tuna
White fish, grilled|p|n|F|white fish
Prawns, cooked|p|n|S|prawns
Tofu, firm|p|g|Y|tofu
Greek yogurt, plain|bds|v|M|greek yogurt
Curd / plain yogurt|bds|v|M|curd
Milk, whole|bs|v|M|milk
Milk, skimmed|bs|v|M|milk
Almonds|bs|g|N|almonds
Mixed nuts|s|g|NP|nuts
Garden salad|v|g|?|lettuce, cucumber, tomato
Baked potato|v|g|-|potato
Sweet potato|sv|g|-|sweet potato
Broccoli, steamed|v|g|-|broccoli
Popcorn|s|v|?|corn
Salted lassi / chaas|d|v|M|curd
Sattu drink|bs|g|-|sattu, sugar
Daliya with milk|b|v|MW|broken wheat, milk, sugar
Egg bhurji|b|e|EM|egg, milk, butter
Plain paratha|bc|g|W|wheat flour
Mooli paratha|b|g|W|wheat flour, radish
Gobi paratha|b|g|W|wheat flour, cauliflower
Paneer paratha|b|v|MW|wheat flour, paneer
Methi paratha|b|g|W|wheat flour, fenugreek leaves
Methi thepla|bc|v|MW|bajra, jowar, wheat and gram flour, curd, fenugreek leaves
Palak roti|c|g|W|wheat and gram flour, spinach
Khakhra|s|g|W|wheat flour
Pesarattu (moong dosa)|b|v|M|rice, green gram, ghee
Jowar dosa|b|g|-|jowar, rice, urad dal
Vegetable uttapam|b|v|M|rice, urad dal, cabbage, carrot, butter
Besan chilla|bs|g|-|gram flour
Vegetable poha|b|g|PUW|flattened rice, peas, carrot, peanut
Vegetable vermicelli|b|v|MUW|vermicelli, peas, potato, ghee
Khichdi, plain|m|v|M|rice, green gram, ghee
Quinoa khichdi|m|v|MW|quinoa, green gram, french beans, peas, carrot, ghee
Plain pulao|c|g|-|rice
Peas pulao|c|g|-|rice, peas
Lemon rice|m|g|PU|rice, peanut, lemon
Curd rice|m|v|MUW|rice, curd, milk
Mutton biryani|m|n|M|rice, mutton, curd, milk
Moong dal|p|g|-|green gram
Masoor dal, whole|p|g|-|whole masoor
Chana dal|p|v|MW|chana dal, ghee
Chana dal with lauki|p|g|-|chana dal, bottle gourd
Arhar dal with palak|p|v|M|arhar dal, spinach, ghee
Kulthi dal|p|g|W|horse gram
Panchmel dal|p|v|M|five dals, ghee
Dal makhani|p|v|M|urad dal, rajma, butter, cream
Dalma|p|g|U|dal, papaya, potato, chickpeas
Rasam|v|g|UW|arhar dal, tamarind
Kala chana curry|p|g|-|black chickpeas
Soyabean curry|p|g|Y|soya beans
Soya chunks korma|p|v|CMNY|tofu, cashew, coconut, curd
Aloo gobi|v|g|-|cauliflower, potato
Cabbage and peas sabzi|v|g|-|cabbage, peas
Baingan bharta|v|g|-|brinjal
Dry aloo sabzi|v|g|-|potato
Aloo curry|v|g|-|potato
Aloo matar|v|g|-|peas, potato
Palak aloo|v|g|-|spinach, potato
Bhindi sabzi|v|g|-|okra
Matar paneer|p|v|M|peas, paneer
Egg curry|p|e|E|egg
Bengali fish curry|p|n|FMU|pomfret, curd, mustard
Rohu fish curry|p|n|FM|rohu, curd, poppy seeds
Fish in coconut milk|p|n|CF|mackerel, coconut
Prawn curry with coconut|p|n|CSU|prawns, coconut, tamarind
Hariyali fish tikka|p|n|FM|pomfret, curd, ghee
Mutton korma|p|n|M|mutton, curd, cream
Rogan josh|p|n|M|mutton, curd, poppy seeds
Chicken korma|p|n|CMN|chicken, curd, cashew, coconut
Tandoori fish|p|n|FM|pomfret, curd
Afghani chicken|p|n|?|chicken, curd, cream, cashew
Lemon chicken|p|n|M|chicken, butter
Cucumber raita|d|v|M|curd, cucumber
Onion raita|d|v|M|curd, onion
Pumpkin raita|d|v|M|curd, pumpkin
Sprouted moong salad|sv|v|M|moong sprouts, potato, lettuce, curd
Sprouted moong chaat|sv|g|?|moong sprouts, potato, cucumber
Rava dhokla|s|g|ACUW|semolina, coconut, sesame
`;
const byName = new Map(FOODS.map((f) => [f.name, f]));
/** Foods that a plan can use. `allergens` is null when they are not known. */
export const PLAN_FOODS = TAGS.trim().split('\n').map((l) => {
  const [name, use, type, a, needs] = l.split('|'); const f = byName.get(name);
  if (!f) throw new Error(`Unknown food in the plan list: ${name}`);
  return { ...f, use, type, allergens: a === '?' ? null : a === '-' ? [] : [...a].map((x) => LETTER[x]), needs };
});
const planFood = new Map(PLAN_FOODS.map((f) => [f.name, f]));

const TYPES = { vegan: 'g', vegetarian: 'gv', eggetarian: 'gve', nonveg: 'gven' };
export const splitList = (text) => [...new Set(String(text).split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
/** The foods someone can eat. With an allergy set, a food with missing allergen information is always left out. */
export function allowed({ type, allergies = [], dislikes = [] }) {
  const no = dislikes.map((x) => x.toLowerCase().trim()).filter(Boolean);
  return PLAN_FOODS.filter((f) => TYPES[type].includes(f.type)
    && (!allergies.length || (f.allergens && !allergies.some((a) => f.allergens.includes(a))))
    && !no.some((x) => `${f.name} ${f.also} ${f.needs}`.toLowerCase().includes(x)));
}

/** Meals in a day, with the share of the day's calories each one starts from. */
export const MEAL_SHARES = {
  3: [['Breakfast', 0.27], ['Lunch', 0.39], ['Dinner', 0.34]],
  4: [['Breakfast', 0.24], ['Lunch', 0.34], ['Snack', 0.11], ['Dinner', 0.31]],
  5: [['Breakfast', 0.21], ['Snack', 0.1], ['Lunch', 0.31], ['Snack', 0.1], ['Dinner', 0.28]],
};
const SHAPES = { Breakfast: ['b', 'bf', 'bb', 'bbf'], Snack: ['s', 'ss'], Lunch: ['cpv', 'cpvd', 'cpp', 'cpvp', 'mpd', 'mvd'], Dinner: ['cpv', 'cpvd', 'cpp', 'cpvp', 'mpd', 'mvd'] };

/** How close a day has to be: calories within 5%, and at least 90% of the protein target. */
export const LIMITS = { kcal: 0.05, protein: 0.9 };
const KEYS = ['kcal', 'protein', 'carbs', 'fat'];
export const totalOf = (items) => items.reduce((t, i) => { const f = byName.get(i.name); if (f) for (const k of KEYS) t[k] += f[k] * i.qty; return t; }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
export const dayTotal = (meals) => totalOf(meals.flatMap((m) => m.items));
const fits = (t, { kcal, protein }) => Math.abs(t.kcal - kcal) <= kcal * LIMITS.kcal && t.protein >= protein * LIMITS.protein;

const random = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const stepOf = (f) => (/^(1 (katori|cup|plate|bowl)|100 g)/.test(f.portion) ? 0.5 : 1);
const mostOf = (f, use) => (use === 'c' && stepOf(f) === 1 ? 4 : use === 'p' ? 2.5 : use === 'b' && f.kcal < 130 ? 3 : 2);
/** Lower is better. Missing protein counts more than extra protein. */
const miss = (t, goal) => Math.abs(t.kcal - goal.kcal) / goal.kcal + Math.max(0, goal.protein - t.protein) / Math.max(1, goal.protein) * 1.5;

/** Fills one meal shape with foods, preferring ones that were not used lately. Returns null if nothing fits a place. */
function pickMeal(name, foods, seen, rnd, today) {
  const shape = SHAPES[name][Math.floor(rnd() * SHAPES[name].length)]; const items = [];
  for (const use of shape) {
    const can = foods.filter((f) => f.use.includes(use) && !today.has(f.name));
    if (!can.length) { if (use === 'd' || use === 'v' || use === 'f') continue; return null; }
    const weight = can.map((f) => 1 / (1 + 4 * (seen.get(f.name) ?? 0))); let r = rnd() * weight.reduce((a, b) => a + b, 0);
    const f = can[weight.findIndex((w) => (r -= w) <= 0)] ?? can.at(-1);
    today.add(f.name); items.push({ name: f.name, qty: 1, use });
  }
  return { meal: name, items };
}

/** Moves portions up and down, one step at a time, while that brings the totals closer. */
function tune(meals, goal, fixed, seen) {
  const parts = meals.flatMap((m) => m.items.map((i) => ({ i, m, f: planFood.get(i.name) }))); const shares = new Map(meals.map((m) => [m, m.share * goal.kcal]));
  const score = () => {
    const t = dayTotal(meals); for (const k of KEYS) t[k] += fixed[k];
    let s = miss(t, goal) * 10;
    for (const m of meals) s += Math.max(0, Math.abs(totalOf(m.items).kcal - shares.get(m)) / goal.kcal - 0.06);
    for (const { i, f } of parts) s += Math.max(0, i.qty - 1.5) * 0.02 + (seen.get(f.name) ?? 0) * 0.03;
    return s;
  };
  let best = score();
  for (let n = 0; n < 60; n++) {
    let move = null;
    for (const p of parts) {
      const step = stepOf(p.f); const was = p.i.qty;
      for (const q of [was - step, was + step]) {
        if (q < step || q > mostOf(p.f, p.i.use)) continue;
        p.i.qty = q; const s = score(); if (s < best - 1e-9) { best = s; move = [p.i, q]; }
      }
      p.i.qty = was;
    }
    if (!move) break;
    move[0].qty = move[1];
  }
  return best;
}
const clean = (meals) => meals.map((m) => ({ meal: m.meal, items: m.items.map(({ name, qty }) => ({ name, qty })) }));
const NOTHING = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** Tries many combinations and keeps the closest. `parts` are the meals to fill and `fixed` what the rest of the day adds. */
function search({ parts, foods, goal, fixed = NOTHING, seen, rnd, tries, not, taken = [] }) {
  let best = null;
  for (let n = 0; n < tries; n++) {
    const today = new Set(taken); const meals = parts.map(([name, share]) => { const m = pickMeal(name, foods, seen, rnd, today); return m && { ...m, share }; });
    if (meals.some((m) => !m)) continue;
    if (not && not(meals)) continue;
    const score = tune(meals, goal, fixed, seen); const t = dayTotal(meals); for (const k of KEYS) t[k] += fixed[k];
    const ok = fits(t, goal);
    if (!best || (ok && !best.ok) || (ok === best.ok && score < best.score)) best = { ok, score, meals: clean(meals), total: t };
    if (ok && n > 14) break;
  }
  return best;
}

/**
 * A plan for `days` days. `goal` is { kcal, protein } and `settings` { meals, type, allergies, dislikes }.
 * Every day has its own `ok`. When a day is not ok, it is the closest that was found.
 */
export function makePlan(goal, settings, days, seed) {
  const foods = allowed(settings); const rnd = random(seed); const seen = new Map(); const out = [];
  for (let d = 0; d < days; d++) {
    const r = search({ parts: MEAL_SHARES[settings.meals], foods, goal, seen, rnd, tries: 70 });
    if (!r) return { ok: false, days: [], foods: foods.length };
    out.push({ ok: r.ok, meals: r.meals });
    for (const [k, v] of seen) seen.set(k, v * 0.6);
    for (const i of r.meals.flatMap((m) => m.items)) seen.set(i.name, (seen.get(i.name) ?? 0) + 1);
  }
  return { ok: out.every((d) => d.ok), days: out, foods: foods.length };
}
export const dayFits = (meals, goal) => fits(dayTotal(meals), goal);

/** Another idea for one meal, with the rest of the day unchanged. Returns null when nothing else fits. */
export function swapMeal(meals, index, goal, settings, seed) {
  const old = meals[index]; const rest = meals.filter((_, i) => i !== index); const fixed = dayTotal(rest);
  const seen = new Map([...rest.flatMap((m) => m.items), ...old.items].map((i) => [i.name, 1]));
  const share = Math.max(0.05, (goal.kcal - fixed.kcal) / goal.kcal); const main = new Set(old.items.map((i) => i.name));
  const r = search({ parts: [[old.meal, share]], foods: allowed(settings), goal, fixed, seen, rnd: random(seed), tries: 160, taken: rest.flatMap((m) => m.items.map((i) => i.name)), not: ([m]) => m.items.every((i) => main.has(i.name)) });
  // A day that already missed the limits may be swapped for something equally close.
  if (!r || (!r.ok && (fits(dayTotal(meals), goal) || miss(r.total, goal) > miss(dayTotal(meals), goal) + 0.02))) return null;
  return meals.map((m, i) => (i === index ? r.meals[0] : m));
}

/** The plan's items as diary entries. */
export const asFoods = (items) => items.map((i) => { const f = byName.get(i.name); return f && { ...Object.fromEntries(['name', ...KEYS].map((k) => [k, k === 'name' ? f.name : Math.round(f[k] * i.qty * 10) / 10])), portion: i.qty === 1 ? f.portion : `${i.qty} × ${f.portion}` }; }).filter(Boolean);

/** Everything in the plan added up, with what each dish is made from. */
export function shopping(days) {
  const all = new Map();
  for (const i of days.flatMap((d) => d.meals).flatMap((m) => m.items)) all.set(i.name, (all.get(i.name) ?? 0) + i.qty);
  return [...all].map(([name, qty]) => { const f = planFood.get(name) ?? byName.get(name); const needs = f?.needs ?? ''; return { name, qty, portion: f?.portion ?? '', needs: needs && !name.toLowerCase().includes(needs) ? needs : '' }; }).sort((a, b) => a.name.localeCompare(b.name));
}
