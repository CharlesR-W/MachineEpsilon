import { runJob, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import * as L from './lib.mjs';
import { tableJob, S, V } from './harness.mjs';
const r4 = (x) => Number(x.toPrecision(4));
const exact = (v) => { const m = Math.max(...v.map(Math.abs)); if (m === 0) return 0; return m * Math.sqrt(v.reduce((s, x) => s + (x / m) ** 2, 0)); };
function decks() {
  const D = [
    { name: 'three four', v: [3, 4] }, { name: 'huge', v: [3e200, 4e200] }, { name: 'tiny', v: [3e-200, -4e-200] },
    { name: 'huge and tiny', v: [1e200, 2.5, -1e-200, 7e199] }, { name: 'zero vector', v: [0, 0, 0] }, { name: 'one entry', v: [-6.25e-150] },
    { name: 'big then small', v: [9.999, ...Array(9).fill(0.2236)] },
    { name: 'squares lost', v: [r4(Math.sqrt(99.99)), ...Array(9).fill(0.2236)] },
  ];
  const g = makeRng('length');
  for (let t = 0; t < 300; t++) { const n = g.int(1, 10); const band = g.uniform(-200, 195); D.push({ name: 'random ' + t, v: Array.from({ length: n }, () => r4((g.next() < 0.5 ? -1 : 1) * 10 ** (band + g.uniform(0, 5)))) }); }
  return D;
}
const job = {
  id: 'length', precision: 4, features: [], disabled: ['sqrt'], library: ['root', 'recip'], dims: ['n'],
  routines: [{ name: 'length', params: [V('v', 'in'), S('s', 'out')], starter: '' }],
  tests() { return decks().map((d) => ({ name: d.name, dims: { n: d.v.length }, inputs: { v: d.v } })); },
  check(test, mem, info) { const t = exact(info.loaded.v); const e = t === 0 ? (mem.s === 0 ? 0 : Infinity) : Math.abs(mem.s - t) / t; return { error: Number.isFinite(e) ? e / 0.005 : 1e9, message: `rel ${e}` }; },
  limits: { stepsPerTest: 1e6 },
};
const library = { root: { source: L.ROOT, job: tableJob(L.rootSpec) }, recip: { source: L.RECIP, job: tableJob(L.recipSpec) }, near: { source: L.NEAR, job: tableJob(L.nearSpec) } };
const FINDMAX = 'm = 0\nfor i = 1 to n\n  m = max(m, abs(v[i]))\n';
const P = {
  naive: 't = 0\nfor i = 1 to n\n  t = t + v[i] * v[i]\nroot(t, s)\n',
  'intended: power-of-ten scale': FINDMAX + 'if m == 0\n  s = 0\n  return\nf = 1.0\ng = 1.0\nwhile m >= 10\n  m = m * 0.1\n  f = f * 0.1\n  g = g * 10\nwhile m < 1\n  m = m * 10\n  f = f * 10\n  g = g * 0.1\nt = 0\nfor i = 1 to n\n  w = v[i] * f\n  t = t + w * w\nroot(t, s)\ns = s * g\n',
  'scale by 1/max via recip (scaled)': FINDMAX + 'if m == 0\n  s = 0\n  return\nb = m\ng = 1.0\nwhile b >= 10\n  b = b * 0.1\n  g = g * 10\nwhile b < 1\n  b = b * 10\n  g = g * 0.1\nrecip(b, q)\nt = 0\nfor i = 1 to n\n  w = v[i] * q\n  w = w * (1.0 / 1)\n  t = t + w * w\nroot(t, s)\ns = s * g\n',
};
P['scale by 1/max via recip (scaled)'] = P['scale by 1/max via recip (scaled)'].replace('  w = w * (1.0 / 1)\n', '').replace('w = v[i] * q', 'w = v[i] * q\n  for j = 1 to 1\n    w = w');
P['scale by 1/max via recip (scaled)'] = FINDMAX + 'if m == 0\n  s = 0\n  return\nb = m\ng = 1.0\nh = 1.0\nwhile b >= 10\n  b = b * 0.1\n  g = g * 10\n  h = h * 0.1\nwhile b < 1\n  b = b * 10\n  g = g * 0.1\n  h = h * 10\nrecip(b, q)\nq = q * h\nt = 0\nfor i = 1 to n\n  w = v[i] * q\n  t = t + w * w\nroot(t, s)\ns = s * m\n';
for (const [k, src] of Object.entries(P)) {
  const r = runJob(job, { length: src }, { library });
  if (r.errors.length) { console.log(k, r.errors); continue; }
  const bad = r.decks.filter((d) => !d.ok);
  const worst = r.decks.reduce((w, d) => (Number.isFinite(d.error) && d.error > w.error ? d : w), { error: 0 });
  console.log(k.padEnd(36), 'failed decks:', bad.length, bad.slice(0, 4).map((d) => `${d.name}: ${d.fault ? d.fault.kind : d.message}`).join(' | '), '| worst passing ERROR', worst.error.toFixed(3), worst.name, worst.message, 'max cycles', Math.max(...r.decks.map((d) => d.cycles)));
}
