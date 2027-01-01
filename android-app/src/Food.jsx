import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bookmark, CalendarDays, Camera, Images, Minus, PenLine, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Field, Segmented, Sheet } from './ui.jsx';
import { DateNav } from './Today.jsx';
import { api, num, phone, plural, preparePhoto, todayStr } from './lib.js';
import { useOffer } from './Budget.jsx';
import { EditButton, EditFood, SaveMealSheet, SavedTab, plainFood } from './Meals.jsx';
import { estimate } from './photo.js';

const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const mealNow = () => { const h = new Date().getHours(); return h >= 5 && h < 11 ? 'Breakfast' : h >= 11 && h < 16 ? 'Lunch' : h >= 18 && h < 23 ? 'Dinner' : 'Snack'; };

/** Macro targets: 1.6 g protein per kg, 30% of calories from fat, the rest from carbs. */
export function macroTargets(day, user) {
  const protein = Math.round(Math.min((user.weight_kg ?? 70) * 1.6, (day.calorie_goal * 0.35) / 4));
  const fat = Math.round((day.calorie_goal * 0.3) / 9);
  return { protein, fat, carbs: Math.round((day.calorie_goal - protein * 4 - fat * 9) / 4) };
}
export function MacroBar({ day, user }) {
  const t = macroTargets(day, user);
  return <dl className="macros">{[['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']].map(([k, label]) => (
    <div key={k}><dt>{label}</dt><dd><b>{day.totals[k]}</b> / {t[k]} g</dd><span className="bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(1, day.totals[k] / t[k]) }} transition={{ duration: 0.8 }} /></span></div>))}</dl>;
}

export function FoodPage(ctx) {
  const { day, user, date, setDate, open, change, refreshStats } = ctx;
  const [saving, setSaving] = useState(null);
  const offer = useOffer(ctx)?.status === 'offer';
  const again = async (f) => { if (await change('POST', `/day/${todayStr()}/foods`, { meal: f.meal, source: f.source, items: [plainFood(f)] }, `${f.name} logged again today`) && date !== todayStr()) refreshStats(); };
  const left = day.calorie_goal - day.totals.kcal;
  return (
    <>
      <header className="page-head"><h1>Food</h1><DateNav date={date} setDate={setDate} /></header>
      <section className="slab food-hero">
        <div><div className="big-num">{num(Math.abs(left))}<small>{left >= 0 ? 'kcal left' : 'kcal over target'}</small></div>
          <span className={`bar tall ${left < 0 ? 'over' : ''}`}><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(1, day.totals.kcal / day.calorie_goal) }} transition={{ duration: 0.9 }} /></span>
          <p className="note">{num(day.totals.kcal)} eaten of {num(day.calorie_goal)}. Steps and workouts burned about {num(day.burned)}, which is not added to your target.</p>
          {offer && <p className="note">Your weight trend suggests a small change. <a className="link" href="#progress">See the suggestion</a></p>}</div>
        <MacroBar day={day} user={user} />
        <div className="row start"><button className="btn gold big" onClick={() => open('food')}><Camera size={19} /> Add food</button><a className="btn big" href="#plan"><CalendarDays size={19} /> Meal plan</a></div>
      </section>
      <div className="meals">{MEALS.map((m) => {
        const items = day.foods.filter((f) => f.meal === m);
        return (
          <section className="slab" key={m}><header className="slab-head"><h2>{m}</h2>{items.length > 0 && <span>{num(items.reduce((n, f) => n + f.kcal, 0))} kcal</span>}{items.length > 0 && <button type="button" className="link save-meal" onClick={() => setSaving({ name: m, items })}><Bookmark size={15} /> Save meal</button>}</header>
            {items.length ? <ul className="log"><AnimatePresence initial={false}>{items.map((f) => (
              <motion.li layout key={f.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }}>
                <span className="log-name">{f.name}<small>{[f.portion, f.source === 'photo' && 'photo estimate'].filter(Boolean).join(', ')}</small></span><b>{num(f.kcal)} kcal</b>
                <button className="icon-btn quiet again" title="Log again today" aria-label={`Log ${f.name} again today`} onClick={() => again(f)}><RotateCcw size={16} /></button>
                <button className="icon-btn quiet" aria-label={`Remove ${f.name}`} onClick={() => change('DELETE', `/foods/${f.id}`, undefined, 'Food removed')}><Trash2 size={16} /></button>
              </motion.li>))}</AnimatePresence></ul> : <p className="empty">Nothing logged</p>}
          </section>);
      })}</div>
      <SaveMealSheet meal={saving} close={() => setSaving(null)} {...ctx} />
    </>
  );
}

