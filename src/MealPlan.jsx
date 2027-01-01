import { useState } from 'react';
import { ArrowLeft, BookPlus, RefreshCw, ShoppingBasket } from 'lucide-react';
import { Field, Segmented, Sheet } from './ui.jsx';
import { macroTargets } from './Food.jsx';
import { addDays, fmtDate, num, plural, todayStr } from './lib.js';
import { ALLERGENS, FOOD_TYPES, LIMITS, allowed, asFoods, dayFits, dayTotal, makePlan, shopping, splitList, swapMeal, totalOf } from '../shared/diet.js';

const START = { meals: 4, type: 'vegetarian', days: 7, allergies: [], dislikes: [] };
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const times = (i, portion) => (i.qty === 1 ? portion : `${i.qty} × ${portion}`);
/** Lets the page show that it is busy before a slow calculation starts. */
const afterPaint = () => new Promise((r) => { setTimeout(r, 60); });

export default function MealPlan(ctx) {
  const { records, saveRecord, user, change, date, toast, refreshStats } = ctx;
  const plan = records['plan:me']; const saved = records['diet:me'];
  const goal = { kcal: user.calorie_goal, protein: macroTargets({ calorie_goal: user.calorie_goal }, user).protein };
  const [editing, setEditing] = useState(!plan);
  const [at, setAt] = useState(() => { const n = plan ? Math.round((Date.parse(todayStr()) - Date.parse(plan.start)) / 86400000) : 0; return plan && n > 0 && n < plan.days.length ? n : 0; });
  const [list, setList] = useState(false);
  const [busy, setBusy] = useState(false);
  const day = plan?.days[Math.min(at, plan.days.length - 1)];

  const add = async (meals) => {
    setBusy(true); let ok = true;
    for (const m of meals) ok = ok && await change('POST', `/day/${todayStr()}/foods`, { meal: m.meal, source: 'search', items: asFoods(m.items) }, meals.length > 1 ? undefined : `${m.meal} added to today`);
    if (ok && meals.length > 1) toast('The whole day was added to today');
    if (ok && date !== todayStr()) refreshStats();
    setBusy(false);
  };
  const swap = async (i) => {
    setBusy(true); await afterPaint();
    const made = { kcal: plan.kcal, protein: plan.protein };
    const meals = swapMeal(day.meals, i, made, saved ?? START, seed());
    if (!meals) toast('Nothing else fits here with your choices. Try another meal, or make a new plan.', 'bad');
    else await saveRecord('plan', 'me', { ...plan, days: plan.days.map((d) => (d === day ? { meals } : d)) });
    setBusy(false);
  };
  return (
    <>
      <header className="page-head"><h1>Meal plan</h1><a className="link back" href="#food"><ArrowLeft size={16} /> Food</a></header>
      <p className="callout">This is general information, not medical advice. If you are pregnant or have a medical condition, ask a doctor or dietitian before following a plan.</p>
      {editing ? <Choices {...ctx} goal={goal} saved={saved} plan={plan} onDone={() => { setAt(0); setEditing(false); }} onCancel={plan && (() => setEditing(false))} /> : <>
        <section className="slab stack">
          <header className="slab-head"><h2>{plan.days.length > 1 ? 'Your week' : 'Your day'}</h2><button type="button" className="link" onClick={() => setEditing(true)}>New plan</button></header>
          {plan.days.length > 1 && <div className="week-pick"><Segmented label="Day" value={at} onChange={setAt} options={plan.days.map((_, i) => [i, fmtDate(addDays(plan.start, i), { weekday: 'short' })])} /></div>}
          <Total total={dayTotal(day.meals)} goal={plan} date={fmtDate(addDays(plan.start, Math.min(at, plan.days.length - 1)))} />
          {plan.kcal !== user.calorie_goal && <p className="note">This plan was made for {num(plan.kcal)} kcal. Your target is now {num(user.calorie_goal)} kcal. Make a new plan to match it.</p>}
          <div className="row start"><button type="button" className="btn" disabled={busy} onClick={() => add(day.meals)}><BookPlus size={17} /> Add this day to today</button><button type="button" className="btn" onClick={() => setList(true)}><ShoppingBasket size={17} /> Shopping list</button></div>
        </section>
        <div className="two">{day.meals.map((m, i) => (
          <section className="slab" key={`${at}-${i}`}><header className="slab-head"><h2>{m.meal}</h2><span>{num(totalOf(m.items).kcal)} kcal, {num(totalOf(m.items).protein)} g protein</span></header>
            <ul className="log">{asFoods(m.items).map((f) => <li key={f.name}><span className="log-name">{f.name}<small>{f.portion}</small></span><b>{num(f.kcal)} kcal</b></li>)}</ul>
            <div className="row start meal-act"><button type="button" className="btn" disabled={busy} onClick={() => swap(i)}><RefreshCw size={16} /> Swap</button><button type="button" className="btn" disabled={busy} onClick={() => add([m])}><BookPlus size={16} /> Add to today</button></div>
          </section>))}</div>
        <p className="note">Meals are chosen by plain rules from the app’s food list, not by AI. Values are estimates for typical recipes.{saved?.allergies.length > 0 && <> <b>Allergies: always check labels</b>, also on oil, spice mixes and asafoetida (hing). A recipe at home or in a restaurant can differ.</>}</p>
      </>}
      <Sheet open={list} onClose={() => setList(false)} title="Shopping list">{plan && <Shopping days={plan.days} />}</Sheet>
    </>
  );
}

