import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Play, Plus, Trash2, Trophy, X } from 'lucide-react';
import { Field, Layer, Segmented, Sheet } from './ui.jsx';
import { api, clock, fmtDate, num, plural } from './lib.js';
import { EXERCISES, OWN, ROUTINES, burnKcal, findWorkout } from '../shared/exercises.js';
import { bestSet, lastSets, newRecords, progress, setText } from '../shared/lifts.js';
import { newId } from '../shared/records.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const byWeek = (a, b) => (a + 6) % 7 - (b + 6) % 7;
const short = (d) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });

export const routinesOf = (records) => Object.entries(records).filter(([k]) => k.startsWith('routine:')).map(([k, r]) => ({ ...r, id: k.slice(8), own: true })).sort((a, b) => a.name.localeCompare(b.name));
/** What the weekly plan has for a date, on training days only. */
export function plannedFor(date, user, records) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); if (!user.training_days.includes(day)) return null;
  const id = records['week:me']?.days.find((x) => x.day === day)?.routine;
  return id ? ROUTINES.find((r) => r.id === id) ?? routinesOf(records).find((r) => r.id === id) ?? null : null;
}
export const about = (r) => (r.own ? r.items.map((i) => i.name) : r.items.map((i) => findWorkout(i).name)).join(', ');

