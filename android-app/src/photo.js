// Photo estimates go through the person's Sovereign website account. The website holds the Claude key and passes the
// photo to Anthropic. The key is never in this app.
import { api } from './lib.js';
import { call } from './server.js';
import { signOut } from './sync.js';

/** Uses the sign-in that sync already has. It follows sync, so it ends when sync is stopped. */
export const connectWithSync = () => api('PUT', '/photo', { sync: true });
export const connect = async ({ address, email, cookie }) => { const old = await api('GET', '/photo'); const link = await api('PUT', '/photo', { address, email, cookie }); if (old && !old.sync) signOut(old); return link; };
export async function disconnect() { const old = await api('GET', '/photo'); const link = await api('PUT', '/photo', null); if (old && !old.sync) signOut(old); return link; }

export async function estimate(photo, note) {
  try {
    const link = await api('GET', '/photo');
    if (!link) throw Object.assign(new Error('Photo estimates are off. Turn them on in settings.'), { status: 0 });
    const { data } = await call(link.address, '/food/analyze', { mediaType: photo.mediaType, data: photo.data, note }, link.cookie);
    const n = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
    const items = (Array.isArray(data.items) ? data.items : []).slice(0, 20).map((i) => ({
      name: String(i.name ?? '').trim().slice(0, 80) || 'Food', portion: String(i.portion ?? '').trim().slice(0, 80),
      kcal: Math.round(n(i.kcal, 5000)), protein: n(i.protein, 1000), carbs: n(i.carbs, 1000), fat: n(i.fat, 1000), source: 'photo',
    }));
    return { found: !!data.is_food && items.length > 0, items, confidence: data.confidence, note: String(data.note ?? '') };
  } catch (e) {
    if (e.status === 401) throw new Error('Your sign-in for photo estimates has ended. Sign in again in settings.');
    if (e.code === 'not_configured') throw new Error('The website cannot estimate photos yet, because its owner has not added a Claude key. You can still search or add food by hand.');
    throw e;
  }
}
