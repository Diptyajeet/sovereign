import { useReducedMotion } from 'motion/react';

// Poses on a 100x100 stage: head, neck, hip, then [elbow, hand] and [knee, foot] for the near and far side.
const P = (h, n, p, a1, l1, a2 = a1, l2 = l1) => ({ h, n, p, a1, l1, a2, l2 });
const stand = P([50, 17], [50, 28], [50, 54], [[46, 41], [49, 53]], [[51, 71], [50, 88]]);
const high = P([82, 49], [74, 56], [46, 64], [[74, 70], [74, 85]], [[30, 74], [14, 85]]);
const FIGS = {
  squat: { s: 2.4, f: [P([50, 17], [50, 28], [50, 54], [[58, 37], [68, 34]], [[51, 71], [50, 88]]), P([57, 37], [53, 47], [36, 66], [[64, 47], [76, 44]], [[59, 68], [50, 88]])] },
  pushup: { s: 2.2, f: [high, P([85, 68], [76, 73], [46, 76], [[62, 71], [74, 85]], [[30, 80], [14, 85]])] },
  lunge: { s: 2.8, f: [stand, P([50, 30], [50, 41], [50, 66], [[44, 53], [50, 64]], [[68, 68], [68, 88]], [[44, 53], [50, 64]], [[42, 85], [25, 85]])] },
  plank: { s: 3.4, f: [P([85, 58], [76, 63], [46, 67], [[76, 84], [89, 85]], [[30, 75], [14, 85]]), P([85, 57], [76, 62], [46, 65], [[76, 84], [89, 85]], [[30, 74], [14, 85]])] },
  crunch: { s: 2.4, f: [P([13, 79], [25, 83], [53, 84], [[24, 71], [13, 72]], [[66, 62], [76, 86]]), P([30, 58], [36, 69], [53, 84], [[43, 58], [31, 51]], [[66, 62], [76, 86]])] },
  bridge: { s: 2.6, f: [P([13, 80], [24, 84], [50, 84], [[34, 86], [45, 87]], [[63, 61], [71, 86]]), P([13, 80], [24, 84], [47, 65], [[34, 86], [45, 87]], [[66, 60], [71, 86]])] },
  jacks: { s: 1.4, f: [
    P([50, 19], [50, 30], [50, 55], [[43, 42], [42, 55]], [[48, 71], [47, 88]], [[57, 42], [58, 55]], [[52, 71], [53, 88]]),
    P([50, 16], [50, 27], [50, 52], [[37, 32], [23, 30]], [[43, 69], [39, 85]], [[63, 32], [77, 30]], [[57, 69], [61, 85]]),
    P([50, 18], [50, 29], [50, 54], [[37, 19], [45, 5]], [[40, 71], [31, 88]], [[63, 19], [55, 5]], [[60, 71], [69, 88]])] },
  climber: { s: 1.2, f: [{ ...high, p: [46, 60], l1: [[62, 71], [50, 80]], l2: [[30, 72], [14, 85]] }, { ...high, p: [46, 60], l1: [[30, 72], [14, 85]], l2: [[62, 71], [50, 80]] }] },
  burpee: { s: 3.6, f: [
    P([50, 18], [50, 28], [50, 54], [[53, 16], [53, 4]], [[50, 71], [50, 88]]),
    P([65, 49], [60, 58], [40, 67], [[64, 71], [67, 86]], [[60, 68], [48, 88]]),
    P([85, 51], [76, 58], [48, 66], [[74, 72], [72, 86]], [[32, 76], [18, 86]])] },
  run: { s: 1, f: [
    P([55, 17], [52, 28], [48, 53], [[42, 38], [51, 47]], [[62, 62], [55, 78]], [[60, 40], [70, 32]], [[45, 71], [28, 80]]),
    P([55, 17], [52, 28], [48, 53], [[60, 40], [70, 32]], [[45, 71], [28, 80]], [[42, 38], [51, 47]], [[62, 62], [55, 78]])] },
  cycle: { s: 1.6, loop: true, bike: true, f: [[58, 78, 60, 59, 42, 78, 53, 62], [50, 86, 55, 65, 50, 70, 60, 56], [42, 78, 53, 62, 58, 78, 60, 59], [50, 70, 60, 56, 50, 86, 55, 65]].map(([fx, fy, kx, ky, gx, gy, jx, jy]) => P([67, 22], [60, 32], [38, 48], [[65, 45], [75, 48]], [[kx, ky], [fx, fy]], undefined, [[jx, jy], [gx, gy]])) },
  yoga: { s: 7, f: [
    P([67, 72], [62, 61], [46, 38], [[71, 74], [80, 86]], [[36, 62], [27, 87]]),
    P([76, 41], [69, 52], [42, 78], [[72, 69], [74, 86]], [[28, 83], [13, 86]])] },
  stretch: { s: 5, f: [P([50, 18], [50, 28], [50, 54], [[52, 16], [52, 4]], [[50, 71], [50, 88]]), P([60, 76], [61, 64], [44, 50], [[59, 76], [58, 88]], [[47, 70], [50, 88]])] },
};
const FIRST = { 'r-foundation': 'squat', 'r-furnace': 'jacks', 'r-pillar': 'plank' };

export default function Figure({ id, playing = false, size = 64 }) {
  const still = useReducedMotion();
  const fig = FIGS[FIRST[id] ?? id] ?? FIGS.stretch;
  const go = playing && !still;
  const seq = fig.loop ? [...fig.f, fig.f[0]] : [...fig.f, ...fig.f.slice(0, -1).reverse()];
  const rest = fig.f[fig.f.length > 2 && !fig.loop ? 1 : fig.f.length - 1];
  const pts = (list) => list.map((q) => q.join(',')).join(' ');
  const splines = Array(seq.length - 1).fill('.45 0 .55 1').join(';');
  const anim = (attr, get) => go && (
    <animate attributeName={attr} values={seq.map(get).join(';')} dur={`${fig.s}s`} repeatCount="indefinite"
      calcMode={fig.loop ? 'linear' : 'spline'} {...(fig.loop ? {} : { keyTimes: seq.map((_, i) => (i / (seq.length - 1)).toFixed(4)).join(';'), keySplines: splines })} />
  );
  const limb = (cls, get) => <polyline key={cls} className={cls} points={pts(get(rest))}>{anim('points', (q) => pts(get(q)))}</polyline>;
  return (
    <svg className="figure" key={`${id}-${go}`} viewBox="0 0 100 96" width={size} height={size * 0.96} aria-hidden="true">
      <line className="fig-floor" x1="6" x2="94" y1="92" y2="92" />
      {fig.bike && <g className="fig-bike"><circle cx="24" cy="78" r="12" /><circle cx="78" cy="78" r="12" /><path d="M24 78 38 54 50 78zM50 78 72 56M38 54h30l10 24M69 48h7" /></g>}
      {limb('fig-far', (q) => [q.n, ...q.a2])}{limb('fig-far leg', (q) => [q.p, ...q.l2])}
      {limb('fig-core', (q) => [q.n, q.p])}
      {limb('fig-near', (q) => [q.p, ...q.l1])}{limb('fig-near arm', (q) => [q.n, ...q.a1])}
      <circle className="fig-head" r="6.500" cx={rest.h[0]} cy={rest.h[1]}>{anim('cx', (q) => q.h[0])}{anim('cy', (q) => q.h[1])}</circle>
    </svg>
  );
}
