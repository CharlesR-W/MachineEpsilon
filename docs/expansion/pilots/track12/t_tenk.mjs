import { run, S, V } from './harness.mjs';
import * as L from './lib.mjs';
const r4 = (x) => Number(x.toPrecision(4));
let f = 1; const c = []; for (let k = 0; k <= 40; k++) { if (k > 0) f *= k; c.push(r4(1 / f)); }
const all = []; for (let i = -10000; i <= 10000; i++) all.push([r4(i / 100)]);   // every 0.01 in [-100, 100]
const spec = { id: 'tenk', name: 'expo', ins: ['x'], out: 'y', exact: (x) => Math.exp(x), tol: 0.002, library: ['recip'],
  params: [S('x', 'in'), V('c', 'in', [41]), S('y', 'out')], inputs: { c }, decks: [{ name: 'x from -100 to 100', values: all }] };
const libs = { recip: L.libs.recip, near: L.libs.near };
const SCALE = 'if k > 0\n  for j = 1 to k\n    y = y * 10\nelse\n  for j = 1 to -k\n    y = y * 0.1\n';
const KER = 'y = c[9]\nfor j = 8 downto 1\n  y = y * r + c[j]\n';
const GROWTH_ACCEPTED = 'z = abs(x)\ny = c[41]\nfor k = 40 downto 1\n  y = y * z + c[k]\nif x < 0\n  m = 0\n  while y >= 10\n    y = y * 0.1\n    m = m + 1\n  recip(y, w)\n  for k = 1 to m\n    w = w * 0.1\n  y = w\n';
const P = {
  GROWTH_ACCEPTED,
  'intended (2.3 + 0.002585)': 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.3\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\n' + KER + SCALE,
  'one constant 2.303, loop': 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.303\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.303\n  k = k - 1\n' + KER + SCALE,
  'one constant, r = x - k*2.303': 't = x\nk = 0\nwhile t > 1.151\n  t = t - 2.303\n  k = k + 1\nwhile t < -1.151\n  t = t + 2.303\n  k = k - 1\nr = x - k * 2.303\n' + KER + SCALE,
  'two parts 2.302 + 0.000585': 't = x\nk = 0\nwhile t > 1.151\n  t = t - 2.303\n  k = k + 1\nwhile t < -1.151\n  t = t + 2.303\n  k = k - 1\nr = x - k * 2.302\nr = r - k * 0.000585\n' + KER + SCALE,
  'halve 7 times, square 7 times': 'r = x * 0.0078125\n' + KER + 'for j = 1 to 7\n  y = y * y\n',
  'e^n by multiplying 2.718': 'n = 0\nr = x\nwhile r > 0.5\n  r = r - 1\n  n = n + 1\nwhile r < -0.5\n  r = r + 1\n  n = n - 1\n' + KER + 'if n > 0\n  for j = 1 to n\n    y = y * 2.718\nelse\n  for j = 1 to -n\n    y = y * 0.3679\n',
};
for (const [k, s] of Object.entries(P)) { const r = run(spec, { expo: s }, libs); console.log(k.padEnd(30), r.errors || r.map((d) => `${d.ok} ${d.fault || d.msg}`).join('; ')); }
console.log('--- kernels');
const K2 = {
  'positive r in [0,2.3), Horner deg 12': 'r = x\nk = 0\nwhile r >= 2.3\n  r = r - 2.3\n  k = k + 1\nwhile r < 0\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\ny = c[13]\nfor j = 12 downto 1\n  y = y * r + c[j]\n' + SCALE,
  'symmetric, Horner deg 10': 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.3\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\ny = c[11]\nfor j = 10 downto 1\n  y = y * r + c[j]\n' + SCALE,
  'symmetric, 1 + r(1 + r(...)) deg 8': 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.3\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\ny = c[9]\nfor j = 8 downto 2\n  y = y * r + c[j]\ny = 1 + r * y\n' + SCALE,
};
for (const [k, s] of Object.entries(K2)) { const r = run(spec, { expo: s }, libs); console.log(k.padEnd(40), r.errors || r.map((d) => `${d.ok} ${d.fault || d.msg}`).join('; ')); }
