// Password-protected backups. The password is never stored, so a forgotten one cannot be recovered.
const ROUNDS = 600_000; // each guess at the password costs this much work
const MAX_ROUNDS = 5_000_000; // a file asking for more would only freeze the phone
export const MIN_PASSWORD = 8;

const toText = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const damaged = () => new Error('That backup file is damaged. Nothing was changed.');

async function keyFrom(password, salt, rounds) {
  // Phones can type the same accented letter in two ways. This makes them equal.
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const isLocked = (file) => file?.app === 'sovereign' && file.locked === 1;

export async function lockBackup(backup, password) {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(backup)));
  return { app: 'sovereign', locked: 1, kdf: 'PBKDF2-SHA256', rounds: ROUNDS, salt: toText(salt), iv: toText(iv), data: toText(new Uint8Array(data)) };
}

export async function unlockBackup(file, password) {
  let salt; let iv; let data;
  try { salt = toBytes(file.salt); iv = toBytes(file.iv); data = toBytes(file.data); } catch { throw damaged(); }
  if (file.kdf !== 'PBKDF2-SHA256' || !Number.isInteger(file.rounds) || file.rounds < 100_000 || file.rounds > MAX_ROUNDS || salt.length < 16 || iv.length !== 12) throw damaged();
  let text;
  try { text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, file.rounds), data); } catch { throw new Error('That password does not open this backup, or the file is damaged.'); }
  try { return JSON.parse(new TextDecoder().decode(text)); } catch { throw damaged(); }
}
