// E10a (round 2): SPAN with a backward contract. The Bureau checks, in float64 on the player's Q and m:
//   orth  = ||Q_m^T Q_m - I||_F
//   start = sine of the angle between q_0 and b
//   res_j = |A q_j - (its projection on span(q_0..q_{j+1}))| / |A q_j|, j = 0..m-2  (the recurrence)
//   new_j = |A q_j - (its projection on span(q_0..q_j))| / |A q_j|; need new_j >= 1e-3 for j <= m-2 and,
//           when m < k, new_{m-1} <= 1e-3 (the stop is defined on the player's own columns).
// Decks: a deliberately varied generator (layouts below), b sized so its largest entry is in [0.01, 100],
// rounded to 3 figures; kept only if every exact step (float64, two passes, on the loaded b) has new part
// >= 0.05 of |A q|. Programs: naive (powers then MGS twice), one pass as you go (MGS, CGS), two passes.
import * as L from './lib.mjs';
import { haarOperator } from './lib2.mjs';
const { makeRng, fmt } = L;
const sub = (v, Q) => { let r = v.slice(); for (let p = 0; p < 2; p++) for (const q of Q) { const d = L.d64(q, r); r = r.map((x, i) => x - d * q[i]); } return r; };
export function check(apply64, b, Q, m, k) {
  if (!Number.isInteger(m) || m < 1 || m > k) return { orth: Infinity, start: Infinity, res: Infinity, newMin: 0, stopOk: false };
  const Qm = Q.slice(0, m); let orth = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const t = L.d64(Qm[i], Qm[j]) - (i === j ? 1 : 0); orth += t * t; }
  orth = Math.sqrt(orth);
  const c = Math.abs(L.d64(Qm[0], b)) / (L.n64(Qm[0]) * L.n64(b)), start = Math.sqrt(Math.max(0, 1 - c * c));
  const O = L.orthCols(Qm); let res = 0, newMin = Infinity, stopOk = true;
  for (let j = 0; j < m; j++) {
    const Aq = apply64(Qm[j]), a = L.n64(Aq), nw = a === 0 ? 0 : L.n64(sub(Aq, O.slice(0, j + 1))) / a;   // round 3: A q = 0 counts as nothing new
    if (j <= m - 2) { res = Math.max(res, a === 0 ? 0 : L.n64(sub(Aq, O.slice(0, j + 2))) / a); newMin = Math.min(newMin, nw); if (nw < 1e-3) stopOk = false; }
    else if (m < k && nw > 1e-3) stopOk = false;
  }
  return { orth, start, res, newMin, stopOk };
}
export function asYouGo(A, b, k, passes, kind = 'mgs') {
  const Q = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) {
    let w = A(Q[j - 1]); const a = L.norm(w);
    for (let p = 0; p < passes; p++) {
      if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
      else { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); }
    }
    const s = L.norm(w); if (s <= L.mul(0.001, a)) return { Q, m: j };
    Q.push(L.vdiv(w, s));
  }
  return { Q, m: k };
}
export function naive(A, b, k) {
  const V = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); }
  const Q = [V[0]]; for (let j = 1; j < k; j++) { let v = V[j]; for (let t = 0; t < 2; t++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); } Q.push(L.vdiv(v, L.norm(v))); }
  return { Q, m: k };
}
function layoutLam(rng, n, layout) {
  const u = () => rng.next();
  switch (layout) {
    case 'uniform': return Array.from({ length: n }, u);
    case 'clusters': { const c = [0.1, 0.35, 0.6, 0.9].map((x) => x + rng.uniform(-0.05, 0.05)); return Array.from({ length: n }, (_, i) => c[i % 4] + rng.uniform(-0.01, 0.01)); }
    case 'outlier': return Array.from({ length: n }, (_, i) => (i === 0 ? 1 : i < 3 ? rng.uniform(0.5, 0.8) : 0.3 * u()));
    case 'narrow': return Array.from({ length: n }, (_, i) => (i < n / 3 ? rng.uniform(0.75, 1) : 0.5 * u()));
    case 'geometric': return Array.from({ length: n }, (_, i) => 10 ** (-3 * i / n));
    case 'lowbulk': return Array.from({ length: n }, (_, i) => (i === 0 ? 1 : 0.13 + 0.36 * u()));
  }
}
function bWeights(rng, n, lam, mode) {
  // coefficients in the eigenbasis: 'dense' Gaussian; 'tilted' favours one end; 'block' puts 90% in the top third
  return lam.map((l) => { const g = rng.normal(); if (mode === 'tilted') return g * (rng.next() < 0.5 ? l : 1 - l + 0.01); if (mode === 'block') return g * (l >= 0.75 ? 3 : 0.3); return g; });
}
if (process.argv[1].endsWith('e10a-span-backward.mjs')) {
const layouts = ['uniform', 'clusters', 'outlier', 'narrow', 'geometric', 'lowbulk'], modes = ['dense', 'tilted', 'block'];
const out = {}, worst = {};
const progs = { naive: (A, b, k) => naive(A, b, k), one: (A, b, k) => asYouGo(A, b, k, 1), oneCGS: (A, b, k) => asYouGo(A, b, k, 1, 'cgs'), two: (A, b, k) => asYouGo(A, b, k, 2), twoCGS: (A, b, k) => asYouGo(A, b, k, 2, 'cgs') };
let kept = 0, tried = 0;
for (const layout of layouts) for (const mode of modes) for (const n of [12, 20, 40, 60]) for (const k of [4, 6, 8, 10]) for (let seed = 1; seed <= 3; seed++) {
  if (k >= n) continue; tried++;
  const rng = makeRng(`e10a ${layout} ${mode} ${n} ${k} ${seed}`), lam = layoutLam(rng, n, layout), op = haarOperator(rng, lam);
  { const lmax = Math.max(...op.lam), pos = op.lam.filter((x) => x > 0); if (lmax < 0.01 || lmax > 100 || Math.min(...pos) < 1e-6 * lmax) continue; }   // round 3: stated bounds on A
  const c = bWeights(rng, n, lam, mode); let b = new Array(n).fill(0); c.forEach((ci, i) => { const v = op.vec(i); for (let t = 0; t < n; t++) b[t] += ci * v[t]; });
  const big = Math.max(...b.map(Math.abs)), size = 10 ** rng.uniform(-2, 2); b = b.map((x) => Number((x * size / big).toPrecision(3)));
  const ref = L.arnoldi64(op.apply64, b, k), ratios = ref.H.slice(1, k).map((row, i) => row[i] / L.n64(op.apply64(ref.Q[i])));
  if (Math.min(...ratios) < 0.05) continue; kept++;
  const A = L.machineApply(op), U = ref.Q.slice(0, k);
  for (const [p, f] of Object.entries(progs)) {
    const r = f(A, b, k), ch = check(op.apply64, b, r.Q, r.m, k), fwd = L.subspaceSin(r.Q.slice(0, r.m), U.slice(0, r.m));
    const key = `${p}`; const o = (out[key] ??= { orth: 0, start: 0, res: 0, newMin: Infinity, stopBad: 0, mBad: 0, fwd: 0, fail1e4: 0 });
    o.orth = Math.max(o.orth, ch.orth); o.start = Math.max(o.start, ch.start); o.res = Math.max(o.res, ch.res); o.newMin = Math.min(o.newMin, ch.newMin); o.stopBad += ch.stopOk ? 0 : 1; o.mBad += r.m === k ? 0 : 1; o.fwd = Math.max(o.fwd, fwd);
    const E = Math.max(ch.orth / 1e-4, ch.start / 1e-5, ch.res / 1e-4); if (E > 1 || !ch.stopOk) o.fail1e4++;
    const wk = `${p} ${layout}`; worst[wk] = Math.max(worst[wk] ?? 0, ch.orth); worst[wk + ' res'] = Math.max(worst[wk + ' res'] ?? 0, ch.res);
  }
}
console.log(`decks kept ${kept} of ${tried} (exact new part >= 0.05 at every step)`);
for (const [p, o] of Object.entries(out)) console.log(`${p.padEnd(7)} max orth ${fmt(o.orth, 2)}  max start ${fmt(o.start, 2)}  max res ${fmt(o.res, 2)}  min new ${fmt(o.newMin, 2)}  stop inconsistent ${o.stopBad}  stopped early ${o.mBad}  max forward sine ${fmt(o.fwd, 2)}  fail (orth 1e-4, start 1e-5, res 1e-4) ${o.fail1e4}/${kept}`);
console.log('\nper layout, max orth / max res:');
for (const p of Object.keys(progs)) console.log(`  ${p.padEnd(7)} ` + layouts.map((l) => `${l} ${fmt(worst[`${p} ${l}`] ?? 0, 2)}/${fmt(worst[`${p} ${l} res`] ?? 0, 2)}`).join('  '));
}
