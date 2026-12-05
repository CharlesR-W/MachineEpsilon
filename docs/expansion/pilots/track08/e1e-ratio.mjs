// E1e: does the card's step promise (in exact arithmetic, each new part is >= 5% of |A q_j|) by itself
// exclude the spectra where one pass loses orthogonality? For each spectrum kind (e1d's outliers, e1c's
// family, a narrow band [0.45, 1]), k = 10, n in {20, 40, 60}, 30 seeds: the smallest ratio in the
// float64 reference, and the worst orthogonality / sine among decks that keep the promise (ratio >= 0.05).
import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };
function arn(A, b, k, kind) { const Q = [L.vdiv(b, L.norm(b))]; for (let j = 1; j < k; j++) { let w = A(Q[j - 1]); if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); } else { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); } Q.push(L.vdiv(w, L.norm(w))); } return Q; }
const specs = {
  'one at 10x bulk': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 10 : rng.uniform(0, 1))),
  'one at 100x bulk': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 100 : rng.uniform(0, 1))),
  'two at 50, 80 (bulk 0..10)': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 80 : i === n - 2 ? 50 : rng.uniform(0, 10))),
  'e1c family': (rng, n) => { const lam = Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 4) ? rng.uniform(0, 0.25) : rng.uniform(0, 1))); lam[n - 1] = 1; return lam; },
  'narrow band 0.45..1': (rng, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : rng.uniform(0.45, 1))),
};
const K = 10;
for (const [name, gen] of Object.entries(specs)) {
  let minR = Infinity, kept = 0, om = 0, sm = 0, omAll = 0;
  for (const n of [20, 40, 60]) for (let seed = 1; seed <= 30; seed++) {
    const rng = makeRng(`e1e ${name} ${n} ${seed}`), op = L.symOperator(rng, gen(rng, n)), A = L.machineApply(op);
    const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
    const ref = L.arnoldi64(op.apply64, b, K), U = ref.Q.slice(0, K);
    const rho = Math.min(...ref.H.slice(1, K).map((row, i) => row[i] / L.n64(op.apply64(ref.Q[i]))));
    minR = Math.min(minR, rho);
    const o = Math.max(orthErr(arn(A, b, K, 'mgs')), orthErr(arn(A, b, K, 'cgs'))); omAll = Math.max(omAll, o);
    if (rho >= 0.05) { kept++; om = Math.max(om, o); sm = Math.max(sm, L.subspaceSin(arn(A, b, K, 'mgs'), U)); }
  }
  console.log(`${name.padEnd(28)} smallest ratio ${fmt(minR, 2)}  worst orth (all) ${fmt(omAll, 2)}  kept ${kept}/90: worst orth ${kept ? fmt(om, 2) : '-'} worst sine ${kept ? fmt(sm, 2) : '-'}`);
}
