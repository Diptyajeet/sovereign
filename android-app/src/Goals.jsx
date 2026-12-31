import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Check, Download, Upload } from 'lucide-react';
import { api, buzz, num, phone } from './lib.js';
import { useBack } from './back.js';
import { Counting } from './Counting.jsx';
import { Reminders } from './Reminders.jsx';
import { PhotoSetup } from './PhotoSetup.jsx';
import { BackupButton, RestoreButton } from './Backup.jsx';
import { Lock } from './Lock.jsx';
import { SyncSettings, useSync } from './Sync.jsx';
import { stop } from './sync.js';
import { Field, Segmented, Sheet, Stepper } from './ui.jsx';
import Figure from './Figure.jsx';
import { ALL_WORKOUTS } from '../shared/exercises.js';
import { suggestCalories } from '../shared/goals.js';
import { ActivityLevel } from './Budget.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const toForm = (u) => ({ ...u, age: u.age ?? '', height_cm: u.height_cm ?? '', weight_kg: u.weight_kg ?? '' });
export const toPayload = (f) => ({
  name: f.name, sex: f.sex, age: Number(f.age), height_cm: Number(f.height_cm), weight_kg: Number(f.weight_kg), aim: f.aim,
  steps_goal: f.steps_goal, workout_goal: f.workout_goal, water_goal: f.water_goal, calorie_goal: f.calorie_goal,
  training_days: f.training_days, favorites: f.favorites,
});
const numbers = (f) => ({ activity: f.activity, sex: f.sex, aim: f.aim, age: Number(f.age), height_cm: Number(f.height_cm), weight_kg: Number(f.weight_kg) });

const About = ({ f, set }) => (
  <>
    <div className="grid3">
      <Field label="Age" inputMode="numeric" value={f.age} onChange={(e) => set({ age: e.target.value })} />
      <Field label="Height (cm)" inputMode="decimal" value={f.height_cm} onChange={(e) => set({ height_cm: e.target.value })} />
      <Field label="Weight (kg)" inputMode="decimal" value={f.weight_kg} onChange={(e) => set({ weight_kg: e.target.value })} />
    </div>
    <div className="group"><span className="group-label">Sex, for the calorie formula</span><Segmented label="Sex" value={f.sex} onChange={(sex) => set({ sex })} options={[['female', 'Female'], ['male', 'Male'], ['unspecified', 'Skip']]} /></div>
    <div className="group"><span className="group-label">What are you working toward?</span><Segmented label="Aim" value={f.aim} onChange={(aim) => set({ aim })} options={[['lose', 'Lose weight'], ['maintain', 'Stay fit'], ['build', 'Build muscle']]} /></div>
    <ActivityLevel value={f.activity} onChange={(activity) => set({ activity })} />
  </>
);
const Movement = ({ f, set }) => (
  <>
    <Stepper label="Daily steps" hint={`About ${(f.steps_goal * 0.00075).toFixed(1)} km`} value={f.steps_goal} onChange={(steps_goal) => set({ steps_goal })} step={500} min={1000} max={50000} />
    <Stepper label="Workouts per training day" value={f.workout_goal} onChange={(workout_goal) => set({ workout_goal })} min={1} max={6} />
    <div className="group"><span className="group-label">Training days. Rest days keep your streak without a workout.</span>
      <div className="days">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const on = f.training_days.includes(d); return <button type="button" key={d} aria-pressed={on} aria-label={DAYS[d]} onClick={() => set({ training_days: on ? f.training_days.filter((x) => x !== d) : [...f.training_days, d] })}>{DAYS[d][0]}</button>; })}</div>
    </div>
  </>
);
const Picks = ({ f, set }) => (
  <div className="picks">{ALL_WORKOUTS.map((w) => { const on = f.favorites.includes(w.id); return (
    <button type="button" key={w.id} aria-pressed={on} onClick={() => set({ favorites: on ? f.favorites.filter((x) => x !== w.id) : [...f.favorites, w.id] })}>
      <Figure id={w.id} size={54} playing={on} /><span>{w.name}</span>{on && <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }}><Check size={13} strokeWidth={3} /></motion.i>}
    </button>); })}</div>
);
const Intake = ({ f, set }) => {
  const n = numbers(f); const known = n.age && n.height_cm && n.weight_kg; const s = suggestCalories(n);
  return (
    <>
      <Stepper label="Daily calories" value={f.calorie_goal} onChange={(calorie_goal) => set({ calorie_goal })} step={50} min={1200} max={6000} unit="kcal" />
      {known && s !== f.calorie_goal ? <p className="note">Suggested for you: {num(s)} kcal. <button type="button" className="link" onClick={() => set({ calorie_goal: s })}>Use it</button></p> : null}
      <Stepper label="Glasses of water" hint={`About ${(f.water_goal * 0.25).toFixed(2).replace(/0$/, '')} litres`} value={f.water_goal} onChange={(water_goal) => set({ water_goal })} min={1} max={20} />
      <p className="note">Calorie figures are general estimates, not medical advice. Check with a doctor or dietitian if you have a health condition, are pregnant, or have a history of disordered eating.</p>
    </>
  );
};

