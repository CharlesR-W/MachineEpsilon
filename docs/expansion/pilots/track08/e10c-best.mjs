// E10c (round 2): BEST IN SPAN with two cleaning passes (coefficients of both passes added into S), S mirrored
// from its upper part, 100 power steps on S at 7 digits. Against the one-pass program of e9b.
// Decks: k = 10, n 40-60, lam2/lam1 drawn from [0.1, 0.8] (the whole stated range, not only 0.6-0.8), rest
// of the spectrum below lam2 in several layouts; b's part along the top direction drawn in [0.13, 0.29] and
// re-checked after loading (stated range [0.12, 0.3]); b scaled so its largest entry is in [0.01, 100] and
// rounded to 3 figures; every exact step's new part >= 0.06 (stated 0.05). Only decks meeting every stated
// bound after loading are counted.
import * as L from './lib.mjs';
import { haarOperator, withOverlap, minRatio } from './lib2.mjs';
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
export function printedBest2(A, b, k) {
  const Q = [L.vdiv(b, L.norm(b))], S = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) {
    let w = A(Q[j]);
    for (let p = 0; p < 2; p++) for (let i = 0; i <= j; i++) { const c = L.dot(Q[i], w); S[i][j] = L.add(S[i][j], c); w = L.axpyNeg(w, c, Q[i]); }
    if (j + 1 < k) Q.push(L.vdiv(w, L.norm(w)));
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) S[i][j] = S[j][i];
  let x = L.zeros(k); x[0] = 1; let lam = 0;
  for (let step = 0; step < 100; step++) { const y = S.map((row) => L.dot(row, x)); lam = L.div(L.dot(x, y), L.dot(x, x)); const s = L.norm(y); x = y.map((t) => L.div(t, s)); }
  return { lam, Q };
}
function cheb(A, b, k, m0, g) { let v = L.vdiv(b, L.norm(b)), w, lt = 0, a = 0; for (; a < m0; a++) { w = A(v); lt = L.dot(v, w); v = L.vdiv(w, L.norm(w)); } const c = L.mul(0.5 * g, lt), h = c; let xm = null, x = v, rq = lt; while (a < k) { w = A(x); a++; rq = L.div(L.dot(x, w), L.dot(x, x)); if (a === k) break; let y = L.vdiv(L.axpyNeg(w, c, x), h); y = xm ? L.axpyNeg(L.scal(y, 2), 1, xm) : y; const s = L.norm(y); xm = L.vdiv(x, s); x = L.vdiv(y, s); } return rq; }
const resize = (rng, b) => { const big = Math.max(...b.map(Math.abs)), s = 10 ** rng.uniform(-1.9, 1.9) / big; return b.map((x) => Number((x * s).toPrecision(3))); };
const k = 10, which = process.argv[2] || 'random';
if (which === 'random') {
  const layouts = { wide: (rng, n, l2) => Array.from({ length: n - 2 }, (_, i) => (i < n / 4 ? 0.25 * l2 * rng.next() : l2 * rng.next())), high: (rng, n, l2) => Array.from({ length: n - 2 }, () => l2 * rng.uniform(0.4, 1)), low: (rng, n, l2) => Array.from({ length: n - 2 }, () => l2 * rng.uniform(0, 0.3)), gap: (rng, n, l2) => Array.from({ length: n - 2 }, () => 0.97 * l2 * rng.next()) };
  const agg = {}; let kept = 0, tried = 0;
  for (const [lname, lf] of Object.entries(layouts)) for (let s = 1; s <= 150; s++) {
    tried++;
    const rng = makeRng(`e10c ${lname} ${s}`), n = rng.int(40, 60), l2 = rng.uniform(0.1, 0.8), lam = lf(rng, n, l2).concat([l2, 1]);
    const op = haarOperator(rng, lam), u = op.vec(n - 1), b = resize(rng, withOverlap(rng, op, n - 1, rng.uniform(0.13, 0.29)));
    const cos = Math.abs(L.d64(b, u)) / L.n64(b), big = Math.max(...b.map(Math.abs));
    if (cos < 0.12 || cos > 0.3 || big < 0.01 || big > 100 || minRatio(op, b, k - 1) < 0.06) continue;
    kept++; const A = L.machineApply(op), l1 = op.lam[n - 1], rel = (x) => Math.abs(x - l1) / l1;
    const r = { one: rel(printedBest(A, b, k).lam), two: rel(printedBest2(A, b, k).lam), power: rel(power(A, b, k)), cheb: rel(cheb(A, b, k, 2, 1.175)) };
    const band = l2 < 0.4 ? 'lam2 < 0.4' : l2 < 0.6 ? 'lam2 0.4-0.6' : 'lam2 0.6-0.8';
    for (const key of [band, 'all']) { const a = (agg[key] ??= { n: 0, one: 0, two: 0, oneFail: 0, power: Infinity, chebFail: 0 }); a.n++; a.one = Math.max(a.one, r.one); a.two = Math.max(a.two, r.two); a.oneFail += r.one > 1e-5 ? 1 : 0; a.power = Math.min(a.power, r.power); a.chebFail += r.cheb > 1e-5 ? 1 : 0; }
  }
  console.log(`kept ${kept} of ${tried} decks after checking every stated bound on the loaded b`);
  for (const [key, a] of Object.entries(agg)) console.log(`  ${key.padEnd(13)} decks ${a.n}: two passes worst ${fmt(a.two, 2)} | one pass worst ${fmt(a.one, 2)}, fails ${a.oneFail} | power best ${fmt(a.power, 2)} | Chebyshev (m0 2, g 1.175) fails ${a.chebFail}`);
}
if (which === 'named') {
  // reviewer's clear-leader deck, and the four e9b named decks with the two-pass program
  { const rng = makeRng('clear leader 1'), lam = Array.from({ length: 38 }, () => rng.uniform(0.12, 0.29)).concat([0.3, 1]), op = haarOperator(rng, lam), b = withOverlap(rng, op, 39, 0.17), A = L.machineApply(op), l1 = op.lam[39], rel = (x) => Math.abs(x - l1) / l1;
    console.log(`clear leader 1: one pass ${fmt(rel(printedBest(A, b, k).lam), 3)}  two passes ${fmt(rel(printedBest2(A, b, k).lam), 3)}  power ${fmt(rel(power(A, b, k)), 2)}`); }
  for (const seed of [3, 4, 11, 14]) {
    const rng = makeRng(`e9b best10 ${seed}`), n = 60, l2 = 0.8, lam = [];
    for (let i = 0; i < n - 2; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : l2 * rng.next());
    const op = haarOperator(rng, lam.concat([l2, 1])), A = L.machineApply(op), l1 = op.lam[n - 1], cos1 = rng.uniform(0.12, 0.2), b = withOverlap(rng, op, n - 1, cos1), rel = (x) => Math.abs(x - l1) / l1;
    console.log(`best ${seed}: cos ${fmt(cos1, 2)} two passes ${fmt(rel(printedBest2(A, b, k).lam), 2)} one pass ${fmt(rel(printedBest(A, b, k).lam), 2)} power ${fmt(rel(power(A, b, k)), 2)} plane ${fmt(rel(plane(A, b, k)), 2)} Chebyshev (2, 1.175) ${fmt(rel(cheb(A, b, k, 2, 1.175)), 2)}`);
  }
  { const M = [[2, 1, 0], [1, 2, 0], [0, 0, 0.5]], A = (x) => M.map((r) => L.dot(r, x)); console.log(`in the plane: two passes ${printedBest2(A, [1, 0, 0], 2).lam}`); }
}
