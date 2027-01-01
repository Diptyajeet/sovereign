import { useEffect, useRef, useState } from 'react';
import { Field, Sheet } from './ui.jsx';
import { api, phone, plural, todayStr } from './lib.js';
import { signOut, syncStatus } from './sync.js';
import { MIN_PASSWORD, isLocked, lockBackup, unlockBackup } from './locked-backup.js';

/** Offers a password before saving, because the file holds a health diary. */
export function BackupButton({ children, className, toast }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ password: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setF({ password: '', again: '' }); setError(''); };
  const save = async (password) => {
    setBusy(true); setError('');
    try {
      const data = await api('GET', '/backup');
      const file = password ? await lockBackup(data, password) : data;
      const { saved } = await phone.exportFile({ name: `sovereign-backup-${todayStr()}${password ? '-locked' : ''}.json`, text: JSON.stringify(file) });
      if (saved) { toast('Backup saved', 'gold'); close(); }
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    if (f.password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (f.password !== f.again) return setError('The two passwords are not the same.');
    return save(f.password);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      <Sheet open={open} onClose={close} title="Save a backup">
        <form className="stack" onSubmit={submit} noValidate>
          <p>The file holds your health diary. With a password, nobody else can read it.</p>
          <Field label="Backup password" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <Field label="Type it again" type="password" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
          <p className="callout"><b>Write this password down.</b> If you forget it, nobody can open the backup, not even the maker of this app.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn gold wide" disabled={busy || !f.password || !f.again}>{busy ? 'Saving' : 'Save with password'}</button>
          <button type="button" className="btn wide" disabled={busy} onClick={() => save('')}>Save without a password</button>
        </form>
      </Sheet>
    </>
  );
}

/** @param warn show what will be replaced before restoring */
export function RestoreButton({ children, className, toast, onDone, warn }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [locked, setLocked] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState(false);
  useEffect(() => { if (file) syncStatus().then((s) => setSynced(s.on)).catch(() => {}); }, [file]);
  const restore = async (data) => { try { const key = await api('GET', '/sync/key').catch(() => null); const u = await api('POST', '/restore', data); signOut(key); setFile(null); toast('Backup restored', 'gold'); onDone(u); } catch (e) { setFile(null); toast(e.message, 'bad'); } };
  const use = (data) => { if (warn && data?.app === 'sovereign') setFile(data); else restore(data); };
  const pick = async (f) => {
    if (!f) return;
    let data = null; try { data = JSON.parse(await f.text()); } catch { /* refused by restore */ }
    if (isLocked(data)) setLocked(data); else use(data);
  };
  const close = () => { setLocked(null); setPassword(''); setError(''); };
  const unlock = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const data = await unlockBackup(locked, password); close(); use(data); } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <>
      <input ref={input} type="file" accept="application/json,application/octet-stream,text/plain" hidden aria-label="Backup file" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      <button type="button" className={className} onClick={() => input.current.click()}>{children}</button>
      <Sheet open={!!locked} onClose={close} title="Open this backup">
        <form className="stack" onSubmit={unlock} noValidate>
          <p>This backup is protected. Enter the password you chose when you saved it.</p>
          <Field label="Backup password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn gold wide" disabled={busy || !password}>{busy ? 'Opening' : 'Open'}</button>
        </form>
      </Sheet>
      <Sheet open={!!file} onClose={() => setFile(null)} title="Restore this backup?">
        <p>It holds {plural(Object.keys(file?.days ?? {}).length, 'day')}, {plural(file?.workouts?.length ?? 0, 'workout')} and {plural(file?.foods?.length ?? 0, 'food entry', 'food entries')}. It replaces everything logged on this phone now, and that cannot be undone.{synced ? ' Sync stops first, so your account does not change.' : ''}</p>
        <button className="btn gold wide" onClick={() => restore(file)}>Replace with the backup</button>
      </Sheet>
    </>
  );
}
