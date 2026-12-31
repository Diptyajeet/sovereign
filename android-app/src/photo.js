// Photo estimates go through your own Sovereign server, which holds the Claude key.
// The key is never in this app. The password is used once to sign in and is not stored.
import { api, phone } from './lib.js';
import { cleanAddress } from './address.js';
import { call } from './server.js';

export async function connect({ address, email, password }) {
  const at = cleanAddress(address, (await phone.about()).http);
  const r = await call(at, '/auth/login', { email: email.trim(), password });
  if (r.data.two_step) throw new Error('This account uses two-step login, which photo estimates in this app do not support yet.');
  if (!r.cookie) throw new Error('Something answered at that address, but it is not a Sovereign server.');
  return api('PUT', '/photo', { address: at, email: email.trim(), cookie: r.cookie });
}
export const disconnect = () => api('PUT', '/photo', null);

export async function estimate(link, photo, note) {
  try {
    const { data } = await call(link.address, '/food/analyze', { mediaType: photo.mediaType, data: photo.data, note }, link.cookie);
    const n = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
    const items = (Array.isArray(data.items) ? data.items : []).slice(0, 20).map((i) => ({
      name: String(i.name ?? '').trim().slice(0, 80) || 'Food', portion: String(i.portion ?? '').trim().slice(0, 80),
      kcal: Math.round(n(i.kcal, 5000)), protein: n(i.protein, 1000), carbs: n(i.carbs, 1000), fat: n(i.fat, 1000), source: 'photo',
    }));
    return { found: !!data.is_food && items.length > 0, items, confidence: data.confidence, note: String(data.note ?? '') };
  } catch (e) {
    if (e.status === 401) throw Object.assign(new Error('Your sign-in for photo estimates has expired. Connect again in settings.'), { code: 'signin' });
    if (e.code === 'not_configured') throw new Error('You are connected, but the server has no Claude key yet. The web app’s README explains how to add one.');
    throw e;
  }
}
