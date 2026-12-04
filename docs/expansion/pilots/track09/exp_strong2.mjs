// E6b: WEAK LINKS family calibration. Random arrows from the stated family; threshold 0.1 must pass all;
// family condition: rho = |s| / (|h| + sum |c_j a_j / d_j|) >= 1e-2 (s the exact final pivot without exchanges) and cond1 <= 1e7.
import * as L from './lib.mjs';
import { rowScaledError } from '/home/crw/Programming/MachineEpsilon/src/jobs/ch02-structure.js';
const r6 = (x) => L.round(x, 6);
const rng = L.makeRng('strong2');
const sg = () => (rng.next() < 0.5 ? -1 : 1);
function arrow(d, c, a, h) { const n = d.length + 1, A = L.zeros(n); d.forEach((v, j) => { A[j][j] = v; A[j][n - 1] = c[j]; A[n - 1][j] = a[j]; }); A[n - 1][n - 1] = h; return A; }
function draw() {
  const n = rng.int(2, 50), m = n - 1, kind = rng.int(0, 4), scale = [1, 1, 1, 1e-4, 1e5][kind];
  const a = [], c = [], d = [];
  for (let j = 0; j < m; j++) { a.push(r6(sg() * rng.uniform(0.5, 5))); c.push(r6(sg() * rng.uniform(0.5, 5)));
    const ratio = rng.next() < 0.08 ? 10 ** rng.uniform(-6, -3) : 10 ** rng.uniform(Math.log10(0.2), Math.log10(3));
    d.push(r6(sg() * Math.abs(a[j]) * ratio)); }
  const h = r6(sg() * 1.5 * a.reduce((s, v) => s + Math.abs(v), 0));
  return arrow(d, c, a, h).map((r) => r.map((v) => r6(v * scale)));
}
function rho(A) { const n = A.length; let s = A[n - 1][n - 1], t = Math.abs(s); for (let j = 0; j < n - 1; j++) { const q = A[j][n - 1] * A[n - 1][j] / A[j][j]; s -= q; t += Math.abs(q); } return Math.abs(s) / t; }
const ARROWSOLVE2 = (rule) => `for j = 1 to n-1
  k[j] = 0
k[n] = 1
for j = 1 to n-1
  if ${rule}
    swap A[j, :], A[n, :]
    swap b[j], b[n]
    swap k[j], k[n]
  if A[n,j] != 0
    m = A[n,j] / A[j,j]
    if k[j] == 1
      A[n, j+1:n] = A[n, j+1:n] - m * A[j, j+1:n]
      k[n] = 1
    else
      A[n,n] = A[n,n] - m * A[j,n]
    b[n] = b[n] - m * b[j]
x[n] = b[n] / A[n,n]
for j = n-1 downto 1
  if k[j] == 1
    x[j] = (b[j] - dot(A[j, j+1:n], x[j+1:n])) / A[j,j]
  else
    x[j] = (b[j] - A[j,n] * x[n]) / A[j,j]
`;
const decks = []; let rejected = 0, tries = 0;
while (decks.length < 600 && tries < 5000) { tries++; const A = draw(), n = A.length;
  const weak = A.slice(0, n - 1).filter((r, j) => Math.abs(r[j] / A[n - 1][j]) < 0.2).length;
  if (rho(A) < 1e-2 || L.ref.cond1(A) > 1e7 || weak > 3) { rejected++; continue; }
  decks.push({ name: `d${decks.length} n=${n}`, dims: { n }, inputs: { A, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))) }, cycleCap: 40 * n }); }
const params = [L.decl('A', 'matrix', ['n', 'n'], 'inout'), L.decl('b', 'vector', ['n'], 'inout'), L.decl('x', 'vector', ['n'], 'out'), L.decl('k', 'vector', ['n'], 'scratch', 'int')];
const check = (test, mem, info) => ({ quantity: rowScaledError(info.loaded.A, mem.x, info.loaded.b), tolerance: Number(process.env.TOLW || 1e-4) });
// adversarial: up to three weak stations, decreasing ratios, at the front / spread / at the back; n = 50 and 20
function adv(n, ds, pos) { const a = Array(n - 1).fill(1), c = Array(n - 1).fill(-1), d = Array(n - 1).fill(1); pos.forEach((p, k) => { d[p] = ds[k]; }); return arrow(d, c, a, 1.5 * (n - 1)); }
const advs = [];
for (const n of [50, 20, 6]) for (const [tag, pos] of [['front', [0, 1, 2]], ['spread', [0, Math.floor(n / 2), n - 3]], ['back', [n - 4, n - 3, n - 2]]])
  for (const ds of [[0.09, 0.008, 0.0007], [0.19, 0.019, 0.0019], [0.15, 0.1, 0.05]]) { const A = adv(n, ds, pos); if (rho(A) >= 1e-2 && L.ref.cond1(A) <= 1e7) advs.push({ name: `adv ${tag} n=${n} ${ds}`, dims: { n }, inputs: { A, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))) }, cycleCap: 40 * n }); }
