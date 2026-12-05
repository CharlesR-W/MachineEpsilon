// E1c: SPAN over 200 random decks of the stated family: symmetric, eigenvalues in [0, lmax], at least a
// quarter of them below lmax/4, n in [20, 60], k in [6, 10], b entries 3 figures. Reports intended
// (one pass, MGS and CGS) orthogonality and span sine, and the naive (powers, then MGS twice).
import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };
function arn(A, b, k, kind) {
  const Q = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) {
    let w = A(Q[j - 1]);
    if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
    else { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); }
    Q.push(L.vdiv(w, L.norm(w)));
  }
  return Q;
}
function naive(A, b, k) {
  const V = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); }
  const Q = []; for (const c of V) { let v = c.slice(); for (let p = 0; p < 2; p++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); } Q.push(L.vdiv(v, L.norm(v))); }
  return Q;
}
const rows = [];
for (let seed = 1; seed <= 200; seed++) {
  const rng = makeRng('e1c' + seed);
  const n = rng.int(20, 60), k = rng.int(6, 10), lmax = 10 ** rng.uniform(-2, 2);
  const lam = Array.from({ length: n }, (_, i) => lmax * (i < Math.ceil(n / 4) ? rng.uniform(0, 0.25) : rng.uniform(0, 1)));
  lam[n - 1] = lmax;
  const op = L.symOperator(rng, lam), A = L.machineApply(op);
  const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
  const ref = L.arnoldi64(op.apply64, b, k), U = ref.Q.slice(0, k);
  const rho = ref.H.slice(1).map((row, i) => row[i] / L.n64(op.apply64(ref.Q[i]))).slice(0, k - 1);
  const m1 = arn(A, b, k, 'mgs'), c1 = arn(A, b, k, 'cgs'), nv = naive(A, b, k);
  rows.push({ k, minRho: Math.min(...rho), om: orthErr(m1), oc: orthErr(c1), sm: L.subspaceSin(m1, U), sc: L.subspaceSin(c1, U), sn: L.subspaceSin(nv, U) });
}
const q = (key, sel = () => true) => { const s = rows.filter(sel).map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[Math.floor(s.length / 2)], 2)}/${fmt(s.at(-1), 2)} (${s.length})`; };
console.log('200 decks, min/median/max:');
console.log(`  smallest new-direction ratio in the reference: ${q('minRho')}`);
console.log(`  one pass MGS: orth ${q('om')}  sine ${q('sm')}`);
console.log(`  one pass CGS: orth ${q('oc')}  sine ${q('sc')}`);
for (const k of [6, 7, 8, 9, 10]) console.log(`  naive (powers, MGS twice) sine at k = ${k}: ${q('sn', (r) => r.k === k)}`);
