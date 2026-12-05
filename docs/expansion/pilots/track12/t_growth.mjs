import { run, S, V } from './harness.mjs';
import * as L from './lib.mjs';
const r4 = (x) => Number(x.toPrecision(4));
let f = 1; const c = []; for (let k = 0; k <= 40; k++) { if (k > 0) f *= k; c.push(r4(1 / f)); }
const xs = []; for (let i = -1000; i <= 1000; i++) xs.push([r4(i / 100)]);
const spec = { id: 'growth', name: 'expo', ins: ['x'], out: 'y', exact: (x) => Math.exp(x), tol: 0.01, library: ['recip'],
  params: [S('x', 'in'), V('c', 'in', [41]), S('y', 'out')], inputs: { c }, decks: [{ name: 'x from -10 to 10', values: xs }] };
const libs = { recip: L.libs.recip, near: L.libs.near };
// old syntax: c[1] is 1/0!, c[k+1] is 1/k!
const NAIVE = 'y = c[1]\np = 1.0\nfor k = 1 to 40\n  p = p * x\n  y = y + c[k+1] * p\n';
const HORNER40 = 'y = c[41]\nfor k = 40 downto 1\n  y = y * x + c[k]\n';
const POS = (body) => `z = abs(x)\n${body}\nif x < 0\n  m = 0\n  while y >= 10\n    y = y * 0.1\n    m = m + 1\n  recip(y, w)\n  for k = 1 to m\n    w = w * 0.1\n  y = w\n`;
const INTENDED = POS('y = c[1]\np = 1.0\nfor k = 1 to 40\n  p = p * z\n  y = y + c[k+1] * p');
const INTENDED_H = POS('y = c[41]\nfor k = 40 downto 1\n  y = y * z + c[k]');
const NAIVE_STOP = 'y = c[1]\np = 1.0\nk = 1\nt = 1.0\nwhile k <= 40 and abs(t) > 0.0001 * abs(y) or k <= 12\n  p = p * x\n  t = c[k+1] * p\n  y = y + t\n  k = k + 1\n';
const SQUARE4 = 'z = x * 0.0625\ny = c[11]\nfor k = 10 downto 1\n  y = y * z + c[k]\nfor k = 1 to 4\n  y = y * y\n';
const SQUARE5 = 'z = x * 0.03125\ny = c[11]\nfor k = 10 downto 1\n  y = y * z + c[k]\nfor k = 1 to 5\n  y = y * y\n';
for (const [k, s] of Object.entries({ NAIVE, HORNER40, NAIVE_STOP, INTENDED, INTENDED_H, SQUARE4, SQUARE5 })) {
  const r = run(spec, { expo: s }, libs); console.log(k.padEnd(12), r.errors || r.map((d) => `${d.ok} ${d.fault || d.msg} deckcycles ${d.cycles}`).join('; '));
}
// error split by sign for the intended
const posOnly = { ...spec, decks: [{ name: 'pos', values: xs.filter(([x]) => x >= 0) }, { name: 'neg', values: xs.filter(([x]) => x < 0) }] };
for (const k of ['NAIVE', 'INTENDED']) { const r = run(posOnly, { expo: { NAIVE, INTENDED }[k] }, libs); console.log(k, r.map((d) => d.deck + ': ' + d.msg).join(' | ')); }
