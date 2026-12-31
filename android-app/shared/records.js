// Small pieces of personal data that are not diary entries: settings, saved meals and the like. The website keeps them
// in the `records` table and the phone keeps them in its diary file. Both check them with the rules here.
import { z } from 'zod';

/** Raise this whenever a kind is added or its rules change, so phones fetch what an older version had to skip. */
export const RECORDS_VERSION = 1;

const Uid = z.string().regex(/^[0-9a-f]{32}$/);
const Me = z.literal('me');
export const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const grams = z.number().min(0).max(1000).default(0);
export const FoodItem = z.object({
  name: z.string().trim().min(1, 'Name the food.').max(80), portion: z.string().trim().max(80).default(''),
  kcal: z.number().min(0).max(5000, 'One item can be at most 5,000 kcal.'), protein: grams, carbs: grams, fat: grams,
});

/** `max` limits how many one person can keep. Kinds marked `long` grow with the diary and are loaded on their own. */
export const KINDS = {
  activity: { key: Me, max: 1, value: z.object({ level: z.enum(['sitting', 'light', 'active', 'very']) }) },
  // The answer to the last calorie suggestion.
  budget: { key: Me, max: 1, value: z.object({ date: DateKey, answer: z.enum(['accepted', 'refused']), kcal: z.number().int().min(1200).max(6000) }) },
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
