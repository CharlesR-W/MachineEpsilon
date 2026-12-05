// E1 SPAN: powers-then-orthogonalise against orthogonalise-as-you-go, at 7 digits.
import * as L from './lib.mjs';
const { makeRng, fmt } = L;

function mgs(cols, passes = 1) {           // 7-digit MGS of given columns; returns Q columns
  const Q = [];
  for (const c of cols) {
    let v = c.slice();
    for (let p = 0; p < passes; p++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); }
    const s = L.norm(v); Q.push(L.vdiv(v, s));
  }
  return Q;
}
function powersThenOrth(A, b, k, passes) {
  const V = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); }
  return mgs(V, passes);
}
function arnoldi7(A, b, k) {               // MGS Arnoldi, one pass
  const Q = [L.vdiv(b, L.norm(b))], h = [];
  for (let j = 1; j < k; j++) {
    let w = A(Q[j - 1]);
    for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
    const s = L.norm(w); h.push(s); Q.push(L.vdiv(w, s));
  }
  return { Q, h };
}
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };

const spectra = {
  'uniform 1..10': (n) => Array.from({ length: n }, (_, i) => 1 + 9 * i / (n - 1)),
  'uniform 0.1..10': (n) => Array.from({ length: n }, (_, i) => 0.1 + 9.9 * i / (n - 1)),
  'geometric 0.01..10': (n) => Array.from({ length: n }, (_, i) => 10 * 0.01 ** (i / (n - 1)) / 10 * 10),
  'clustered top': (n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 10 : 9 * (i + 1) / n)),
};
const n = 40;
for (const [name, gen] of Object.entries(spectra)) {
  for (const seed of [1, 2]) {
    const rng = makeRng('e1' + name + seed);
    const op = L.symOperator(rng, gen(n));
    const A = L.machineApply(op);
    const b = Array.from({ length: n }, () => L.rnd(Number(rng.uniform(-1, 1).toPrecision(3))));
    const K = 12;
    const ref = L.arnoldi64(op.apply64, b, K);
    const U = ref.Q.slice(0, K);
    const sub = ref.H.map((r, i) => (i > 0 ? r[i - 1] : 0)).slice(1);   // h_{j+1,j}
    const nv = powersThenOrth(A, b, K, 1), nv2 = powersThenOrth(A, b, K, 2), ar = arnoldi7(A, b, K);
    const sNaive = L.subspaceSinByCol(nv, U), sNaive2 = L.subspaceSinByCol(nv2, U), sAr = L.subspaceSinByCol(ar.Q, U);
    console.log(`\n${name} seed ${seed}: ref h(j+1,j)/max|lam| = ${sub.map((x) => fmt(x / 10, 2)).join(' ')}`);
    console.log('  sin, powers+MGS   :', sNaive.map((x) => fmt(x, 2)).join(' '), ' orth', fmt(orthErr(nv), 2));
    console.log('  sin, powers+MGS x2:', sNaive2.map((x) => fmt(x, 2)).join(' '), ' orth', fmt(orthErr(nv2), 2));
    console.log('  sin, as-you-go    :', sAr.map((x) => fmt(x, 2)).join(' '), ' orth', fmt(orthErr(ar.Q), 2));
  }
}
