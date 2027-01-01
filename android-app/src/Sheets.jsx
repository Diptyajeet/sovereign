import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Footprints, Minus, Play, Plus, Square } from 'lucide-react';
import { Segmented, Sheet, Stepper } from './ui.jsx';
import { api, clock, num, plural, todayStr } from './lib.js';
import { Counting } from './Counting.jsx';
import { ALL_WORKOUTS, findWorkout } from '../shared/exercises.js';

const PACES = [['95', 'Easy'], ['110', 'Brisk'], ['130', 'Fast']];
function useTick(on) { const [, set] = useState(0); useEffect(() => { if (!on) return undefined; const i = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(i); }, [on]); }
// A forgotten timer should not log a marathon, so a single walk is capped at four hours.
const walkSeconds = (w) => Math.min(4 * 3600, Math.max(0, (Date.now() - w.start) / 1000));
const walkSteps = (w) => Math.round((walkSeconds(w) / 60) * w.pace);

export function WalkPill({ walk, open }) {
  useTick(!!walk);
  return <AnimatePresence>{walk && <motion.button className="walk-pill" onClick={() => open('steps')} initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }}><Footprints size={18} /> Walking {clock(walkSeconds(walk))}<b>~{num(walkSteps(walk))} steps</b></motion.button>}</AnimatePresence>;
}

export function StepsSheet({ isOpen, close, addSteps, day, date, walk, setWalk, change, autoSteps, counting, setCounting, toast }) {
  const [custom, setCustom] = useState('');
  const [pace, setPace] = useState('110');
  useTick(isOpen && !!walk);
  const isToday = date === todayStr();
  const n = Math.round(Number(custom));
  const add = async (e) => { e.preventDefault(); if (n && await addSteps(n)) { setCustom(''); close(); } };
  const stop = async () => {
    const s = walkSteps(walk);
    if (s < 1) { setWalk(null); return; }
    if (await change('POST', `/day/${todayStr()}/steps`, { delta: s }, `Walk saved: ${plural(s, 'step')}`)) { setWalk(null); close(); }
  };
  return (
    <Sheet open={isOpen} onClose={close} title="Walking">
      <div className="big-num">{num(day.steps)}<small>of {num(day.steps_goal)} steps</small></div>
      {isToday && <Counting counting={counting} setCounting={setCounting} toast={toast} />}
      {day.auto > 0 && <dl className="facts"><div><dt>{isToday && counting?.source === 'health' ? 'From Health Connect' : 'Counted by phone'}</dt><dd>{num(day.auto)}</dd></div><div><dt>Added by you</dt><dd>{num(day.manual)}</dd></div></dl>}
      {autoSteps && <h3>Add steps your phone missed</h3>}
      <div className="chips">{[500, 1000, 2500, 5000].map((v) => <button key={v} className="btn" onClick={() => addSteps(v)}>+{num(v)}</button>)}</div>
      <form className="inline" onSubmit={add}><input aria-label="Steps to add" inputMode="text" enterKeyHint="done" placeholder="Steps from a watch" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d-]/g, ''))} /><button className="btn gold" disabled={!n || Math.abs(n) > 100000}>Add steps</button></form>
      <p className="note">Added too many? Enter a minus number, such as -500.</p>
      {((isToday && !autoSteps) || walk) && <div className="walkbox">
        <h3>Walk timer</h3>
        {walk ? <><div className="big-num">{clock(walkSeconds(walk))}<small>~{num(walkSteps(walk))} steps</small></div><div className="row"><button className="btn gold" onClick={stop}><Square size={15} fill="currentColor" /> Finish and save</button><button className="btn" onClick={() => setWalk(null)}>Discard</button></div></>
          : <><Segmented label="Pace" options={PACES} value={pace} onChange={setPace} /><button className="btn wide" onClick={() => setWalk({ start: Date.now(), pace: Number(pace) })}><Play size={16} fill="currentColor" /> Start walking</button><p className="note">Estimates steps from your time and pace ({pace} steps a minute). It keeps running if you close the app.</p></>}
      </div>}
    </Sheet>
  );
}

export function WaterSheet({ isOpen, close, day, addWater }) {
  return (
    <Sheet open={isOpen} onClose={close} title="Water">
      <div className="big-num">{day.water}<small>of {plural(day.water_goal, 'glass', 'glasses')}, {(day.water * 0.25).toFixed(2).replace(/0$/, '')} litres</small></div>
      <div className="glasses" aria-hidden="true">{Array.from({ length: Math.max(day.water_goal, day.water) }, (_, i) => <span key={i}><motion.i initial={false} animate={{ scaleY: i < day.water ? 1 : 0 }} transition={{ type: 'spring', damping: 16, stiffness: 160 }} /></span>)}</div>
      <div className="row"><button className="btn" disabled={!day.water} onClick={() => addWater(-1)}><Minus size={17} /> Remove one</button><button className="btn gold" onClick={() => addWater(1)}><Plus size={17} /> Add a glass</button></div>
    </Sheet>
  );
}

export function WorkoutSheet({ isOpen, close, user, log, play }) {
  const [type, setType] = useState(user.favorites[0]);
  const [minutes, setMinutes] = useState(20);
  const save = async () => { if (await log('workouts', { type, minutes }, 'Workout saved')) close(); };
  return (
    <Sheet open={isOpen} onClose={close} title="Add a workout" footer={<><button className="btn" onClick={() => { close(); play(findWorkout(type)); }}><Play size={16} fill="currentColor" /> Start guided</button><button className="btn gold" onClick={save}>Log {minutes} min</button></>}>
      <div className="options">{ALL_WORKOUTS.map((w) => <button key={w.id} aria-pressed={w.id === type} onClick={() => setType(w.id)}>{w.name}</button>)}</div>
      <Stepper label="Minutes" value={minutes} onChange={setMinutes} step={5} min={1} max={600} />
    </Sheet>
  );
}

export function WeightSheet({ isOpen, close, user, setUser, toast, failed, refreshStats }) {
  const [kg, setKg] = useState('');
  const v = Number(kg.replace(',', '.'));
  const save = async (e) => { e.preventDefault(); try { setUser(await api('POST', '/weight', { date: todayStr(), kg: v })); refreshStats(); toast('Weight saved'); setKg(''); close(); } catch (err) { failed(err); } };
  return <Sheet open={isOpen} onClose={close} title="Log weight"><form className="inline" onSubmit={save}><input aria-label="Weight in kilograms" inputMode="decimal" placeholder={`${user.weight_kg} kg`} value={kg} onChange={(e) => setKg(e.target.value)} /><button className="btn gold" disabled={!v}>Save weight</button></form></Sheet>;
}
