// E9a (revision): SPAN on the revised family. Hidden operator well mixed (lib2.haarOperator), random
// scale. Spread decks: [0, lmax] split into four quarters; b has at least a tenth of its weight |u_i.b|^2
// in each quarter; extremes of that rule (one quarter 0.7), eigenvalues uniform or clustered within a
// quarter. Only decks keeping the step promise (new part >= 5% of |A q| in float64 on the loaded b) count.
// Programs exactly as printed in the design: intended (one pass MGS, stop at 0.001), its CGS variant,
// naive (powers, then MGS twice). Also: breakdown decks; the naive's remainder after earlier columns.
import * as L from './lib.mjs';
import { haarOperator, minRatio } from './lib2.mjs';
const { makeRng, fmt } = L;
const orthErr = (Q) => { let s = 0; for (let i = 0; i < Q.length; i++) for (let j = 0; j < Q.length; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); s += t * t; } return Math.sqrt(s); };
function intended(A, b, k, kind = 'mgs') {
  const Q = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) {
    let w = A(Q[j - 1]); const a = L.norm(w);
    if (kind === 'mgs') for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); }
    else { const ds = Q.map((q) => L.dot(q, w)); Q.forEach((q, i) => { w = L.axpyNeg(w, ds[i], q); }); }
    const s = L.norm(w); if (s <= L.mul(0.001, a)) return { Q, m: j };
    Q.push(L.vdiv(w, s));
  }
  return { Q, m: k };
}
function naive(A, b, k) {
  const V = [L.vdiv(b, L.norm(b))];
  for (let j = 1; j < k; j++) { const w = A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); }
  const Q = [V[0]]; for (let j = 1; j < k; j++) { let v = V[j]; for (let t = 0; t < 2; t++) for (const q of Q) { const d = L.dot(q, v); v = L.axpyNeg(v, d, q); } Q.push(L.vdiv(v, L.norm(v))); }
  return { Q, V };
}
function spreadDeck(rng, n, weights, layout) {
  const per = [Math.floor(n / 4), Math.floor(n / 4), Math.floor(n / 4)]; per.push(n - per[0] - per[1] - per[2]);
  const lam = [], wq = [];
  per.forEach((c, q) => { const centre = rng.uniform(q / 4 + 0.015, (q + 1) / 4 - 0.015); for (let i = 0; i < c; i++) { lam.push(layout === 'cluster' ? centre + rng.uniform(-0.015, 0.015) : rng.uniform(q / 4, (q + 1) / 4)); wq.push(q); } });
  lam[lam.length - 1] = 1;                                   // top of the last quarter is lmax
  const raw = lam.map(() => rng.uniform(0.2, 1)), tot = [0, 0, 0, 0]; raw.forEach((x, i) => (tot[wq[i]] += x));
  const c = raw.map((x, i) => (rng.next() < 0.5 ? -1 : 1) * Math.sqrt(weights[wq[i]] * x / tot[wq[i]]));
  const op = haarOperator(rng, lam);
  let b = new Array(n).fill(0); c.forEach((ci, i) => { const u = op.vec(i); for (let t = 0; t < n; t++) b[t] += ci * u[t]; });
  b = b.map((x) => Number(x.toPrecision(3)));
  return { op, b };
}
const patterns = { '0.7 low': [0.7, 0.1, 0.1, 0.1], '0.7 second': [0.1, 0.7, 0.1, 0.1], '0.7 third': [0.1, 0.1, 0.7, 0.1], '0.7 top': [0.1, 0.1, 0.1, 0.7], 'even': [0.25, 0.25, 0.25, 0.25], 'ends 0.4': [0.4, 0.1, 0.1, 0.4] };
const agg = {};
for (const K of [8, 10]) for (const [pname, w] of Object.entries(patterns)) for (const layout of ['uniform', 'cluster']) {
  const key = `k=${K} ${pname.padEnd(10)} ${layout.padEnd(7)}`; let kept = 0, drop = 0, om = 0, oc = 0, sm = 0, sn = Infinity, minR = Infinity, mbad = 0;
  for (const n of [20, 40, 60]) for (let seed = 1; seed <= 8; seed++) {
    const rng = makeRng(`e9a ${K} ${pname} ${layout} ${n} ${seed}`), { op, b } = spreadDeck(rng, n, w, layout);
    const r = minRatio(op, b, K - 1); if (r < 0.05) { drop++; continue; }
    kept++; minR = Math.min(minR, r);
    const A = L.machineApply(op), U = L.arnoldi64(op.apply64, b, K).Q.slice(0, K);
    const m1 = intended(A, b, K, 'mgs'), c1 = intended(A, b, K, 'cgs'); if (m1.m !== K || c1.m !== K) mbad++;
    om = Math.max(om, orthErr(m1.Q)); oc = Math.max(oc, orthErr(c1.Q)); sm = Math.max(sm, L.subspaceSin(m1.Q, U.slice(0, m1.Q.length)), L.subspaceSin(c1.Q, U.slice(0, c1.Q.length)));
    sn = Math.min(sn, L.subspaceSin(naive(A, b, K).Q, U));
  }
  console.log(`${key} kept ${kept}/${kept + drop} (min ratio ${fmt(minR, 2)})  orth MGS ${fmt(om, 2)} CGS ${fmt(oc, 2)}  sine ${fmt(sm, 2)}  wrong m ${mbad}  naive smallest sine ${fmt(sn, 2)}`);
}
// breakdown decks
console.log('\nbreakdown decks (printed intended):');
for (let seed = 1; seed <= 4; seed++) {
  const rng = makeRng(`e9a three notes ${seed}`), n = 40, lam = Array.from({ length: n }, (_, i) => [0.2, 0.55, 1][i % 3]);
  const op = haarOperator(rng, lam), A = L.machineApply(op), b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
  const ref = L.arnoldi64(op.apply64, b, 3), r3 = ref.H[3][2] / L.n64(op.apply64(ref.Q[2]));
  const Q = [L.vdiv(b, L.norm(b))], ratios = []; for (let j = 1; j < 6; j++) { let w = A(Q[j - 1]); const a = L.norm(w); for (const q of Q) { const d = L.dot(q, w); w = L.axpyNeg(w, d, q); } ratios.push(L.norm(w) / a); Q.push(L.vdiv(w, L.norm(w))); }
  console.log(`  three notes s${seed}: float64 ratio at step 3 ${fmt(r3, 2)}; machine ratios ${ratios.map((x) => fmt(x, 2)).join(' ')}; printed program m = ${intended(A, b, 6).m}`);
}
{ const n = 20, A = (x) => x.map((t) => L.mul(2, t)), e0 = L.zeros(n); e0[0] = 1; console.log(`  A = 2I, b = e0: m = ${intended(A, e0, 5).m}`); const rng = makeRng('e9a 2I'); const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); const Q = [L.vdiv(b, L.norm(b))]; let w = A(Q[0]); const a = L.norm(w); const d = L.dot(Q[0], w); w = L.axpyNeg(w, d, Q[0]); console.log(`  A = 2I, dense b: machine ratio ${fmt(L.norm(w) / a, 2)}; m = ${intended(A, b, 5).m}`); }
// what the naive's late columns look like: remainder of each normalised power after the earlier ones
console.log('\nnaive: |part of power j outside powers 0..j-1| / |power j| (float64 on the machine columns), even weights, n = 40, k = 10:');
for (let seed = 1; seed <= 3; seed++) {
  const rng = makeRng(`e9a memo ${seed}`), { op, b } = spreadDeck(rng, 40, [0.25, 0.25, 0.25, 0.25], 'uniform'), A = L.machineApply(op);
  const { V } = naive(A, b, 10); const rem = V.map((v, j) => { if (!j) return 1; const P = L.orthCols(V.slice(0, j)); let r = v.slice(); for (const q of P) { const d = L.d64(q, r); r = r.map((x, i) => x - d * q[i]); } return L.n64(r) / L.n64(v); });
  console.log(`  s${seed}: ` + rem.map((x) => fmt(x, 2)).join(' '));
}
