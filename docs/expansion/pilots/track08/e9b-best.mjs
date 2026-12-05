// E9b (revision): BEST IN SPAN with the well-mixed operator and random scale. The intended program
// exactly as printed: one-pass Arnoldi filling S on and above the diagonal, S mirrored, then 100 power
// steps on S from e0 at 7 digits (no library calls). Controls: power, Aitken, best-in-plane, Chebyshev
// (20 fixed settings). (a) 200 random decks; (b) named decks: printed program <= 1e-6 (relative) and
// every control >= 3e-5. Also: the rung "in the plane"; off-band/band of Q^T A Q from the player's Q.
import * as L from './lib.mjs';
import { haarOperator, withOverlap, minRatio, wideLam } from './lib2.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
export function printedBest(A, b, k) {
  const Q = [L.vdiv(b, L.norm(b))], S = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) { let w = A(Q[j]); for (let i = 0; i <= j; i++) { S[i][j] = L.dot(Q[i], w); w = L.axpyNeg(w, S[i][j], Q[i]); } if (j + 1 < k) Q.push(L.vdiv(w, L.norm(w))); }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) S[i][j] = S[j][i];
  let x = L.zeros(k); x[0] = 1; let lam = 0;
  for (let step = 0; step < 100; step++) { const y = S.map((row) => L.dot(row, x)); lam = L.div(L.dot(x, y), L.dot(x, x)); const s = L.norm(y); x = y.map((t) => L.div(t, s)); }
  return { lam, Q };
}
function aitken(A, b, k) { let v = L.vdiv(b, L.norm(b)); const s = []; for (let j = 0; j < k; j++) { const w = A(v); s.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); } const [a, bb, c] = s.slice(-3); const d = c - 2 * bb + a; return d === 0 ? c : c - (c - bb) ** 2 / d; }
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const SET = []; for (const m0 of [1, 2, 3, 4, 5]) for (const g of [0.8, 0.9, 0.95, 1.0]) SET.push([m0, g]);
const k = 10;
function one(tag, n, l2, cLo, cHi, full = true) {
  const rng = makeRng(tag), op = haarOperator(rng, wideLam(rng, n, [1, l2], l2)), A = L.machineApply(op), l1 = op.lam[n - 1];
  const cos1 = rng.uniform(cLo, cHi), b = withOverlap(rng, op, n - 1, cos1);
  const rel = (x) => Math.abs(x - l1) / l1, P = printedBest(A, b, k);
  const e = { cos1, ratio: minRatio(op, b, k - 1), printed: rel(P.lam), power: rel(power(A, b, k)), aitken: rel(aitken(A, b, k)), plane: rel(plane(A, b, k)) };
  if (full) e.chs = SET.map(([m0, g]) => rel(cheb(A, b, k, m0, g)));
  // off-band / band of Q^T A Q computed in float64 from the player's Q (what the heat view would show)
  const AQ = P.Q.map((q) => op.apply64(q)); let off = 0, band = 0; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const t = Math.abs(L.d64(P.Q[i], AQ[j])); if (Math.abs(i - j) > 1) off = Math.max(off, t); else band = Math.max(band, t); }
  e.offband = off / band; return e;
}
const which = process.argv[2] || 'all';
if (which === 'all' || which === 'random') {
  const rows = []; for (let s = 1; s <= 200; s++) { const r = makeRng(`e9b n ${s}`); rows.push(one(`e9b ${s}`, r.int(20, 60), r.uniform(0.6, 0.8), 0.12, 0.3)); }
  const q = (f) => { const s = rows.map(f).sort((a, b) => a - b); return `${fmt(s[0], 2)}/${fmt(s[100], 2)}/${fmt(s[199], 2)}`; };
  console.log(`200 decks min/median/max: printed ${q((r) => r.printed)}  power ${q((r) => r.power)}  aitken ${q((r) => r.aitken)}  plane ${q((r) => r.plane)}  smallest step ratio ${q((r) => r.ratio)}  off-band/band ${q((r) => r.offband)}`);
  console.log('  fixed Chebyshev settings passing: ' + SET.map(([m0, g], i) => `${m0},${g}:${rows.filter((r) => r.chs[i] <= 1e-5).length}`).join(' '));
}
if (which === 'all' || which === 'named') {
  let found = 0;
  for (let seed = 1; seed <= 3000 && found < 4; seed++) {
    const e = one(`e9b best10 ${seed}`, 60, 0.8, 0.12, 0.2, false);
    if (e.printed > 1e-6 || Math.min(e.power, e.aitken, e.plane) < 3e-5) continue;
    const f = one(`e9b best10 ${seed}`, 60, 0.8, 0.12, 0.2, true); if (Math.min(...f.chs) < 3e-5) continue;
    found++; console.log(`named "e9b best10 ${seed}": cos ${fmt(f.cos1, 2)} step ratio ${fmt(f.ratio, 2)} printed ${fmt(f.printed, 2)} power ${fmt(f.power, 2)} aitken ${fmt(f.aitken, 2)} plane ${fmt(f.plane, 2)} chebyshev best of 20 ${fmt(Math.min(...f.chs), 2)} off-band/band ${fmt(f.offband, 2)}`);
  }
}
if (which === 'all' || which === 'rung') {
  const M = [[2, 1, 0], [1, 2, 0], [0, 0, 0.5]], A = (x) => M.map((r) => L.dot(r, x)), b = [1, 0, 0];
  console.log(`in the plane: printed ${printedBest(A, b, 2).lam}  power ${power(A, b, 2)}`);
}