export function Onboarding({ user, onDone, onExit, ...phoneCtx }) {
  const [f, setF] = useState(() => ({ ...toForm(user), activity: 'light' }));
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p) => { setError(''); setF((x) => ({ ...x, ...p })); };
  const steps = [['A little about you', 'This sets a sensible calorie target and burn estimate.', About], ['How will you move?', 'Pick goals you can keep on an ordinary day.', Movement], ['Choose your workouts', 'These appear on your Today page. Change them any time.', Picks], ['Food and water', 'Your daily targets for eating and drinking.', Intake], ['Counting your steps', 'You can change this later in settings.', Counting]];
  const last = steps.length - 1;
  const check = () => {
    const n = numbers(f);
    if (at === 0 && !(n.age >= 13 && n.age <= 100)) return 'Enter an age from 13 to 100.';
    if (at === 0 && !(n.height_cm >= 100 && n.height_cm <= 250)) return 'Enter your height in centimetres, from 100 to 250.';
    if (at === 0 && !(n.weight_kg >= 25 && n.weight_kg <= 350)) return 'Enter your weight in kilograms, from 25 to 350.';
    if (at === 1 && !f.training_days.length) return 'Pick at least one training day.';
    if (at === 2 && !f.favorites.length) return 'Pick at least one workout.';
    return '';
  };
  const next = async (e) => {
    e.preventDefault();
    const bad = check(); if (bad) return setError(bad);
    if (at === 0) set({ calorie_goal: suggestCalories(numbers(f)) });
    document.activeElement?.blur(); window.scrollTo(0, 0);
    if (at < last) { setDir(1); return setAt(at + 1); }
    setBusy(true);
    try { if (f.activity !== 'light') await api('PUT', '/records/activity/me', { value: { level: f.activity } }); onDone(await api('PUT', '/profile', toPayload(f))); } catch (err) { setError(err.message); setBusy(false); }
    return undefined;
  };
  const [title, lede, Body] = steps[at];
  const back = () => { if (at === 0) return onExit(); setDir(-1); setError(''); return setAt(at - 1); };
  useBack(back);
  return (
    <main className="gate">
      <form className="gate-card wizard" onSubmit={next} noValidate>
        <div className="wizard-bar" role="progressbar" aria-label="Setup progress" aria-valuenow={at + 1} aria-valuemin={1} aria-valuemax={steps.length}>{steps.map((s, i) => <span key={s[0]}><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: i <= at ? 1 : 0 }} /></span>)}</div>
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={at} initial={{ opacity: 0, x: 40 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 * dir }} transition={{ duration: 0.24 }}>
            <h1>{title}</h1><p className="lede">{lede}</p><div className="wizard-body"><Body f={f} set={set} {...phoneCtx} /></div>
          </motion.div>
        </AnimatePresence>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="wizard-foot">
          <button type="button" className="btn" onClick={back}><ArrowLeft size={18} /> Back</button>
          <button className="btn gold" disabled={busy}>{at < last ? 'Continue' : 'Start'}</button>
        </div>
      </form>
    </main>
  );
}