/** Own routines, the plan for the week and personal records, on the Workouts page. */
export function Training(ctx) {
  const { records, saveRecord, user, play, failed, player, toast } = ctx;
  const [editing, setEditing] = useState(null);
  const [shown, setShown] = useState(null);
  const [lifts, setLifts] = useState({});
  const load = useCallback(() => api('GET', '/records/lift').then(setLifts).catch(failed), [failed]);
  useEffect(() => { if (!player) load(); }, [player, load, records]);
  const mine = routinesOf(records); const week = records['week:me']?.days ?? []; const list = progress(lifts);
  const pick = (day, routine) => saveRecord('week', 'me', { days: [...week.filter((x) => x.day !== day), ...(routine ? [{ day, routine }] : [])] });
  return (
    <>
      <div className="two">
        <section className="slab"><header className="slab-head"><h2>Your routines</h2><button type="button" className="link" onClick={() => setEditing({ name: '', items: [] })}>New routine</button></header>
          {mine.length ? <ul className="log">{mine.map((r) => (
            <li key={r.id}><span className="log-name">{r.name}<small>{about(r)}</small></span><button type="button" className="link" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>Edit</button><button type="button" className="btn" aria-label={`Start ${r.name}`} onClick={() => play(r)}><Play size={15} fill="currentColor" /> Start</button></li>))}</ul>
            : <p className="empty">Build your own routine with sets, reps and weights. Your numbers from last time are filled in for you.</p>}
        </section>
        <section className="slab"><header className="slab-head"><h2>Weekly plan</h2><a className="link" href="#settings">Training days</a></header>
          <ul className="week">{[...user.training_days].sort(byWeek).map((d) => (
            <li key={d}><label htmlFor={`week-${d}`}>{DAYS[d]}</label><select id={`week-${d}`} value={week.find((x) => x.day === d)?.routine ?? ''} onChange={(e) => pick(d, e.target.value)}>
              <option value="">No routine</option>{[...ROUTINES, ...mine].map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></li>))}</ul>
          <p className="note">The routine for the day appears on the Today page. Other days are rest days.</p>
        </section>
      </div>
      <section className="slab"><header className="slab-head"><h2>Personal records</h2>{list.length > 0 && <span>{plural(Object.keys(lifts).length, 'session')}</span>}</header>
        {list.length ? <ul className="log records">{list.map((e) => <li key={e.key}><button type="button" onClick={() => setShown(e.key)}><Trophy size={17} /><span className="log-name">{e.name}<small>{short(e.best.date)}</small></span><b>{setText(e.best, e.mode)}</b></button></li>)}</ul>
          : <p className="empty">Finish one of your own routines and your best sets appear here.</p>}
      </section>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit routine' : 'New routine'}>{editing && <Editor routine={editing} saveRecord={saveRecord} week={week} close={() => setEditing(null)} />}</Sheet>
      <Sheet open={!!shown} onClose={() => setShown(null)} title={list.find((e) => e.key === shown)?.name ?? 'Record'}>{shown && list.some((e) => e.key === shown) && <Exercise e={list.find((x) => x.key === shown)} lifts={lifts} remove={async (id) => { if (await saveRecord('lift', id, null)) { toast('Session removed from your records'); load(); } }} />}</Sheet>
    </>
  );
}

const whole = (v, max) => Math.min(max, Number(v.replace(/\D/g, '')) || 0);
/** A small number box that may be empty while typing. */
function Num({ label, value, onChange, decimal, max }) {
  const [text, setText] = useState(null);
  return <label className="num"><span>{label}</span><input inputMode={decimal ? 'decimal' : 'numeric'} value={text ?? String(value)} onFocus={(e) => { setText(String(value)); const t = e.target; requestAnimationFrame(() => t.select()); }} onBlur={() => setText(null)}
    onChange={(e) => { const v = e.target.value.replace(',', '.'); setText(v); onChange(decimal ? Math.min(max, Math.round((parseFloat(v) || 0) * 100) / 100) : whole(v, max)); }} /></label>;
}

function Editor({ routine, saveRecord, week, close }) {
  const [name, setName] = useState(routine.name);
  const [items, setItems] = useState(() => routine.items.map((i) => ({ ...i, key: Math.random() })));
  const [own, setOwn] = useState(''); const [mode, setMode] = useState('reps');
  const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  const add = (i) => setItems((x) => (x.length < 15 ? [...x, { ...i, key: Math.random() }] : x));
  const edit = (key, p) => setItems((x) => x.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const move = (n, by) => setItems((x) => { const y = [...x]; [y[n], y[n + by]] = [y[n + by], y[n]]; return y; });
  const bad = !name.trim() || !items.length || items.some((i) => i.sets < 1 || i.amount < 1);
  const save = async () => { setBusy(true); if (await saveRecord('routine', routine.id ?? newId(), { name: name.trim(), items: items.map(({ key, ...i }) => i) })) close(); else setBusy(false); };
  const remove = async () => {
    setBusy(true);
    if (await saveRecord('routine', routine.id, null)) { if (week.some((x) => x.routine === routine.id)) await saveRecord('week', 'me', { days: week.filter((x) => x.routine !== routine.id) }); close(); } else setBusy(false);
  };
  return (
    <div className="stack">
      <Field label="Name" maxLength={40} placeholder="Push day" value={name} onChange={(e) => setName(e.target.value)} />
      {items.length > 0 && <ul className="moves">{items.map((i, n) => (
        <li key={i.key}><header><b>{i.name}</b><button type="button" className="icon-btn quiet" aria-label={`Move ${i.name} up`} disabled={n === 0} onClick={() => move(n, -1)}><ArrowUp size={16} /></button><button type="button" className="icon-btn quiet" aria-label={`Move ${i.name} down`} disabled={n === items.length - 1} onClick={() => move(n, 1)}><ArrowDown size={16} /></button><button type="button" className="icon-btn quiet" aria-label={`Remove ${i.name}`} onClick={() => setItems((x) => x.filter((y) => y.key !== i.key))}><Trash2 size={16} /></button></header>
          <div className="nums"><Num label="Sets" max={10} value={i.sets} onChange={(sets) => edit(i.key, { sets })} /><Num label={i.mode === 'time' ? 'Seconds' : 'Reps'} max={3600} value={i.amount} onChange={(amount) => edit(i.key, { amount })} /><Num label="Weight (kg)" decimal max={1000} value={i.kg} onChange={(kg) => edit(i.key, { kg })} /></div></li>))}</ul>}
      <div className="group"><span className="group-label">Add an exercise</span><div className="options">{EXERCISES.map((e) => <button type="button" key={e.id} disabled={items.length >= 15} onClick={() => add({ ex: e.id, name: e.name, mode: e.mode, sets: e.sets, amount: e.amount, kg: 0 })}>{e.name}</button>)}</div></div>
      <div className="group own-move"><Field label="Or your own exercise" maxLength={40} placeholder="Bench press" value={own} onChange={(e) => setOwn(e.target.value)} />
        <Segmented label="Counted in" value={mode} onChange={setMode} options={[['reps', 'Reps'], ['time', 'Seconds']]} />
        <button type="button" className="btn" disabled={!own.trim() || items.length >= 15} onClick={() => { add({ ex: '', name: own.trim(), mode, sets: 3, amount: mode === 'time' ? 30 : 10, kg: 0 }); setOwn(''); }}><Plus size={16} /> Add</button></div>
      <button type="button" className="btn gold wide" disabled={busy || bad} onClick={save}>Save routine</button>
      {routine.id && (sure ? <div className="row"><button type="button" className="btn danger" disabled={busy} onClick={remove}>Delete this routine</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep it</button></div> : <button type="button" className="link" onClick={() => setSure(true)}>Delete this routine</button>)}
    </div>
  );
}

/** Progress for one exercise: its best sets and the best set of each day. */
function Exercise({ e, lifts, remove }) {
  const [on, setOn] = useState(null); const [sure, setSure] = useState(null);
  const weighted = e.points.some((p) => p.kg > 0); const val = (p) => (weighted ? p.kg : p.n); const unit = weighted ? 'kg' : e.mode === 'time' ? 's' : 'reps';
  const W = 600; const H = 170; const lo = Math.min(...e.points.map(val)); const hi = Math.max(...e.points.map(val)); const pad = Math.max(1, (hi - lo) * 0.15);
  const t = (p) => Date.parse(p.date); const span = t(e.points.at(-1)) - t(e.points[0]);
  const pts = e.points.map((p) => [span ? 12 + ((t(p) - t(e.points[0])) / span) * (W - 24) : W / 2, H - ((val(p) - lo + pad) / (hi - lo + 2 * pad)) * H]);
  const cur = e.points[on ?? e.points.length - 1];
  const days = Object.entries(lifts).map(([k, s]) => ({ id: k.slice(5), date: s.date, name: s.name, sets: s.items.filter((m) => m.mode === e.mode && (m.ex || m.name.trim().toLowerCase()) === e.id).flatMap((m) => m.sets) })).filter((x) => x.sets.length).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="stack">
      <dl className="facts"><div><dt>Best set</dt><dd>{setText(e.best, e.mode)}</dd></div>{weighted && e.oneRep > 0 && <div><dt>Estimated one-rep best</dt><dd>{num(e.oneRep)} kg</dd></div>}</dl>
      <div className="chart"><p className="note">{short(cur.date)}: {setText(cur, e.mode)}</p>
        <svg className="line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Best set of each day in ${unit}, from ${val(e.points[0])} to ${val(e.points.at(-1))}`} onPointerLeave={() => setOn(null)} onPointerMove={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); const x = ((ev.clientX - r.left) / r.width) * W; setOn(pts.reduce((b, p, i) => (Math.abs(p[0] - x) < Math.abs(pts[b][0] - x) ? i : b), 0)); }}>
          {[0.02, 0.5, 0.98].map((y) => <line key={y} x1="0" x2={W} y1={y * H} y2={y * H} className="grid-line" />)}
          <polyline points={pts.map((p) => p.join(',')).join(' ')} /><circle cx={pts[on ?? pts.length - 1][0]} cy={pts[on ?? pts.length - 1][1]} r="6" /></svg>
        <div className="xaxis" aria-hidden="true"><span>{short(e.points[0].date)}</span>{e.points.length > 1 && <span>{short(e.points.at(-1).date)}</span>}</div>
        {e.points.length === 1 && <p className="note">One day so far. The line appears with your second.</p>}</div>
      <ul className="log">{days.slice(0, 60).map((x) => (
        <li key={x.id}><span className="log-name">{short(x.date)}<small>{x.name}: {x.sets.map((s) => setText(s, e.mode)).join(', ')}</small></span>
          {sure === x.id ? <span className="row"><button type="button" className="btn danger" onClick={() => remove(x.id)}>Delete</button><button type="button" className="btn" onClick={() => setSure(null)}>Keep</button></span> : <button type="button" className="icon-btn quiet" aria-label={`Delete the session of ${short(x.date)}`} onClick={() => setSure(x.id)}><Trash2 size={16} /></button>}</li>))}</ul>
      <p className="note">Deleting a session removes all of its sets from your records. The workout itself stays in your diary.{weighted ? ' The one-rep best is an estimate (Epley formula). Do not test it without help.' : ''}</p>
    </div>
  );
}

/** Works through one of the person's own routines, set by set. */
export function LiftPlayer({ workout, close, log, user, date, saveRecord, toast, failed }) {
  const [items, setItems] = useState(null); const [lifts, setLifts] = useState({});
  const [secs, setSecs] = useState(0); const [leaving, setLeaving] = useState(false); const [saving, setSaving] = useState(false);
  const began = useRef(Date.now()); const id = useRef(newId());
  useEffect(() => {
    let on = true;
    const fill = (all) => { if (!on) return; setLifts(all); setItems(workout.items.map((m) => { const last = lastSets(all, m); return { ...m, last, rows: Array.from({ length: m.sets }, (_, i) => { const s = last?.[Math.min(i, last.length - 1)]; return { n: s?.n ?? m.amount, kg: s?.kg ?? m.kg, done: false }; }) }; })); };
    api('GET', '/records/lift').then(fill, (e) => { failed(e); fill({}); });
    return () => { on = false; };
  }, [workout, failed]);
  useEffect(() => { const i = setInterval(() => setSecs(Math.round((Date.now() - began.current) / 1000)), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { let lock; let off = false; navigator.wakeLock?.request('screen').then((l) => { if (off) l.release(); else lock = l; }).catch(() => {}); return () => { off = true; lock?.release(); }; }, []);
  const row = (m, r, p) => setItems((x) => x.map((i, a) => (a === m ? { ...i, rows: i.rows.map((s, b) => (b === r ? { ...s, ...p } : s)) } : i)));
  const more = (m, by) => setItems((x) => x.map((i, a) => (a === m ? { ...i, rows: by > 0 ? [...i.rows, { ...i.rows.at(-1), done: false }] : i.rows.slice(0, -1) } : i)));
  const done = (items ?? []).map(({ ex, name, mode, rows }) => ({ ex, name, mode, sets: rows.filter((s) => s.done && s.n > 0).map(({ n, kg }) => ({ n, kg })) })).filter((m) => m.sets.length);
  const count = done.reduce((n, m) => n + m.sets.length, 0); const minutes = Math.min(600, Math.max(1, Math.round(secs / 60)));
  const save = async () => {
    setSaving(true); const session = { date, name: workout.name, items: done };
    if (await saveRecord('lift', id.current, session) && await log('workouts', { type: OWN.id, minutes, detail: `${workout.name}, ${plural(count, 'set')}` }, 'Workout saved')) {
      for (const r of newRecords(lifts, session).slice(0, 2)) toast(`New record: ${r.name} ${setText(r, r.mode)}`, 'gold');
      close();
    } else setSaving(false);
  };
  const quit = () => (count ? setLeaving(true) : close());
  return (
    <Layer className="player" onClose={leaving ? () => setLeaving(false) : quit} label={workout.name}>
      <div className="player-in lift">
        <header><button type="button" className="icon-btn" onClick={quit} aria-label="Close workout"><X size={22} /></button><h2>{workout.name}</h2><span className="player-clock">{clock(secs)}</span></header>
        {leaving ? <div className="player-mid"><h2>End this workout?</h2><p>{plural(count, 'set')} finished in {plural(minutes, 'minute')}.</p><div className="stack"><button type="button" className="btn gold wide" onClick={() => setLeaving(false)}>Keep going</button><button type="button" className="btn wide" disabled={saving} onClick={save}>Save and end</button><button type="button" className="btn danger wide" onClick={close}>Leave without saving</button></div></div>
          : <>{(items ?? []).map((m, a) => (
            <section className="slab" key={a}><header className="slab-head"><h3>{m.name}</h3>{m.last && <span>Last time: {setText(bestSet(m.last), m.mode)}</span>}</header>
              <ol className="sets">{m.rows.map((s, b) => (
                <li key={b} className={s.done ? 'done' : ''}><span aria-hidden="true">{b + 1}</span><Num label={m.mode === 'time' ? 'Seconds' : 'Reps'} max={7200} value={s.n} onChange={(n) => row(a, b, { n })} /><Num label="kg" decimal max={1000} value={s.kg} onChange={(kg) => row(a, b, { kg })} />
                  <button type="button" className="tick" aria-pressed={s.done} aria-label={`Set ${b + 1} of ${m.name} done`} disabled={!s.n} onClick={() => row(a, b, { done: !s.done })}><Check size={20} /></button></li>))}</ol>
              <div className="row start">{m.rows.length < 10 && <button type="button" className="link" onClick={() => more(a, 1)}>Add a set</button>}{m.rows.length > 1 && !m.rows.at(-1).done && <button type="button" className="link" onClick={() => more(a, -1)}>Remove a set</button>}</div></section>))}
            <button type="button" className="btn gold wide sticky" disabled={!count || saving} onClick={save}>{count ? `Finish: ${plural(count, 'set')}, about ${num(burnKcal(OWN.met, user.weight_kg ?? 70, minutes))} kcal` : 'Tick a set when it is done'}</button></>}
      </div>
    </Layer>
  );
}
