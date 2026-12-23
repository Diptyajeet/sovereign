import { useEffect, useRef } from 'react';

// Whatever opened last closes first when the Android back button or gesture is used.
const stack = [];
export function useBack(handler, on = true) {
  const latest = useRef(handler); latest.current = handler;
  useEffect(() => {
    if (!on) return undefined;
    const entry = () => latest.current();
    stack.push(entry);
    return () => { stack.splice(stack.indexOf(entry), 1); };
  }, [on]);
}
/** Returns false when nothing was open. */
export const goBack = () => { const top = stack.at(-1); if (top) top(); return !!top; };
