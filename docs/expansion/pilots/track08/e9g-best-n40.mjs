// E9g (from e9f): the same with n in [40, 60], 300 decks; worst printed (upper S, 7-digit power) and lower.
// printed error > 2e-6: lam2/lam1, cos, n, orthogonality of the player's Q, error of the exact top
// eigenvalue (float64) of the player's S (upper part mirrored), of the lower (three-diagonal) part, and
// of the true Ritz value (float64 two-pass Arnoldi).
import * as L from './lib.mjs';
import { haarOperator, withOverlap, wideLam } from './lib2.mjs';
const { makeRng, fmt } = L;
const k = 10;
let worstUp = 0, worstLo = 0, cnt = 0;
for (let s = 1; s <= 300; s++) {
  const r = makeRng(`e9g n ${s}`), n = r.int(40, 60), l2 = r.uniform(0.6, 0.8);
  const rng = makeRng(`e9g ${s}`), op = haarOperator(rng, wideLam(rng, n, [1, l2], l2)), A = L.machineApply(op), l1 = op.lam[n - 1];
  const cos1 = rng.uniform(0.12, 0.3), b = withOverlap(rng, op, n - 1, cos1);
  const Q = [L.vdiv(b, L.norm(b))], S = Array.from({ length: k }, () => L.zeros(k)), Hl = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) { let w = A(Q[j]); for (let i = 0; i <= j; i++) { S[i][j] = L.dot(Q[i], w); w = L.axpyNeg(w, S[i][j], Q[i]); } if (j + 1 < k) { const nw = L.norm(w); Hl[j + 1][j] = nw; Q.push(L.vdiv(w, nw)); } }
  const up = S.map((row, i) => row.map((x, j) => (i <= j ? x : S[j][i])));
  const lo = Hl.map((row, i) => row.map((x, j) => (i === j ? S[i][i] : Math.abs(i - j) === 1 ? (i > j ? Hl[i][j] : Hl[j][i]) : 0)));
  const top = (M) => { const e = L.symEigValues(M); return e[e.length - 1]; };
  let x = L.zeros(k); x[0] = 1, 0; let lam = 0; for (let st = 0; st < 100; st++) { const y = up.map((row) => L.dot(row, x)); lam = L.div(L.dot(x, y), L.dot(x, x)); const sn = L.norm(y); x = y.map((t) => L.div(t, sn)); }
  const rel = (v) => (v - l1) / l1;
  cnt++; worstUp = Math.max(worstUp, Math.abs(rel(lam))); worstLo = Math.max(worstLo, Math.abs(rel(top(lo))));
  if (Math.abs(rel(lam)) > 2e-6) {
    let o = 0; for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) o = Math.max(o, Math.abs(L.d64(Q[i], Q[j])));
    const ref = L.arnoldi64(op.apply64, b, k); const Tr = ref.H.slice(0, k).map((row) => row.slice(0, k));
    console.log(`deck ${s}: n ${n} lam2 ${fmt(l2, 3)} cos ${fmt(cos1, 2)} | printed ${fmt(rel(lam), 2)} exact-eig(upper S) ${fmt(rel(top(up)), 2)} exact-eig(lower) ${fmt(rel(top(lo)), 2)} true Ritz ${fmt(rel(top(Tr.map((row, i) => row.map((v, j) => (i <= j ? v : Tr[j][i]))))), 2)} | max |qi.qj| ${fmt(o, 2)}`);
  }
}
console.log(`300 decks n 40-60: worst printed (upper) ${fmt(worstUp, 2)}  worst exact top of the lower three-diagonal part ${fmt(worstLo, 2)}`);
