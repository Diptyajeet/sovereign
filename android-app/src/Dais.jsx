import { motion } from 'motion/react';
import { Check, Dumbbell, Footprints, GlassWater, Plus, Utensils } from 'lucide-react';
import { CountUp } from './ui.jsx';
import { num } from './lib.js';

function Throne({ lit }) {
  const slide = (x) => ({ initial: { opacity: 0, x }, animate: { opacity: 1, x: 0 }, transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.1 } });
  return (
    <svg className={`throne ${lit ? 'lit' : ''}`} viewBox="0 0 520 300" aria-hidden="true">
      <defs>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dc93" /><stop offset=".35" stopColor="#d9a63a" /><stop offset=".62" stopColor="#b17f1d" /><stop offset="1" stopColor="#e6bb56" /></linearGradient>
        <linearGradient id="goldDark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c48f27" /><stop offset="1" stopColor="#8a6114" /></linearGradient>
        <linearGradient id="stone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#d4d8de" /><stop offset=".5" stopColor="#fbfcfd" /><stop offset="1" stopColor="#dfe2e7" /></linearGradient>
        <linearGradient id="stoneShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eceef1" /><stop offset="1" stopColor="#bfc4cc" /></linearGradient>
        <radialGradient id="halo"><stop offset="0" stopColor="#f3cf73" stopOpacity=".85" /><stop offset="1" stopColor="#f3cf73" stopOpacity="0" /></radialGradient>
        <pattern id="fret" width="18" height="24" patternUnits="userSpaceOnUse"><path d="M9 1 17 12 9 23 1 12zM9 7l4 5-4 5-4-5zM0 0l3 4M18 0l-3 4M0 24l3-4M18 24l-3-4" fill="none" stroke="#7b5510" strokeWidth="1.100" /></pattern>
      </defs>
      <ellipse className="halo" cx="260" cy="130" rx="250" ry="170" fill="url(#halo)" />
      <motion.g {...slide(-36)}>
        <path d="M150 300V70l42-52 26 18v264z" fill="url(#stoneShade)" /><path d="M150 300V70l42-52v282z" fill="url(#stone)" />
        <path d="M214 0 232 0V196L196 128 176 62z" fill="url(#gold)" /><path d="M232 0V196L214 60z" fill="url(#goldDark)" />
        <path d="M136 108l12-8v86l-12-10z" fill="url(#gold)" />
      </motion.g>
      <motion.g {...slide(36)}>
        <path d="M370 300V70l-42-52-26 18v264z" fill="url(#stoneShade)" /><path d="M370 300V70l-42-52v282z" fill="url(#stone)" />
        <path d="M306 0 288 0V196L324 128 344 62z" fill="url(#goldDark)" /><path d="M288 0V196L306 60z" fill="url(#gold)" />
        <path d="M384 108l-12-8v86l12-10z" fill="url(#goldDark)" />
      </motion.g>
      <path d="M232 40 260 14l28 26v210h-56z" fill="url(#stone)" />
      <path d="M239 48 260 28l21 20v196h-42z" fill="url(#gold)" /><path d="M239 48 260 28l21 20v196h-42z" fill="url(#fret)" />
      <path d="M260 60l11 16-11 16-11-16z" fill="#fdf3d2" stroke="#8a6114" strokeWidth="1.500" className="gem" />
      <path d="M192 196h26v104h-26zM302 196h26v104h-26z" fill="url(#stone)" /><path d="M186 188h38v10h-38zM296 188h38v10h-38z" fill="url(#gold)" />
      <path d="M218 236h84v64h-84z" fill="url(#stoneShade)" /><path d="M214 228h92v11h-92z" fill="url(#gold)" />
      <path d="M232 258h56M232 270h56" stroke="#b9bfc8" strokeWidth="1.500" />
    </svg>
  );
}

function Step({ i, icon: Icon, name, goal, value, unit, sub, onOpen, quick, quickLabel, full }) {
  return (
    <motion.div className={`step s${i} ${goal.done ? 'done' : ''}`} initial={{ opacity: 0, y: 46 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 + i * 0.09, type: 'spring', damping: 22, stiffness: 150 }}>
      <span className="tread" />
      <span className="nosing"><motion.span className="gild" initial={{ scaleX: 0 }} animate={{ scaleX: goal.ratio }} transition={{ delay: 0.35 + i * 0.09, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} /></span>
      <div className="riser">
        <button className="step-main" onClick={onOpen}>
          <span className="step-icon">{goal.done ? <motion.span key="c" initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 12 }}><Check size={18} strokeWidth={3} /></motion.span> : <Icon size={19} />}</span>
          <span className="step-name">{name}<small>{sub}</small></span>
          <span className="step-value"><b><CountUp value={value} /></b>{full && <> / {num(full)}</>} <span>{unit}</span></span>
        </button>
        <button className="step-add" onClick={quick} aria-label={quickLabel} title={quickLabel}><Plus size={18} /></button>
      </div>
    </motion.div>
  );
}

export default function Dais({ day, children, open, addSteps, addWater, autoSteps }) {
  const p = day.progress;
  const lit = Object.values(p).every((g) => g.done);
  const left = Math.max(0, day.steps_goal - day.steps);
  const kcalLeft = day.calorie_goal - day.totals.kcal;
  return (
    <section className={`hall ${lit ? 'lit' : ''}`} aria-label="Daily goals">
      <div className="hall-top">{children}<Throne lit={lit} /></div>
      <div className="steps">
        <Step i={0} icon={Footprints} name="Walk" goal={p.walk} value={day.steps} full={day.steps_goal} unit="steps" sub={p.walk.done ? 'Goal reached' : `${num(left)} to go`} onOpen={() => open('steps')} quick={() => (autoSteps ? open('steps') : addSteps(500))} quickLabel={autoSteps ? 'Add steps your phone missed' : 'Add 500 steps'} />
        <Step i={1} icon={Dumbbell} name="Workouts" goal={p.train} value={day.workouts.length} full={day.workout_goal || null} unit={day.workout_goal ? 'done' : 'logged'} sub={day.workout_goal === 0 ? 'Rest day' : p.train.done ? 'Goal reached' : `${day.workout_goal - day.workouts.length} to go`} onOpen={() => open('workout')} quick={() => open('workout')} quickLabel="Log a workout" />
        <Step i={2} icon={GlassWater} name="Water" goal={p.water} value={day.water} full={day.water_goal} unit="glasses" sub={p.water.done ? 'Goal reached' : `${day.water_goal - day.water} to go`} onOpen={() => open('water')} quick={() => addWater(1)} quickLabel="Add a glass of water" />
        <Step i={3} icon={Utensils} name="Food" goal={p.food} value={day.totals.kcal} full={day.calorie_goal} unit="kcal" sub={p.food.over ? <em className="over">{num(-kcalLeft)} over target</em> : p.food.done ? 'On target' : `${num(kcalLeft)} left`} onOpen={() => open('food')} quick={() => open('food')} quickLabel="Add food" />
      </div>
    </section>
  );
}