function Total({ total, goal, date }) {
  const ok = dayFits([], goal) || (Math.abs(total.kcal - goal.kcal) <= goal.kcal * LIMITS.kcal && total.protein >= goal.protein * LIMITS.protein);
  return (
    <div className="plan-total"><p>{date}</p><p className="target-move"><b>{num(total.kcal)} kcal</b> <span>of {num(goal.kcal)}</span></p>
      <p>{num(total.protein)} g protein of {num(goal.protein)}, {num(total.carbs)} g carbs, {num(total.fat)} g fat</p>
      {!ok && <p className="error">This day does not reach your targets. It is the closest that was found.</p>}</div>
  );
}

function Choices({ goal, saved, plan, saveRecord, onDone, onCancel }) {
  const [f, setF] = useState(() => { const s = saved ?? START; return { ...s, dislikes: s.dislikes.join(', ') }; });
  const [busy, setBusy] = useState(false);
  const [close, setClose] = useState(null); // the closest plan, when none fits
  const set = (p) => { setF({ ...f, ...p }); setClose(null); };
  const settings = () => ({ meals: f.meals, type: f.type, days: f.days, allergies: f.allergies, dislikes: splitList(f.dislikes).slice(0, 40).map((x) => x.slice(0, 40)) });
  const keep = async (days) => {
    const ok = await saveRecord('diet', 'me', settings()) && await saveRecord('plan', 'me', { start: todayStr(), kcal: goal.kcal, protein: goal.protein, days: days.map((d) => ({ meals: d.meals })) });
    if (ok) onDone(); else setBusy(false);
  };
  const make = async (e) => {
    e.preventDefault(); setBusy(true); setClose(null); await afterPaint();
    const p = makePlan(goal, settings(), f.days, seed());
    if (p.ok) await keep(p.days); else { setClose(p); setBusy(false); }
  };
  const short = close?.days.filter((d) => !d.ok);
  const count = allowed(settings()).length;
  return (
    <form className="slab stack" onSubmit={make}>
      <h2>What should it fit?</h2>
      <p>It aims for your targets: {num(goal.kcal)} kcal and about {num(goal.protein)} g of protein a day. You can change the calories in Goals and settings.</p>
      <div className="group"><span className="group-label">Length</span><Segmented label="Length" value={f.days} onChange={(days) => set({ days })} options={[[1, 'One day'], [7, 'One week']]} /></div>
      <div className="group"><span className="group-label">Meals a day</span><Segmented label="Meals a day" value={f.meals} onChange={(meals) => set({ meals })} options={[[3, '3 meals'], [4, '1 snack'], [5, '2 snacks']]} /></div>
      <div className="group"><span className="group-label">Food type</span><div className="options">{FOOD_TYPES.map(([id, label]) => <button type="button" key={id} aria-pressed={f.type === id} onClick={() => set({ type: id })}>{label}</button>)}</div></div>
      <div className="group"><span className="group-label">Allergies</span><div className="options">{ALLERGENS.map(([id, label]) => { const on = f.allergies.includes(id); return <button type="button" key={id} aria-pressed={on} onClick={() => set({ allergies: on ? f.allergies.filter((x) => x !== id) : [...f.allergies, id] })}>{label}</button>; })}</div>
        {f.allergies.length > 0 && <p className="callout">Foods with these allergens, and foods whose allergens are not known, are left out. <b>Still check every label</b>, also on oil, spice mixes and asafoetida (hing). For a severe allergy, ask your doctor first.</p>}</div>
      <Field label="Foods you do not want" placeholder="mutton, brinjal" value={f.dislikes} onChange={(e) => set({ dislikes: e.target.value })} hint="Separate them with commas." maxLength={600} />
      {close && <div className="callout stack" role="alert"><p><b>No plan fits these limits.</b> {close.days.length === 0 ? `Your choices leave ${plural(close.foods, 'food')}, which is not enough for every meal.` : `${short.length === close.days.length ? 'No day' : `${plural(short.length, 'day')} of ${close.days.length} did not`} ${short.length === close.days.length ? 'reached' : 'reach'} both targets. The closest is ${num(dayTotal(short[0].meals).kcal)} kcal with ${num(dayTotal(short[0].meals).protein)} g of protein.`} Remove a food you do not want, choose another number of meals, or try again.</p>
        {close.days.length > 0 && <button type="button" className="btn" disabled={busy} onClick={() => { setBusy(true); keep(close.days); }}>Use the closest plan</button>}</div>}
      <p className="note">{plural(count, 'food')} can be used with these choices.</p>
      <div className="row start"><button className="btn gold" disabled={busy}>{busy ? 'Making your plan' : plan ? 'Replace my plan' : 'Make my plan'}</button>{onCancel && <button type="button" className="btn" disabled={busy} onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

function Shopping({ days }) {
  const [got, setGot] = useState([]);
  return (
    <div className="stack"><p className="note">Everything in the plan for one person. Dishes also need onion, tomato, garlic, oil and spices as you cook them.</p>
      <ul className="shopping">{shopping(days).map((x) => (
        <li key={x.name}><label><input type="checkbox" checked={got.includes(x.name)} onChange={() => setGot((g) => (g.includes(x.name) ? g.filter((n) => n !== x.name) : [...g, x.name]))} /><span className="log-name">{x.name}<small>{[times(x, x.portion), x.needs && `made with ${x.needs}`].filter(Boolean).join(', ')}</small></span></label></li>))}</ul></div>
  );
}
