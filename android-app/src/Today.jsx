import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Flame, Play, Trash2 } from 'lucide-react';
import Dais from './Dais.jsx';
import Figure from './Figure.jsx';
import { MacroBar } from './Food.jsx';
import { addDays, dayLabel, fmtDate, num, plural, todayStr } from './lib.js';
import { SleepCard } from './Sleep.jsx';
import { about, plannedFor } from './Routines.jsx';
import { findWorkout } from '../shared/exercises.js';
import { Counting, countingState } from './Counting.jsx';

export const describe = (w) => (w.items ? `${w.items.length} moves` : w.mode === 'reps' ? `${w.sets} × ${w.amount} reps` : w.amount >= 300 ? `${w.amount / 60} min` : `${w.sets} × ${w.amount} s`);

export function DateNav({ date, setDate }) {
  return (
    <div className="datenav">
      <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={19} /></button>
      <span title={fmtDate(date)}>{dayLabel(date)}</span>
      <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= todayStr()} aria-label="Next day"><ChevronRight size={19} /></button>
    </div>
  );
}

export function WorkoutLog({ day, change }) {
  return (
    <ul className="log"><AnimatePresence initial={false}>
      {day.workouts.map((w) => (
        <motion.li layout key={w.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}>
          <Figure id={w.type} size={40} /><span className="log-name">{findWorkout(w.type)?.name ?? w.type}<small>{[w.detail, `${num(w.minutes)} min`].filter(Boolean).join(', ')}</small></span><b>{num(w.kcal)} kcal</b>
          <button className="icon-btn quiet" aria-label={`Remove ${findWorkout(w.type)?.name}`} onClick={() => change('DELETE', `/workouts/${w.id}`, undefined, 'Workout removed')}><Trash2 size={16} /></button>
        </motion.li>
      ))}
    </AnimatePresence></ul>
  );
}

export default function Today(ctx) {
  const { user, records, day, date, setDate, stats, open, play, change } = ctx;
  const h = new Date().getHours();
  const n = Object.values(day.progress).filter((g) => g.done).length;
  const line = n === 4 ? 'All four goals complete. The throne is yours.' : n === 0 ? 'Four steps to the throne. Take the first.' : `${n} of 4 goals complete.`;
  const due = plannedFor(date, user, records);
  const plan = user.favorites.map(findWorkout).filter(Boolean);
  const isToday = date === todayStr();
  return (
    <>
      <Dais {...ctx}>
        <div className="hall-copy">
          <DateNav date={date} setDate={setDate} />
          <h1>{isToday ? `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${user.name}` : fmtDate(date)}</h1>
          <p>{line}</p>
        </div>
        <a className={`streak ${stats?.streak ? 'on' : ''}`} href="#progress"><Flame size={20} /><b>{stats?.streak ?? 0}</b><span>day streak</span></a>
      </Dais>
      {['off', 'blocked', 'lost'].includes(countingState(ctx.counting)) && <div className="nudge slab"><Counting {...ctx} /></div>}
      <div className="two">
        <section className="slab">
          <header className="slab-head"><h2>{day.workout_goal ? 'Your workouts' : 'Rest day'}</h2><a className="link" href="#workouts">All workouts</a></header>
          {!day.workout_goal && <p className="note">No workout is due. Anything you do still counts toward your totals.</p>}
          <WorkoutLog day={day} change={change} />
          {due && <ul className="plan due"><li><button onClick={() => play(due)}><Figure id={due.own ? due.items[0].ex || 'custom' : due.id} size={52} /><span className="log-name">{due.name}<small>Planned for {isToday ? 'today' : 'this day'}: {about(due)}</small></span><span className="play"><Play size={16} fill="currentColor" /> Start</span></button></li></ul>}
          <ul className="plan">{plan.map((w) => (
            <li key={w.id}><button onClick={() => play(w)}><Figure id={w.id} size={52} /><span className="log-name">{w.name}<small>{describe(w)}</small></span><span className="play"><Play size={16} fill="currentColor" /> Start</span></button></li>
          ))}</ul>
        </section>
        <section className="slab">
          <header className="slab-head"><h2>Food</h2><button className="link" onClick={() => open('food')}>Add food</button></header>
          <MacroBar day={day} user={user} />
          {day.foods.length ? <ul className="log compact">{day.foods.slice(-5).map((x) => <li key={x.id}><span className="log-name">{x.name}<small>{x.meal}{x.portion && `, ${x.portion}`}</small></span><b>{num(x.kcal)} kcal</b></li>)}</ul>
            : <p className="empty">Nothing logged yet. Take a photo of your next meal, or search for it by name.</p>}
          <p className="burn"><Flame size={17} /> {plural(day.burned, 'kcal', 'kcal')} burned from steps and workouts (estimate)</p>
        </section>
      </div>
      <SleepCard {...ctx} />
    </>
  );
}
