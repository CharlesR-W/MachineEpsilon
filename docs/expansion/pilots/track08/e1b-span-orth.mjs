// E1b: orthogonality of one-pass MGS / CGS Arnoldi on spectra with outliers; breakdown noise.
import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };
function arn(A, b, k, kind) {
  const Q = [L.vdiv(b, L.norm(b))], hs = [];
  for (let j = 1; j < k; j++) {
    let w = A(Q[j - 1]);
    if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
    else if (kind === 'cgs') { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); }
    else if (kind === 'mgs2') for (let p = 0; p < 2; p++) for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
    const s = L.norm(w); hs.push(s / L.norm(A(Q[j - 1]))); Q.push(L.vdiv(w, s));
  }
  return { Q, hs };
}
const n = 40, K = 12;
const specs = {
  'outlier 100, rest 1..10': (n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 100 : 1 + 9 * i / (n - 2))),
  'two outliers 50, 80': (n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 80 : i === n - 2 ? 50 : 1 + 9 * i / (n - 3))),
  'uniform 1..10': (n) => Array.from({ length: n }, (_, i) => 1 + 9 * i / (n - 1)),
  'geometric 1e-3..1': (n) => Array.from({ length: n }, (_, i) => 1e-3 ** (1 - i / (n - 1))),
};
for (const [name, gen] of Object.entries(specs)) for (const seed of [1, 2, 3]) {
  const rng = makeRng('e1b' + name + seed), op = L.symOperator(rng, gen(n)), A = L.machineApply(op);
  const b = Array.from({ length: n }, () => L.rnd(Number(rng.uniform(-1, 1).toPrecision(3))));
  const U = L.arnoldi64(op.apply64, b, K).Q.slice(0, K);
  const out = ['mgs', 'cgs', 'mgs2'].map((kind) => { const r = arn(A, b, K, kind); return `${kind}: orth ${fmt(orthErr(r.Q), 2)} sin ${fmt(L.subspaceSin(r.Q, U), 2)}`; });
  console.log(`${name.padEnd(26)} s${seed}  ${out.join(' | ')}`);
}
// breakdown: b = combination of 3 eigenvectors, rounded; and A = 2I
console.log('\nbreakdown decks: remainder / |A q| at each step (MGS one pass)');
for (const seed of [1, 2, 3]) {
  const rng = makeRng('brk' + seed), lam = Array.from({ length: n }, (_, i) => 1 + 9 * i / (n - 1)), op = L.symOperator(rng, lam), A = L.machineApply(op);
  const b = L.vadd(L.vadd(op.vec(5).map(L.rnd), op.vec(20).map(L.rnd)), op.vec(39).map(L.rnd)).map((x) => L.rnd(Number(x.toPrecision(7))));
  const ref = L.arnoldi64(op.apply64, b, 6);
  const r = arn(A, b, 6, 'mgs');
  console.log(` 3 modes s${seed}: machine ${r.hs.map((x) => fmt(x, 2)).join(' ')} | float64 on loaded b: ${ref.H.slice(1).map((row, i) => fmt(row[i] / L.n64(op.apply64(ref.Q[i])), 2)).join(' ')}`);
}
{
  const A = (x) => x.map((t) => L.mul(2, t)), b = Array.from({ length: n }, (_, i) => L.rnd(Math.sin(i + 1).toPrecision(3) * 1));
  const r = arn(A, b, 3, 'mgs'); console.log(' A = 2I, b dense:', r.hs.map((x) => fmt(x, 2)).join(' '));
}
