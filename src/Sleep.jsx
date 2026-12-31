import { useEffect, useState } from 'react';
import { Moon } from 'lucide-react';
import { Field, Sheet } from './ui.jsx';
import { api, fmtDate, num, plural, todayStr } from './lib.js';
import { sleepMinutes, sleepText, weekSummary } from '../shared/summary.js';

const FELT = [[1, 'Very tired'], [2, 'Tired'], [3, 'Okay'], [4, 'Good'], [5, 'Great']];
/** Every night in the log, as { date: { bed, up, felt } }. The date is the morning of waking up. */
export function useSleep({ records, failed }) {
  const [all, setAll] = useState(null);
  useEffect(() => { let on = true; api('GET', '/records/sleep').then((r) => on && setAll(Object.fromEntries(Object.entries(r).map(([k, v]) => [k.slice(6), v]))), (e) => { if (on) setAll((x) => x ?? {}); failed(e); }); return () => { on = false; }; }, [records, failed]);
  return all;
}

export function SleepCard(ctx) {
  const { date } = ctx; const all = useSleep(ctx); const [open, setOpen] = useState(false);
  const night = all?.[date];
  return (
    <section className="slab sleep"><Moon size={24} aria-hidden="true" />
      <div><h2>Sleep</h2><p>{night ? <><b>{sleepText(sleepMinutes(night))}</b>, {night.bed} to {night.up}{night.felt ? `. Felt ${FELT[night.felt - 1][1].toLowerCase()}.` : ''}</> : date === todayStr() ? 'How long did you sleep last night?' : 'Nothing logged for this night.'}</p></div>
      <button type="button" className="btn" disabled={!all} onClick={() => setOpen(true)}>{night ? 'Change' : 'Log sleep'}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Night before ${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}`}>{open && <Form {...ctx} night={night} last={Object.entries(all).sort().at(-1)?.[1]} close={() => setOpen(false)} />}</Sheet>
    </section>
  );
}
function Form({ date, night, last, saveRecord, toast, close }) {
  const [f, setF] = useState(() => night ?? { bed: last?.bed ?? '23:00', up: last?.up ?? '07:00' });
  const [busy, setBusy] = useState(false);
  const ok = f.bed && f.up && f.bed !== f.up; const long = ok ? sleepMinutes(f) : 0;
  const save = async (e) => { e.preventDefault(); setBusy(true); if (await saveRecord('sleep', date, f)) { toast('Sleep saved'); close(); } else setBusy(false); };
  const remove = async () => { setBusy(true); if (await saveRecord('sleep', date, null)) { toast('Sleep removed'); close(); } else setBusy(false); };
  return (
    <form className="stack" onSubmit={save}><div className="grid2"><Field label="Went to bed" type="time" required value={f.bed} onChange={(e) => setF({ ...f, bed: e.target.value })} /><Field label="Got up" type="time" required value={f.up} onChange={(e) => setF({ ...f, up: e.target.value })} /></div>
      <p aria-live="polite">{ok ? <><b>{sleepText(long)}</b>{long > 14 * 60 ? '. That is long. Check both times.' : ''}</> : 'Choose two different times.'}</p>
      <div className="group"><span className="group-label">How did you feel? (optional)</span><div className="options">{FELT.map(([n, label]) => <button type="button" key={n} aria-pressed={f.felt === n} onClick={() => setF(({ felt, ...x }) => (felt === n ? x : { ...x, felt: n }))}>{label}</button>)}</div></div>
      <button className="btn gold wide" disabled={busy || !ok}>Save sleep</button>{night && <button type="button" className="link" disabled={busy} onClick={remove}>Remove this night</button>}</form>
  );
}

const day = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
/** The last seven full days, next to the seven before. */
export function WeekCard({ stats, sleep }) {
  const { now, before } = weekSummary({ series: stats.series, weights: stats.weights, sleep, today: todayStr() });
  if (!now.logged && !now.nights) return <section className="slab"><h2>Your last week</h2><p className="empty">Log a few days and a summary of your week appears here.</p></section>;
  const was = (v, text) => (v === null || (!before.logged && !before.nights) ? null : `${text} the week before`);
  const rows = [
    now.steps !== null && ['Steps a day', num(now.steps), was(before.steps, num(before.steps ?? 0)), `goal met on ${plural(now.walked, 'day')}`],
    now.logged > 0 && ['Workouts', num(now.workouts), was(before.workouts, num(before.workouts)), now.minutes ? `${num(now.minutes)} minutes` : null],
    now.kcal !== null && ['Calories a day', num(now.kcal), was(before.kcal, num(before.kcal ?? 0)), `from ${plural(now.fed, 'day')} with food`],
    now.water !== null && ['Water a day', `${Math.round(now.water * 10) / 10} glasses`, was(before.water, `${Math.round((before.water ?? 0) * 10) / 10}`)],
    now.sleep !== null && ['Sleep a night', sleepText(Math.round(now.sleep)), was(before.sleep, sleepText(Math.round(before.sleep ?? 0))), `from ${plural(now.nights, 'night')}`],
    now.weight !== null && ['Weight', `${now.weight > 0 ? '+' : ''}${now.weight} kg`],
  ].filter(Boolean);
  return (
    <section className="slab"><header className="slab-head"><h2>Your last week</h2><span>{day(now.from)} to {day(now.to)}</span></header>
      <dl className="week-facts">{rows.map(([label, value, prev, more]) => <div key={label}><dt>{label}</dt><dd>{value}</dd><p>{[more, prev].filter(Boolean).join(', ')}</p></div>)}</dl>
      {now.perfect > 0 && <p className="note">You met all four goals on {plural(now.perfect, 'day')}.</p>}</section>
  );
}
