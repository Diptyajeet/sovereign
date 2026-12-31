import { useState } from 'react';
import { motion } from 'motion/react';
import { Field } from './ui.jsx';
import { RestoreButton } from './Backup.jsx';
import { SyncSheet } from './Sync.jsx';

export default function Welcome({ onName, onRestored, onSynced, toast }) {
  const [name, setName] = useState('');
  const [signing, setSigning] = useState(false);
  return (
    <main className="gate welcome">
      <motion.img src="/icon.svg" alt="" width="112" height="112" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      <motion.div className="gate-card" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}>
        <h1>Sovereign</h1>
        <p className="lede">Rule your day. Walk, train, drink and eat toward goals you set yourself.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) onName(name.trim()); }}>
          <Field label="What should we call you?" autoComplete="given-name" autoCapitalize="words" enterKeyHint="go" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn gold big wide" disabled={!name.trim()}>Begin</button>
        </form>
        <p className="note">No account needed. Everything you log stays on this phone, unless you turn on sync.</p>
        <RestoreButton className="link" toast={toast} onDone={onRestored}>Restore from a backup file</RestoreButton>
        <button type="button" className="link" onClick={() => setSigning(true)}>Bring my diary from my account</button>
        <SyncSheet open={signing} onClose={() => setSigning(false)} toast={toast} onDone={onSynced} fresh />
      </motion.div>
    </main>
  );
}