function PhotoTab({ onItems, photoLink, close }) {
  const [photo, setPhoto] = useState(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState('idle'); // idle, busy, done
  const [msg, setMsg] = useState('');
  const camera = useRef(null); const gallery = useRef(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const pick = async (file) => { if (!file) return; setMsg(''); setState('idle'); try { setPhoto(await preparePhoto(file)); } catch (e) { setMsg(e.message); } phone.clearPhotos().catch(() => {}); };
  const run = async () => {
    setState('busy'); setMsg('');
    try {
      const r = await estimate(photo, note);
      if (!alive.current) return;
      if (!r.found) { setState('idle'); setMsg('No food found in this photo. Try a clearer shot from above.'); return; }
      onItems(r.items);
      setState('done'); setMsg(`${{ low: 'Low', high: 'High' }[r.confidence] ?? 'Medium'} confidence. This is an estimate. ${r.note} Check it below before saving.`);
    } catch (e) { if (alive.current) { setState('idle'); setMsg(e.message); } }
  };
  if (!photoLink) return (
    <div className="unset"><Camera size={34} strokeWidth={1.4} /><b>Photo estimates are off</b><p>They use your Sovereign website account. Search, Saved and Manual work without one.</p>
      <a className="btn" href="#settings" onClick={close}>Turn on in settings</a></div>);
  const taken = (e) => { pick(e.target.files[0]); e.target.value = ''; };
  return (
    <div className="stack">
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a meal photo" onChange={taken} /><input ref={gallery} type="file" accept="image/*" hidden aria-label="Choose a meal photo" onChange={taken} />
      <button type="button" className={`drop ${photo ? 'has' : ''} ${state}`} onClick={() => camera.current.click()} disabled={state === 'busy'}>
        {photo ? <img src={photo.url} alt="Your meal" /> : <><Camera size={34} strokeWidth={1.400} /><b>Take a photo</b><span>Shoot from above with the whole plate in view</span></>}
        {state === 'busy' && <span className="scan" />}
      </button>
      <button type="button" className="btn wide" disabled={state === 'busy'} onClick={() => gallery.current.click()}><Images size={17} /> Choose from gallery</button>
      {photo && state !== 'done' && <><Field label="Anything the photo hides? (optional)" placeholder="Cooked in ghee, half portion" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className="btn gold wide" disabled={state === 'busy'} onClick={run}>{state === 'busy' ? 'Estimating, about 10 to 20 seconds' : 'Estimate calories'}</button></>}
      {msg && <p className="callout" role="status">{msg}</p>}
      {!photo && <p className="note">Your photo is sent to {photoLink.address.replace(/^https?:\/\//, '')} and on to the AI service that website uses, Google (Gemini) or Anthropic (Claude), for the estimate. Sovereign does not keep a copy.</p>}
    </div>
  );
}

function SearchTab({ onItems }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    let on = true;
    if (!q.trim()) { setRes([]); return undefined; }
    const t = setTimeout(() => api('GET', `/foods/search/${encodeURIComponent(q)}`).then((r) => { if (on) { setRes(r); setErr(''); } }).catch((e) => on && setErr(e.message)), 120);
    return () => { on = false; clearTimeout(t); };
  }, [q]);
  return (
    <div className="stack"><Field label="Search common foods" type="search" placeholder="Rice, dal, banana, pizza" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p className="callout">{err}</p>}
      <ul className="results">{res.map((f) => <li key={f.name}><button type="button" onClick={() => onItems([{ ...f, source: 'search' }])}><span className="log-name">{f.name}<small>{f.portion}</small></span><b>{f.kcal} kcal</b><Plus size={17} /></button></li>)}</ul>
      {res.some((f) => f.from) && <p className="note">Values are typical. The Indian dishes come from the <b>Indian Nutrient Databank</b>, and home cooking can differ, above all in oil.</p>}
      {q.trim() && !res.length && !err && <p className="empty">No match for “{q.trim()}”. Add it yourself under Manual.</p>}
    </div>
  );
}

function ManualTab({ onItems }) {
  const blank = { name: '', kcal: '', protein: '', carbs: '', fat: '' };
  const [f, setF] = useState(blank);
  const set = (k) => (e) => setF({ ...f, [k]: k === 'name' ? e.target.value : e.target.value.replace(/[^\d.]/g, '') });
  const add = (e) => { e.preventDefault(); onItems([{ name: f.name.trim(), portion: '', kcal: +f.kcal, protein: +f.protein, carbs: +f.carbs, fat: +f.fat, source: 'manual' }]); setF(blank); };
  return (
    <form className="stack" onSubmit={add}><Field label="Food" maxLength={80} value={f.name} onChange={set('name')} /><Field label="Calories (kcal)" inputMode="decimal" value={f.kcal} onChange={set('kcal')} />
      <div className="grid3"><Field label="Protein (g)" inputMode="decimal" value={f.protein} onChange={set('protein')} /><Field label="Carbs (g)" inputMode="decimal" value={f.carbs} onChange={set('carbs')} /><Field label="Fat (g)" inputMode="decimal" value={f.fat} onChange={set('fat')} /></div>
      <button className="btn wide" disabled={!f.name.trim() || !(+f.kcal >= 0 && f.kcal !== '')}>Add to list</button></form>
  );
}

function FoodForm({ close, log, photoLink, records, saveRecord }) {
  const [tab, setTab] = useState(photoLink ? 'photo' : 'search');
  const [meal, setMeal] = useState(mealNow);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const add = (list) => setItems((x) => [...x, ...list.map((i) => ({ ...i, qty: 1, key: Math.random() }))]);
  const [editing, setEditing] = useState(null);
  const edit = (key, p) => setItems((x) => x.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const kcal = items.reduce((n, i) => n + i.kcal * i.qty, 0);
  const save = async () => {
    setBusy(true);
    const source = items.some((i) => i.source === 'photo') ? 'photo' : items[0].source;
    const r1 = (n) => Math.round(n * 10) / 10;
    const ok = await log('foods', { meal, source, items: items.map((i) => ({ name: i.name.trim().slice(0, 80), portion: (i.qty === 1 ? i.portion : `${i.qty} × ${i.portion || 'portion'}`).slice(0, 80), kcal: Math.round(i.kcal * i.qty), protein: r1(i.protein * i.qty), carbs: r1(i.carbs * i.qty), fat: r1(i.fat * i.qty) })) }, `Added ${num(kcal)} kcal to ${meal.toLowerCase()}`);
    setBusy(false); if (ok) close();
  };
  const bad = items.some((i) => !i.name.trim()) || kcal > 5000 * items.length;
  const Icon = { photo: Camera, search: Search, saved: Bookmark, manual: PenLine };
  const lab = (k, t) => { const I = Icon[k]; return <><I size={16} /> {t}</>; };
  return (
    <>
      <Segmented label="Meal" options={MEALS.map((m) => [m, m])} value={meal} onChange={setMeal} />
      <div className="tabs" role="group" aria-label="How to add food">{[['photo', 'Photo'], ['search', 'Search'], ['saved', 'Saved'], ['manual', 'Manual']].map(([k, t]) => <button type="button" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{lab(k, t)}</button>)}</div>
      <div hidden={tab !== 'photo'}><PhotoTab onItems={add} photoLink={photoLink} close={close} /></div>
      {tab === 'search' && <SearchTab onItems={add} />}{tab === 'saved' && <SavedTab records={records} saveRecord={saveRecord} onItems={add} />}{tab === 'manual' && <ManualTab onItems={add} />}
      {items.length > 0 && <div className="draft"><h3>To add</h3><ul className="log"><AnimatePresence initial={false}>{items.map((i) => (
        <motion.li layout key={i.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }}>
          <span className="log-name">{i.name}<small>{[i.portion, i.source === 'photo' && 'estimate'].filter(Boolean).join(', ')}</small></span>
          <EditButton item={i} open={editing === i.key} onClick={() => setEditing(editing === i.key ? null : i.key)} />
          <span className="qty"><button className="icon-btn" aria-label={`Less ${i.name}`} disabled={i.qty <= 0.5} onClick={() => edit(i.key, { qty: i.qty - 0.5 })}><Minus size={14} /></button><span>×{i.qty}</span><button className="icon-btn" aria-label={`More ${i.name}`} disabled={i.qty >= 5} onClick={() => edit(i.key, { qty: i.qty + 0.5 })}><Plus size={14} /></button></span>
          <b>{num(i.kcal * i.qty)} kcal</b><button className="icon-btn quiet" aria-label={`Remove ${i.name}`} onClick={() => setItems((x) => x.filter((y) => y.key !== i.key))}><Trash2 size={16} /></button>
          {editing === i.key && <EditFood item={i} onChange={(p) => edit(i.key, p)} />}
        </motion.li>))}</AnimatePresence></ul>
        <button className="btn gold wide sticky" disabled={busy || bad} onClick={save}>Add {plural(items.length, 'item')}, {num(kcal)} kcal</button></div>}
    </>
  );
}
export function FoodSheet({ isOpen, close, ...ctx }) { return <Sheet open={isOpen} onClose={close} title="Add food"><FoodForm {...ctx} close={close} /></Sheet>; }
