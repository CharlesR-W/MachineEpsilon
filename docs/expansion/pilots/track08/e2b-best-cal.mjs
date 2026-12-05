// E2b: BEST IN SPAN calibration over 200 decks per k. Family: SPD, lam1 = 1, lam2 <= l2max, rest uniform
// in [0, lam2], cos(b, u1) >= cmin. Errors relative to lam1.
import * as L from './lib.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
function ritz(A, b, k) {
  const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) {
    let w = A(Q[j]);
    for (let i = 0; i <= j; i++) { const d = L.dot(Q[i], w); H[i][j] = d; w = L.axpyNeg(w, d, Q[i]); }
    if (j + 1 < k) { const s = L.norm(w); H[j + 1][j] = s; Q.push(L.vdiv(w, s)); }
  }
  const up = H.map((r, i) => r.map((x, j) => (i <= j ? x : H[j][i])));
  const lo = H.map((r, i) => r.map((x, j) => (i >= j ? x : H[j][i])));
  const top = (M) => { const e = L.symEigValues(M); return e[e.length - 1]; };
  let off = 0, band = 0; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { if (j > i + 1) off = Math.max(off, Math.abs(H[i][j])); else band = Math.max(band, Math.abs(H[i][j])); }
  return { up: top(up), lo: top(lo), offRatio: off / band };
}
function aitken(A, b, k) { let v = L.vdiv(b, L.norm(b)); const s = []; for (let j = 0; j < k; j++) { const w = A(v); s.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); } const [a, bb, c] = s.slice(-3); const d = c - 2 * bb + a; return d === 0 ? c : c - (c - bb) ** 2 / d; }
function deck(rng, n, l2, cos1) {
  const lam = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : i === n - 2 ? l2 : l2 * rng.uniform(0, 1)));
  const op = L.symOperator(rng, lam);
  let g = Array.from({ length: n }, () => rng.normal()); const u = op.vec(n - 1);
  const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  const b = g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
  return { op, b, A: L.machineApply(op) };
}
const n = 60;
for (const [k, l2] of [[6, 0.7], [8, 0.8], [10, 0.8]]) {
  const rows = [];
  for (let seed = 1; seed <= 200; seed++) {
    const rng = makeRng(`e2b ${k} ${seed}`);
    const D = deck(rng, n, l2 * rng.uniform(0.85, 1), 0.1 + 0.2 * rng.next());
    const r = ritz(D.A, D.b, k);
    rows.push({ pow: 1 - power(D.A, D.b, k), ait: Math.abs(1 - aitken(D.A, D.b, k)), pl: Math.abs(1 - plane(D.A, D.b, k)), up: Math.abs(1 - r.up), lo: Math.abs(1 - r.lo), off: r.offRatio });
  }
  const q = (key) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[100], 2)}/${fmt(s[199], 2)}`; };
  console.log(`k=${k}, lam2 <= ${l2}: min/median/max  power ${q('pow')}  aitken ${q('ait')}  plane ${q('pl')}  ritz(upper) ${q('up')}  ritz(lower) ${q('lo')}  off-band/band ${q('off')}`);
}
