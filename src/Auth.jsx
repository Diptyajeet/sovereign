import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { api } from './lib.js';
import { Field } from './ui.jsx';

export default function Auth({ onDone }) {
  const [mode, setMode] = useState('register');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const joining = mode === 'register';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { onDone(await api('POST', `/auth/${mode}`, joining ? f : { email: f.email, password: f.password })); }
    catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <main className="gate">
      <motion.div className="gate-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <img src="/icon.svg" alt="" width="60" height="60" />
        <h1>Sovereign</h1>
        <p className="lede">Rule your day. Walk, train, drink and eat toward goals you set yourself.</p>
        <form onSubmit={submit} noValidate>
          <AnimatePresence initial={false}>
            {joining && <motion.div key="n" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}><Field label="Name" autoComplete="given-name" value={f.name} onChange={set('name')} /></motion.div>}
          </AnimatePresence>
          <Field label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} />
          <Field label="Password" type="password" autoComplete={joining ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} hint={joining ? 'At least 8 characters' : undefined} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn gold wide" disabled={busy}>{joining ? 'Create account' : 'Sign in'}</button>
        </form>
        <p className="swap">{joining ? 'Already have an account?' : 'New here?'} <button className="link" onClick={() => { setMode(joining ? 'login' : 'register'); setError(''); }}>{joining ? 'Sign in' : 'Create an account'}</button></p>
      </motion.div>
    </main>
  );
}
