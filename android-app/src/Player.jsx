import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pause, Play, SkipForward, X } from 'lucide-react';
import { Layer, Stepper } from './ui.jsx';
import Figure from './Figure.jsx';
import { buzz, clock, num, phone, plural } from './lib.js';
import { burnKcal, findWorkout } from '../shared/exercises.js';

const REST = 30;
let audio;
function chime(high) {
  try {
    audio ??= new AudioContext(); const t = audio.currentTime; const o = audio.createOscillator(); const g = audio.createGain();
    o.type = 'triangle'; o.frequency.value = high ? 880 : 587; g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.7);
  } catch { /* sound is optional */ }
}

function Ring({ ratio, children }) {
  const c = 2 * Math.PI * 138;
  return (
    <div className="ring"><svg viewBox="0 0 300 300" aria-hidden="true">
      <circle className="ring-bg" cx="150" cy="150" r="138" /><circle className="ring-fg" cx="150" cy="150" r="138" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, ratio)))} />
    </svg>{children}</div>
  );
}

export default function Player({ workout, close, log, user }) {
  const single = !workout.items;
  const [sets, setSets] = useState(workout.sets ?? 3);
  const long = workout.mode === 'time' && workout.amount >= 300;
  const [amount, setAmount] = useState(long ? workout.amount / 60 : workout.amount);
  const queue = useMemo(() => {
    const seconds = long ? amount * 60 : amount;
    if (single) return Array.from({ length: sets }, (_, i) => ({ ex: workout, set: i + 1, sets, amount: seconds }));
    const rounds = Math.min(sets, 5);
    return Array.from({ length: rounds }, (_, r) => workout.items.map((id) => { const ex = findWorkout(id); return { ex, set: r + 1, sets: rounds, amount: ex.amount }; })).flat();
  }, [single, sets, amount, long, workout]);
  const [phase, setPhase] = useState('ready'); // ready, work, rest, done
  const [at, setAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [total, setTotal] = useState(0);
  const [doneSets, setDoneSets] = useState(0);
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const running = (phase === 'work' || phase === 'rest') && !paused && !leaving;

  useEffect(() => {
    if (!running) return undefined;
    let last = Date.now(); // Keeps counting while the phone sleeps, unlike performance.now().
    const i = setInterval(() => { const n = Date.now(); const dt = Math.max(0, n - last) / 1000; last = n; setElapsed((e) => e + dt); setTotal((t) => t + dt); }, 200);
    return () => clearInterval(i);
  }, [running]);
  const awake = phase === 'work' || phase === 'rest';
  useEffect(() => {
    if (!awake) return undefined;
    phone.keepAwake({ on: true });
    return () => { phone.keepAwake({ on: false }); };
  }, [awake]);

  const cur = queue[at];
  const timed = cur.ex.mode === 'time';
  const begin = (i) => { setAt(i); setElapsed(0); setPaused(false); setPhase('work'); chime(true); buzz('strong'); };
  const finishSet = (counted = true) => {
    if (counted) setDoneSets((n) => n + 1);
    setPaused(false); setElapsed(0);
    if (at + 1 >= queue.length) { chime(true); buzz('success'); setPhase('done'); } else { chime(false); buzz('strong'); setPhase('rest'); }
  };
  const step = useRef(); step.current = () => {
    if (phase === 'work' && timed && elapsed >= cur.amount) finishSet();
    else if (phase === 'rest' && elapsed >= REST) begin(at + 1);
  };
  useEffect(() => { step.current(); }, [elapsed]);

  const minutes = Math.min(600, Math.max(1, Math.round(total / 60)));
  const save = async () => {
    setSaving(true);
    const detail = workout.mode === 'reps' ? `${doneSets} × ${amount} reps` : long ? '' : plural(doneSets, 'set');
    if (await log('workouts', { type: workout.id, minutes, detail }, 'Workout saved')) close(); else setSaving(false);
  };
  const quit = () => { if (phase === 'ready' || (phase !== 'done' && doneSets === 0 && total < 20)) close(); else if (phase === 'done') setLeaving(!leaving); else setLeaving(true); };

  let body;
  if (leaving) body = (
    <motion.div key="leave" className="player-mid" {...swap}><h2>End this workout?</h2><p>{plural(doneSets, 'set')} finished in {plural(minutes, 'minute')}.</p>
      <div className="stack"><button className="btn gold wide" onClick={() => setLeaving(false)}>{phase === 'done' ? 'Go back' : 'Keep going'}</button>{doneSets > 0 || total >= 60 ? <button className="btn wide" disabled={saving} onClick={save}>Save and end</button> : null}<button className="btn danger wide" onClick={close}>Discard</button></div></motion.div>);
  else if (phase === 'ready') body = (
    <motion.div key="ready" className="player-mid" {...swap}><Figure id={workout.id} size={190} playing /><h2>{workout.name}</h2><p>{workout.cue ?? workout.blurb}</p>
      <div className="slab player-set">
        {!long && <Stepper label={single ? 'Sets' : 'Rounds'} value={sets} onChange={setSets} min={1} max={single ? 10 : 5} />}
        {single && <Stepper label={workout.mode === 'reps' ? 'Reps per set' : long ? 'Minutes' : 'Seconds per set'} value={amount} onChange={setAmount} step={workout.mode === 'time' ? 5 : 1} min={workout.mode === 'time' ? 5 : 1} max={long ? 180 : workout.mode === 'time' ? 280 : 100} />}
        {!single && <p className="note">{workout.items.map((i) => findWorkout(i)).map((e) => `${e.name} ${e.amount}${e.mode === 'time' ? ' s' : ''}`).join(', ')}</p>}
      </div>
      <button className="btn gold big" onClick={() => begin(0)}><Play size={18} fill="currentColor" /> Begin</button></motion.div>);
  else if (phase === 'done') body = (
    <motion.div key="done" className="player-mid" {...swap}><motion.img src="/icon.svg" alt="" width="96" initial={{ scale: 0.4, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 10 }} /><h2>{workout.name} complete</h2>
      <dl className="facts"><div><dt>Minutes</dt><dd>{minutes}</dd></div><div><dt>Sets</dt><dd>{doneSets}</dd></div><div><dt>Burned</dt><dd>~{num(burnKcal(workout.met, user.weight_kg, minutes))} kcal</dd></div></dl>
      <button className="btn gold big" disabled={saving} onClick={save}>Save workout</button></motion.div>);
  else if (phase === 'rest') body = (
    <motion.div key={`rest${at}`} className="player-mid" {...swap}><Ring ratio={1 - elapsed / REST}><div className="ring-in"><span>Rest</span><b>{clock(REST - elapsed)}</b></div></Ring>
      <h2>Next: {queue[at + 1].ex.name}</h2><p>{queue[at + 1].ex.cue}</p><div className="row"><button className="btn" onClick={() => setElapsed((e) => Math.max(-60, e - 15))}>Add 15 s</button><button className="btn gold" onClick={() => begin(at + 1)}>Skip rest</button></div></motion.div>);
  else body = (
    <motion.div key={`work${at}`} className="player-mid" {...swap}><Ring ratio={timed ? 1 - elapsed / cur.amount : 1}><Figure id={cur.ex.id} size={190} playing={!paused} /></Ring>
      <h2>{cur.ex.name}</h2><div className="big-num">{timed ? clock(cur.amount - elapsed) : <>{cur.amount}<small>reps</small></>}</div><p>{cur.ex.cue}</p>
      <div className="row">
        <button className="btn" onClick={() => setPaused(!paused)}>{paused ? <><Play size={17} /> Resume</> : <><Pause size={17} /> Pause</>}</button>
        {timed ? <button className="btn" onClick={() => finishSet(elapsed >= cur.amount / 2)}><SkipForward size={17} /> Skip</button> : <button className="btn gold" onClick={() => finishSet()}>Set done</button>}
      </div></motion.div>);
  return (
    <Layer className="player" onClose={quit} label={workout.name}>
      <motion.div className="player-in" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}>
        <header><button className="icon-btn" onClick={quit} aria-label="Close workout"><X size={22} /></button>
          {phase !== 'ready' && <><div className="pips" aria-label={`Set ${at + 1} of ${queue.length}`}>{queue.map((_, i) => <i key={i} className={i < at || phase === 'done' || (phase === 'rest' && i === at) ? 'on' : i === at ? 'now' : ''} />)}</div><span className="player-clock">{clock(total)}</span></>}</header>
        <AnimatePresence mode="wait">{body}</AnimatePresence>
      </motion.div>
    </Layer>
  );
}
const swap = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -14 }, transition: { duration: 0.22 } };
