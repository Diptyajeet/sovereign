import { useState } from 'react';
import { Camera, Check } from 'lucide-react';
import { Field, Sheet } from './ui.jsx';
import { connect, connectWithSync, disconnect } from './photo.js';
import { WEBSITE, sendCode, signIn } from './sync.js';
import { useSync } from './Sync.jsx';

const host = (a) => a.replace(/^https?:\/\//, '');
export const PhotoPrivacy = ({ address }) => <p className="callout"><b>Photos leave your phone.</b> Each photo you estimate is sent to {host(address || WEBSITE)}, which passes it to the AI service it uses: Google (Gemini) or Anthropic (Claude). Sovereign does not keep photos. Every result is an estimate that you check before saving.</p>;

export function PhotoSetup({ photoLink, setPhotoLink, toast }) {
  const [open, setOpen] = useState(false);
  const sync = useSync();
  const viaSync = sync?.on && !sync.expired;
  const done = (l) => { setPhotoLink(l); setOpen(false); toast('Photo estimates are on', 'gold'); };
  const off = async () => { try { setPhotoLink(await disconnect()); toast('Photo estimates turned off'); } catch (e) { toast(e.message, 'bad'); } };
  return (
    <section className="slab stack">
      <h2>Photo estimates</h2>
      {photoLink ? <><p className="linked"><Check size={18} /> {photoLink.email} on {host(photoLink.address)}</p>
        <div className="row start">{!photoLink.sync && <button type="button" className="btn" onClick={() => setOpen(true)}>Sign in again</button>}<button type="button" className="btn" onClick={off}>Turn off</button></div></>
        : <><p>Off. Take a photo of a meal and get an estimate of its calories, using your Sovereign website account. Everything else works without it.</p>
          <div className="row start"><button type="button" className="btn" onClick={() => setOpen(true)}><Camera size={17} /> Turn on photo estimates</button></div></>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Photo estimates">{viaSync && !photoLink ? <WithSync sync={sync} done={done} /> : <Form photoLink={photoLink} done={done} />}</Sheet>
    </section>
  );
}

function WithSync({ sync, done }) {
  const [error, setError] = useState('');
  return (
    <div className="stack"><PhotoPrivacy address={sync.address} />
      <p>This uses the account you sync with, {sync.email}. If you stop syncing, photo estimates turn off too.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn gold wide" onClick={() => connectWithSync().then(done, (e) => setError(e.message))}>Turn on</button></div>
  );
}

function Form({ photoLink, done }) {
  const [f, setF] = useState({ address: photoLink?.address ?? WEBSITE, email: photoLink?.email ?? '', password: '', code: '' });
  const [own, setOwn] = useState(f.address !== WEBSITE);
  const [step, setStep] = useState(null); // waiting for a two-step code
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const r = step ? await sendCode(step, f.code) : await signIn(f); if (r.link) return done(await connect(r.link)); setStep(r); } catch (err) { setError(err.message); }
    return setBusy(false);
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {step ? <><p>Enter the code from your authenticator app, or one of your recovery codes.</p><Field label="Code" autoComplete="one-time-code" autoCapitalize="none" value={f.code} onChange={set('code')} /></> : <>
        <PhotoPrivacy address={f.address} />
        <Field label="Website email" type="email" autoComplete="email" autoCapitalize="none" value={f.email} onChange={set('email')} />
        <Field label="Website password" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} />
        {own ? <Field label="Website address" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.address} onChange={set('address')} />
          : <button type="button" className="link" onClick={() => setOwn(true)}>Use your own Sovereign website</button>}
        <p className="note">The password is used once and not stored. Your diary is not uploaded. If you sign in on the website with Google or a passkey, first choose “Forgot password” there to set a password.</p></>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn gold wide" disabled={busy || (step ? !f.code.trim() : !f.address.trim() || !f.email.trim() || !f.password)}>{busy ? 'Signing in' : step ? 'Continue' : 'Sign in and turn on'}</button>
    </form>
  );
}
