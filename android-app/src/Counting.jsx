import { useState } from 'react';
import { motion } from 'motion/react';
import { Footprints } from 'lucide-react';
import { phone } from './lib.js';

const WHY = {
  none: ['This phone has no step sensor', 'You can still type in steps from a watch, or use the walk timer.'],
  blocked: ['Android is blocking step counting', 'Open app settings, choose Permissions, then Physical activity, and allow it. Until then you can type steps in.'],
  off: ['Let your phone count your steps', 'It counts all day, even with the app closed. A small notification shows your total. Your steps stay on this phone unless you turn on sync.'],
  on: ['Your phone is counting', 'Steps are added by themselves, even with the app closed.'],
};
export const countingState = (s) => (!s?.sensor ? 'none' : s.enabled ? 'on' : s.permission === 'blocked' ? 'blocked' : 'off');

export function Counting({ counting, setCounting, toast, children }) {
  const [busy, setBusy] = useState(false);
  const state = countingState(counting);
  const run = async (f) => { setBusy(true); try { setCounting(await f()); } catch (e) { toast(e.message, 'bad'); } setBusy(false); };
  const turnOn = () => run(async () => { const s = await phone.enableSteps(); if (!s.enabled) toast('Step counting is still off'); return s; });
  const [title, text] = WHY[state];
  return (
    <div className={`counting ${state}`}>
      <span className="counting-icon"><Footprints size={24} />{state === 'on' && <motion.i animate={{ scale: [1, 1.7], opacity: [0.6, 0] }} transition={{ duration: 2, repeat: Infinity, ease: 'easeOut' }} />}</span>
      <div><b>{title}</b><p>{text}</p></div>
      {state === 'off' && <button type="button" className="btn gold" disabled={busy} onClick={turnOn}>Turn on step counting</button>}
      {state === 'blocked' && <button type="button" className="btn gold" onClick={() => phone.openSettings()}>Open app settings</button>}
      {state === 'on' && children && <button type="button" className="btn" disabled={busy} onClick={() => run(phone.disableSteps)}>{children}</button>}
    </div>
  );
}
