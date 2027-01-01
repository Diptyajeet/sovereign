import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Field, Sheet } from './ui.jsx';
import { num, plural } from './lib.js';
import { newId } from '../shared/records.js';

const FIELDS = ['name', 'portion', 'kcal', 'protein', 'carbs', 'fat'];
export const plainFood = (f) => Object.fromEntries(FIELDS.map((k) => [k, f[k]]));
const kcalOf = (items) => items.reduce((n, i) => n + i.kcal, 0);

/** Names a meal from the diary and keeps it for next time. */
export function SaveMealSheet({ meal, close, saveRecord, toast }) {
  return <Sheet open={!!meal} onClose={close} title="Save this meal">{meal && <Form meal={meal} close={close} saveRecord={saveRecord} toast={toast} />}</Sheet>;
}
function Form({ meal, close, saveRecord, toast }) {
  const [name, setName] = useState(`My ${meal.name.toLowerCase()}`);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    if (await saveRecord('meal', newId(), { name: name.trim(), items: meal.items.slice(0, 20).map(plainFood) })) { toast('Meal saved. Find it under Add food, Saved.', 'gold'); close(); } else setBusy(false);
  };
  return (
    <form className="stack" onSubmit={save}><Field label="Name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <p className="note">{plural(meal.items.length, 'item')}, {num(kcalOf(meal.items))} kcal: {meal.items.map((i) => i.name).join(', ')}</p>
      <button className="btn gold wide" disabled={busy || !name.trim()}>Save meal</button></form>
  );
}

export function SavedTab({ records, saveRecord, onItems }) {
  const meals = Object.entries(records).filter(([k]) => k.startsWith('meal:')).sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const [removing, setRemoving] = useState(null);
  if (!meals.length) return <p className="empty">No saved meals yet. On the Food page, choose “Save meal” beside a meal you have logged.</p>;
  return (
    <ul className="results saved">{meals.map(([k, m]) => (
      <li key={k}><button type="button" onClick={() => onItems(m.items.map((i) => ({ ...i, source: 'manual' })))}><span className="log-name">{m.name}<small>{m.items.map((i) => i.name).join(', ')}</small></span><b>{num(kcalOf(m.items))} kcal</b><Plus size={17} /></button>
        {removing === k ? <span className="row"><button type="button" className="btn danger" onClick={() => saveRecord('meal', k.slice(5), null)}>Delete</button><button type="button" className="btn" onClick={() => setRemoving(null)}>Keep</button></span>
          : <button type="button" className="icon-btn quiet" aria-label={`Delete saved meal ${m.name}`} onClick={() => setRemoving(k)}><Trash2 size={16} /></button>}</li>))}</ul>
  );
}

/** Name, portion and calories of one food before it is saved. Changing the calories moves the grams by the same share. */
export function EditFood({ item, onChange }) {
  const [text, setText] = useState(String(Math.round(item.kcal)));
  const base = item.base ?? item;
  const kcal = (e) => {
    const t = e.target.value.replace(/[^\d.]/g, ''); setText(t);
    const n = Math.min(5000, Number(t) || 0); const k = base.kcal > 0 ? n / base.kcal : 1; const g = (v) => Math.min(1000, Math.round(v * k * 10) / 10);
    onChange({ kcal: n, base, protein: g(base.protein), carbs: g(base.carbs), fat: g(base.fat) });
  };
  return (
    <div className="edit-food"><Field label="Name" maxLength={80} value={item.name} onChange={(e) => onChange({ name: e.target.value })} />
      <Field label="Portion" maxLength={60} value={item.portion} onChange={(e) => onChange({ portion: e.target.value })} />
      <Field label="Calories for one portion (kcal)" inputMode="decimal" value={text} onChange={kcal} /></div>
  );
}
export const EditButton = ({ item, open, onClick }) => <button type="button" className={`icon-btn quiet ${open ? 'on' : ''}`} aria-label={`Edit ${item.name}`} aria-expanded={open} onClick={onClick}><Pencil size={16} /></button>;
