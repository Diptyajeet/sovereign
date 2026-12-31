import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play } from 'lucide-react';
import Figure from './Figure.jsx';
import { Segmented } from './ui.jsx';
import { DateNav, WorkoutLog, describe } from './Today.jsx';
import { Training } from './Routines.jsx';
import { EXERCISES, ROUTINES, findWorkout } from '../shared/exercises.js';

const GROUPS = ['All', 'Upper body', 'Lower body', 'Core', 'Cardio', 'Full body', 'Mobility'];
export default function Workouts(ctx) {
  const { play, day, change, date, setDate, open } = ctx;
  const [group, setGroup] = useState('All');
  const [hover, setHover] = useState(null);
  const list = EXERCISES.filter((w) => group === 'All' || w.group === group);
  const wake = (id) => ({ onPointerEnter: () => setHover(id), onPointerLeave: () => setHover(null), onFocus: () => setHover(id), onBlur: () => setHover(null) });
  return (
    <>
      <header className="page-head"><h1>Workouts</h1><DateNav date={date} setDate={setDate} /></header>
      <div className="routines">{ROUTINES.map((r) => (
        <button key={r.id} className="routine" onClick={() => play(r)} {...wake(r.id)}>
          <Figure id={r.id} size={104} playing={hover === r.id} />
          <span><b>{r.name}</b><small>{r.items.map((i) => findWorkout(i).name).join(', ')}</small><em>{r.blurb}</em></span>
        </button>))}</div>
      <section className="slab">
        <header className="slab-head"><h2>Logged</h2><button className="link" onClick={() => open('workout')}>Log a past workout</button></header>
        {day.workouts.length ? <WorkoutLog day={day} change={change} /> : <p className="empty">No workouts on this day yet. Start one below and it is saved when you finish.</p>}
      </section>
      <Training {...ctx} />
      <h2 className="section">Guided exercises</h2>
      <div className="filter"><Segmented label="Muscle group" value={group} onChange={setGroup} options={GROUPS.map((g) => [g, g])} /></div>
      <motion.ul layout className="library"><AnimatePresence mode="popLayout" initial={false}>
        {list.map((w) => (
          <motion.li layout key={w.id} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }}>
            <button onClick={() => play(w)} {...wake(w.id)}><Figure id={w.id} size={96} playing={hover === w.id} /><b>{w.name}</b><small>{w.group}, {describe(w)}</small><i className="play"><Play size={14} fill="currentColor" /> Start</i></button>
          </motion.li>))}
      </AnimatePresence></motion.ul>
    </>
  );
}
