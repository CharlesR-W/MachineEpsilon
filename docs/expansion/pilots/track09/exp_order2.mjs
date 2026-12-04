// E4b: other structures. Profile (envelope) and true-fill Bureau charge for several orderings.
import * as L from './lib.mjs';

function fromEdges(n, edges, diagExtra = 0.1) {
  const A = L.zeros(n);
  for (const [a, b] of edges) { if (a === b) continue; A[a][b] = A[b][a] = -1; }
  for (let i = 0; i < n; i++) A[i][i] = A[i].reduce((s, v, j) => (j === i ? s : s - v), 0) + diagExtra;
  return A;
}
function cube(k) {
  const id = (a, b, c) => (a * k + b) * k + c, e = [];
  for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) for (let c = 0; c < k; c++) {
    if (a + 1 < k) e.push([id(a, b, c), id(a + 1, b, c)]);
    if (b + 1 < k) e.push([id(a, b, c), id(a, b + 1, c)]);
    if (c + 1 < k) e.push([id(a, b, c), id(a, b, c + 1)]);
  }
  return fromEdges(k * k * k, e);
}
function ninePoint(m) {
  const id = (i, j) => i * m + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) for (const [di, dj] of [[0, 1], [1, -1], [1, 0], [1, 1]]) {
    const a = i + di, b = j + dj; if (a < m && b >= 0 && b < m) e.push([id(i, j), id(a, b)]);
  }
  return fromEdges(m * m, e);
}
/** Triangulated jittered grid: each square split by a random diagonal (a survey net). */
function triNet(rng, m) {
  const id = (i, j) => i * m + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    if (j + 1 < m) e.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < m) { if (rng.next() < 0.5) e.push([id(i, j), id(i + 1, j + 1)]); else e.push([id(i, j + 1), id(i + 1, j)]); }
  }
  return fromEdges(m * m, e);
}
/** k towns (w×w grids), each joined to one exchange node (the last) through one of its corner nodes. */
function towns(k, w) {
  const n = k * w * w + 1, e = [], hub = n - 1;
  for (let t = 0; t < k; t++) {
    const id = (i, j) => t * w * w + i * w + j;
    for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) {
      if (j + 1 < w) e.push([id(i, j), id(i, j + 1)]);
      if (i + 1 < w) e.push([id(i, j), id(i + 1, j)]);
    }
    e.push([id(0, 0), hub]);
  }
  return fromEdges(n, e);
}
/** A meshed core (c×c grid) with a radial feeder tree hanging from each core node. */
function feeders(rng, c, depth, branch) {
  const e = []; let n = c * c;
  const id = (i, j) => i * c + j;
  for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) { if (j + 1 < c) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < c) e.push([id(i, j), id(i + 1, j)]); }
  function grow(parent, d) { if (d === 0) return; const kids = rng.int(1, branch); for (let t = 0; t < kids; t++) { const v = n++; e.push([parent, v]); grow(v, d - 1); } }
  for (let k = 0; k < c * c; k++) grow(k, depth);
  return fromEdges(n, e);
}

const rng = L.makeRng('order2');
const cases = {
  'cube 5^3': cube(5), 'cube 6^3': cube(6), '9-point 12x12': ninePoint(12), '9-point 16x16': ninePoint(16),
  'tri net 14x14': triNet(rng, 14), 'tri net 18x18': triNet(rng, 18),
  'towns 4 x 5x5': towns(4, 5), 'towns 6 x 6x6': towns(6, 6),
  'feeders 4x4 core': feeders(rng, 4, 3, 3), 'feeders 5x5 core': feeders(rng, 5, 3, 2),
};
for (const [name, A0] of Object.entries(cases)) {
  const n = A0.length, q = L.shuffle(rng, n), A = L.permute(A0, q), adj = L.adjacency(A);
  const pp = L.pseudoPeripheral(adj, 0);
  const res = {
    given: L.stats(A, L.identity(n)),
    'bfs(0)': L.stats(A, L.bfs(adj, 0)),
    'bfs(pp)': L.stats(A, L.bfs(adj, pp)),
    'rcm(pp)': L.stats(A, L.rcm(adj, pp)),
    md: L.stats(A, L.minDegree(adj)),
  };
  console.log(`\n== ${name} (n = ${n}, nnz = ${A.flat().filter((v) => v !== 0).length})`);
  for (const [k, v] of Object.entries(res)) console.log(k.padEnd(10), 'profile', String(v.profile).padStart(6), 'nnzL', String(v.nnzL).padStart(6), 'charge', String(v.charge).padStart(8), 'vs rcm', (v.charge / res['rcm(pp)'].charge).toFixed(2), 'profile vs rcm', (v.profile / res['rcm(pp)'].profile).toFixed(2));
}
