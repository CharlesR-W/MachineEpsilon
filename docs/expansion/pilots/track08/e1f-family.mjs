// E1f: SPAN's stated family, two-sided: eigenvalues in [0, lmax], at least a quarter below lmax/4 AND at
// least a quarter above lmax/2. Extreme members, k in {8, 10}, n in {20, 40, 60}, 40 seeds each:
// worst orthogonality (one pass MGS and CGS), worst span sine, smallest new-part ratio, naive sine.
import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };
function arn(A, b, k, kind) { const Q = [L.vdiv(b, L.norm(b))]; for (let j = 1; j < k; j++) { let w = A(Q[j - 1]); if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); } else { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); } Q.push(L.vdiv(w, L.norm(w))); } return Q; }
function naive(A, b, k) { const V = [L.vdiv(b, L.norm(b))]; for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); } const Q = []; for (const c of V) { let v = c.slice(); for (let p = 0; p < 2; p++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); } Q.push(L.vdiv(v, L.norm(v))); } return Q; }
const q4 = (n) => Math.ceil(n / 4);
const specs = {   // each returns n eigenvalues with max exactly 1
  'e1c-like': (r, n) => Array.from({ length: n }, (_, i) => (i < q4(n) ? r.uniform(0, 0.25) : r.uniform(0, 1))),
  'quarter high, rest low': (r, n) => Array.from({ length: n }, (_, i) => (i < q4(n) ? r.uniform(0.5, 1) : r.uniform(0, 0.25))),
  'quarter low, rest high': (r, n) => Array.from({ length: n }, (_, i) => (i < q4(n) ? r.uniform(0, 0.25) : r.uniform(0.5, 1))),
  'low, middle, high': (r, n) => Array.from({ length: n }, (_, i) => (i < q4(n) ? r.uniform(0, 0.25) : i < 2 * q4(n) ? r.uniform(0.5, 1) : r.uniform(0.25, 0.5))),
  'two clusters 0.1, 0.9': (r, n) => Array.from({ length: n }, (_, i) => (i % 2 ? r.uniform(0.85, 0.95) : r.uniform(0.05, 0.15))),
};
for (const K of [8, 10]) for (const [name, gen] of Object.entries(specs)) {
  let om = 0, oc = 0, sm = 0, minR = Infinity, sn = Infinity;
  for (const n of [20, 40, 60]) for (let seed = 1; seed <= 40; seed++) {
    const rng = makeRng(`e1f ${name} ${n} ${seed}`), lam = gen(rng, n); lam[n - 1] = 1;
    const scale = 10 ** rng.uniform(-2, 2), op = L.symOperator(rng, lam.map((x) => x * scale)), A = L.machineApply(op);
    const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
    const ref = L.arnoldi64(op.apply64, b, K), U = ref.Q.slice(0, K);
    minR = Math.min(minR, ...ref.H.slice(1, K).map((row, i) => row[i] / L.n64(op.apply64(ref.Q[i]))));
    const m = arn(A, b, K, 'mgs'), c = arn(A, b, K, 'cgs');
    om = Math.max(om, orthErr(m)); oc = Math.max(oc, orthErr(c)); sm = Math.max(sm, L.subspaceSin(m, U), L.subspaceSin(c, U));
    sn = Math.min(sn, L.subspaceSin(naive(A, b, K), U));
  }
  console.log(`k=${K} ${name.padEnd(24)} 120 decks: orth MGS ${fmt(om, 2)} CGS ${fmt(oc, 2)}  sine ${fmt(sm, 2)}  smallest ratio ${fmt(minR, 2)}  naive smallest sine ${fmt(sn, 2)}`);
}
