// E5b: FEWEST NEW ENTRIES in the engine. The player's routine order(...) writes a numbering p (1-based in today's syntax);
// the Bureau's native bureausolve(p, b, x) factors and solves in that numbering and charges the true-fill cost.
import * as L from './lib.mjs';
import { fromEdges, triNetEdges, scramble } from './exp_renumber.mjs';
const rng = L.makeRng('fewest-engine');
const r6 = (x) => L.round(x, 6);
function wheelEdges(k) { const e = []; for (let i = 0; i < k; i++) { e.push([k, i]); e.push([i, (i + 1) % k]); } return e; }
const mk = (name, A0) => { const A = scramble(rng, A0), n = A.length, c = L.toCSR1(A), adj = L.adjacency(A);
  const rc = L.stats(A, L.rcm(adj, L.pseudoPeripheral(adj, 0))).charge;
  return { name, dims: { n, nz: c.col.length }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))) }, A, rcmCharge: rc, cycleCap: Math.round(0.75 * rc) }; };
const decks = [mk('wheel of 8', fromEdges(9, wheelEdges(8), rng)), mk('net 6 x 6', fromEdges(36, triNetEdges(rng, 6), rng)),
  mk('survey net 14 x 14', fromEdges(196, triNetEdges(rng, 14), rng)), mk('second net 14 x 14', fromEdges(196, triNetEdges(rng, 14), rng)), mk('survey net 18 x 18', fromEdges(324, triNetEdges(rng, 18), rng))];
