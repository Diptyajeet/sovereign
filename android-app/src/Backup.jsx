import { useRef, useState } from 'react';
import { Sheet } from './ui.jsx';
import { api, phone, plural, todayStr } from './lib.js';

export async function saveBackup(toast) {
  try {
    const data = await api('GET', '/backup');
    const { saved } = await phone.exportFile({ name: `sovereign-backup-${todayStr()}.json`, text: JSON.stringify(data) });
    if (saved) toast('Backup saved', 'gold');
  } catch (e) { toast(e.message, 'bad'); }
}

/** @param warn show what will be replaced before restoring */
export function RestoreButton({ children, className, toast, onDone, warn }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const restore = async (data) => { try { const u = await api('POST', '/restore', data); setFile(null); toast('Backup restored', 'gold'); onDone(u); } catch (e) { setFile(null); toast(e.message, 'bad'); } };
  const pick = async (f) => {
    if (!f) return;
    let data = null; try { data = JSON.parse(await f.text()); } catch { /* refused by restore */ }
    if (warn && data?.app === 'sovereign') setFile(data); else restore(data);
  };
  return (
    <>
      <input ref={input} type="file" accept="application/json,application/octet-stream,text/plain" hidden aria-label="Backup file" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      <button type="button" className={className} onClick={() => input.current.click()}>{children}</button>
      <Sheet open={!!file} onClose={() => setFile(null)} title="Restore this backup?">
        <p>It holds {plural(Object.keys(file?.days ?? {}).length, 'day')}, {plural(file?.workouts?.length ?? 0, 'workout')} and {plural(file?.foods?.length ?? 0, 'food entry', 'food entries')}. It replaces everything logged on this phone now, and that cannot be undone.</p>
        <button className="btn gold wide" onClick={() => restore(file)}>Replace with the backup</button>
      </Sheet>
    </>
  );
}
