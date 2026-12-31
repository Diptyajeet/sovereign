// What sync does to the diary on the phone: which entries wait to be sent, how the server's answer is stored, and how
// two diaries are joined the first time. No network here, see sync.js.
import { RECORDS_VERSION } from '../shared/records.js';
import { GOALS, counted, ensureDay, goalsFor, newUid, pick, total } from './state.js';

const PROFILE = ['name', 'sex', 'age', 'height_cm', 'aim', ...GOALS, 'training_days', 'favorites'];
const FIELDS = { workout: ['date', 'type', 'minutes', 'detail', 'kcal'], food: ['date', 'meal', 'name', 'portion', 'kcal', 'protein', 'carbs', 'fat', 'source'] };
const LIST = { workout: 'workouts', food: 'foods' };
const RANK = ['profile', 'goals', 'typed', 'count', 'water', 'weight', 'workout', 'food', 'record']; // a new day's own goals must arrive before its entries
const split = (k) => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };
export const MAX_CHANGES = 100;

/** Everything that syncs, as one text per entry. Zeros are left out, so an untouched day has nothing to send but its goals. */
function items(s) {
  const m = new Map();
  if (s.onboarded) m.set('profile:', JSON.stringify(pick(s.profile, PROFILE)));
  for (const [date, d] of Object.entries(s.days)) {
    m.set(`goals:${date}`, JSON.stringify(pick(d, GOALS)));
    if (d.manual) m.set(`typed:${date}`, JSON.stringify(d.manual));
    if (d.auto) m.set(`count:${date}`, JSON.stringify(d.auto));
    if (d.water) m.set(`water:${date}`, JSON.stringify(d.water));
  }
  for (const [date, kg] of Object.entries(s.weights)) m.set(`weight:${date}`, JSON.stringify(kg));
  for (const kind of ['workout', 'food']) for (const x of s[LIST[kind]]) m.set(`${kind}:${x.uid}`, JSON.stringify(pick(x, FIELDS[kind])));
  for (const [k, v] of Object.entries(s.records)) m.set(`record:${k}`, JSON.stringify(v));
  return m;
}
const touch = (s, k, at) => { s.sync.dirty[k] = { at, v: ++s.sync.v }; };

/** After an edit, notes what changed so it can be sent. Returns the kinds that changed. */
export function mark(from, next, at) {
  const a = items(from); const b = items(next); const kinds = new Set();
  const note = (k, t = at) => { touch(next, k, t); kinds.add(split(k)[0]); };
  for (const [k, v] of b) {
    if (a.get(k) === v) continue;
    const [kind, date] = split(k);
    // Goals copied onto a new day are not an edit. Time 0 tells the server to use them only if it has none.
    note(k, kind === 'goals' && !a.has(k) && v === JSON.stringify(goalsFor(next, date)) ? 0 : at);
  }
  for (const k of a.keys()) if (!b.has(k)) note(k);
  return kinds;
}

/** Entries saved by an older version of the app, which knows nothing about sync, still have to be sent. */
export function adopt(s, at) {
  for (const kind of ['workout', 'food']) for (const x of s[LIST[kind]]) if (!x.uid) { x.uid = newUid(); touch(s, `${kind}:${x.uid}`, at); }
  // An older version skipped the records it did not know, so everything is fetched once more.
  if (s.sync.records !== RECORDS_VERSION) { s.sync.records = RECORDS_VERSION; s.sync.cursor = 0; }
}

/** The next changes to send, leaving out the ones in `tried`. */
export function nextRound(s, now, tried = {}) {
  const { address, cookie, device, cursor, seen, dirty } = s.sync;
  const all = items(s);
  const keys = Object.keys(dirty).filter((k) => tried[k] !== dirty[k].v).sort((x, y) => RANK.indexOf(split(x)[0]) - RANK.indexOf(split(y)[0]));
  const send = keys.slice(0, MAX_CHANGES);
  const changes = send.map((k) => {
    const [kind, key] = split(k);
    return { kind, key, at: dirty[k].at, value: all.has(k) ? JSON.parse(all.get(k)) : LIST[kind] || kind === 'record' ? null : 0 };
  });
  return { address, cookie, sent: Object.fromEntries(send.map((k) => [k, dirty[k].v])), body: { device, since: cursor, seen, now, changes } };
}

/** Stores one change from the server. */
function put(s, { kind, key, value }) {
  if (kind === 'profile') { s.profile = { ...value, weight_kg: s.profile.weight_kg }; s.onboarded = true; return; }
  if (kind === 'weight') { s.weights[key] = value; return; }
  if (kind === 'record') { if (value === null) delete s.records[key]; else s.records[key] = value; return; }
  if (LIST[kind]) {
    const list = s[LIST[kind]]; const i = list.findIndex((x) => x.uid === key);
    if (value === null) { if (i >= 0) list.splice(i, 1); return; }
    ensureDay(s, value.date);
    if (i >= 0) Object.assign(list[i], value); else list.push({ id: s.nextId++, uid: key, ...value });
    return;
  }
  const day = ensureDay(s, key);
  if (kind === 'goals') Object.assign(day, value);
  if (kind === 'water') day.water = value;
  if (kind === 'typed') day.manual = value;
  if (kind === 'count') day.others = value;
}
function latestWeight(s) { const d = Object.keys(s.weights).sort().at(-1); if (d) s.profile.weight_kg = s.weights[d]; }
/** New goals from another device count from today, as they do when you change them here. */
function goalsToday(s, today, at) {
  const day = s.days[today]; const g = goalsFor(s, today);
  if (day && GOALS.some((k) => day[k] !== g[k])) { Object.assign(day, g); touch(s, `goals:${today}`, at); }
}

