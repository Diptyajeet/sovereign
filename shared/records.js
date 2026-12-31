// Small pieces of personal data that are not diary entries: settings, saved meals and the like. The website keeps them
// in the `records` table and the phone keeps them in its diary file. Both check them with the rules here.
import { z } from 'zod';

/** Raise this whenever a kind is added or its rules change, so phones fetch what an older version had to skip. */
export const RECORDS_VERSION = 3;

const Uid = z.string().regex(/^[0-9a-f]{32}$/);
const Me = z.literal('me');
export const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const grams = z.number().min(0).max(1000).default(0);
export const FoodItem = z.object({
  name: z.string().trim().min(1, 'Name the food.').max(80), portion: z.string().trim().max(80).default(''),
  kcal: z.number().min(0).max(5000, 'One item can be at most 5,000 kcal.'), protein: grams, carbs: grams, fat: grams,
});

/** `max` limits how many one person can keep. Kinds marked `long` grow with the diary and are loaded on their own. */
const Day = z.number().int().min(0).max(6);
/** A built-in exercise by its ID, or one of the person's own by name. */
const Move = z.object({ ex: z.string().regex(/^[a-z-]{0,20}$/).default(''), name: z.string().trim().min(1, 'Name the exercise.').max(40), mode: z.enum(['reps', 'time']) });
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Kg = z.number().min(0).max(1000);
export const KINDS = {
  activity: { key: Me, max: 1, value: z.object({ level: z.enum(['sitting', 'light', 'active', 'very']) }) },
  // The answer to the last calorie suggestion.
  budget: { key: Me, max: 1, value: z.object({ date: DateKey, answer: z.enum(['accepted', 'refused']), kcal: z.number().int().min(1200).max(6000) }) },
  // What a meal plan is built from, and the plan itself. Foods are kept by name, so the numbers always come from the food list.
  diet: { key: Me, max: 1, value: z.object({
    meals: z.union([z.literal(3), z.literal(4), z.literal(5)]), type: z.enum(['vegetarian', 'eggetarian', 'nonveg', 'vegan']), days: z.union([z.literal(1), z.literal(7)]),
    allergies: z.array(z.string().regex(/^[a-z]{2,12}$/)).max(20), dislikes: z.array(z.string().trim().min(1).max(40)).max(40),
  }) },
  plan: { key: Me, max: 1, value: z.object({
    start: DateKey, kcal: z.number().int().min(1200).max(6000), protein: z.number().min(0).max(500),
    days: z.array(z.object({ meals: z.array(z.object({ meal: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack']), items: z.array(z.object({ name: z.string().max(80), qty: z.number().min(0.5).max(10) })).min(1).max(8) })).min(1).max(6) })).min(1).max(7),
  }) },
  // Own routines, the routine for each weekday, and the sets that were really done.
  routine: { key: Uid, max: 40, value: z.object({ name: z.string().trim().min(1, 'Name the routine.').max(40), items: z.array(Move.extend({ sets: z.number().int().min(1).max(10), amount: z.number().int().min(1).max(3600), kg: Kg })).min(1, 'Add at least one exercise.').max(15) }) },
  week: { key: Me, max: 1, value: z.object({ days: z.array(z.object({ day: Day, routine: z.string().regex(/^([0-9a-f]{32}|r-[a-z]{1,20})$/) })).max(7) }) },
  lift: { key: Uid, max: 3000, long: true, value: z.object({ date: DateKey, name: z.string().trim().min(1).max(40), items: z.array(Move.extend({ sets: z.array(z.object({ n: z.number().int().min(1).max(7200), kg: Kg })).min(1).max(10) })).min(1).max(15) }) },
  // One night, under the date of waking up.
  sleep: { key: DateKey, max: 4000, long: true, value: z.object({ bed: Time, up: Time, felt: z.number().int().min(1).max(5).optional() }).refine((s) => s.bed !== s.up, 'Choose two different times.') },
  meal: { key: Uid, max: 100, value: z.object({ name: z.string().trim().min(1, 'Name the meal.').max(60), items: z.array(FoodItem).min(1).max(20) }) },
};

export const isKind = (kind) => Object.hasOwn(KINDS, kind);
/** Checks one record. Returns the clean value, or throws a ZodError. */
export function checkRecord(kind, key, value) { KINDS[kind].key.parse(key); return KINDS[kind].value.parse(value); }
/** The same for a joined name such as `meal:0123…`. Returns null when this version cannot use it. */
export function readRecord(name, value) {
  const i = name.indexOf(':'); const kind = name.slice(0, i);
  if (!isKind(kind)) return null;
  const k = KINDS[kind].key.safeParse(name.slice(i + 1)); const v = KINDS[kind].value.safeParse(value);
  return k.success && v.success ? v.data : null;
}
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
