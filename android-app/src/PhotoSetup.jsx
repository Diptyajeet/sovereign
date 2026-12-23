import { useState } from 'react';
import { Check, Laptop } from 'lucide-react';
import { Field, Sheet } from './ui.jsx';
import { connect, disconnect } from './photo.js';

export function PhotoSetup({ photoLink, setPhotoLink, toast }) {
  const [open, setOpen] = useState(false);
  const off = async () => { try { setPhotoLink(await disconnect()); toast('Photo estimates turned off'); } catch (e) { toast(e.message, 'bad'); } };
  return (
    <section className="slab stack">
      <h2>Photo estimates</h2>
      {photoLink ? <><p className="linked"><Check size={18} /> Connected to {photoLink.address.replace(/^https?:\/\//, '')}</p>
        <div className="row start"><button type="button" className="btn" onClick={() => setOpen(true)}>Connect again</button><button type="button" className="btn" onClick={off}>Turn off</button></div></>
        : <><p>Not set up. To estimate calories from a photo, the app needs the Sovereign web app running on your computer. Everything else works without it.</p>
          <button type="button" className="btn" onClick={() => setOpen(true)}><Laptop size={17} /> Set up photo estimates</button></>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Connect your computer"><Form photoLink={photoLink} done={(l) => { setPhotoLink(l); setOpen(false); toast('Computer connected', 'gold'); }} /></Sheet>
    </section>
  );
}

function Form({ photoLink, done }) {
  const [f, setF] = useState({ address: photoLink?.address ?? '', email: photoLink?.email ?? '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); try { done(await connect(f)); } catch (err) { setError(err.message); setBusy(false); } };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <ol className="howto"><li>Add a Claude key to the web app on your computer. Its README shows how. Claude charges your Claude account for each photo.</li><li>In the same file, set HOST=0.0.0.0 and restart the web app.</li><li>Put this phone on the same Wi-Fi and sign in below with your web app account.</li></ol>
      <Field label="Computer’s address" placeholder="192.168.1.5" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.address} onChange={set('address')} />
      <Field label="Web app email" type="email" autoComplete="email" value={f.email} onChange={set('email')} />
      <Field label="Web app password" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} />
      <p className="note">On home Wi-Fi this connection is not encrypted, so only use a network you trust. The password is used once and not stored.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn gold wide" disabled={busy || !f.address.trim() || !f.email.trim() || !f.password}>{busy ? 'Connecting' : 'Connect'}</button>
    </form>
  );
}
