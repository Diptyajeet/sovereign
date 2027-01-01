import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { App as Shell } from '@capacitor/app';
import { ChartColumn, Dumbbell, Sun, Trophy, Utensils } from 'lucide-react';
import { api, buzz, phone, todayStr, plural } from './lib.js';
import { goBack } from './back.js';
import { readReminders, reminderTimes } from './reminders.js';
import { syncNow, watchSync } from './sync.js';
import { GoldLeaf, Toasts } from './ui.jsx';
import Welcome from './Welcome.jsx';
import { RestoreButton } from './Backup.jsx';
import { Onboarding, Settings } from './Goals.jsx';
import Today from './Today.jsx';
import Workouts from './Workouts.jsx';
import { FoodPage, FoodSheet } from './Food.jsx';
import Progress from './Progress.jsx';
import Leaderboard from './Leaderboard.jsx';
import Player from './Player.jsx';
import MealPlan from './MealPlan.jsx';
import { LiftPlayer } from './Routines.jsx';
import { StepsSheet, WaterSheet, WorkoutSheet, WalkPill } from './Sheets.jsx';

const NAV = [['today', 'Today', Sun], ['workouts', 'Workouts', Dumbbell], ['food', 'Food', Utensils], ['progress', 'Progress', ChartColumn], ['leaderboard', 'Ranks', Trophy]];
const PAGES = { today: Today, workouts: Workouts, food: FoodPage, plan: MealPlan, progress: Progress, leaderboard: Leaderboard, settings: Settings };
const readHash = () => { const h = location.hash.slice(1); return Object.hasOwn(PAGES, h) ? h : 'today'; };
const GOAL_DONE = { walk: 'Walking goal reached', train: 'Workouts done for today', water: 'Water goal reached', food: 'Calories on target' };
const loadWalk = () => { try { return JSON.parse(localStorage.getItem('walk')); } catch { return null; } };
const Waiting = () => <div className="boot"><span className="boot-mark" role="status" aria-label="Loading" /></div>;