const review5 = adv(50, [0.09, 0.008, 0.0007, 0.00006, 0.000005], [0, 1, 2, 3, 4].map((x) => x)); // five weak: outside the family
{ const n = 50, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(-0.054998); b[n - 1] = 2.44755;
  for (let j = 0; j < n - 1; j++) { A[j][j] = 1; A[n - 1][j] = 5; A[j][n - 1] = -4.9988; } A[n - 1][n - 1] = 367.5;
  advs.push({ name: 'review coherent deck n=50', dims: { n }, inputs: { A, b }, cycleCap: 40 * n }); }
for (const [name, rule] of [['threshold 0.1', 'abs(A[j,j]) < 0.1 * abs(A[n,j])'], ['threshold 0.01', 'abs(A[j,j]) < 0.01 * abs(A[n,j])']]) {
  const ra = L.run({ dims: ['n'], routines: [{ name: 'arrowsolve', params }], decks: advs, check, sources: { arrowsolve: ARROWSOLVE2(rule) } });
  ra.decks.filter((d) => d.name.startsWith('review coherent')).forEach((d) => console.log('   review coherent deck', name, 'ERROR', d.error.toExponential(2), 'ok', d.ok, 'cycles', d.cycles));
  console.log('adversarial', name, 'decks', advs.length, 'failures', ra.decks.filter((d) => !d.ok).length, 'worst ERROR', Math.max(...ra.decks.filter((d) => d.ok).map((d) => d.error)).toExponential(2), 'worst cycles/cap', Math.max(...ra.decks.map((d, i) => d.cycles / advs[i].cycleCap)).toFixed(2));
  const r5 = L.run({ dims: ['n'], routines: [{ name: 'arrowsolve', params }], decks: [{ name: 'five weak', dims: { n: 50 }, inputs: { A: review5, b: Array(50).fill(1) }, cycleCap: 1e6 }], check, sources: { arrowsolve: ARROWSOLVE2(rule) } });
  console.log('   review five-weak deck (outside family):', name, 'cycles', r5.decks[0].cycles, 'of 1500');
}
console.log('family draws kept', decks.length, 'rejected', rejected);
for (const [name, rule] of [['threshold 0.1', 'abs(A[j,j]) < 0.1 * abs(A[n,j])'], ['threshold 0.01', 'abs(A[j,j]) < 0.01 * abs(A[n,j])'], ['no exchanges', 'n < 0'], ['partial', 'abs(A[j,j]) < abs(A[n,j])']]) {
  const r = L.run({ dims: ['n'], routines: [{ name: 'arrowsolve', params }], decks, check, sources: { arrowsolve: ARROWSOLVE2(rule) } });
  const bad = r.decks.filter((d) => !d.ok); const worstE = Math.max(...r.decks.filter((d) => d.ok).map((d) => d.error)); const worstC = Math.max(...r.decks.map((d, i) => d.cycles / decks[i].cycleCap));
  console.log(name, 'failures', bad.length, 'worst ERROR', worstE.toExponential(2), 'worst cycles/cap', worstC.toFixed(2), 'at', r.decks.reduce((b, d, i) => (d.cycles / decks[i].cycleCap > b[0] ? [d.cycles / decks[i].cycleCap, d.name] : b), [0, ''])[1], bad.slice(0, 3).map((d) => d.name + ' ' + (d.fault?.message || d.error)).join(' | '));
}
// the review's 2x2: rho
console.log('review 2x2 rho', rho([[1.00001, 1.50002], [1, 1.5]]).toExponential(2), 'cond1', L.ref.cond1([[1.00001, 1.50002], [1, 1.5]]).toExponential(2));
