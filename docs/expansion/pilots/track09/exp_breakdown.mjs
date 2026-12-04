// E8: incomplete factor breakdown on SPD matrices that are not M-matrices (trusses / survey nets), float64 first.
import * as L from './lib.mjs';
import { ic0 } from './exp_helper.mjs';

const r6 = (x) => L.round(x, 6);
/** Pin-jointed truss on an m×mc grid of joints (jittered), bars on grid edges and one diagonal per square,
 *  joints in column 0 fixed. Two unknowns per joint (x and y movement), interleaved. */
export function truss(rng, m, mc, { jitter = 0.15, both = false, stiff = () => 1 } = {}) {
  const P = []; for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) P.push([j + jitter * rng.uniform(-1, 1), i + jitter * rng.uniform(-1, 1)]);
  const free = (k) => k % mc !== 0;               // column 0 is held
  const dof = new Map(); let n = 0; for (let k = 0; k < m * mc; k++) if (free(k)) { dof.set(k, n); n += 2; }
  const K = L.zeros(n), id = (i, j) => i * mc + j;
  const bars = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    if (j + 1 < mc) bars.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) bars.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < mc) { if (both || rng.next() < 0.5) bars.push([id(i, j), id(i + 1, j + 1)]); if (both || !bars.some(() => false) && rng.next() < 0.5) bars.push([id(i, j + 1), id(i + 1, j)]); }
  }
  for (const [a, b] of bars) {
    const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], len = Math.hypot(dx, dy), u = [dx / len, dy / len], k = stiff(a, b) / len;
    const ends = [[a, 1], [b, -1]];
    for (const [p, sp] of ends) for (const [q, sq] of ends) {
      if (!free(p) || !free(q)) continue;
      for (let s = 0; s < 2; s++) for (let t = 0; t < 2; t++) K[dof.get(p) + s][dof.get(q) + t] += sp * sq * k * u[s] * u[t];
    }
  }
  return K.map((r) => r.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v))));
}
/** Smallest alpha in a doubling sequence from 0.001 for which IC(0) of A + alpha·diag(A) exists. */
export function minShift(A) {
  if (ic0(A, 0)) return 0;
  for (let a = 0.001; a < 10; a *= 2) if (ic0(A, a)) return a;
  return Infinity;
}
export function isM(A) { return A.every((r, i) => r.every((v, j) => i === j || v <= 0)); }
if (import.meta.url === `file://${process.argv[1]}`) {
  const rng = L.makeRng('breakdown');
  let tried = 0, broke = 0;
  for (const [m, mc, both] of [[4, 5, false], [5, 6, false], [6, 8, false], [6, 8, true], [8, 10, false], [8, 10, true], [10, 12, false]]) {
    for (let t = 0; t < 5; t++) {
      const A = truss(rng, m, mc, { both });
      const ev = L.ref.symEig(A).values;
      const s = minShift(A); tried++; if (s > 0) broke++;
      console.log(`truss ${m}x${mc}${both ? ' both diagonals' : ''}: n = ${A.length}, kappa ${(ev[ev.length - 1] / ev[0]).toExponential(2)}, M-matrix ${isM(A)}, IC(0) ${s === 0 ? 'exists' : 'breaks; shift needed ' + s}`);
    }
  }
  console.log('broke', broke, 'of', tried);
}
