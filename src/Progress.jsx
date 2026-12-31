import { useState } from 'react';
import { motion } from 'motion/react';
import { Award, Flame, Lock } from 'lucide-react';
import { Segmented } from './ui.jsx';
import { WeekCard, useSleep } from './Sleep.jsx';
import { sleepMinutes } from '../shared/summary.js';
import { BudgetCheck } from './Budget.jsx';
import { WeightSheet } from './Sheets.jsx';
import { fmtDate, num, plural } from './lib.js';

const short = (d) => fmtDate(d, { day: 'numeric', month: 'short' });

const hours = (n) => (Math.round(n * 10) / 10).toLocaleString();
function Bars({ title, data, k, goal, unit, fmt = num }) {
  const [on, setOn] = useState(null);
  const nice = (n) => { const e = 10 ** Math.floor(Math.log10(n)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * e >= n) * e; };
  const max = nice(Math.max(goal ? goal * 1.1 : 10, ...data.map((d) => d[k])));
  const used = data.filter((d) => d[k] > 0);
  const avg = used.length ? used.reduce((n, d) => n + d[k], 0) / used.length : 0;
  const cur = on !== null && data[on];
  return (
    <section className="slab chart"><header className="slab-head"><h2>{title}</h2><span>{cur ? `${short(cur.date)}: ${fmt(cur[k])} ${unit}` : used.length ? `Average ${fmt(avg)} ${unit} on logged days` : 'Nothing logged yet'}</span></header>
      <div className="plot" onPointerLeave={() => setOn(null)}>
        <span className="axis top">{num(max)}</span><span className="axis zero">0</span>
        {goal && <span className="goal-line" style={{ bottom: `${(goal / max) * 100}%` }}><em>Goal {num(goal)}</em></span>}
        <div className="bars">{data.map((d, i) => <button type="button" key={d.date} tabIndex={-1} aria-hidden="true" onPointerEnter={() => setOn(i)} onClick={() => setOn(i)} className={on === i ? 'on' : ''}><motion.i initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: i * 0.012, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} style={{ height: `${(d[k] / max) * 100}%` }} /></button>)}</div>
      </div>
      <div className="xaxis" aria-hidden="true"><span>{short(data[0].date)}</span><span>{short(data.at(-1).date)}</span></div>
    </section>
  );
}

function Weight({ weights, onLog }) {
  const [on, setOn] = useState(null);
  const W = 600; const H = 150;
  const lo = Math.min(...weights.map((w) => w.kg)) - 1; const hi = Math.max(...weights.map((w) => w.kg)) + 1;
  const t = (d) => Date.parse(d); const t0 = t(weights[0]?.date); const span = t(weights.at(-1)?.date) - t0;
  const pts = weights.map((w) => [span ? 14 + ((t(w.date) - t0) / span) * (W - 28) : W / 2, H - ((w.kg - lo) / (hi - lo)) * H]);
  const cur = weights[on ?? weights.length - 1];
  return (
    <section className="slab chart"><header className="slab-head"><h2>Weight</h2><span>{cur && `${short(cur.date)}: ${cur.kg} kg`}</span><button className="link" onClick={onLog}>Log weight</button></header>
      {weights.length ? <svg className="line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Weight from ${weights[0].kg} to ${weights.at(-1).kg} kilograms`} onPointerLeave={() => setOn(null)} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W; setOn(pts.reduce((b, p, i) => (Math.abs(p[0] - x) < Math.abs(pts[b][0] - x) ? i : b), 0)); }}>
        {[0.02, 0.5, 0.98].map((y) => <line key={y} x1="0" x2={W} y1={y * H} y2={y * H} className="grid-line" />)}
        <motion.polyline points={pts.map((p) => p.join(',')).join(' ')} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
        {pts.map((p, i) => (i === (on ?? pts.length - 1) ? <circle key={i} cx={p[0]} cy={p[1]} r="6" /> : null))}
      </svg> : <p className="empty">Log your weight once a week to see the trend.</p>}
      {weights.length === 1 && <p className="note">One entry so far. The line appears with your second.</p>}
    </section>
  );
}

