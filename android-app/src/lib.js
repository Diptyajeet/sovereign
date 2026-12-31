import { registerPlugin, Capacitor } from '@capacitor/core';
import { createEngine, localDate } from './engine.js';

const isPhone = Capacitor.isNativePlatform();
// In a desktop browser (npm run dev) the phone parts are stood in for, so screens can be worked on.
export const phone = isPhone ? registerPlugin('Sovereign') : new Proxy({
  load: async () => ({ text: localStorage.getItem('sovereign') }),
  save: async ({ text }) => localStorage.setItem('sovereign', text),
  stepStatus: async () => ({ sensor: false, enabled: false, permission: 'ask', days: {} }),
  insets: async () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  about: async () => ({ http: true }), lockStatus: async () => ({ available: false, on: false }),
  addListener: async () => ({ remove() {} }),
}, { get: (t, k) => t[k] ?? (async () => ({})) });

/** Called with the kinds of entries changed by an edit, while sync is on. */
export const edits = new Set();
export const api = createEngine({ load: async () => (await phone.load()).text ?? null, save: (text) => phone.save({ text }), edited: (kinds) => edits.forEach((f) => f(kinds)) });

/** A light tap you can feel. Kinds: tap, strong, success. */
export const buzz = (kind = 'tap') => { phone.haptic({ kind }).catch(() => {}); };

const pad = (n) => String(n).padStart(2, '0');
const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayStr = () => localDate(new Date());
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return localDate(d); };
export const fmtDate = (s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => toDate(s).toLocaleDateString(undefined, opts);
export const dayLabel = (s) => (s === todayStr() ? 'Today' : s === addDays(todayStr(), -1) ? 'Yesterday' : fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' }));
export const num = (n) => Math.round(n).toLocaleString();
export const clock = (s) => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600); return h ? `${h}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}` : `${Math.floor(t / 60)}:${pad(t % 60)}`; };
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** Shrinks a photo on the phone so it sends quickly and its location data is dropped. */
export async function preparePhoto(file, max = 1280) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This photo cannot be opened. Try another one.'); });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * k); c.height = Math.round(bitmap.height * k);
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  const url = c.toDataURL('image/jpeg', 0.85);
  return { url, data: url.split(',')[1], mediaType: 'image/jpeg' };
}
