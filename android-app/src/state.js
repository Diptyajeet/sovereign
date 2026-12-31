// Small rules about the diary's data, shared by the engine and by sync.
const isoDate = (d) => d.toISOString().slice(0, 10);
export const shift = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return isoDate(d); };
export const realDate = (s) => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(+d) && isoDate(d) === s && s >= '2000-01-01'; };
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const MAX_STEPS = 100000;
export const clampSteps = (n) => Math.min(MAX_STEPS, Math.max(0, n));
/** Counted steps: `auto` from this phone, `others` the highest from your other devices. They may be the same walk, so they are never added together. */
export const counted = (day) => Math.max(day.auto, day.others ?? 0);
export const total = (day) => clampSteps(day.manual + counted(day));

export const GOALS = ['steps_goal', 'workout_goal', 'water_goal', 'calorie_goal'];
export const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
export const goalsFor = (s, date) => {
  const p = s.profile;
  return { steps_goal: p.steps_goal, workout_goal: p.training_days.includes(weekday(date)) ? p.workout_goal : 0, water_goal: p.water_goal, calorie_goal: p.calorie_goal };
};
// Goals are copied onto each day, so changing a goal never rewrites history.
export const ensureDay = (s, date) => (s.days[date] ??= { manual: 0, auto: 0, water: 0, ...goalsFor(s, date) });
export const newUid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
