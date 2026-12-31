import { useEffect, useState } from 'react';
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { Fingerprint, Trash2 } from 'lucide-react';
import { api } from './lib.js';

export const canPasskey = browserSupportsWebAuthn();

const NOTICES = {
  cancelled: 'Sign-in was cancelled. You can try again or use your password.',
  failed: 'That sign-in did not go through. Please try again.',
  unavailable: 'That sign-in option is not set up yet.',
  taken: 'That Google or Apple account is already connected to a different Sovereign account.',
  paused: 'New accounts are paused right now. Existing accounts can still sign in.',
  'no-email': 'No email address was shared, so an account could not be made. Try again and allow email.',
  'link-first': 'You already have an account with this email. Sign in with your password, then connect Google or Apple in Settings.',
};

/** Reads what an email link or provider left in the address, then clears it so it is not kept in history. */
function readArrival() {
  const [, kind, value] = window.location.hash.match(/^#(reset|verify|two-step|signin)=([\w-]+)$/) ?? [];
  if (!kind) return {};
  window.history.replaceState(null, '', window.location.pathname);
  const token = { reset: 'resetToken', verify: 'verifyToken', 'two-step': 'codeToken' }[kind];
  return token ? { [token]: value } : { notice: NOTICES[value] ?? NOTICES.failed };
}
export const arrival = readArrival();
// An email link pasted into a tab that is already open only changes the hash, so start over to read it.
window.addEventListener('hashchange', () => { if (/^#(reset|verify)=/.test(window.location.hash)) window.location.reload(); });

const passkeyError = (e) => (['NotAllowedError', 'AbortError'].includes(e.name) ? 'No passkey was used. Try again, or sign in another way.'
  : e.name === 'InvalidStateError' ? 'This device already has a passkey for your account.' : e.message);
const withPasskey = async (run) => { try { return await run(); } catch (e) { throw Object.assign(new Error(passkeyError(e)), { status: e.status }); } };
export const passkeySignIn = () => withPasskey(async () => api('POST', '/auth/passkey', await startAuthentication({ optionsJSON: await api('POST', '/auth/passkey/options') })));
const addPasskey = () => withPasskey(async () => api('POST', '/passkeys', await startRegistration({ optionsJSON: await api('POST', '/passkeys/options') })));

export const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
    <path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
    <path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z" />
    <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
  </svg>
);
export const AppleMark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.050 20.280c-.98.95-2.050.8-3.080.35-1.090-.46-2.090-.48-3.240 0-1.440.62-2.200.44-3.060-.35C2.790 15.250 3.510 7.590 9.050 7.310c1.350.07 2.290.74 3.080.8 1.180-.24 2.310-.93 3.570-.84 1.510.12 2.650.72 3.400 1.800-3.120 1.870-2.380 5.980.48 7.130-.57 1.500-1.310 2.990-2.540 4.090zM12.030 7.250c-.15-2.230 1.660-4.070 3.740-4.250.29 2.580-2.340 4.500-3.740 4.250z" /></svg>
);

/** Settings: which ways to sign in are on, and adding or removing them. */
export function SignInMethods({ options, toast, failed }) {
  const [m, setM] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', '/signin-methods').then(setM).catch(failed); }, [failed]);
  const run = async (job, message) => { setBusy(true); try { setM(await job()); toast(message); } catch (e) { failed(e); } setBusy(false); };
  if (!m) return null;
  return (
    <div className="methods">
      <h3>Ways to sign in</h3>
      <ul>
        <li><span>Password</span><small>{m.password ? 'On' : 'Not set. Sign out and use Forgot password to add one.'}</small></li>
        {[['google', 'Google', GoogleMark], ['apple', 'Apple', AppleMark]].filter(([id]) => options?.[id] || m[id]).map(([id, name, Mark]) => (
          <li key={id}><span><Mark /> {name}</span>{m[id] ? <small>Connected</small> : <a className="link" href={`/api/auth/${id}/start?connect=1`}>Connect</a>}</li>
        ))}
        {m.passkeys.map((k, i) => (
          <li key={k.id}><span><Fingerprint size={18} /> Passkey {i + 1}</span><small>Added {new Date(`${k.created_at.replace(' ', 'T')}Z`).toLocaleDateString()}</small>
            <button type="button" className="icon-btn" disabled={busy} aria-label={`Remove passkey ${i + 1}`} onClick={() => run(() => api('DELETE', `/passkeys/${encodeURIComponent(k.id)}`), 'Passkey removed')}><Trash2 size={17} /></button></li>
        ))}
      </ul>
      {canPasskey && <button type="button" className="btn" disabled={busy} onClick={() => run(addPasskey, 'Passkey added')}><Fingerprint size={18} /> Add a passkey</button>}
      <p className="note">A passkey lets you sign in with your fingerprint, face or device PIN.</p>
    </div>
  );
}
