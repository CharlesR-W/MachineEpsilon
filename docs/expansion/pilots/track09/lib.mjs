// Shared helpers for the Track 9 experiments: sparse patterns, orderings, symbolic fill, engine runs.
import { runJob, ref, makeRng, fp } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
export { runJob, ref, makeRng, fp };

export const round = (x, p) => (x === 0 ? 0 : Number(x.toPrecision(p)));

// ---------------------------------------------------------------- matrices (dense, symmetric, small n)
export const zeros = (n) => Array.from({ length: n }, () => new Array(n).fill(0));

/** Grid Laplacian m×m (Dirichlet edge), optional conductance function c(i1,j1,i2,j2), natural row-by-row numbering. */
export function gridLaplacian(m, cond = () => 1, mc = m) {
  const n = m * mc, A = zeros(n), id = (i, j) => i * mc + j;
  for (let i = 0; i < m; i++) for (let j = 0; j < mc; j++) {
    const k = id(i, j);
    for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const a = i + di, b = j + dj;
      const c = (a < 0 || b < 0 || a >= m || b >= mc) ? cond(i, j, i, j) : cond(i, j, a, b);
      A[k][k] += c;
      if (!(a < 0 || b < 0 || a >= m || b >= mc)) A[k][id(a, b)] = -c;
    }
  }
  return A;
}

export function adjacency(A) {
  const n = A.length;
  return A.map((row, i) => { const s = []; row.forEach((v, j) => { if (j !== i && v !== 0) s.push(j); }); return s; });
}

/** PAP^T for p = new -> old. */
export function permute(A, p) { return p.map((oi) => p.map((oj) => A[oi][oj])); }
export const inversePerm = (p) => { const q = new Array(p.length); p.forEach((o, k) => { q[o] = k; }); return q; };
export const identity = (n) => Array.from({ length: n }, (_, i) => i);
export function shuffle(rng, n) { const p = identity(n); rng.shuffle(p); return p; }

// ---------------------------------------------------------------- profile and symbolic fill
export function profile(A) {
  let s = 0;
  for (let i = 0; i < A.length; i++) { let f = i; for (let j = 0; j < i; j++) if (A[i][j] !== 0) { f = j; break; } s += i - f + 1; }
  return s;
}
export function bandwidth(A) { let b = 0; A.forEach((r, i) => r.forEach((v, j) => { if (v !== 0) b = Math.max(b, Math.abs(i - j)); })); return b; }

/** Symbolic Cholesky of A in its own numbering: column counts (off-diagonal) of L. */
export function colCounts(A) {
  const n = A.length;
  const adj = adjacency(A).map((s) => new Set(s));
  const counts = new Array(n);
  for (let k = 0; k < n; k++) {
    const later = [...adj[k]].filter((j) => j > k);
    counts[k] = later.length;
    for (const a of later) for (const b of later) if (a !== b) adj[a].add(b);
  }
  return counts;
}
/** Pattern of L (lower, incl. diagonal) as boolean matrix. */
export function lPattern(A) {
  const n = A.length;
  const adj = adjacency(A).map((s) => new Set(s));
  const L = Array.from({ length: n }, () => new Array(n).fill(false));
  for (let k = 0; k < n; k++) {
    L[k][k] = true;
    const later = [...adj[k]].filter((j) => j > k);
    for (const a of later) L[a][k] = true;
    for (const a of later) for (const b of later) if (a !== b) adj[a].add(b);
  }
  return L;
}
/** The Bureau's charge for sparse Cholesky + two triangular solves, in engine cycles (mul/add 1, div 4, sqrt 8). */
export function bureauCharge(counts) {
  let c = 0;
  for (const ck of counts) c += 8 + 4 * ck + ck * (ck + 1);   // sqrt, divisions, multiply-subtract pairs
  const nnz = counts.reduce((a, b) => a + b, 0);
  c += 4 * nnz + 8 * counts.length;                            // two solves: mult+sub per entry, a division per row each way
  return c;
}
export const nnzL = (counts) => counts.reduce((a, b) => a + b, 0) + counts.length;

