/** How active an ordinary day is, without workouts. 'light' was the only choice before 1.6.0, so it stays the default. */
export const ACTIVITY = { sitting: 1.2, light: 1.4, active: 1.6, very: 1.8 };
const round50 = (n) => Math.round(n / 50) * 50;
export const lowestCalories = (sex) => (sex === 'male' ? 1500 : 1300);
/** Calories that keep the weight steady, from the Mifflin-St Jeor formula. */
export function maintenance({ sex, weight_kg, height_cm, age, activity = 'light' }) {
  const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  return (10 * weight_kg + 6.25 * height_cm - 5 * age + offset) * (ACTIVITY[activity] ?? ACTIVITY.light);
}
const aimChange = ({ aim, age }) => (aim === 'build' ? 250 : aim === 'lose' && age >= 18 ? -400 : 0);
/** Starting calorie target. Never suggests a deficit to minors. */
export function suggestCalories(u) {
  if (!u.weight_kg || !u.height_cm || !u.age) return 2000;
  return round50(Math.max(lowestCalories(u.sex), maintenance(u) + aimChange(u)));
}

const DAY = 86400000;
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY;
/** The common estimate for how much energy one kilogram of body weight holds. */
const KCAL_PER_KG = 7700;
export const TREND = { days: 28, food: 14, weights: 4, span: 14, step: 150 };
/**
 * Compares what someone really ate with how their weight really moved, and suggests a better target when they differ.
 * `series` is the daily history from the Progress page and `weights` the weigh-ins, both oldest first.
 *
 * Status: 'few' (not enough entries), 'wait' (the target changed or was refused in the last week), 'odd' (food entries
 * look incomplete), 'fits', or 'offer' with the new target and the numbers behind it.
 */
export function trendTarget({ series, weights, user, activity, today, last }) {
  const now = dayNumber(today); const from = now - TREND.days;
  const recent = weights.filter((x) => dayNumber(x.date) >= from && x.date <= today);
  // Today is left out because it is not finished. A day with very little food was probably not logged in full.
  const lowest = lowestCalories(user.sex);
  const eaten = series.filter((d) => dayNumber(d.date) >= from && d.date < today && d.kcal >= lowest * 0.6);
  const span = recent.length ? dayNumber(recent.at(-1).date) - dayNumber(recent[0].date) : 0;
  const have = { food: eaten.length, weights: recent.length, span };
  if (have.food < TREND.food || have.weights < TREND.weights || span < TREND.span || !user.height_cm || !user.age) return { status: 'few', have };
  const target = user.calorie_goal;
  // One change a week, so a target moves by at most 150 kcal a week whoever changed it.
  if (series.some((d) => d.date < today && dayNumber(d.date) >= now - 7 && d.logged && d.calorie_goal !== target)) return { status: 'wait' };
  if (last && now - dayNumber(last.date) < 7) return { status: 'wait' };

  // A straight line through every weigh-in, so one heavy or light morning does not decide.
  const xs = recent.map((x) => dayNumber(x.date)); const mx = xs.reduce((a, b) => a + b, 0) / xs.length; const my = recent.reduce((a, x) => a + x.kg, 0) / recent.length;
  const slope = recent.reduce((a, x, i) => a + (xs[i] - mx) * (x.kg - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const ate = eaten.reduce((a, d) => a + d.kcal, 0) / eaten.length;
  const steady = ate - slope * KCAL_PER_KG;
  const formula = maintenance({ ...user, activity });
  const why = { ate: Math.round(ate / 10) * 10, steady: Math.round(steady / 10) * 10, week: Math.round(slope * 70) / 10, days: eaten.length, weights: recent.length };
  if (steady < formula * 0.65 || steady > formula * 1.5) return { status: 'odd', why };
  // No deficit for anyone under 18, or for anyone already underweight.
  const bmi = user.weight_kg / (user.height_cm / 100) ** 2;
  const mayLower = user.age >= 18 && (bmi >= 18.5 || user.aim !== 'lose');
  const aim = user.aim === 'lose' && !mayLower ? 0 : aimChange(user);
  const want = Math.max(lowest, steady + aim, mayLower ? 0 : Math.max(steady, formula));
  const kcal = round50(Math.min(target + TREND.step, Math.max(target - TREND.step, want)));
  if (Math.abs(want - target) < 50 || kcal === target || (user.age < 18 && kcal < target)) return { status: 'fits', why };
  return { status: 'offer', kcal, more: Math.abs(want - kcal) >= 50, why };
}

/** The four daily goals. `walk` and `train` are the ones that carry a streak. */
export function progressOf(d) {
  const ratio = (a, b) => (b > 0 ? Math.min(1, a / b) : 1);
  const kcal = d.kcal / d.calorie_goal;
  return {
    walk: { ratio: ratio(d.steps, d.steps_goal), done: d.steps >= d.steps_goal },
    train: { ratio: ratio(d.workouts, d.workout_goal), done: d.workouts >= d.workout_goal },
    water: { ratio: ratio(d.water, d.water_goal), done: d.water >= d.water_goal },
    food: { ratio: Math.min(1, kcal), done: kcal >= 0.8 && kcal <= 1.1, over: kcal > 1.1 },
  };
}
