import { useEffect, useState } from 'react';
import { Field, Segmented } from './ui.jsx';
import { phone } from './lib.js';
import { readReminders, reminderTimes } from './reminders.js';

const Switch = ({ label, hint, on, onChange }) => <label className="switch"><span>{label}<small>{hint}</small></span><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></label>;

/** Notifications from this phone. They stay on it and are not part of sync or backups. */
export function Reminders({ user, toast }) {
  const [s, setS] = useState(null); const [allowed, setAllowed] = useState(true);
  useEffect(() => {
    const look = () => phone.reminders().then((r) => { setS((x) => x ?? readReminders(r.text)); setAllowed(r.allowed !== false); }).catch(() => {});
    look(); document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look);
  }, []);
  if (!s) return null;
  const save = async (next) => {
    setS(next);
    try { const r = await phone.setReminders({ text: JSON.stringify(next), times: reminderTimes(next, user.training_days) }); setAllowed(r.allowed !== false); } catch (e) { toast(e.message, 'bad'); }
  };
  const set = (kind, p) => save({ ...s, [kind]: { ...s[kind], ...p } });
  const any = s.water.on || s.meals.on || s.workout.on;
  return (
    <section className="slab stack reminders"><h2>Reminders</h2>
      <Switch label="Water" hint="Stops for the day once you reach your goal" on={s.water.on} onChange={(on) => set('water', { on })} />
      {s.water.on && <div className="stack inset"><div className="grid2"><Field label="From" type="time" value={s.water.from} onChange={(e) => e.target.value && set('water', { from: e.target.value })} /><Field label="Until" type="time" value={s.water.to} onChange={(e) => e.target.value && set('water', { to: e.target.value })} /></div>
        <Segmented label="How often" value={s.water.every} onChange={(every) => set('water', { every })} options={[[1, 'Hourly'], [2, '2 hours'], [3, '3 hours'], [4, '4 hours']]} />
        {s.water.from > s.water.to && <p className="error">“From” has to be earlier than “Until”.</p>}</div>}
      <Switch label="Meals" hint="To log what you eat" on={s.meals.on} onChange={(on) => set('meals', { on })} />
      {s.meals.on && <div className="grid3 inset">{['Breakfast', 'Lunch', 'Dinner'].map((m, i) => <Field key={m} label={m} type="time" value={s.meals.times[i]} onChange={(e) => e.target.value && set('meals', { times: s.meals.times.map((t, j) => (j === i ? e.target.value : t)) })} />)}</div>}
      <Switch label="Workout" hint="On training days, unless you have already trained" on={s.workout.on} onChange={(on) => set('workout', { on })} />
      {s.workout.on && <div className="inset"><Field label="Time" type="time" value={s.workout.time} onChange={(e) => e.target.value && set('workout', { time: e.target.value })} /></div>}
      {any && !allowed && <div className="callout"><p>Android is not letting Sovereign show notifications, so no reminder can appear.</p><button type="button" className="btn" onClick={() => phone.openSettings()}>Open app settings</button></div>}
      <p className="note">Reminders can come several minutes late, because Android saves battery. They are set on this phone only.</p>
    </section>
  );
}
