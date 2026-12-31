import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChartColumn, Dumbbell, Sun, Trophy, Utensils } from 'lucide-react';
import { api, todayStr, plural } from './lib.js';
import { GoldLeaf, Toasts } from './ui.jsx';
import Auth from './Auth.jsx';
import { arrival } from './SignIn.jsx';
import { VerifyNote } from './Security.jsx';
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

const NAV = [['today', 'Today', Sun], ['workouts', 'Workouts', Dumbbell], ['food', 'Food', Utensils], ['progress', 'Progress', ChartColumn], ['leaderboard', 'Leaderboard', Trophy]];
const readHash = () => { const h = location.hash.slice(1); return h === 'settings' || h === 'plan' || NAV.some((n) => n[0] === h) ? h : 'today'; };
const GOAL_DONE = { walk: 'Walking goal reached', train: 'Workouts done for today', water: 'Water goal reached', food: 'Calories on target' };
const loadWalk = () => { try { return JSON.parse(localStorage.getItem('walk')); } catch { return null; } };

export default function App() {
  const [user, setUser] = useState(undefined);
  const [options, setOptions] = useState(null);
  const [resetToken, setResetToken] = useState(arrival.resetToken);
  const [bootError, setBootError] = useState('');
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
  const live = useRef({}); live.current = { date, day };

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  const reset = () => { setUser(null); setDay(null); setStats(null); setRecords(null); setSheet(null); setDate(todayStr()); setWalk(null); location.hash = ''; };
  const failed = useCallback((e) => { if (e.status === 401) reset(); else toast(e.message, 'bad'); }, [toast]);

  const boot = () => { setBootError(''); api('GET', '/auth/options').then(setOptions).catch(() => setOptions({})); api('GET', '/me').then(setUser).catch((e) => (e.status === 401 ? setUser(null) : setBootError(e.message))); };
  useEffect(boot, []);
  // People who have signed in here before get the sign-in form first, not sign-up.
  useEffect(() => { if (user) { try { localStorage.setItem('been-here', '1'); } catch { /* Private browsing. */ } } }, [user]);
  useEffect(() => { if (user && arrival.notice) { toast(arrival.notice, 'bad'); arrival.notice = undefined; } }, [user, toast]);
  useEffect(() => {
    if (!user || !arrival.verifyToken) return;
    const token = arrival.verifyToken; arrival.verifyToken = undefined;
    api('POST', '/verify', { token }).then((u) => { setUser(u); toast('Email confirmed', 'gold'); }).catch(failed);
  }, [user, toast, failed]);
  useEffect(() => { const f = () => { setPage(readHash()); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (walk) localStorage.setItem('walk', JSON.stringify(walk)); else localStorage.removeItem('walk'); }, [walk]);

  // When the calendar day rolls over while the app is open, follow it.
  const known = useRef(todayStr());
  useEffect(() => {
    const f = () => { const t = todayStr(); if (t !== known.current) { if (live.current.date === known.current) setDate(t); known.current = t; } };
    const i = setInterval(f, 30_000); document.addEventListener('visibilitychange', f);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, []);

  const ready = user?.onboarded;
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
    api('GET', `/stats?to=${todayStr()}`).then((s) => on && setStats(s)).catch(failed);
    return () => { on = false; };
  }, [ready, day, failed]);

  /** Runs a change to the day, then celebrates whatever it completed. Resolves to true on success. */
  const change = useCallback(async (method, url, body, message) => {
    try {
      const next = await api(method, url, body);
      const prev = live.current.day;
      if (next.date === live.current.date) setDay(next);
      const won = prev?.date === next.date ? Object.keys(GOAL_DONE).filter((k) => next.progress[k].done && !prev.progress[k].done) : [];
      if (won.length && Object.values(next.progress).every((g) => g.done)) { setLeaf(true); toast('All four goals complete. The throne is yours.', 'gold'); }
      else if (won.length) toast(GOAL_DONE[won[0]], 'gold');
      else if (message) toast(message);
      return true;
    } catch (e) { failed(e); return false; }
  }, [toast, failed]);

  if (user === undefined || (!options && (!user || resetToken))) return <div className="boot">{bootError ? <><p>{bootError}</p><button className="btn gold" onClick={boot}>Try again</button></> : <span className="boot-mark" role="status" aria-label="Loading" />}</div>;
  if (!user || resetToken) return <><Auth options={options} resetToken={resetToken} onDone={(u) => { setResetToken(undefined); setUser(u); }} /><Toasts items={toasts} /></>;
  if (!user.onboarded) return <><Onboarding user={user} onDone={setUser} onSignOut={() => api('POST', '/auth/logout').then(reset, failed)} /><Toasts items={toasts} /></>;
  if (!day || !records) return <div className="boot"><span className="boot-mark" role="status" aria-label="Loading" /></div>;

  const log = (kind, body, message) => change('POST', `/day/${date}/${kind}`, body, message);
  const ctx = {
    user, setUser, options, records, saveRecord, day, date, setDate, stats, toast, failed, change, log, walk, setWalk,
    open: setSheet, play: setPlayer, player, signOut: () => api('POST', '/auth/logout').then(reset, failed), reset,
    addSteps: (n) => log('steps', { delta: n }, `${n > 0 ? 'Added' : 'Removed'} ${plural(Math.abs(n), 'step')}`),
    addWater: (n) => log('water', { delta: n }),
    refreshStats: () => api('GET', `/stats?to=${todayStr()}`).then(setStats).catch(failed),
  };
  const close = () => setSheet(null);
  const Page = { today: Today, workouts: Workouts, food: FoodPage, plan: MealPlan, progress: Progress, leaderboard: Leaderboard, settings: Settings }[page];
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <a className="brand" href="#today"><img src="/icon.svg" alt="" width="34" height="34" /><span>Sovereign</span></a>
        {NAV.map(([id, label, Icon]) => (
          <a key={id} href={`#${id}`} className="nav-link" aria-current={page === id || (page === 'plan' && id === 'food') ? 'page' : undefined}>
            {page === id && <motion.span layoutId="nav-on" className="nav-on" transition={{ type: 'spring', damping: 30, stiffness: 360 }} />}
            <Icon size={21} strokeWidth={1.700} /><span>{label}</span>
          </a>
        ))}
        <a className="nav-user" href="#settings" aria-current={page === 'settings' ? 'page' : undefined} aria-label="Goals and settings"><i>{user.name[0].toUpperCase()}</i><span>Goals and settings</span></a>
      </nav>
      <main>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={page} className={`page page-${page}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>{page === 'today' && <VerifyNote {...ctx} />}<Page {...ctx} /></motion.div>
        </AnimatePresence>
      </main>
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