export default function Progress(ctx) {
  const { stats, user } = ctx;
  const sleep = useSleep(ctx);
  const [range, setRange] = useState('7');
  const [weigh, setWeigh] = useState(false);
  const [table, setTable] = useState(false);
  if (!stats || !sleep) return <div className="boot"><span className="boot-mark" role="status" aria-label="Loading" /></div>;
  const data = stats.series.slice(-Number(range)).map((d) => ({ ...d, sleep: sleep[d.date] ? sleepMinutes(sleep[d.date]) / 60 : 0 }));
  return (
    <>
      <header className="page-head"><h1>Progress</h1><Segmented label="Range" value={range} onChange={setRange} options={[['7', '7 days'], ['30', '30 days'], ['84', '12 weeks']]} /></header>
      <section className="tally"><div className="tally-main"><Flame size={30} /><div><b>{stats.streak}</b><span>day streak</span></div><p>{stats.best > stats.streak ? `Your best is ${plural(stats.best, 'day')}.` : stats.streak ? 'This is your best yet.' : 'Reach your walking and workout goals today to begin one.'}</p></div>
        <dl className="facts"><div><dt>Total steps</dt><dd>{num(stats.totals.steps)}</dd></div><div><dt>Workouts</dt><dd>{num(stats.totals.workouts)}</dd></div><div><dt>Minutes trained</dt><dd>{num(stats.totals.minutes)}</dd></div></dl></section>
      <WeekCard stats={stats} sleep={sleep} />
      <div className="two" key={range}>
        <Bars title="Steps" data={data} k="steps" goal={user.steps_goal} unit="steps" />
        <Bars title="Calories eaten" data={data} k="kcal" goal={user.calorie_goal} unit="kcal" />
        <Bars title="Minutes trained" data={data} k="minutes" unit="min" />
        {data.some((d) => d.sleep > 0) && <Bars title="Sleep" data={data} k="sleep" unit="hours" fmt={hours} />}
        <Weight weights={stats.weights} onLog={() => setWeigh(true)} />
      </div>
      <BudgetCheck {...ctx} />
      <button className="link" aria-expanded={table} onClick={() => setTable(!table)}>{table ? 'Hide the table' : 'Show these numbers as a table'}</button>
      {table && <div className="slab tablewrap"><table><thead><tr><th>Date</th><th>Steps</th><th>Workouts</th><th>Minutes</th><th>Water</th><th>kcal</th></tr></thead><tbody>{[...data].reverse().map((d) => <tr key={d.date}><td>{short(d.date)}</td><td>{num(d.steps)}</td><td>{d.workouts}</td><td>{d.minutes}</td><td>{d.water}</td><td>{num(d.kcal)}</td></tr>)}</tbody></table></div>}
      <section className="slab"><header className="slab-head"><h2>Last 12 weeks</h2><span className="legend">0 goals{[0, 1, 2, 3, 4].map((n) => <i key={n} className={`g${n}`} />)}4 goals</span></header>
        <div className="heat" role="img" aria-label={`${stats.series.filter((d) => d.done === 4 && d.logged).length} days with all four goals complete in the last 12 weeks`}>{stats.series.map((d) => <i key={d.date} className={`g${d.logged ? d.done : 0}`} title={`${short(d.date)}: ${d.logged ? d.done : 0} of 4 goals`} />)}</div></section>
      <section className="slab"><header className="slab-head"><h2>Honours</h2><span>{stats.badges.filter((b) => b.earned).length} of {stats.badges.length}</span></header>
        <ul className="badges">{stats.badges.map((b) => <li key={b.id} className={b.earned ? 'earned' : ''}><span className="medal">{b.earned ? <Award size={24} /> : <Lock size={18} />}</span><b>{b.name}</b><small>{b.how}</small>{!b.earned && <><span className="bar"><i style={{ transform: `scaleX(${b.value / b.target})` }} /></span><small>{num(b.value)} / {num(b.target)}</small></>}</li>)}</ul></section>
      <WeightSheet isOpen={weigh} close={() => setWeigh(false)} {...ctx} />
    </>
  );
}
