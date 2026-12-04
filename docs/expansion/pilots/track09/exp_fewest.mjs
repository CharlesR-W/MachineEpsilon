// E5: FEWEST NEW ENTRIES. Bureau charge (true-fill sparse Cholesky + two solves) for many numberings.
import * as L from './lib.mjs';
import { fromEdges, triNetEdges, scramble } from './exp_renumber.mjs';

/** Minimum degree with ties broken by a rng (or lowest index). */
export function minDegreeTies(adj0, rng) {
  const n = adj0.length, adj = adj0.map((s) => new Set(s)), alive = new Array(n).fill(true), order = [];
  for (let t = 0; t < n; t++) {
    let best = [], bd = Infinity;
    for (let i = 0; i < n; i++) if (alive[i]) { const d = adj[i].size; if (d < bd) { bd = d; best = [i]; } else if (d === bd) best.push(i); }
    const v = rng ? best[rng.int(0, best.length - 1)] : best[0];
    order.push(v); alive[v] = false;
    const nb = [...adj[v]];
    for (const a of nb) { adj[a].delete(v); for (const b of nb) if (a !== b) adj[a].add(b); }
  }
  return order;
}
/** Minimum fill (deficiency) greedy. */
export function minFill(adj0) {
  const n = adj0.length, adj = adj0.map((s) => new Set(s)), alive = new Array(n).fill(true), order = [];
  for (let t = 0; t < n; t++) {
    let best = -1, bf = Infinity;
    for (let i = 0; i < n; i++) if (alive[i]) {
      const nb = [...adj[i]]; let f = 0;
      for (let x = 0; x < nb.length; x++) for (let y = x + 1; y < nb.length; y++) if (!adj[nb[x]].has(nb[y])) f++;
      if (f < bf || (f === bf && adj[i].size < adj[best].size)) { bf = f; best = i; }
    }
    order.push(best); alive[best] = false;
    const nb = [...adj[best]];
    for (const a of nb) { adj[a].delete(best); for (const b of nb) if (a !== b) adj[a].add(b); }
  }
  return order;
}
export const staticDegree = (adj) => L.identity(adj.length).sort((a, b) => adj[a].length - adj[b].length || a - b);
/** Nested dissection by BFS levels: middle level of a pseudo-peripheral level structure numbered last, recursively. */
export function levelND(adj, minSize = 8) {
  const order = [];
  function rec(nodes) {
    if (nodes.length <= minSize) { // reverse bfs inside
      const set = new Set(nodes), sub = nodes.map((v) => adj[v].filter((u) => set.has(u)));
      const idx = new Map(nodes.map((v, k) => [v, k])), subAdj = sub.map((s) => s.map((u) => idx.get(u)));
      L.rcm(subAdj, L.pseudoPeripheral(subAdj, 0)).forEach((k) => order.push(nodes[k])); return;
    }
    const set = new Set(nodes), idx = new Map(nodes.map((v, k) => [v, k]));
    const subAdj = nodes.map((v) => adj[v].filter((u) => set.has(u)).map((u) => idx.get(u)));
    // components
    const comp = new Array(nodes.length).fill(-1); let nc = 0;
    for (let s = 0; s < nodes.length; s++) if (comp[s] < 0) { const q = [s]; comp[s] = nc; for (let h = 0; h < q.length; h++) for (const u of subAdj[q[h]]) if (comp[u] < 0) { comp[u] = nc; q.push(u); } nc++; }
    if (nc > 1) { for (let c = 0; c < nc; c++) rec(nodes.filter((_, k) => comp[k] === c)); return; }
    const pp = L.pseudoPeripheral(subAdj, 0), lev = L.levels(subAdj, pp), depth = Math.max(...lev);
    if (depth < 2) { rec.leaf = true; L.rcm(subAdj, pp).forEach((k) => order.push(nodes[k])); return; }
    const mid = Math.floor(depth / 2);
    rec(nodes.filter((_, k) => lev[k] < mid)); rec(nodes.filter((_, k) => lev[k] > mid));
    nodes.filter((_, k) => lev[k] === mid).forEach((v) => order.push(v));
  }
  rec(L.identity(adj.length));
  return order;
}
function ninePointEdges(m) { const id = (i, j) => i * m + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) for (const [di, dj] of [[0, 1], [1, -1], [1, 0], [1, 1]]) { const a = i + di, b = j + dj; if (a < m && b >= 0 && b < m) e.push([id(i, j), id(a, b)]); } return e; }
function gridEdges(m, mc = m) { const id = (i, j) => i * mc + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) { if (j + 1 < mc) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]); } return e; }
function wheelEdges(k) { const e = []; for (let i = 0; i < k; i++) { e.push([k, i]); e.push([i, (i + 1) % k]); } return e; }

if (import.meta.url === `file://${process.argv[1]}`) {
const rng = L.makeRng('fewest');
const cases = {
  'wheel 8': fromEdges(9, wheelEdges(8), rng), 'grid 3x3': fromEdges(9, gridEdges(3), rng), 'grid 4x4': fromEdges(16, gridEdges(4), rng),
  'tri net 6x6': fromEdges(36, triNetEdges(rng, 6), rng),
  'tri net 14x14': fromEdges(196, triNetEdges(rng, 14), rng), 'tri net 14x14 (b)': fromEdges(196, triNetEdges(rng, 14), rng),
  'tri net 12x18': fromEdges(216, triNetEdges(rng, 12, 18), rng), 'tri net 18x18': fromEdges(324, triNetEdges(rng, 18), rng),
  '9-point 14x14': fromEdges(196, ninePointEdges(14), rng), '9-point 16x16': fromEdges(256, ninePointEdges(16), rng), 'grid 16x16': fromEdges(256, gridEdges(16), rng),
};
for (const [name, A0] of Object.entries(cases)) {
  const A = scramble(rng, A0), n = A.length, adj = L.adjacency(A), pp = L.pseudoPeripheral(adj, 0);
  let md0 = 0; for (let i = 0; i < n; i++) if (adj[i].length < adj[md0].length) md0 = i;
  const res = { given: L.identity(n), 'rcm(pp)': L.rcm(adj, pp), 'rev bfs(mindeg)': L.bfs(adj, md0).reverse(), 'static degree': staticDegree(adj), 'level ND': levelND(adj),
    'min degree': L.minDegree(adj), 'min fill': minFill(adj) };
  const tieRuns = Array.from({ length: 20 }, (_, t) => L.stats(A, minDegreeTies(adj, L.makeRng('ties' + t))).charge);
  const base = L.stats(A, res['rcm(pp)']).charge;
  console.log(`\n== ${name} (n = ${n}, nnz(A) = ${A.flat().filter((v) => v).length})`);
  for (const [k, p] of Object.entries(res)) { const s = L.stats(A, p); console.log('  ', k.padEnd(16), 'nnzL', String(s.nnzL).padStart(6), 'fill', String(s.nnzL - (A.flat().filter((v) => v).length + n) / 2).padStart(6), 'charge', String(s.charge).padStart(8), 'vs rcm', (s.charge / base).toFixed(2)); }
  console.log('   min degree, random ties (20): best', Math.min(...tieRuns), 'worst', Math.max(...tieRuns), 'worst vs rcm', (Math.max(...tieRuns) / base).toFixed(2));
}
}
