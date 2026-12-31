import { createHash, createPrivateKey, sign } from 'node:crypto';

const env = (...names) => names.every((n) => process.env[n]);
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/** Apple has no fixed client secret. It expects a short-lived token signed with the developer's key. */
function appleSecret() {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'ES256', kid: process.env.APPLE_KEY_ID })}.${b64({ iss: process.env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: process.env.APPLE_CLIENT_ID })}`;
  const key = createPrivateKey(process.env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'));
  return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

export const PROVIDERS = {
  google: {
    ready: () => env('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'),
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    secret: () => process.env.GOOGLE_CLIENT_SECRET,
    params: { scope: 'openid email profile', prompt: 'select_account' },
    // Google only vouches for who owns an address when Google itself hosts the mailbox.
    ownsEmail: (c) => c.email_verified === true && (/@gmail\.com$/i.test(c.email) || Boolean(c.hd)),
  },
  apple: {
    ready: () => env('APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'),
    authorize: 'https://appleid.apple.com/auth/authorize',
    token: 'https://appleid.apple.com/auth/token',
    issuers: ['https://appleid.apple.com'],
    clientId: () => process.env.APPLE_CLIENT_ID,
    secret: appleSecret,
    params: { scope: 'name email', response_mode: 'form_post' },
    formPost: true,
    ownsEmail: (c) => String(c.email_verified) === 'true',
  },
};

export function authorizeUrl(p, { redirect, state, nonce, verifier }) {
  const url = new URL(p.authorize);
  url.search = new URLSearchParams({
    client_id: p.clientId(), redirect_uri: redirect, response_type: 'code', state, nonce, ...p.params,
    ...(p.formPost ? {} : { code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }),
  });
  return url.href;
}

/** Swaps the one-time code for the person's details. */
export async function exchange(p, { code, redirect, verifier, nonce }, http) {
  const res = await http(p.token, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: p.clientId(), client_secret: p.secret(),
      ...(p.formPost ? {} : { code_verifier: verifier }),
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.id_token) throw new Error(`Token exchange failed: ${res.status} ${body.error ?? ''}`);
  // The token comes straight from the provider over TLS, which OpenID Connect accepts in place of a signature check.
  const claims = JSON.parse(Buffer.from(body.id_token.split('.')[1], 'base64url').toString());
  const valid = p.issuers.includes(claims.iss) && claims.aud === p.clientId() && claims.exp * 1000 > Date.now() && claims.nonce === nonce && claims.sub;
  if (!valid) throw new Error('The sign-in token did not match this request.');
  return claims;
}