export function Settings(ctx) {
  const { user, setUser, toast, failed, reset, records, saveRecord } = ctx;
  const activity = records['activity:me']?.level ?? 'light';
  const form = (u) => ({ ...toForm(u), activity });
  const same = (a, b) => JSON.stringify([toPayload(a), a.activity]) === JSON.stringify([toPayload(b), b.activity]);
  const [f, setF] = useState(() => form(user));
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const dirty = !same(f, form(user));
  // Goals changed on another device appear here, unless you are in the middle of changing them yourself.
  const shown = useRef(form(user));
  useEffect(() => { if (same(f, shown.current)) setF(form(user)); shown.current = form(user); }, [user, activity]);
  const synced = useSync()?.on;
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { if (f.activity !== activity && !await saveRecord('activity', 'me', { level: f.activity })) { setBusy(false); return; }
      const u = await api('PUT', '/profile', toPayload(f)); setUser(u); setF({ ...toForm(u), activity: f.activity }); toast('Goals saved', 'gold'); buzz('success'); } catch (err) { failed(err); }
    setBusy(false);
  };
  const remove = async () => { try { if (synced) await stop(); await phone.clearSteps(); await api('DELETE', '/everything'); reset(); } catch (err) { failed(err); } };
  return (
    <>
      <header className="page-head"><h1>Goals and settings</h1></header>
      <form className="settings" onSubmit={save} noValidate>
        <section className="slab"><h2>Movement</h2><Movement f={f} set={set} /></section>
        <section className="slab"><h2>Food and water</h2><Intake f={f} set={set} /></section>
        <section className="slab span"><h2>Your workouts</h2><Picks f={f} set={set} /></section>
        <section className="slab span"><h2>About you</h2><Field label="Name" maxLength={40} value={f.name} onChange={(e) => set({ name: e.target.value })} /><About f={f} set={set} /></section>
        <AnimatePresence>{dirty && <motion.div className="savebar" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}><button type="button" className="btn" onClick={() => setF(form(user))}>Discard</button><button className="btn gold" disabled={busy}>Save goals</button></motion.div>}</AnimatePresence>
      </form>
      <section className="slab stack"><h2>Step counting</h2><Counting {...ctx}>Turn off</Counting></section>
      <SyncSettings toast={toast} failed={failed} />
      <PhotoSetup {...ctx} />
      <Reminders user={user} toast={toast} />
      <Lock toast={toast} />
      <section className="slab stack"><h2>Your data</h2><p>{synced ? 'Your diary is stored encrypted on this phone, with a copy in your account. A backup now and then is still a good idea.' : 'Everything is stored only on this phone, encrypted. If the phone is lost or the app is removed, it is gone, so save a backup now and then. To move to a new phone, use a backup or sync.'}</p>
        <div className="row start"><BackupButton className="btn" toast={toast}><Download size={17} /> Save a backup</BackupButton><RestoreButton className="btn" toast={toast} warn onDone={(u) => { setUser(u); setF(form(u)); }}><Upload size={17} /> Restore</RestoreButton><button className="btn danger" onClick={() => setDeleting(true)}>Delete everything</button></div>
        <p className="note">Version {__APP_VERSION__}</p>
      </section>
      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Delete everything?">
        <p>This permanently deletes your goals, history and counted steps from this phone. It cannot be undone. Save a backup first if you want a copy.{synced ? ' Sync stops, and your account keeps its copy. To delete that too, use the website’s Settings.' : ''}</p>
        <button className="btn danger wide" onClick={remove}>Delete everything</button><button className="btn wide" onClick={() => setDeleting(false)}>Keep my data</button>
      </Sheet>
    </>
  );
}