export default function App() {
  const [user, setUser] = useState(undefined);
  const [bootError, setBootError] = useState(null);
  const [page, setPage] = useState(readHash);
  const [date, setDate] = useState(todayStr);
  const [day, setDay] = useState(null);
  const [stats, setStats] = useState(null);
  const [records, setRecords] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [player, setPlayer] = useState(null);
  const [leaf, setLeaf] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [walk, setWalk] = useState(loadWalk);
  const [counting, setCounting] = useState(null);
  const [photoLink, setPhotoLink] = useState(null);
  const live = useRef({}); live.current = { date, day, ready: user?.onboarded };

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-1), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  const failed = useCallback((e) => toast(e.message, 'bad'), [toast]);
  const reset = async () => { location.hash = ''; setDay(null); setStats(null); setRecords(null); setSheet(null); setWalk(null); setPhotoLink(null); setDate(todayStr()); setCounting(await phone.stepStatus()); setUser(await api('GET', '/me')); };

  /** Shows a new version of the day and celebrates whatever it completed. */
  const show = useCallback((next, message) => {
    const prev = live.current.day;
    if (next.date === live.current.date) setDay(next);
    const won = prev?.date === next.date ? Object.keys(GOAL_DONE).filter((k) => next.progress[k].done && !prev.progress[k].done) : [];
    if (won.length) buzz('success');
    if (won.length && Object.values(next.progress).every((g) => g.done)) { setLeaf(true); toast('All four goals complete. The throne is yours.', 'gold'); }
    else if (won.length) toast(GOAL_DONE[won[0]], 'gold');
    else if (message) toast(message);
  }, [toast]);
  const change = useCallback(async (method, url, body, message) => {
    try { buzz(); show(await api(method, url, body), message); return true; } catch (e) { failed(e); return false; }
  }, [show, failed]);

  /** Copies the phone's step counts into the diary, then refreshes the day on screen. */
  const sync = useCallback(async () => {
    try {
      const s = await phone.stepStatus();
      setCounting(s);
      if (!live.current.ready) return;
      await api('POST', '/steps/sync', { days: s.days });
      show(await api('GET', `/day/${live.current.date}`));
    } catch (e) { failed(e); }
  }, [show, failed]);

  const boot = useCallback(async () => {
    setBootError(null);
    try {
      const me = await api('GET', '/me');
      const s = await phone.stepStatus();
      if (me.onboarded) await api('POST', '/steps/sync', { days: s.days });
      setCounting(s); setPhotoLink(await api('GET', '/photo')); setUser(me);
    } catch (e) { setBootError(e); }
  }, []);
  useEffect(() => { boot(); phone.clearPhotos().catch(() => {}); }, [boot]);
  const settled = bootError || (user && (!user.onboarded || day));
  useEffect(() => { if (settled) requestAnimationFrame(() => phone.ready()); }, [settled]);

  useEffect(() => { const f = () => { setPage(readHash()); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (walk) localStorage.setItem('walk', JSON.stringify(walk)); else localStorage.removeItem('walk'); }, [walk]);

  // Follow the calendar while the app is open, and catch up on steps when it comes back to the screen.
  const known = useRef(todayStr());
  useEffect(() => {
    const roll = () => { const t = todayStr(); if (t !== known.current) { if (live.current.date === known.current) setDate(t); known.current = t; } };
    const i = setInterval(roll, 15_000);
    const inset = (v) => { for (const [k, n] of Object.entries(v)) document.documentElement.style.setProperty(`--${k}`, `${n}px`); };
    phone.insets().then(inset);
    const on = [
      phone.addListener('insets', inset), phone.addListener('steps', () => { roll(); sync(); }), phone.addListener('resumed', () => { roll(); sync(); }),
      Shell.addListener('backButton', () => { if (goBack()) return; if (readHash() !== 'today') location.hash = 'today'; else Shell.minimizeApp(); }),
    ];
    return () => { clearInterval(i); on.forEach((p) => p.then((l) => l.remove())); };
  }, [sync]);

  const ready = user?.onboarded;
  // Health Connect does not announce new steps, so look again every 20 seconds while the app is on screen.
  const fromHealth = counting?.source === 'health' && counting.enabled;
  useEffect(() => { if (!fromHealth) return undefined; const i = setInterval(() => { if (!document.hidden) sync(); }, 20_000); return () => clearInterval(i); }, [fromHealth, sync]);
  // With sync on, catch up when the app opens, when it comes back, when the internet returns, and every five minutes.
  useEffect(() => {
    if (!ready) return undefined;
    const go = () => { if (!document.hidden) syncNow(); };
    go();
    const i = setInterval(go, 300_000); window.addEventListener('online', go); document.addEventListener('visibilitychange', go);
    const off = watchSync((_s, got) => { api('GET', '/photo').then(setPhotoLink).catch(() => {}); if (got) api('GET', '/me').then(setUser).catch(failed); });
    return () => { clearInterval(i); window.removeEventListener('online', go); document.removeEventListener('visibilitychange', go); off(); };
  }, [ready, failed]);
  useEffect(() => {
    if (!ready) return undefined;
    let on = true;
    api('GET', `/day/${date}`).then((d) => on && setDay(d)).catch(failed);
    return () => { on = false; };
  }, [ready, user, date, failed]);
  useEffect(() => {
    if (!ready) return undefined;
    let on = true;
    api('GET', '/records').then((r) => on && setRecords(r)).catch((e) => { if (on) setRecords((r) => r ?? {}); failed(e); });
    return () => { on = false; };
  }, [ready, user, failed]);
  /** Saves a setting or a saved meal, or removes it when `value` is null. Resolves to true on success. */
  const saveRecord = useCallback(async (kind, key, value) => {
    try {
      const kept = value === null ? await api('DELETE', `/records/${kind}/${key}`) : await api('PUT', `/records/${kind}/${key}`, { value });
      setRecords(({ [`${kind}:${key}`]: _old, ...rest }) => (value === null ? rest : { ...rest, [`${kind}:${key}`]: kept }));
      return true;
    } catch (e) { failed(e); return false; }
  }, [failed]);
  useEffect(() => {
    if (!ready || !day) return undefined;
    let on = true;
    api('GET', `/stats/${todayStr()}`).then((s) => on && setStats(s)).catch(failed);
    return () => { on = false; };
  }, [ready, day, failed]);
  // The notification shows the same total as the app.
  // The widget shows today's water and food too, and reminders stop once they are not needed.
  const forNote = day?.date === todayStr() ? JSON.stringify({ goal: day.steps_goal, manual: day.manual, date: day.date, water: day.water, waterGoal: day.water_goal, kcal: Math.round(day.totals.kcal), kcalGoal: day.calorie_goal, trained: day.workouts.length > 0 }) : null;
  useEffect(() => { if (forNote) phone.setGoal(JSON.parse(forNote)); }, [forNote]);
  // Workout reminders follow the training days.
  const training = ready ? user.training_days.join() : null;
  useEffect(() => { if (training !== null) phone.reminders().then((r) => { if (r.text) { const days = training ? training.split(',').map(Number) : []; phone.setReminders({ text: r.text, times: reminderTimes(readReminders(r.text), days), quiet: true }); } }).catch(() => {}); }, [training]);

  const shared = { toast, failed, counting, setCounting, photoLink, setPhotoLink };
  if (bootError) return (
    <div className="boot"><p>{bootError.message}</p>
      {bootError.code !== 'damaged' && <button className="btn gold" onClick={boot}>Try again</button>}
      {(bootError.code === 'damaged' || bootError.code === 'busy') && <><RestoreButton className={bootError.code === 'busy' ? 'btn' : 'btn gold'} toast={toast} onDone={boot}>Restore from a backup file</RestoreButton><button className="btn danger" onClick={() => api('DELETE', '/everything').then(boot, failed)}>Erase it and start again</button></>}<Toasts items={toasts} /></div>);
  if (!user) return <Waiting />;
  if (!user.name) return <><Welcome toast={toast} onName={(name) => setUser({ ...user, name })} onRestored={setUser} onSynced={boot} /><Toasts items={toasts} /></>;
  if (!user.onboarded) return <><Onboarding user={user} onDone={(u) => { setUser(u); live.current.ready = true; sync(); }} onExit={() => setUser({ ...user, name: '' })} {...shared} /><Toasts items={toasts} /></>;
  if (!day || !records) return <Waiting />;

  const log = (kind, body, message) => change('POST', `/day/${date}/${kind}`, body, message);
  const ctx = {
    ...shared, user, setUser, records, saveRecord, day, date, setDate, stats, change, log, walk, setWalk, reset, open: setSheet, play: setPlayer, player,
    autoSteps: !!counting?.enabled && date === todayStr(),
    addSteps: (n) => log('steps', { delta: n }, `${n > 0 ? 'Added' : 'Removed'} ${plural(Math.abs(n), 'step')}`),
    addWater: (n) => log('water', { delta: n }),
    refreshStats: () => api('GET', `/stats/${todayStr()}`).then(setStats).catch(failed),
  };
  const close = () => setSheet(null);
  const Page = PAGES[page];
  return (
    <div className="shell">
      <main>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={page} className={`page page-${page}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}><Page {...ctx} /></motion.div>
        </AnimatePresence>
      </main>
      <a className="nav-user" href="#settings" aria-current={page === 'settings' ? 'page' : undefined} aria-label="Goals and settings"><i>{user.name[0].toUpperCase()}</i></a>
      <nav className="nav" aria-label="Main">
        {NAV.map(([id, label, Icon]) => (
          <a key={id} href={`#${id}`} className="nav-link" aria-current={page === id || (page === 'plan' && id === 'food') ? 'page' : undefined} onClick={() => page !== id && buzz()}>
            {page === id && <motion.span layoutId="nav-on" className="nav-on" transition={{ type: 'spring', damping: 30, stiffness: 360 }} />}
            <Icon size={21} strokeWidth={1.7} /><span>{label}</span>
          </a>
        ))}
      </nav>
      <WalkPill {...ctx} />
      <StepsSheet isOpen={sheet === 'steps'} close={close} {...ctx} />
      <WaterSheet isOpen={sheet === 'water'} close={close} {...ctx} />
      <WorkoutSheet isOpen={sheet === 'workout'} close={close} {...ctx} />
      <FoodSheet isOpen={sheet === 'food'} close={close} {...ctx} />
      <AnimatePresence>{player && !player.own && <Player key="player" workout={player} close={() => setPlayer(null)} {...ctx} />}</AnimatePresence>
      <AnimatePresence>{player?.own && <LiftPlayer key="lift" workout={player} close={() => setPlayer(null)} {...ctx} />}</AnimatePresence>
      {leaf && <GoldLeaf onDone={() => setLeaf(false)} />}
      <Toasts items={toasts} />
    </div>
  );
}
