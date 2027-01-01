import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Authenticator-app codes (RFC 6238): six digits that change every 30 seconds.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0; let value = 0; let out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= 0xff;
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}
export const stepAt = (ms = Date.now()) => Math.floor(ms / 30_000);
export function codeAt(secret, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Returns which 30-second step a code belongs to, allowing one step either side for clocks that are slightly off. */
export function matchStep(secret, code, now = Date.now()) {
  return [0, -1, 1].map((d) => stepAt(now) + d).find((s) => timingSafeEqual(Buffer.from(codeAt(secret, s)), Buffer.from(code))) ?? null;
}

function key() {
  const v = (process.env.TWO_STEP_KEY ?? '').trim();
  const k = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  return k.length === 32 ? k : null;
}
export const twoStepReady = () => Boolean(key());
/** Encrypts a secret for one user. It cannot be read with another user's id, or without TWO_STEP_KEY. */
export function seal(bytes, userId) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(String(userId)));
  const body = Buffer.concat([c.update(bytes), c.final()]);
  return [iv, body, c.getAuthTag()].map((b) => b.toString('base64url')).join('.');
}
export function unseal(text, userId) {
  const k = key(); if (!k) return null;
  try {
    const [iv, body, tag] = text.split('.').map((p) => Buffer.from(p, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', k, iv).setAAD(Buffer.from(String(userId))).setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]);
  } catch { return null; }
}

export const plainCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const newRecoveryCodes = () => Array.from({ length: 10 }, () => base32(randomBytes(10)).match(/.{4}/g).join('-'));
