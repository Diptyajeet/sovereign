/** Calorie target from Mifflin-St Jeor with light activity. Never suggests a deficit to minors. */
export function suggestCalories({ sex, weight_kg, height_cm, age, aim }) {
  if (!weight_kg || !height_cm || !age) return 2000;
  const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78;
  const maintain = (10 * weight_kg + 6.25 * height_cm - 5 * age + offset) * 1.4;
  const delta = aim === 'build' ? 250 : aim === 'lose' && age >= 18 ? -400 : 0;
  const floor = sex === 'male' ? 1500 : 1300;
  return Math.round(Math.max(floor, maintain + delta) / 50) * 50;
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
