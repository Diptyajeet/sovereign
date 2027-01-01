/** Home-network addresses may use plain http. Anything else must be encrypted. */
export function isPrivateHost(host) {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || (!h.includes('.') && !h.includes(':') && /[a-z]/.test(h))) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Turns what someone types, such as "192.168.1.5", into a full address. Throws a readable error.
 * @param http whether plain http to a home computer is allowed. Only test builds allow it.
 */
export function cleanAddress(text, http = true) {
  const t = text.trim();
  const bad = () => new Error(http ? 'Enter the address of the computer, such as 192.168.1.5' : 'Enter the address of your Sovereign website, such as fitness.example.com');
  if (!t || /\s/.test(t)) throw bad();
  const typed = t.match(/^(https?):\/\//i)?.[1].toLowerCase();
  let u;
  try { u = new URL(typed ? t : `${http ? 'http' : 'https'}://${t}`); } catch { throw bad(); }
  if (!u.hostname || u.username || u.password) throw bad();
  const home = isPrivateHost(u.hostname);
  if (typed === 'http' && !http) throw new Error('The address must start with https://. This app sends your password only over an encrypted connection.');
  if (typed === 'http' && !home) throw new Error('Addresses outside your home network must start with https://');
  const scheme = typed ?? (home && http ? 'http' : 'https');
  const port = u.port || (home && scheme === 'http' ? '4600' : '');
  return `${scheme}://${u.hostname}${port && `:${port}`}`;
}
