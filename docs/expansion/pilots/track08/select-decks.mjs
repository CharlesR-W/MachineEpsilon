// Named-deck selection for BEST IN SPAN (tol 1e-5, quota k), THREE VECTORS (tol 1e-5, k = 30, three
// vectors) and COPIES (tol 1e-5 on T's top four, k = 40). A seed qualifies when the intended method
// is within tol/10 and every control misses by at least 3 tol. Errors are relative to lam1.
import * as L from './lib.mjs';
import { lanczos, topRitz } from './e34-lanczos.mjs';
import { power, plane } from './e3-three.mjs';
const { makeRng, fmt } = L;
const which = process.argv[2];

function wideLam(rng, n, top, bulkHi) {        // top values given; a quarter of the rest below 0.25, others in [0, bulkHi]
  const rest = n - top.length, lam = [];
  for (let i = 0; i < rest; i++) lam.push(i < Math.ceil(n / 4) ? 0.25 * rng.next() : bulkHi * rng.next());
  return lam.concat(top.slice().reverse());
}
function withOverlap(rng, op, n, cosLo, cosHi) {
  const u = op.vec(n - 1), cos1 = rng.uniform(cosLo, cosHi);
  let g = Array.from({ length: n }, () => rng.normal()); const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
  return g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
}
function ritzBoth(A, b, k) {
  const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k));
  for (let j = 0; j < k; j++) { let w = A(Q[j]); for (let i = 0; i <= j; i++) { const d = L.dot(Q[i], w); H[i][j] = d; w = L.axpyNeg(w, d, Q[i]); } if (j + 1 < k) { const s = L.norm(w); H[j + 1][j] = s; Q.push(L.vdiv(w, s)); } }
  const top = (M) => { const e = L.symEigValues(M); return e[e.length - 1]; };
  return [top(H.map((r, i) => r.map((x, j) => (i <= j ? x : H[j][i])))), top(H.map((r, i) => r.map((x, j) => (i >= j ? x : H[j][i]))))];
}
function aitken(A, b, k) { let v = L.vdiv(b, L.norm(b)); const s = []; for (let j = 0; j < k; j++) { const w = A(v); s.push(L.dot(v, w)); v = L.vdiv(w, L.norm(w)); } const [a, bb, c] = s.slice(-3); const d = c - 2 * bb + a; return d === 0 ? c : c - (c - bb) ** 2 / d; }

if (which === 'best') for (const k of [8, 10]) {
  let found = 0;
  for (let seed = 1; seed <= 400 && found < 4; seed++) {
    const rng = makeRng(`best ${k} ${seed}`), n = 60;
    const op = L.symOperator(rng, wideLam(rng, n, [1, 0.8], 0.8)), A = L.machineApply(op), b = withOverlap(rng, op, n, 0.1, 0.3);
    const [up, lo] = ritzBoth(A, b, k), e = { ritzUp: Math.abs(1 - up), ritzLo: Math.abs(1 - lo), power: Math.abs(1 - power(A, b, k)), aitken: Math.abs(1 - aitken(A, b, k)), plane: Math.abs(1 - plane(A, b, k)) };
    if (Math.max(e.ritzUp, e.ritzLo) <= 1e-6 && Math.min(e.power, e.aitken, e.plane) >= 3e-5) { found++; console.log(`BEST k=${k} seed ${seed}: ` + Object.entries(e).map(([a, x]) => `${a} ${fmt(x, 2)}`).join('  ')); }
  }
}
if (which === 'three') {
  let found = 0;
  for (let seed = 1; seed <= 400 && found < 4; seed++) {
    const rng = makeRng(`three ${seed}`), n = 100, k = 30;
    const op = L.symOperator(rng, wideLam(rng, n, [1, 0.95], 0.93)), A = L.machineApply(op), b = withOverlap(rng, op, n, 0.05, 0.15);
    const R = lanczos(A, b, k, 'plain'), e = { threeTerm: Math.abs(1 - topRitz(R.d, R.e, 1)[0]), power: Math.abs(1 - power(A, b, k)), plane: Math.abs(1 - plane(A, b, k)) };
    if (e.threeTerm <= 1e-6 && Math.min(e.power, e.plane) >= 3e-5) { found++; console.log(`THREE seed ${seed}: ` + Object.entries(e).map(([a, x]) => `${a} ${fmt(x, 2)}`).join('  ')); }
  }
}
if (which === 'copies') {
  let found = 0;
  for (let seed = 1; seed <= 200 && found < 4; seed++) {
    const rng = makeRng(`copies ${seed}`), n = 100, K = 40;
    const top = [1, rng.uniform(0.6, 0.7)]; while (top.length < 5) top.push(top.at(-1) - rng.uniform(0.03, 0.05));
    const lam = wideLam(rng, n, top, top[4] - 0.03);
    const op = L.symOperator(rng, lam), A = L.machineApply(op);
    let b, cosMin; do { b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); cosMin = Math.min(...[1, 2, 3, 4].map((i) => Math.abs(L.d64(b, op.vec(n - i))) / L.n64(b))); } while (cosMin < 0.02);
    const err = (R, k) => { const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 4); return Math.max(...th.map((t, i) => Math.abs(t - top[i]))); };
    const P = lanczos(A, b, K, 'plain'), F1 = lanczos(A, b, K, 'full1');
    let early = Infinity; for (let k = 5; k <= K; k++) early = Math.min(early, err(P, k));
    const ev = L.symEigValues(L.tri(P.d, P.e)).sort((x, y) => y - x);
    let dd = Infinity; for (const thr of [1e-5, 1e-4, 1e-3, 1e-2]) { const kept = []; for (const x of ev) if (!kept.some((y) => Math.abs(x - y) <= thr)) kept.push(x); dd = Math.min(dd, Math.max(...kept.slice(0, 4).map((x, i) => Math.abs(x - top[i])))); }
    let f1k = 0; for (let k = 5; k <= K; k++) if (err(F1, k) <= 1e-6) { f1k = k; break; }
    const e = { full1: err(F1, K), plain: err(P, K), plainBestStop: early, dropRepeats: dd };
    if (e.full1 <= 1e-6 && Math.min(e.plain, e.plainBestStop, e.dropRepeats) >= 3e-5) { found++; console.log(`COPIES seed ${seed}: top5 ${top.map((x) => fmt(x, 4)).join(' ')}  copies of lam1 in plain T: ${ev.filter((x) => Math.abs(x - 1) < 1e-4).length}  full1 within 1e-6 from k=${f1k}  ` + Object.entries(e).map(([a, x]) => `${a} ${fmt(x, 2)}`).join('  ')); }
  }
}
