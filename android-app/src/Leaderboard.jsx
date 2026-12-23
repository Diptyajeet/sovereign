import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Globe, Users } from 'lucide-react';
import { Segmented } from './ui.jsx';
import { num, plural } from './lib.js';

const COPY = {
  friends: [Users, 'Your circle, ranked', 'Invite friends and compare weekly steps, workouts and streaks with people you know.'],
  global: [Globe, 'Every realm, one table', 'See where your week stands among everyone using Sovereign.'],
};
export default function Leaderboard({ stats }) {
  const [tab, setTab] = useState('friends');
  const [Icon, title, text] = COPY[tab];
  const week = stats?.series.slice(-7) ?? [];
  const sum = (k) => week.reduce((n, d) => n + d[k], 0);
  return (
    <>
      <header className="page-head"><h1>Leaderboard</h1><Segmented label="Leaderboard" value={tab} onChange={setTab} options={[['friends', 'Friends'], ['global', 'Global']]} /></header>
      <section className="podium-hall">
        <span className="soon">Coming soon</span>
        <AnimatePresence mode="wait"><motion.div key={tab} className="podium-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}><h2>{title}</h2><p>{text}</p></motion.div></AnimatePresence>
        <div className="podium" key={tab} aria-hidden="true">{[[2, 96], [1, 150], [3, 66]].map(([n, h], i) => (
          <div key={n}><motion.span className="seat" animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 4, delay: i * 0.5, ease: 'easeInOut' }}><Icon size={n === 1 ? 28 : 22} strokeWidth={1.500} /></motion.span><motion.div className="block" initial={{ height: 0 }} animate={{ height: h }} transition={{ delay: 0.1 + i * 0.1, type: 'spring', damping: 18, stiffness: 110 }}><b>{n}</b></motion.div></div>))}</div>
      </section>
      <section className="slab"><header className="slab-head"><h2>Your last 7 days</h2></header>
        <dl className="facts"><div><dt>Steps</dt><dd>{num(sum('steps'))}</dd></div><div><dt>Workouts</dt><dd>{num(sum('workouts'))}</dd></div><div><dt>Streak</dt><dd>{plural(stats?.streak ?? 0, 'day')}</dd></div></dl>
        <p className="note">These are the numbers planned for ranking. Nothing is shared with anyone today.</p></section>
    </>
  );
}
