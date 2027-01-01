// Reminder settings, and the plain list of times that the phone's Kotlin code works from.
export const DEFAULTS = {
  water: { on: false, from: '09:00', to: '21:00', every: 2 },
  meals: { on: false, times: ['08:30', '13:00', '20:00'] },
  workout: { on: false, time: '18:00' },
};
const minute = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const ALL = [0, 1, 2, 3, 4, 5, 6];
/** Each entry is { kind, minute of the day, days }, with Sunday as 0. */
export function reminderTimes(s, trainingDays) {
  const out = [];
  if (s.water.on) {
    const from = minute(s.water.from); const to = minute(s.water.to);
    for (let m = from; m <= to; m += s.water.every * 60) out.push({ kind: 'water', minute: m, days: ALL });
  }
  if (s.meals.on) for (const t of new Set(s.meals.times)) out.push({ kind: 'meal', minute: minute(t), days: ALL });
  if (s.workout.on && trainingDays.length) out.push({ kind: 'workout', minute: minute(s.workout.time), days: [...trainingDays].sort() });
  return out;
}
/** Saved settings with anything missing or unusable replaced by the default. */
export function readReminders(text) {
  const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d); let s = {};
  try { s = JSON.parse(text) ?? {}; } catch { /* Nothing saved yet. */ }
  const { water: w, meals: m, workout: k } = DEFAULTS;
  return {
    water: { on: !!s.water?.on, from: time(s.water?.from, w.from), to: time(s.water?.to, w.to), every: [1, 2, 3, 4].includes(s.water?.every) ? s.water.every : w.every },
    meals: { on: !!s.meals?.on, times: m.times.map((d, i) => time(s.meals?.times?.[i], d)) },
    workout: { on: !!s.workout?.on, time: time(s.workout?.time, k.time) },
  };
}
