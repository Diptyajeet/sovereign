import { useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { phone } from './lib.js';

/** The optional app lock. The phone does the checking, so this app never sees a fingerprint, face or PIN. */
export function Lock({ toast }) {
  const [lock, setLock] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const read = () => phone.lockStatus().then(setLock).catch(() => {});
    read();
    const l = phone.addListener('resumed', read); // the phone's own screen lock may have changed meanwhile
    return () => { l.then((x) => x.remove()); };
  }, []);
  const change = async () => {
    setBusy(true);
    try { const next = await phone.setLock({ on: !lock.on }); if (next.on !== lock.on) toast(next.on ? 'App lock is on' : 'App lock is off', 'gold'); setLock(next); } catch (e) { toast(e.message, 'bad'); }
    setBusy(false);
  };
  if (!lock) return null;
  return (
    <section className="slab stack">
      <h2>App lock</h2>
      {!lock.available ? <p>{lock.on ? 'App lock is paused, because this phone has no screen lock any more.' : 'To use app lock, first set a PIN, pattern or password in your phone’s settings.'}</p>
        : <><p>{lock.on ? 'On. Sovereign asks for your fingerprint, face or phone PIN when you open it, and after 30 seconds away. Screenshots are off.' : 'Ask for your fingerprint, face or phone PIN before Sovereign opens.'}</p>
          <div className="row start"><button type="button" className="btn" disabled={busy} onClick={change}><LockKeyhole size={17} /> {lock.on ? 'Turn off app lock' : 'Turn on app lock'}</button></div></>}
      {lock.on && lock.available && <p className="note">The step notification still shows your count.</p>}
    </section>
  );
}
