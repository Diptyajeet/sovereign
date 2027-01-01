import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { Field, Sheet } from './ui.jsx';
import { BackupButton } from './Backup.jsx';
import { plural } from './lib.js';
import { WEBSITE, preview, sendCode, signIn, signInAgain, signOut, start, stop, syncNow, syncStatus, watchSync } from './sync.js';

const host = (a) => a.replace(/^https?:\/\//, '');
const ago = (t) => { const m = Math.round((Date.now() - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${plural(m, 'minute')} ago` : m < 1440 ? `${plural(Math.round(m / 60), 'hour')} ago` : `${plural(Math.round(m / 1440), 'day')} ago`; };

export function useSync() {
  const [s, setS] = useState(null);
  useEffect(() => { syncStatus().then(setS).catch(() => {}); return watchSync(setS); }, []);
  return s;
}

export function SyncSettings({ toast, failed }) {
  const s = useSync();
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  if (!s) return null;
  const end = async () => { try { await stop(); setStopping(false); toast('Sync is off. Your diary is still here.'); } catch (e) { failed(e); } };
  return (
    <section className="slab stack">
      <h2>Sync</h2>
      {!s.on ? <><p>Off. Your diary is only on this phone. Turn on sync to use the same diary on the website and on other phones.</p>
        <div className="row start"><button type="button" className="btn" onClick={() => setOpen(true)}><RefreshCw size={17} /> Set up sync</button></div></>
        : <><p className="linked"><Check size={18} /> {s.email} on {host(s.address)}</p>
          <p role="status">{s.expired ? 'You were signed out, so sync has stopped. Everything is safe on this phone.' : s.busy ? 'Syncing' : `Last synced ${ago(s.last)}.${s.waiting ? ` ${plural(s.waiting, 'change')} waiting.` : ''}`}</p>
          {s.problem && !s.busy && <p className="error">{s.problem}</p>}
          <div className="row start">{s.expired ? <button type="button" className="btn gold" onClick={() => setOpen(true)}>Sign in again</button> : <button type="button" className="btn" disabled={s.busy} onClick={syncNow}><RefreshCw size={17} /> Sync now</button>}
            <button type="button" className="btn" onClick={() => setStopping(true)}>Stop syncing</button></div></>}
      <SyncSheet open={open} onClose={() => setOpen(false)} toast={toast} again={s.on ? s : null} />
      <Sheet open={stopping} onClose={() => setStopping(false)} title="Stop syncing?">
        <p>Your diary stays on this phone and in your account. New entries will no longer be copied between them.</p>
        <p>To remove the online copy as well, delete your account in the website’s Settings.</p>
        <button className="btn gold wide" onClick={end}>Stop syncing</button><button className="btn wide" onClick={() => setStopping(false)}>Keep syncing</button>
      </Sheet>
    </section>
  );
}

/** Signs in, shows what will happen, and starts only after a yes. */
export function SyncSheet({ open, onClose, toast, onDone, again, fresh }) {
  const [f, setF] = useState({ address: WEBSITE, email: '', password: '', code: '' });
  const [own, setOwn] = useState(false);
  const [step, setStep] = useState(null); // { address, token } for a code, or the preview
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && again) { setF((x) => ({ ...x, address: again.address, email: again.email })); setOwn(again.address !== WEBSITE); } }, [open, again?.address, again?.email]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const clear = () => { setStep(null); setError(''); setF((x) => ({ ...x, password: '', code: '' })); };
  const cancel = () => { if (busy) return; if (step?.link) signOut(step.link); clear(); onClose(); };
  const run = (job) => async (e) => { e?.preventDefault(); setBusy(true); setError(''); try { await job(); } catch (err) { setError(err.message); } setBusy(false); };
  const entered = async (r) => {
    if (!r.link) return setStep(r);
    if (again) { await signInAgain(r.link); clear(); onClose(); return toast('Signed in again', 'gold'); }
    try {
      const p = await preview(r.link);
      if (fresh && p.plan.goals === 'phone') throw new Error('This account has no diary yet. Close this, set up the app here, then turn on sync in Settings.');
      return setStep(p);
    } catch (err) { signOut(r.link); setStep(null); throw err; }
  };
  const begin = run(async () => { await start(step); clear(); onClose(); toast('Sync is on', 'gold'); onDone?.(); });
  const p = step?.plan;
  return (
    <Sheet open={open} onClose={cancel} title={p ? 'Join your diaries?' : again ? 'Sign in again' : 'Set up sync'}>
      {!step && <form className="stack" onSubmit={run(async () => entered(await signIn(f)))} noValidate>
        {!again && <p className="callout"><b>Your health data will be stored online.</b> Sync copies your profile, goals, steps, workouts, food, water and weight to your account at {host(f.address) || 'the website'}. The person who runs that website can access its database. Nothing is sent until you agree on the next screen.</p>}
        <Field label="Email" type="email" autoComplete="email" autoCapitalize="none" readOnly={!!again} value={f.email} onChange={set('email')} />
        <Field label="Password" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} />
        {own ? <Field label="Website address" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} readOnly={!!again} value={f.address} onChange={set('address')} />
          : <button type="button" className="link" onClick={() => setOwn(true)}>Use your own Sovereign website</button>}
        {!again && <p className="note">Use the same account as on the website. If you sign in there with Google or a passkey, first choose “Forgot password” on the website to set a password.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn gold wide" disabled={busy || !f.email.trim() || !f.password || !f.address.trim()}>{busy ? 'Signing in' : 'Sign in'}</button>
      </form>}
      {step?.token && <form className="stack" onSubmit={run(async () => entered(await sendCode(step, f.code)))} noValidate>
        <p>Enter the code from your authenticator app, or one of your recovery codes.</p>
        <Field label="Code" autoComplete="one-time-code" autoCapitalize="none" value={f.code} onChange={set('code')} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn gold wide" disabled={busy || !f.code.trim()}>{busy ? 'Checking' : 'Continue'}</button>
      </form>}
      {p && <div className="stack">
        <table className="compare"><thead><tr><th scope="col">Entries</th><th scope="col">Phone</th><th scope="col">Account</th><th scope="col">Joined</th></tr></thead>
          <tbody>{[['Days', 'days'], ['Workouts', 'workouts'], ['Food', 'foods'], ['Weights', 'weights']].map(([label, k]) => <tr key={k}><th scope="row">{label}</th><td>{p.phone[k]}</td><td>{p.account[k]}</td><td>{p.after[k]}</td></tr>)}</tbody></table>
        <ul className="plain">
          {p.same > 0 && <li>{plural(p.same, 'entry is', 'entries are')} in both places and will be kept once.</li>}
          {p.removed > 0 && <li>{plural(p.removed, 'entry was', 'entries were')} deleted in your account and will be removed here too.</li>}
          {p.bothDays > 0 && <li>{plural(p.bothDays, 'day has', 'days have')} steps or water in both. The larger number is kept, not the sum.</li>}
          <li>{p.goals === 'account' ? 'Your name, body details and goals will come from your account.' : 'Your name, body details and goals will come from this phone.'}</li>
        </ul>
        {!fresh && <><p>Joining cannot be undone, so save a backup first.</p><BackupButton className="btn wide" toast={toast}>Save a backup</BackupButton></>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn gold wide" disabled={busy} onClick={begin}>{busy ? 'Starting' : fresh ? 'Bring my diary here' : 'Store online and sync'}</button>
        <button className="btn wide" disabled={busy} onClick={cancel}>Cancel</button>
      </div>}
    </Sheet>
  );
}
