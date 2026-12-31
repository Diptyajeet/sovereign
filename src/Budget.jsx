import { useState } from 'react';
import { Segmented } from './ui.jsx';
import { api, num, plural, todayStr } from './lib.js';
import { TREND, trendTarget } from '../shared/goals.js';
import { toForm, toPayload } from './Goals.jsx';

const LEVELS = [['sitting', 'Sitting'], ['light', 'Light'], ['active', 'Active'], ['very', 'Very active']];
const ABOUT = {
  sitting: 'Mostly at a desk, with little walking.', light: 'Some walking and standing. Most people fit here.',
  active: 'On your feet for much of the day.', very: 'Physical work for most of the day.',
};
/** How active an ordinary day is. Part of the calorie formula. */
export const ActivityLevel = ({ value, onChange }) => (
  <div className="group"><span className="group-label">An ordinary day, without workouts</span>
    <Segmented label="Activity level" value={value} onChange={onChange} options={LEVELS} /><p className="note">{ABOUT[value]}</p></div>
);

export const useOffer = ({ stats, user, records }) => (stats ? trendTarget({ series: stats.series, weights: stats.weights, user, activity: records['activity:me']?.level, today: todayStr(), last: records['budget:me'] }) : null);

/** Compares the calorie target with the real weight trend. Nothing changes until the person says yes. */
export function BudgetCheck(ctx) {
  const { user, setUser, saveRecord, toast, failed, refreshStats } = ctx;
  const [busy, setBusy] = useState(false);
  const r = useOffer(ctx);
  if (!r) return null;
  const { have, why, kcal } = r;
  const answer = async (yes) => {
    setBusy(true);
    try {
      if (yes) { setUser(await api('PUT', '/profile', toPayload({ ...toForm(user), calorie_goal: kcal }))); refreshStats(); }
      await saveRecord('budget', 'me', { date: todayStr(), answer: yes ? 'accepted' : 'refused', kcal });
      toast(yes ? `Your target is now ${num(kcal)} kcal` : 'Your target stays as it is', yes ? 'gold' : 'info');
    } catch (e) { failed(e); }
    setBusy(false);
  };
  const trend = why && (why.week === 0 ? 'stayed about the same' : `went ${why.week > 0 ? 'up' : 'down'} by about ${Math.abs(why.week)} kg a week`);
  const seen = why && `In the last 4 weeks you logged ${plural(why.days, 'day')} of food, at about ${num(why.ate)} kcal a day, and your weight ${trend}.`;
  return (
    <section className={`slab stack budget ${r.status}`}>
      <h2>Calorie target check</h2>
      {r.status === 'few' && <p>Sovereign can compare your target with your real weight trend. It needs {TREND.food} days of food entries and {TREND.weights} weigh-ins that are at least two weeks apart, all within 4 weeks. So far: {plural(have.food, 'day')} of food and {plural(have.weights, 'weigh-in')}{have.weights > 1 ? ` over ${plural(have.span, 'day')}` : ''}.</p>}
      {r.status === 'wait' && <p>Your target is checked at most once a week. The next check comes a week after your last change or answer.</p>}
      {r.status === 'odd' && <p>{seen} These do not fit together, which usually means that some food was not logged, so there is no suggestion.</p>}
      {r.status === 'fits' && <p>{seen} Your target of {num(user.calorie_goal)} kcal fits, so there is nothing to change.</p>}
      {r.status === 'offer' && <>
        <p className="offer">{num(user.calorie_goal)} <span aria-label="to">→</span> <b>{num(kcal)} kcal</b></p>
        <p>{seen} That suggests your weight stays steady at about {num(why.steady)} kcal a day.</p>
        <p>{user.aim === 'lose' && user.age >= 18 ? 'The new target aims for slow weight loss.' : user.aim === 'build' ? 'The new target aims for slow weight gain.' : 'The new target aims to keep your weight steady.'}{r.more ? ' This is one small step. Another may follow in a week or more.' : ''}</p>
        <div className="row start"><button type="button" className="btn gold" disabled={busy} onClick={() => answer(true)}>Use {num(kcal)} kcal</button><button type="button" className="btn" disabled={busy} onClick={() => answer(false)}>Keep {num(user.calorie_goal)}</button></div>
      </>}
      <p className="note">This is an estimate from your own entries, not medical advice.</p>
    </section>
  );
}
