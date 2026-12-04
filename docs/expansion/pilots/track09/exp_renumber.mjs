// E3: RENUMBER profiles for candidate decks under several numberings (float64 / integer only).
import * as L from './lib.mjs';
export function fromEdges(n, edges, rng, diagExtra = 0.2) {
  const A = L.zeros(n);
  for (const [a, b] of edges) { if (a === b) continue; const c = rng ? L.round(rng.uniform(0.5, 3), 3) : 1; A[a][b] = A[b][a] = -c; }
  for (let i = 0; i < n; i++) A[i][i] = L.round(A[i].reduce((s, v, j) => (j === i ? s : s - v), 0) + diagExtra, 6);
  return A;
}
export function triNetEdges(rng, m, mc = m) {
  const id = (i, j) => i * mc + j, e = [];
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    if (j + 1 < mc) e.push([id(i, j), id(i, j + 1)]);
    if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]);
    if (i + 1 < m && j + 1 < mc) { if (rng.next() < 0.5) e.push([id(i, j), id(i + 1, j + 1)]); else e.push([id(i, j + 1), id(i + 1, j)]); }
  }
  return e;
}
export function feederEdges(rng, c, depth, branch) {
  const e = []; let n = c * c; const id = (i, j) => i * c + j;
  for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) { if (j + 1 < c) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < c) e.push([id(i, j), id(i + 1, j)]); }
  function grow(parent, d) { if (d === 0) return; const kids = rng.int(1, branch); for (let t = 0; t < kids; t++) { const v = n++; e.push([parent, v]); grow(v, d - 1); } }
  for (let k = 0; k < c * c; k++) grow(k, depth);
  return { n, e };
}
export const chainEdges = (n) => Array.from({ length: n - 1 }, (_, i) => [i, i + 1]);
export const starEdges = (n) => Array.from({ length: n - 1 }, (_, i) => [0, i + 1]);
export function scramble(rng, A) { const q = L.shuffle(rng, A.length); return L.permute(A, q); }

export function numberings(A) {
  const n = A.length, adj = L.adjacency(A);
  const pp = L.pseudoPeripheral(adj, 0);
  let md = 0; for (let i = 0; i < n; i++) if (adj[i].length < adj[md].length) md = i;
  return {
    given: L.identity(n), 'bfs(0)': L.bfs(adj, 0), 'bfs(mindeg)': L.bfs(adj, md), 'bfs(pp)': L.bfs(adj, pp), 'cm(pp)': L.bfs(adj, pp, true),
    'rev bfs(0)': L.bfs(adj, 0).reverse(), 'rev bfs(mindeg)': L.bfs(adj, md).reverse(), 'rev bfs(pp)': L.bfs(adj, pp).reverse(), 'rcm(pp)': L.rcm(adj, pp),
  };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rng = L.makeRng('renumber');
  const fe = feederEdges(rng, 4, 3, 3), fe2 = feederEdges(rng, 3, 3, 3);
  const cases = {
    'chain 12': scramble(rng, fromEdges(12, chainEdges(12), rng)),
    'star 40': scramble(rng, fromEdges(40, starEdges(40), rng)),
    'tri net 12x12': scramble(rng, fromEdges(144, triNetEdges(rng, 12), rng)),
    'tri net 10x20': scramble(rng, fromEdges(200, triNetEdges(rng, 10, 20), rng)),
    'feeders 4x4': scramble(rng, fromEdges(fe.n, fe.e, rng)),
    'feeders 3x3': scramble(rng, fromEdges(fe2.n, fe2.e, rng)),
  };
  for (const [name, A] of Object.entries(cases)) {
    const N = numberings(A); const base = L.profile(L.permute(A, N['rcm(pp)']));
    console.log(`\n== ${name} (n = ${A.length}, nnz = ${A.flat().filter((v) => v).length}), packed ${A.length * (A.length + 1) / 2}`);
    for (const [k, p] of Object.entries(N)) { const pr = L.profile(L.permute(A, p)); console.log('  ', k.padEnd(16), String(pr).padStart(7), (pr / base).toFixed(2)); }
  }
}
