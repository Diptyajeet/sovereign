// Calls to a Sovereign server. They go through the phone's own code, because the interface itself has no internet access.
import { phone } from './lib.js';
import { isPrivateHost } from './address.js';

export async function call(address, path, body, cookie) {
  let r;
  try { r = await phone.request({ url: `${address}/api${path}`, body: JSON.stringify(body), cookie, home: isPrivateHost(new URL(address).hostname), wait: path === '/food/analyze' ? 200 : 40 }); }
  catch { throw Object.assign(new Error(address.startsWith('https:') ? 'The Sovereign website could not be reached. Check the address and your internet connection.' : 'Your computer could not be reached. Check that it is on, that Sovereign is running there, and that both are on the same Wi-Fi.'), { offline: true }); }
  let data = null; try { data = JSON.parse(r.text); } catch { /* not our server */ }
  if (!data || (r.status !== 200 && !data.error)) throw new Error('Something answered at that address, but it is not a Sovereign server.');
  if (r.status !== 200) throw Object.assign(new Error(data.error), { status: r.status, code: data.code });
  return { data, cookie: r.cookie };
}
