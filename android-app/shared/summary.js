// The sleep log's arithmetic and the summary of the last week.
const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
/** Minutes from going to bed to getting up, over midnight when needed. */
export const sleepMinutes = ({ bed, up }) => (minutes(up) - minutes(bed) + 1440) % 1440;
export const sleepText = (n) => `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;

const shift = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/**
 * The seven days up to yesterday, next to the seven before them. Today is left out because it is not finished.
 * `sleep` is { date: { bed, up } }. A value is null when nothing was logged, so a gap never counts as zero.
 */
export function weekSummary({ series, weights, sleep, today }) {
  const week = (first) => {
    const from = shift(today, first); const to = shift(from, 6);
    const days = series.filter((d) => d.date >= from && d.date <= to && d.logged); const fed = days.filter((d) => d.kcal > 0);
    const nights = Object.entries(sleep).filter(([d]) => d >= from && d <= to).map(([, s]) => sleepMinutes(s));
    // The change in weight during the week: its last weigh-in against the one before the week, or its first.
    const inside = weights.filter((x) => x.date >= from && x.date <= to); const before = weights.filter((x) => x.date < from && x.date >= shift(from, -14)).at(-1);
    const start = before ?? (inside.length > 1 ? inside[0] : null);
    return {
      from, to, logged: days.length, steps: mean(days.map((d) => d.steps)), walked: days.filter((d) => d.steps >= d.steps_goal).length, workouts: days.reduce((n, d) => n + d.workouts, 0),
      minutes: days.reduce((n, d) => n + d.minutes, 0), kcal: mean(fed.map((d) => d.kcal)), fed: fed.length, water: mean(days.map((d) => d.water)), perfect: days.filter((d) => d.done === 4).length,
      sleep: mean(nights), nights: nights.length, weight: start && inside.length ? Math.round((inside.at(-1).kg - start.kg) * 10) / 10 : null,
    };
  };
  return { now: week(-7), before: week(-14) };
}
