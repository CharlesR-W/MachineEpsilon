import { run } from './harness.mjs';
import { grid } from './m.mjs';
const vals = [...grid(0.9, 1), ...grid(1, 1.1), 1.1].map((a) => [a]);
const spec = { id: 'near-one', name: 'near', ins: ['a'], out: 'x', exact: (a) => 1 / a, tol: 0.002, decks: [{ name: 'sweep', values: vals }] };
const src = {
  'tangent': 'x = 2.0 - a\n',
  '1+t+t2': 't = 1.0 - a\nx = 1.0 + t * (1.0 + t)\n',
  'horner3': 't = 1.0 - a\nx = 1.0 + t * (1.0 + t * (1.0 + t))\n',
  'horner4': 't = 1.0 - a\nx = 1.0 + t * (1.0 + t * (1.0 + t * (1.0 + t)))\n',
  'loop powers 6': 't = 1.0 - a\np = 1.0\nx = 1.0\nfor k = 1 to 6\n  p = p * t\n  x = x + p\n',
  'newton 2 from 2-a': 'x = 2.0 - a\nfor k = 1 to 2\n  x = x * (2.0 - a * x)\n',
  'bisection 11': 'lo = 0.9\nhi = 1.12\nfor k = 1 to 11\n  m = (lo + hi) * 0.5\n  if a * m < 1\n    lo = m\n  else\n    hi = m\nx = (lo + hi) * 0.5\n',
};
for (const [k, s] of Object.entries(src)) { const r = run(spec, { near: s }); console.log(k.padEnd(18), r.errors || r.map((d) => `${d.ok} ${d.fault || d.msg}`).join('; ')); }
