import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { api } from './lib.js';
import { Field, PasswordField, Sheet } from './ui.jsx';

const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 90) return 'Active in the last hour';
  return m < 48 * 60 ? `Active ${Math.round(m / 60)} hours ago` : `Active ${new Date(ms).toLocaleDateString()}`;
};

/** Asks people to confirm their email. Shown on Today and in Settings until it is done. */
export function VerifyNote({ user, options, toast, failed }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (user.verified || !options?.reset) return null;
  const send = async () => { setBusy(true); try { await api('POST', '/verify/send'); setSent(true); toast('Link sent'); } catch (e) { failed(e); } setBusy(false); };
  return (
    <div className="callout verify" role="status">
      <p>{sent ? <>We sent a link to <b>{user.email}</b>. Open it in this browser. Check your spam folder too.</> : <>Confirm <b>{user.email}</b> so you can always get back into your account.</>}</p>
      <button type="button" className="link" disabled={busy} onClick={send}>{sent ? 'Send again' : 'Send link'}</button>
    </div>
  );
}

function PasswordSheet({ open, onClose, user, toast }) {
  const [f, setF] = useState({ current: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setF({ current: '', password: '' }); setError(''); onClose(); };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('POST', '/password', f); toast('Password changed'); close(); } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={close} title="Change password">
      <form className="stack" method="post" onSubmit={save} noValidate>
        <input type="email" name="email" autoComplete="username" value={user.email} readOnly hidden />
        <PasswordField label="Current password" name="current" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
        <PasswordField label="New password" name="password" autoComplete="new-password" placeholder="At least 8 characters" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <p className="note">This signs you out on your other devices.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn gold wide" disabled={busy || !f.current || !f.password}>Save new password</button>
      </form>
    </Sheet>
  );
}

const CodeField = (props) => <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" spellCheck={false} {...props} />;

function RecoveryCodes({ codes, onDone }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(codes.join('\n')); setCopied(true); } catch { /* The codes can still be written down. */ } };
  return (
    <div className="stack">
      <p>Keep these recovery codes somewhere safe, away from your phone. Each one signs you in once if you lose your authenticator app. They are shown only now.</p>
      <ul className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <button type="button" className="btn" onClick={copy}>{copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Copied' : 'Copy codes'}</button>
      <button type="button" className="btn gold wide" onClick={onDone}>I have saved them</button>
    </div>
  );
}

/** Turning two-step login on, or managing it once it is on. */
function TwoStepSheet({ open, onClose, user, setUser, toast }) {
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const clear = () => { setSetup(null); setCodes(null); setText(''); setError(''); };
  const refresh = () => api('GET', '/me').then(setUser).catch(() => {});
  const close = () => { if (codes) refresh(); clear(); onClose(); };
  const run = async (job) => { setBusy(true); setError(''); try { await job(); setText(''); } catch (e) { setError(e.message); } setBusy(false); };
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (user.two_step) setCodes((await api('POST', '/two-step/codes', { code: text })).codes);
      else if (setup) setCodes((await api('POST', '/two-step/on', { code: text })).codes);
      else setSetup(await api('POST', '/two-step/setup', { password: text }));
    });
  };
  const off = () => run(async () => { await api('POST', '/two-step/off', { code: text }); toast('Two-step login is off'); await refresh(); close(); });
  const input = { value: text, onChange: (e) => setText(e.target.value) };
  const problem = error && <p className="error" role="alert">{error}</p>;
  return (
    <Sheet open={open} onClose={close} title="Two-step login">
      {codes ? <RecoveryCodes codes={codes} onDone={() => { toast('Two-step login is on', 'gold'); close(); }} /> : (
        <form className="stack" onSubmit={submit} noValidate>
          {user.two_step ? (
            <>
              <p>Two-step login is on. Enter a code from your authenticator app, or a recovery code, to make a change.</p>
              <Field label="Code" autoComplete="one-time-code" spellCheck={false} {...input} />
              {problem}
              <button className="btn" disabled={busy || !text}>Get new recovery codes</button>
              <button type="button" className="btn danger" disabled={busy || !text} onClick={off}>Turn off two-step login</button>
            </>
          ) : setup ? (
            <>
              <p>In an authenticator app, such as Google Authenticator or Microsoft Authenticator, choose to add an account with a <b>setup key</b>. Use this key:</p>
              <p className="setup-key">{setup.key.match(/.{4}/g).join(' ')}</p>
              <p className="note">Is the app on this device? <a className="link" href={setup.link}>Open it there</a></p>
              <CodeField {...input} />
              {problem}
              <button className="btn gold wide" disabled={busy || !text}>Turn on</button>
            </>
          ) : (
            <>
              <p>After your password, you will also enter a code from an app on your phone. Someone who learns your password still cannot get in.</p>
              {user.has_password && <PasswordField label="Your password" autoComplete="current-password" {...input} />}
              {problem}
              <button className="btn gold wide" disabled={busy || (user.has_password && !text)}>Continue</button>
            </>
          )}
        </form>
      )}
    </Sheet>
  );
}

/** Settings: password, two-step login and signed-in devices. */
export function Security({ user, setUser, options, toast, failed, reset }) {
  const [list, setList] = useState(null);
  const [sheet, setSheet] = useState('');
  const load = useCallback(() => api('GET', '/devices').then(setList).catch(failed), [failed]);
  useEffect(() => { load(); }, [load]);
  const end = async (id) => { try { setList(await api('DELETE', `/devices/${id}`)); toast('Device signed out'); } catch (e) { failed(e); } };
  const endAll = async () => { try { await api('DELETE', '/devices'); reset(); } catch (e) { failed(e); } };
  const close = () => { setSheet(''); load(); };
  return (
    <div className="methods">
      <h3>Security</h3>
      <ul>
        {user.has_password && <li><span>Password</span><button type="button" className="link" onClick={() => setSheet('password')}>Change</button></li>}
        {(options?.two_step || user.two_step) && <li><span><ShieldCheck size={18} /> Two-step login</span><small>{user.two_step ? 'On' : 'Off'}</small><button type="button" className="link" onClick={() => setSheet('two-step')}>{user.two_step ? 'Manage' : 'Turn on'}</button></li>}
      </ul>
      <h3>Signed-in devices</h3>
      <ul>
        {(list ?? []).map((d) => (
          <li key={d.id}><span><MonitorSmartphone size={18} /> {d.name}</span><small>{d.current ? 'This device' : d.seen ? ago(d.seen) : 'Not used recently'}</small>
            {!d.current && <button type="button" className="link" aria-label={`Sign out ${d.name}`} onClick={() => end(d.id)}>Sign out</button>}</li>
        ))}
      </ul>
      {list?.length > 1 && <button type="button" className="btn" onClick={endAll}>Sign out everywhere</button>}
      <PasswordSheet open={sheet === 'password'} onClose={close} user={user} toast={toast} />
      <TwoStepSheet open={sheet === 'two-step'} onClose={close} user={user} setUser={setUser} toast={toast} />
    </div>
  );
}