for (const d of decks.slice(0, 2)) d.cycleCap = Math.round(1.5 * L.stats(d.A, L.minDegree(L.adjacency(d.A))).charge);   // rung decks: 1.5 x least degree
if (process.env.V2) { // RENUMBER's intended v2 numbering (pseudo-peripheral start, reversed BFS in list order) on these decks
  const v2 = (A) => { const n = A.length, nb = A.map((r, i) => r.map((v, j) => (v !== 0 && j !== i ? j : -1)).filter((j) => j >= 0)), deg = (i) => nb[i].length;
    let s0 = 0, depth = -1;
    for (let round = 0; round < n; round++) { const lev = new Array(n).fill(0), q = [s0]; lev[s0] = 1;
      for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!lev[j]) { lev[j] = lev[q[h]] + 1; q.push(j); }
      const d = lev[q[q.length - 1]]; if (d <= depth) break; depth = d; let c = q[q.length - 1]; for (const j of q) if (lev[j] === d && deg(j) < deg(c)) c = j; s0 = c; }
    const seen = new Array(n).fill(false), q = [s0]; seen[s0] = true;
    for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!seen[j]) { seen[j] = true; q.push(j); }
    return q.reverse(); };
  for (const d of decks) { const c = L.stats(d.A, v2(d.A)).charge; console.log('V2', d.name.padEnd(22), 'charge', c, 'of RCM', (c / d.rcmCharge).toFixed(2), 'cap', d.cycleCap, c > d.cycleCap ? 'OVER' : 'under'); }
  process.exit(0);
}
const charges = {};
const natives = { bureausolve: { params: [L.decl('p', 'vector', ['n'], 'in', 'int'), L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out')],
  cost(io) { const p = []; for (let k = 1; k <= io.dims.n; k++) p.push(io.args.p.get(k) - 1); const seen = new Set(p);
    if (seen.size !== p.length || p.some((v) => v < 0 || v >= p.length)) return 0; const c = L.stats(io.test.A, p).charge; charges[io.test.name] = c; return c; },
  run(io) { const n = io.dims.n, p = []; for (let k = 1; k <= n; k++) p.push(io.args.p.get(k) - 1);
    if (new Set(p).size !== n || p.some((v) => v < 0 || v >= n)) { io.fault('p is not a numbering: every unknown must appear once'); return; }
    const b = []; for (let k = 1; k <= n; k++) b.push(io.args.b.get(k)); const x = L.ref.solve(io.test.A, b); x.forEach((v, i) => io.args.x.set(i + 1, v)); } } };
// intended: least degree first, on an explicit table of who is joined to whom (g), degrees kept up to date
const MINDEG = `for i = 1 to n
  for k = rowstart[i] to rowstart[i+1] - 1
    if col[k] != i
      g[i, col[k]] = 1
  deg[i] = rowstart[i+1] - rowstart[i] - 1
for t = 1 to n
  v = 0
  for i = 1 to n
    if e[i] == 0
      if v == 0
        v = i
      else if deg[i] < deg[v]
        v = i
  p[t] = v
  e[v] = 1
  m = 0
  for j = 1 to n
    if g[v, j] == 1 and e[j] == 0
      m += 1
      nb[m] = j
  for a = 1 to m
    deg[nb[a]] -= 1
    for c = a + 1 to m
      if g[nb[a], nb[c]] == 0
        g[nb[a], nb[c]] = 1
        g[nb[c], nb[a]] = 1
        deg[nb[a]] += 1
        deg[nb[c]] += 1
`;
const GIVEN = `for t = 1 to n\n  p[t] = t\n`;
const params = [...[L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in')],
  L.decl('p', 'vector', ['n'], 'out', 'int'), L.decl('g', 'matrix', ['n', 'n'], 'scratch', 'int'), L.decl('deg', 'vector', ['n'], 'scratch', 'int'), L.decl('e', 'vector', ['n'], 'scratch', 'int'), L.decl('nb', 'vector', ['n'], 'scratch', 'int')];
const memory = [...params, L.decl('b', 'vector', ['n'], 'inout'), L.decl('x', 'vector', ['n'], 'inout')];
function* driver(ctx) { yield* ctx.call('order'); yield* ctx.call('bureausolve'); }
const check = (test, mem, info) => ({ quantity: L.ref.scaledResidual(test.A, mem.x, info.loaded.b), tolerance: 1e-4 });
for (const d of decks) { const adj = L.adjacency(d.A); let md0 = 0; for (let i = 0; i < d.A.length; i++) if (adj[i].length < adj[md0].length) md0 = i;
  console.log(d.name.padEnd(20), 'n', d.dims.n, 'charge: given', L.stats(d.A, L.identity(d.A.length)).charge, 'rcm', d.rcmCharge, 'rev bfs(fewest)', L.stats(d.A, L.bfs(adj, md0).reverse()).charge, 'min degree (JS)', L.stats(d.A, L.minDegree(adj)).charge, 'cap', d.cycleCap); }
for (const [name, src] of [['least degree (intended)', MINDEG], ['as given', GIVEN]]) {
  const r = L.run({ dims: ['n', 'nz'], routines: [{ name: 'order', params }], memory, decks, check, driver, natives, sources: { order: src } });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(20), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(7), `(${(100 * d.cycles / decks[d.index].cycleCap).toFixed(0)}% of cap)`, 'steps', String(d.steps).padStart(8), 'ERR', d.error?.toExponential(2), d.fault ? d.fault.message.slice(0, 60) : '');
}
// controls on these same decks (float64 symbolic charge, relative to RCM)
const F = await import('./exp_fewest.mjs');
for (const d of decks) { const adj = L.adjacency(d.A), A = d.A, base = d.rcmCharge; let md0 = 0; for (let i = 0; i < A.length; i++) if (adj[i].length < adj[md0].length) md0 = i;
  const ties = Array.from({ length: 20 }, (_, t) => L.stats(A, F.minDegreeTies(adj, L.makeRng('ties' + t))).charge);
  const rel = (p) => (L.stats(A, p).charge / base).toFixed(2);
  console.log(d.name.padEnd(20), 'MD', rel(L.minDegree(adj)), 'MD worst tie', (Math.max(...ties) / base).toFixed(2), 'min fill', rel(F.minFill(adj)), 'level ND', rel(F.levelND(adj)), 'static degree', rel(F.staticDegree(adj)), 'rev bfs(fewest)', rel(L.bfs(adj, md0).reverse()), 'cap', (d.cycleCap / base).toFixed(2), 'nnzL MD vs RCM', L.stats(A, L.minDegree(adj)).nnzL, L.stats(A, L.rcm(adj, L.pseudoPeripheral(adj, 0))).nnzL);
}
