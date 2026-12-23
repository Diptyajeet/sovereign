export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(`/api${url}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch { throw new Error('Cannot reach the server. Check that it is running.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Something went wrong. Try again.'), { status: res.status, code: data.code });
  return data;
}

const pad = (n) => String(n).padStart(2, '0');
const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayStr = () => toStr(new Date());
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return toStr(d); };
export const fmtDate = (s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => toDate(s).toLocaleDateString(undefined, opts);
export const dayLabel = (s) => (s === todayStr() ? 'Today' : s === addDays(todayStr(), -1) ? 'Yesterday' : fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' }));
export const num = (n) => Math.round(n).toLocaleString();
export const clock = (s) => { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${pad(t % 60)}`; };
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** Shrinks a photo in the browser so uploads are quick and location data is dropped. */
export async function preparePhoto(file, max = 1280) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This image format cannot be opened here. Try a JPEG or PNG.'); });
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bitmap.width * k); c.height = Math.round(bitmap.height * k);
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { url, data: url.split(',')[1], mediaType: 'image/jpeg' };
}
