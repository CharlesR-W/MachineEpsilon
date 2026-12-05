import { run } from './harness.mjs';
import { grid } from './m.mjs';
import * as L from './lib.mjs';
const all = grid(1, 10).map((a) => [a]);
const spec = { ...L.recipSpec, decks: [{ name: 'every a in [1,10)', values: all }] };
const libs = { near: L.libs.near };
const src = {
  'NEAR ONE program (naive)': L.NEAR,
  'intended: linear + 4 factor': L.RECIP,
  'correction form': L.RECIP_CORR,
  'pieces + near(a g)': L.RECIP_NEAR,
  'bisection 14': 'lo = 0.1\nhi = 1.0\nfor k = 1 to 14\n  m = (lo + hi) * 0.5\n  if a * m < 1\n    lo = m\n  else\n    hi = m\nx = (lo + hi) * 0.5\n',
  'x0 = 0.1, factor until unchanged': 'x = 0.1\ny = x * (2.0 - a * x)\nwhile y != x\n  x = y\n  y = x * (2.0 - a * x)\n',
  'x0 = 0.1, 7 factor': 'x = 0.1\nfor k = 1 to 7\n  x = x * (2.0 - a * x)\n',
  'x0 = 1, factor 8 (diverges)': 'x = 1.0\nfor k = 1 to 8\n  x = x * (2.0 - a * x)\n',
};
for (const [k, s] of Object.entries(src)) { const r = run(spec, { recip: s }, libs); console.log(k.padEnd(34), r.errors || r.map((d) => `${d.ok} ${d.fault || d.msg} deckcycles ${d.cycles}`).join('; ')); }
