// E4: profile, fill and Bureau charge for orderings of grid matrices.
import * as L from './lib.mjs';

const rows = [];
for (const m of [8, 10, 12, 14, 16, 20]) {
  const A = L.gridLaplacian(m), n = m * m, adj = L.adjacency(A);
  const pp = L.pseudoPeripheral(adj, Math.floor(n / 2) + Math.floor(m / 2));
  const res = {
    natural: L.stats(A, L.identity(n)),
    'bfs(centre)': L.stats(A, L.bfs(adj, Math.floor(m / 2) * m + Math.floor(m / 2))),
    'bfs(corner)': L.stats(A, L.bfs(adj, 0)),
    rcm: L.stats(A, L.rcm(adj, pp)),
    'nd1': L.stats(A, L.gridND(m, m, 4, 1)),
    'nd2': L.stats(A, L.gridND(m, m, 4, 2)),
    'nd-full': L.stats(A, L.gridND(m, m, 4)),
    'nd-full(leaf 9)': L.stats(A, L.gridND(m, m, 9)),
    md: L.stats(A, L.minDegree(adj)),
  };
  console.log(`\n== grid ${m}x${m} (n = ${n})`);
  for (const [k, v] of Object.entries(res)) console.log(k.padEnd(16), 'profile', String(v.profile).padStart(6), 'band', String(v.band).padStart(4), 'nnzL', String(v.nnzL).padStart(6), 'charge', String(v.charge).padStart(8), (v.charge / res.natural.charge).toFixed(2));
}