// ---------------------------------------------------------------- orderings (all return p: new -> old)
export function bfs(adj, start, sortByDegree = false) {
  const n = adj.length, seen = new Array(n).fill(false), order = [];
  const comps = [start, ...identity(n)];
  for (const s of comps) {
    if (seen[s]) continue;
    seen[s] = true; order.push(s);
    for (let h = order.length - 1; h < order.length; h++) {
      let nb = adj[order[h]].filter((j) => !seen[j]);
      if (sortByDegree) nb.sort((a, b) => adj[a].length - adj[b].length || a - b);
      for (const j of nb) { if (!seen[j]) { seen[j] = true; order.push(j); } }
    }
  }
  return order;
}
export function levels(adj, start) {
  const n = adj.length, lev = new Array(n).fill(-1); lev[start] = 0; const q = [start];
  for (let h = 0; h < q.length; h++) for (const j of adj[q[h]]) if (lev[j] < 0) { lev[j] = lev[q[h]] + 1; q.push(j); }
  return lev;
}
export function pseudoPeripheral(adj, start = 0) {
  let s = start, ecc = -1;
  for (let t = 0; t < 10; t++) {
    const lev = levels(adj, s), e = Math.max(...lev);
    if (e <= ecc) break;
    ecc = e;
    const last = identity(adj.length).filter((i) => lev[i] === e);
    last.sort((a, b) => adj[a].length - adj[b].length || a - b);
    s = last[0];
  }
  return s;
}
export const rcm = (adj, start) => bfs(adj, start, true).reverse();

/** Greedy minimum degree on the elimination graph (exact degrees), ties to the lowest index. */
export function minDegree(adj0) {
  const n = adj0.length, adj = adj0.map((s) => new Set(s)), alive = new Array(n).fill(true), order = [];
  for (let t = 0; t < n; t++) {
    let best = -1;
    for (let i = 0; i < n; i++) if (alive[i] && (best < 0 || adj[i].size < adj[best].size)) best = i;
    order.push(best); alive[best] = false;
    const nb = [...adj[best]];
    for (const a of nb) { adj[a].delete(best); for (const b of nb) if (a !== b) adj[a].add(b); }
  }
  return order;
}

/** Nested dissection on an m×mc grid numbered row by row: separator line last, recursively; leaves of size <= leaf in band order. */
export function gridND(m, mc, leaf = 4, levelsMax = 99) {
  const order = [];
  function rec(r0, r1, c0, c1, depth) {   // half-open
    const h = r1 - r0, w = c1 - c0;
    if (h <= 0 || w <= 0) return;
    if (h * w <= leaf || depth >= levelsMax) {
      // band order along the shorter side
      if (w <= h) { for (let i = r0; i < r1; i++) for (let j = c0; j < c1; j++) order.push(i * mc + j); }
      else { for (let j = c0; j < c1; j++) for (let i = r0; i < r1; i++) order.push(i * mc + j); }
      return;
    }
    if (h >= w) { const s = r0 + (h >> 1); rec(r0, s, c0, c1, depth + 1); rec(s + 1, r1, c0, c1, depth + 1); for (let j = c0; j < c1; j++) order.push(s * mc + j); }
    else { const s = c0 + (w >> 1); rec(r0, r1, c0, s, depth + 1); rec(r0, r1, s + 1, c1, depth + 1); for (let i = r0; i < r1; i++) order.push(i * mc + s); }
  }
  rec(0, m, 0, mc, 0);
  return order;
}

export function stats(A, p) {
  const B = permute(A, p), counts = colCounts(B);
  return { profile: profile(B), band: bandwidth(B), nnzL: nnzL(counts), charge: bureauCharge(counts) };
}

// ---------------------------------------------------------------- CSR (0-based) and engine helpers
/** Full symmetric (or general) CSR from a dense matrix: rowstart (n+1), col, val. */
export function toCSR(A, lowerOnly = false) {
  const rowstart = [0], col = [], val = [];
  A.forEach((row, i) => { row.forEach((v, j) => { if (v !== 0 && (!lowerOnly || j <= i)) { col.push(j); val.push(v); } }); rowstart.push(col.length); });
  return { rowstart, col, val };
}
/** The same, 1-based (for the engine's old syntax). */
export function toCSR1(A, lowerOnly = false) {
  const c = toCSR(A, lowerOnly);
  return { rowstart: c.rowstart.map((x) => x + 1), col: c.col.map((x) => x + 1), val: c.val };
}
export const decl = (name, kind, shape, mode, type = 'real', extra = {}) => ({ name, kind, type, shape, mode, ...extra });

/** Run a set of old-syntax routines on in-memory decks. */
export function run({ id = 'exp', p = 6, dims = ['n', 'nz'], routines, memory, decks, check, driver, natives, library = [], features = ['vector'], limits = {}, sources, libSources }) {
  const job = { id, precision: p, features, library, dims, routines, memory, natives, tests: () => decks, check: check || (() => ({ error: 0 })), limits };
  if (driver) job.driver = driver;
  const opts = {};
  if (libSources) opts.library = libSources;
  return runJob(job, sources, opts);
}
