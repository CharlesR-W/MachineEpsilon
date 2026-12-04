// E10: probing. Greedy grouping of columns so that no two columns in a group share a row.
import * as L from './lib.mjs';
import { fromEdges, triNetEdges, scramble } from './exp_renumber.mjs';
function conflicts(A) { const n = A.length, C = Array.from({ length: n }, () => new Set()); for (let i = 0; i < n; i++) { const cols = []; for (let j = 0; j < n; j++) if (A[i][j] !== 0) cols.push(j); for (const a of cols) for (const b of cols) if (a !== b) C[a].add(b); } return C; }
function greedy(C, order) { const n = C.length, g = new Array(n).fill(-1); for (const j of order) { const used = new Set([...C[j]].map((k) => g[k])); let c = 0; while (used.has(c)) c++; g[j] = c; } return Math.max(...g) + 1; }
function gridEdges(m, mc = m) { const id = (i, j) => i * mc + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) { if (j + 1 < mc) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]); } return e; }
function ninePointEdges(m) { const id = (i, j) => i * m + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) for (const [di, dj] of [[0, 1], [1, -1], [1, 0], [1, 1]]) { const a = i + di, b = j + dj; if (a < m && b >= 0 && b < m) e.push([id(i, j), id(a, b)]); } return e; }
const rng = L.makeRng('probes');
const trid = (n) => fromEdges(n, Array.from({ length: n - 1 }, (_, i) => [i, i + 1]));
const band = (n, w) => { const e = []; for (let i = 0; i < n; i++) for (let d = 1; d <= w; d++) if (i + d < n) e.push([i, i + d]); return fromEdges(n, e); };
const cases = { 'tridiagonal 12': trid(12), 'five diagonals 20': band(20, 2), 'plate 10x10 (5-point)': fromEdges(100, gridEdges(10)), 'plate 10x10 scrambled': scramble(rng, fromEdges(100, gridEdges(10))), '9-point 10x10': fromEdges(100, ninePointEdges(10)), 'tri net 10x10': fromEdges(100, triNetEdges(rng, 10)), 'tri net 10x10 scrambled': scramble(rng, fromEdges(100, triNetEdges(rng, 10))) };
for (const [name, A] of Object.entries(cases)) {
  const n = A.length, C = conflicts(A), maxRow = Math.max(...A.map((r) => r.filter((v) => v).length));
  const nat = greedy(C, L.identity(n)), lf = greedy(C, L.identity(n).sort((a, b) => C[b].size - C[a].size || a - b));
  let best = Infinity, worst = 0; for (let t = 0; t < 200; t++) { const k = greedy(C, L.shuffle(rng, n)); best = Math.min(best, k); worst = Math.max(worst, k); }
  console.log(name.padEnd(26), 'n', n, 'most in a row', maxRow, 'greedy natural', nat, 'largest first', lf, 'random orders best', best, 'worst', worst, 'band-thinking (2w+1)', 2 * L.bandwidth(A) + 1);
}
