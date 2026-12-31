// Personal records and history from the sets that were logged.
/** One name for an exercise wherever it was used: its ID when it is built in, otherwise its name. */
export const moveId = (m) => m.ex || m.name.trim().toLowerCase();
/** An estimate of the most someone could lift once (Epley). It is only sensible for sets of up to 12. */
export const oneRep = ({ n, kg }) => (n === 1 ? kg : n <= 12 ? kg * (1 + n / 30) : 0);

/** What counts as better: a heavier weight, then more reps. Without weights, more reps or a longer time. */
export const beats = (a, b) => !b || a.kg > b.kg || (a.kg === b.kg && a.n > b.n);
export const bestSet = (sets) => sets.reduce((b, s) => (beats(s, b) ? s : b), null);

/** Every exercise that was logged, with its best set and one point per day. `lifts` is { id: session }. */
export function progress(lifts) {
  const all = new Map(); const sessions = Object.values(lifts).sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sessions) {
    for (const m of s.items) {
      const id = moveId(m); const key = `${id}|${m.mode}`; const top = bestSet(m.sets);
      const e = all.get(key) ?? { key, id, ex: m.ex, name: m.name, mode: m.mode, best: null, points: [] }; all.set(key, e);
      e.name = m.name; if (beats(top, e.best)) e.best = { ...top, date: s.date };
      e.oneRep = Math.max(e.oneRep ?? 0, ...(m.mode === 'reps' ? m.sets.map(oneRep) : [0]));
      const last = e.points.at(-1); if (last?.date === s.date) { if (beats(top, last)) Object.assign(last, top); } else e.points.push({ date: s.date, ...top });
    }
  }
  return [...all.values()].sort((a, b) => b.points.at(-1).date.localeCompare(a.points.at(-1).date) || a.name.localeCompare(b.name));
}
/** The records a new session sets. The first time an exercise is logged is a start, not a record. */
export function newRecords(lifts, session) {
  const before = new Map(progress(lifts).map((e) => [e.key, e.best]));
  return session.items.map((m) => ({ name: m.name, mode: m.mode, ...bestSet(m.sets), old: before.get(`${moveId(m)}|${m.mode}`) })).filter((r) => r.old && beats(r, r.old));
}
/** The sets from the last time an exercise was done, to start from. */
export function lastSets(lifts, move) {
  const key = `${moveId(move)}|${move.mode}`;
  for (const s of Object.values(lifts).sort((a, b) => b.date.localeCompare(a.date))) { const m = s.items.find((x) => `${moveId(x)}|${x.mode}` === key); if (m) return m.sets; }
  return null;
}
export const setText = ({ n, kg }, mode) => (mode === 'time' ? `${n} s${kg ? ` with ${kg} kg` : ''}` : kg ? `${kg} kg × ${n}` : `${n} reps`);
