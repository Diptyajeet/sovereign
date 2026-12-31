import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, animate, useReducedMotion } from 'motion/react';
import { Eye, EyeOff, Minus, Plus, X } from 'lucide-react';
import { num } from './lib.js';

let openLayers = 0;
/** Full-page layer rendered outside the app. The app behind it is inert, so focus stays inside. */
export function Layer({ children, onClose, className, label }) {
  const ref = useRef(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const root = document.getElementById('root');
    const before = document.activeElement;
    openLayers++; root.inert = true; document.body.style.overflow = 'hidden';
    ref.current?.focus();
    const key = (e) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      if (--openLayers === 0) { root.inert = false; document.body.style.overflow = ''; }
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  return createPortal(<div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className={className}>{children}</div>, document.body);
}

export function Sheet({ open, onClose, title, children, footer }) {
  return (
    <AnimatePresence>
      {open && (
        <Layer key="sheet" onClose={onClose} className="sheet-layer" label={title}>
          <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div className="sheet" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: 'spring', damping: 32, stiffness: 340 }}>
            <header className="sheet-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
            <div className="sheet-body">{children}</div>
            {footer && <footer className="sheet-foot">{footer}</footer>}
          </motion.div>
        </Layer>
      )}
    </AnimatePresence>
  );
}

export function CountUp({ value }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const still = useReducedMotion();
  useEffect(() => {
    if (still) { setShown(value); return undefined; }
    const c = animate(from.current, value, { duration: 0.7, ease: 'easeOut', onUpdate: (v) => { from.current = v; setShown(v); } });
    return () => c.stop();
  }, [value, still]);
  return num(shown);
}

export function Stepper({ label, value, onChange, step = 1, min = 0, max = 1e6, unit, hint }) {
  const id = useId();
  const [text, setText] = useState(null);
  const clamp = (n) => Math.min(max, Math.max(min, n));
  const commit = () => { if (text !== null) { const n = Number(text.replace(/[^\d.]/g, '')); if (n) onChange(clamp(Math.round(n))); setText(null); } };
  return (
    <div className="stepper">
      <div><label htmlFor={id}>{label}</label>{hint && <p>{hint}</p>}</div>
      <div className="stepper-ctl">
        <button type="button" className="icon-btn" aria-label={`Lower ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(clamp(value - step))}><Minus size={18} /></button>
        <span className="stepper-val">
          <input id={id} inputMode="numeric" value={text ?? num(value)} onFocus={(e) => { setText(String(value)); const t = e.target; requestAnimationFrame(() => t.select()); }} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          {unit && <small>{unit}</small>}
        </span>
        <button type="button" className="icon-btn" aria-label={`Raise ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(clamp(value + step))}><Plus size={18} /></button>
      </div>
    </div>
  );
}

export function Segmented({ label, options, value, onChange }) {
  const id = useId();
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {v === value && <motion.span layoutId={id} className="segmented-on" transition={{ type: 'spring', damping: 30, stiffness: 380 }} />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, ...props }) {
  const auto = useId();
  const id = props.id ?? auto;
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} {...props} />{hint && <p>{hint}</p>}</div>;
}

/** Password box with a show button. `aside` sits beside the label. */
export function PasswordField({ label, aside, ...props }) {
  const auto = useId();
  const id = props.id ?? auto;
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <div className="field-top"><label htmlFor={id}>{label}</label>{aside}</div>
      <div className="password">
        <input id={id} {...props} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} />
        <button type="button" className="icon-btn" aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button>
      </div>
    </div>
  );
}

export function Toasts({ items }) {
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div layout key={t.id} className={`toast ${t.kind}`} initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>{t.text}</motion.div>
        ))}
      </AnimatePresence>
    </div>, document.body);
}

/** Gold leaf drifting down once, when every goal of the day is complete. */
export function GoldLeaf({ onDone }) {
  const ref = useRef(null);
  const still = useReducedMotion();
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    if (still) { done.current(); return undefined; }
    const c = ref.current; const g = c.getContext('2d');
    const k = Math.min(2, devicePixelRatio); c.width = innerWidth * k; c.height = innerHeight * k; g.scale(k, k);
    const tones = ['#f3d27a', '#e0b040', '#c9962b', '#a87a1c'];
    const bits = Array.from({ length: 130 }, () => ({ x: Math.random() * innerWidth, y: -Math.random() * innerHeight * 0.7 - 20, r: 3 + Math.random() * 7, v: 110 + Math.random() * 130, a: Math.random() * 7, s: 1 + Math.random() * 3, c: tones[Math.floor(Math.random() * 4)] }));
    const t0 = performance.now(); let last = t0; let raf;
    const draw = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t; const age = (t - t0) / 1000;
      g.clearRect(0, 0, innerWidth, innerHeight); g.globalAlpha = Math.max(0, Math.min(1, 5.5 - age));
      for (const b of bits) {
        b.y += b.v * dt; b.a += b.s * dt; b.x += Math.sin(b.a) * 30 * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.scale(1, Math.cos(b.a * 1.7)); g.fillStyle = b.c;
        g.beginPath(); g.moveTo(-b.r, 0); g.lineTo(0, -b.r * 0.7); g.lineTo(b.r, b.r * 0.2); g.lineTo(-b.r * 0.2, b.r * 0.8); g.fill(); g.restore();
      }
      if (age < 5.5) raf = requestAnimationFrame(draw); else done.current();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [still]);
  return createPortal(<canvas ref={ref} className="leaf" aria-hidden="true" />, document.body);
}
