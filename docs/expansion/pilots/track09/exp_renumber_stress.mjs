// E3c: RENUMBER v2 (pseudo-peripheral start, reversed BFS in list order) against ns = 1.7 x RCM profile, random connected graphs.
import * as L from './lib.mjs';
import { fromEdges, triNetEdges, feederEdges, scramble } from './exp_renumber.mjs';
const rng = L.makeRng('ren-stress');
function v2(A) { // JS transcription of the order-code program (CSR order = column order of the scrambled matrix)
  const n = A.length, nb = A.map((r, i) => r.map((v, j) => (v !== 0 && j !== i ? j : -1)).filter((j) => j >= 0)), deg = (i) => nb[i].length;
  let s0 = 0, depth = -1;
  for (let round = 0; round < n; round++) {
    const lev = new Array(n).fill(0), q = [s0]; lev[s0] = 1;
    for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!lev[j]) { lev[j] = lev[q[h]] + 1; q.push(j); }
    const d = lev[q[q.length - 1]]; if (d <= depth) break; depth = d;
    let c = q[q.length - 1]; for (const j of q) if (lev[j] === d && deg(j) < deg(c)) c = j; s0 = c;
  }
  const seen = new Array(n).fill(false), q = [s0]; seen[s0] = true;
  for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!seen[j]) { seen[j] = true; q.push(j); }
  return q.reverse();
}
function geo(n) { const P = Array.from({ length: n }, () => [rng.next(), rng.next()]), e = []; const r = Math.sqrt(2.2 / n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]) < r) e.push([i, j]);
  for (let i = 1; i < n; i++) e.push([i - 1, i].map((x) => x)); return e; } // chain keeps it connected
const ratios = [];
for (let t = 0; t < 200; t++) {
  const kind = t % 4; let A;
  if (kind === 0) { const m = rng.int(4, 18); A = fromEdges(m * m, triNetEdges(rng, m), rng); }
  else if (kind === 1) { const m = rng.int(4, 18), id = (i, j) => i * m + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { if (j + 1 < m) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]); } const k = rng.int(1, 3); for (let l = 0; l < k; l++) e.push([rng.int(0, m * m - 1), m * m + l]); A = fromEdges(m * m + k, e, rng); }
  else if (kind === 2) { const f = feederEdges(rng, rng.int(2, 5), rng.int(1, 3), 3); A = fromEdges(f.n, f.e, rng); }
  else { A = fromEdges(rng.int(30, 300), [], rng); const n = A.length; A = fromEdges(n, geo(n), rng); }
  if (A.length > 400) continue;
  A = scramble(rng, A); const adj = L.adjacency(A), rcm = L.profile(L.permute(A, L.rcm(adj, L.pseudoPeripheral(adj, 0))));
  ratios.push({ r: L.profile(L.permute(A, v2(A))) / Math.ceil(1.7 * rcm), kind, n: A.length });
}
const over = ratios.filter((x) => x.r > 1), worst = ratios.reduce((a, b) => (b.r > a.r ? b : a));
console.log('graphs', ratios.length, 'over ns', over.length, 'worst use', worst.r.toFixed(2), 'kind', worst.kind, 'n', worst.n, 'share above 0.7', ratios.filter((x) => x.r > 0.7).length);
