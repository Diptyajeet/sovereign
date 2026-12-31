import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Fingerprint } from 'lucide-react';
import { api } from './lib.js';
import { Field, PasswordField } from './ui.jsx';
import { AppleMark, GoogleMark, arrival, canPasskey, passkeySignIn } from './SignIn.jsx';

const COPY = {
  register: ['Sovereign', 'Rule your day. Walk, train, drink and eat toward goals you set yourself.', 'Create account'],
  login: ['Welcome back', 'Sign in to pick up where you left off.', 'Sign in'],
  forgot: ['Reset your password', 'Enter your email and we will send you a link to choose a new one.', 'Send reset link'],
  reset: ['Choose a new password', 'This signs you out on your other devices.', 'Save and sign in'],
};
const been = () => { try { return localStorage.getItem('been-here') === '1'; } catch { return false; } };

export default function Auth({ options, resetToken, onDone }) {
  const [mode, setMode] = useState(resetToken ? 'reset' : been() || arrival.notice ? 'login' : 'register');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(resetToken ? '' : arrival.notice ?? '');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, lede, action] = COPY[mode];
  const main = mode === 'register' || mode === 'login';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = (m) => { arrival.notice = undefined; setMode(m); setError(''); setSent(false); };

  // Shows which account the link is for, and lets the browser update the right saved password.
  useEffect(() => {
    if (resetToken) api('POST', '/auth/reset/check', { token: resetToken }).then(({ email }) => setF((x) => ({ ...x, email }))).catch((e) => { setMode('forgot'); setError(e.message); });
  }, [resetToken]);

  const attempt = async (job) => { setBusy(true); setError(''); try { await job(); } catch (err) { setError(err.message); } setBusy(false); };
  const submit = (e) => {
    e.preventDefault();
    attempt(async () => {
      if (mode === 'forgot') { await api('POST', '/auth/forgot', { email: f.email }); setSent(true); }
      else if (mode === 'reset') onDone(await api('POST', '/auth/reset', { token: resetToken, password: f.password }));
      else onDone(await api('POST', `/auth/${mode}`, mode === 'register' ? f : { email: f.email, password: f.password }));
    });
  };
  return (
    <main className="gate">
      <motion.div className="gate-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <header className="gate-head"><img src="/icon.svg" alt="" width="52" height="52" /><h1>{sent ? 'Check your email' : title}</h1></header>
        {sent ? <p className="lede" role="status">If an account uses <b>{f.email.trim()}</b>, a reset link is on its way. It works for 1 hour. Check your spam folder too.</p> : <p className="lede">{lede}</p>}
        {!sent && (
          <form key={main ? 'main' : mode} method="post" onSubmit={submit} noValidate>
            <AnimatePresence initial={false}>
              {mode === 'register' && <motion.div key="n" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}><Field label="Name" id="name" name="name" autoComplete="given-name" value={f.name} onChange={set('name')} /></motion.div>}
            </AnimatePresence>
            <Field label="Email" id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} readOnly={mode === 'reset'} value={f.email} onChange={set('email')} />
            {mode !== 'forgot' && (
              <PasswordField key={mode === 'login' ? 'current' : 'new'} label={mode === 'reset' ? 'New password' : 'Password'} id={mode === 'login' ? 'current-password' : 'new-password'} name="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={set('password')}
                placeholder={mode === 'login' ? undefined : 'At least 8 characters'}
                aside={mode === 'login' && options.reset && <button type="button" className="link" onClick={() => go('forgot')}>Forgot password?</button>} />
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn gold wide" disabled={busy}>{action}</button>
          </form>
        )}
        {main && (options.google || options.apple || canPasskey) && (
          <div className="social">
            <p className="or"><span>or</span></p>
            {options.google && <a className="btn wide" href="/api/auth/google/start"><GoogleMark /> Continue with Google</a>}
            {options.apple && <a className="btn wide apple" href="/api/auth/apple/start"><AppleMark /> Continue with Apple</a>}
            {canPasskey && <div className="more"><button type="button" className="icon-btn" title="Sign in with a passkey" aria-label="Sign in with a passkey" disabled={busy} onClick={() => attempt(async () => onDone(await passkeySignIn()))}><Fingerprint size={21} /></button></div>}
          </div>
        )}
        <p className="swap">{main ? <>{mode === 'register' ? 'Already have an account?' : 'New here?'} <button className="link" onClick={() => go(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? 'Sign in' : 'Create an account'}</button></>
          : <button className="link" onClick={() => go('login')}>Back to sign in</button>}</p>
        <p className="legal"><a href="/privacy.html">Privacy policy</a></p>
      </motion.div>
    </main>
  );
}
