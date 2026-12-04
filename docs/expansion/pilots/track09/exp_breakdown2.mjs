// E8b: search for natural SPD families where IC(0) breaks down.
import * as L from './lib.mjs';
import { ic0 } from './exp_helper.mjs';
import { truss, minShift, isM } from './exp_breakdown.mjs';
const r6 = (x) => L.round(x, 6);

/** Reorder a 2-unknowns-per-joint matrix so that all x unknowns come first, then all y. */
function byComponent(A) { const n = A.length, p = []; for (let k = 0; k < n; k += 2) p.push(k); for (let k = 1; k < n; k += 2) p.push(k); return L.permute(A, p); }
/** Survey net: stations on a jittered grid, unknown (x, y) per station, observations: distances along edges,
 *  and angles at each station between consecutive neighbours. A = JᵀJ (weights 1), two corner stations fixed. */
function surveyNet(rng, m, mc, { angles = true, jitter = 0.2 } = {}) {
  const P = []; for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) P.push([j + jitter * rng.uniform(-1, 1), i + jitter * rng.uniform(-1, 1)]);
  const id = (i, j) => i * mc + j, N = m * mc;
  const fixed = new Set([id(0, 0), id(0, mc - 1)]);
  const dof = new Map(); let n = 0; for (let k = 0; k < N; k++) if (!fixed.has(k)) { dof.set(k, n); n += 2; }
  const A = L.zeros(n);
  const addRow = (entries) => { // entries: [[station, comp, coeff]]
    const e = entries.filter(([s]) => !fixed.has(s)).map(([s, c, v]) => [dof.get(s) + c, v]);
    for (const [a, va] of e) for (const [b, vb] of e) A[a][b] += va * vb;
  };
  const edges = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    if (j + 1 < mc) edges.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) edges.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < mc) { if (rng.next() < 0.5) edges.push([id(i, j), id(i + 1, j + 1)]); else edges.push([id(i, j + 1), id(i + 1, j)]); }
  }
  for (const [a, b] of edges) {   // distance a-b: d/dxa = -(xb-xa)/len ...
    const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], len = Math.hypot(dx, dy);
    addRow([[a, 0, -dx / len], [a, 1, -dy / len], [b, 0, dx / len], [b, 1, dy / len]]);
  }
  if (angles) {   // direction a->b observed at a: azimuth derivative
    for (const [a, b] of edges) for (const [s, t] of [[a, b], [b, a]]) {
      const dx = P[t][0] - P[s][0], dy = P[t][1] - P[s][1], l2 = dx * dx + dy * dy;
      // d(atan2(dy,dx)) = (dx*d(dy) - dy*d(dx)) / l2
      addRow([[s, 0, dy / l2], [s, 1, -dx / l2], [t, 0, -dy / l2], [t, 1, dx / l2]]);
    }
  }
  return A.map((r) => r.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v))));
}
/** Normal equations J^T J + small diagonal for a random sparse J with 2-4 entries per row. */
function randomNormal(rng, n, rows, per = 3) {
  const A = L.zeros(n);
  for (let r = 0; r < rows; r++) {
    const k0 = rng.int(0, n - 1), e = [[k0, rng.uniform(-1, 1)]];
    for (let t = 1; t < per; t++) e.push([Math.min(n - 1, Math.max(0, k0 + rng.int(-6, 6))), rng.uniform(-1, 1)]);
    for (const [a, va] of e) for (const [b, vb] of e) A[a][b] += va * vb;
  }
  for (let i = 0; i < n; i++) A[i][i] += 0.01;
  return A.map((r) => r.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v))));
}
const rng = L.makeRng('breakdown2');
const tally = {};
function trial(name, A) {
  const s = minShift(A), ev = L.ref.symEig(A).values;
  (tally[name] = tally[name] || []).push({ s, kappa: ev[ev.length - 1] / ev[0], n: A.length });
}
for (let t = 0; t < 8; t++) {
  trial('truss 8x10 by component', byComponent(truss(rng, 8, 10)));
  trial('survey 8x8 distances only', surveyNet(rng, 8, 8, { angles: false }));
  trial('survey 8x8 distances+directions', surveyNet(rng, 8, 8));
  trial('survey 8x8 by component', byComponent(surveyNet(rng, 8, 8)));
  trial('random normal n=100', randomNormal(rng, 100, 150));
}
for (const [k, v] of Object.entries(tally)) {
  const br = v.filter((x) => x.s > 0);
  console.log(k.padEnd(34), 'n', v[0].n, 'breaks', br.length, '/', v.length, 'shifts', br.map((x) => x.s).join(','), 'kappa', v.map((x) => x.kappa.toExponential(1)).join(' '));
}