export function applyRound(s, { sent, since, reply }, today, at) {
  const { sync } = s;
  const refused = new Set(reply.refused.map((r) => `${r.kind}:${r.key}`));
  for (const [k, v] of Object.entries(sent)) if (sync.dirty[k]?.v === v && !refused.has(k)) delete sync.dirty[k];
  const goals = JSON.stringify(goalsFor(s, today));
  // Something edited here since the round was sent stays as it is. It goes out next, and the server then decides.
  for (const c of reply.changes) if (!sync.dirty[`${c.kind}:${c.key}`]) put(s, c);
  latestWeight(s);
  if (JSON.stringify(goalsFor(s, today)) !== goals) goalsToday(s, today, at);
  if (sync.cursor === since) sync.cursor = reply.cursor;
  Object.assign(sync, { seen: reply.now, last: at, expired: false });
}

const size = (s) => ({ days: Object.values(s.days).filter((d) => total(d) || d.water).length, workouts: s.workouts.length, foods: s.foods.length, weights: Object.keys(s.weights).length });
const same = { workout: (x) => JSON.stringify([x.date, x.type, x.minutes, x.detail]), food: (x) => JSON.stringify([x.date, x.meal, x.name, x.portion, x.kcal]) };

/**
 * Joins the phone's diary with the account's when sync is turned on. `s.sync` must be set. Changes `s`, notes what has
 * to be uploaded, and returns a summary to show first.
 */
export function join(s, changes, today, at) {
  const account = new Map(changes.map((c) => [`${c.kind}:${c.key}`, c]));
  const out = { phone: size(s), same: 0, removed: 0, bothDays: 0, goals: account.has('profile:') ? 'account' : 'phone' };
  const theirs = { days: {}, workouts: [], foods: [], weights: {}, records: {}, profile: s.profile, nextId: 1 };
  for (const c of account.values()) if (c.kind !== 'profile') put(theirs, c);
  out.account = size(theirs);

  for (const kind of ['workout', 'food']) {
    const mine = s[LIST[kind]]; const taken = new Set();
    for (const x of mine) { if (!x.uid || taken.has(x.uid)) x.uid = newUid(); taken.add(x.uid); }
    // The same entry in both places, for example after restoring an old backup, is kept once.
    const free = new Map();
    for (const x of theirs[LIST[kind]]) if (!taken.has(x.uid)) { const k = same[kind](x); free.set(k, [...(free.get(k) ?? []), x.uid]); }
    for (const x of mine) {
      if (!account.has(`${kind}:${x.uid}`)) { const uid = free.get(same[kind](x))?.shift(); if (uid) x.uid = uid; }
      const c = account.get(`${kind}:${x.uid}`);
      if (!c) touch(s, `${kind}:${x.uid}`, at); else if (c.value === null) out.removed++; else out.same++;
    }
  }
  const before = s.days; const weights = s.weights;
  s.days = structuredClone(before); s.weights = { ...weights };
  for (const c of account.values()) put(s, c);
  // Days on both sides: the larger number is kept, because adding them would count the same walk or glass twice.
  for (const [date, mine] of Object.entries(before)) {
    const day = s.days[date]; const other = theirs.days[date];
    if (!account.has(`goals:${date}`)) touch(s, `goals:${date}`, account.has('profile:') ? 0 : at);
    if (mine.auto) touch(s, `count:${date}`, at);
    if (other && (total(mine) || mine.water) && (total(other) || other.water)) out.bothDays++;
    const water = Math.max(mine.water, other?.water ?? 0);
    if (water !== (other?.water ?? 0)) touch(s, `water:${date}`, at);
    day.water = water;
    if (!other?.others) delete day.others; // counted by a device this account does not know, so it stays as typed steps
    const steps = Math.max(total(mine), other ? total(other) : 0);
    day.manual = steps - counted(day);
    if (day.manual !== (other?.manual ?? 0)) touch(s, `typed:${date}`, at);
  }
  for (const date of Object.keys(weights)) if (!account.has(`weight:${date}`)) touch(s, `weight:${date}`, at);
  // Settings and saved meals: the account's copy wins, and what only the phone has is added.
  for (const k of Object.keys(s.records)) if (!account.has(`record:${k}`)) touch(s, `record:${k}`, at);
  latestWeight(s);
  if (!account.has('profile:') && s.onboarded) touch(s, 'profile:', at);
  if (account.has('profile:') && !account.has(`goals:${today}`)) goalsToday(s, today, at);
  out.upload = Object.keys(s.sync.dirty).length;
  out.after = size(s);
  return out;
}
