// E1d: SPAN on outlier spectra that the stated family admits (a quarter of the eigenvalues below lmax/4):
// one or two eigenvalues far above a bulk. One pass MGS and CGS, k = 10, n in {20, 40, 60}; 30 seeds each.
// Reports the worst Frobenius orthogonality error and the worst span sine; and the naive's sine.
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
function naive(A, b, k) { const V = [L.vdiv(b, L.norm(b))]; for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); } const Q = []; for (const c of V) { let v = c.slice(); for (let p = 0; p < 2; p++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); } Q.push(L.vdiv(v, L.norm(v))); } return Q; }
const specs = {
  'one at 10x bulk': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 10 : rng.uniform(0, 1))),
  'one at 100x bulk': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 100 : rng.uniform(0, 1))),
  'one at 1000x bulk': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 1000 : rng.uniform(0, 1))),
  'two at 50, 80 (bulk 0..10)': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 80 : i === n - 2 ? 50 : rng.uniform(0, 10))),
  'bulk 1..10, one at 100': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 100 : rng.uniform(1, 10))),
};
const K = 10;
for (const [name, gen] of Object.entries(specs)) {
  let om = 0, oc = 0, sm = 0, sn = Infinity, cnt = 0;
  for (const n of [20, 40, 60]) for (let seed = 1; seed <= 30; seed++) {
    const rng = makeRng(`e1d ${name} ${n} ${seed}`), op = L.symOperator(rng, gen(rng, n)), A = L.machineApply(op);
    const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
    const U = L.arnoldi64(op.apply64, b, K).Q.slice(0, K);
    const m = arn(A, b, K, 'mgs'), c = arn(A, b, K, 'cgs');
    om = Math.max(om, orthErr(m)); oc = Math.max(oc, orthErr(c)); sm = Math.max(sm, L.subspaceSin(m, U), L.subspaceSin(c, U)); sn = Math.min(sn, L.subspaceSin(naive(A, b, K), U)); cnt++;
  }
  console.log(`${name.padEnd(28)} ${cnt} decks: worst orth MGS ${fmt(om, 2)} CGS ${fmt(oc, 2)}  worst sine ${fmt(sm, 2)}  naive smallest sine ${fmt(sn, 2)}`);
}
