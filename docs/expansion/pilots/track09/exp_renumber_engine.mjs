// E3b: RENUMBER in the engine with the player's own envelope routines as library.
import * as L from './lib.mjs';
import * as P from './progs.mjs';
import { fromEdges, triNetEdges, feederEdges, chainEdges, starEdges, scramble, numberings } from './exp_renumber.mjs';

const rng = L.makeRng('renumber');
const r6 = (x) => L.round(x, 6);
const listsP = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in')];
export const ENVJOB = {
  id: 'envelope', precision: 6, features: ['vector'], library: [], dims: ['n', 'nz', 'ns'],
  routines: [
    { name: 'envfactor', params: [...listsP, L.decl('w', 'vector', ['ns'], 'scratch'), L.decl('iw', 'vector', ['n+1'], 'scratch', 'int'), L.decl('jw', 'vector', ['n+1'], 'scratch', 'int')] },
    { name: 'envsolve', params: [L.decl('w', 'vector', ['ns'], 'in'), L.decl('iw', 'vector', ['n+1'], 'in', 'int'), L.decl('jw', 'vector', ['n+1'], 'in', 'int'), L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out')] },
  ],
  tests: () => [], check: () => true,
};
export const envLib = { envfactor: { source: P.ENVFACTOR_IW, job: ENVJOB }, envsolve: { source: P.ENVSOLVE_IW, job: ENVJOB } };

const fe = feederEdges(rng, 4, 3, 3);
function centreLeaf() { const m = 18, id = (i, j) => i * m + j, e = []; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { if (j + 1 < m) e.push([id(i, j), id(i, j + 1)]); if (i + 1 < m) e.push([id(i, j), id(i + 1, j)]); } e.push([id(9, 9), m * m]);
  return scramble(L.makeRng('centreleaf'), fromEdges(m * m + 1, e, null)); }
const v2perm = (A) => { const n = A.length, nb = A.map((r, i) => r.map((v, j) => (v !== 0 && j !== i ? j : -1)).filter((j) => j >= 0)), deg = (i) => nb[i].length;
  let s0 = 0, depth = -1;
  for (let round = 0; round < n; round++) { const lev = new Array(n).fill(0), q = [s0]; lev[s0] = 1;
    for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!lev[j]) { lev[j] = lev[q[h]] + 1; q.push(j); }
    const d = lev[q[q.length - 1]]; if (d <= depth) break; depth = d; let c = q[q.length - 1]; for (const j of q) if (lev[j] === d && deg(j) < deg(c)) c = j; s0 = c; }
  const seen = new Array(n).fill(false), q = [s0]; seen[s0] = true;
  for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (!seen[j]) { seen[j] = true; q.push(j); }
  return q.reverse(); };
// the third review's tree: path 0-12, ten children on vertex 6, forty leaves on the first child, one leaf on each other child; unit weights; scrambled with makeRng('0')
function reviewTree() { const e = []; for (let i = 0; i < 12; i++) e.push([i, i + 1]); let n = 13; const kids = []; for (let k = 0; k < 10; k++) { kids.push(n); e.push([6, n]); n++; }
  for (let l = 0; l < 40; l++) { e.push([kids[0], n]); n++; } for (let k = 1; k < 10; k++) { e.push([kids[k], n]); n++; }
  return scramble(L.makeRng('0'), fromEdges(n, e, null)); }
const cases = [
  ['a chain', scramble(rng, fromEdges(12, chainEdges(12), rng))],
  ['the exchange again', scramble(rng, fromEdges(40, starEdges(40), rng))],
  ['survey net, n = 144', scramble(rng, fromEdges(144, triNetEdges(rng, 12), rng))],
  ['survey net, n = 200', scramble(rng, fromEdges(200, triNetEdges(rng, 10, 20), rng))],
  ['feeders, n = ' + fe.n, scramble(rng, fromEdges(fe.n, fe.e, rng))],
  ['the centre leaf, n = 325', centreLeaf()],
  ...(process.env.TREE ? [['review tree, n = 72', reviewTree()]] : []),
];
const dom = (A) => A.map((r, i) => r.map((v, j) => (i === j ? Math.max(v, r6(1.02 * r.reduce((t, u, k) => (k === i ? t : t + Math.abs(u)), 0))) : v)));
const decks = cases.map(([name, A0]) => { const A = dom(A0);
  const n = A.length, c = L.toCSR1(A), N = numberings(A), best = L.profile(L.permute(A, N['rcm(pp)']));
  const v2p = L.profile(L.permute(A, v2perm(A))); const ns = Math.ceil(Number(process.env.NSX || 1.5) * (process.env.NSRULE === 'max' ? Math.max(best, v2p) : best)); if (process.env.SHOWPROF) console.log('   v2 profile (JS)', name, v2p, 'rcm', best, 'ns', ns);
  return { name, dims: { n, nz: c.col.length, ns }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, b: Array.from({ length: n }, () => r6(rng.uniform(-9, 9))), x: new Array(n).fill(7) }, A, best,
    prof: Object.fromEntries(Object.entries(N).map(([k, p]) => [k, L.profile(L.permute(A, p))])) };
});
for (const d of decks) console.log(d.name.padEnd(20), 'n', d.dims.n, 'nz', d.dims.nz, 'rcm', d.best, 'ns', d.dims.ns, 'given', d.prof.given, 'fwd bfs(mindeg)', d.prof['bfs(mindeg)'], 'rev bfs(mindeg)', d.prof['rev bfs(mindeg)'], `(${(d.prof['rev bfs(mindeg)'] / d.dims.ns * 100).toFixed(0)}% of ns)`);

const job = {
  id: 'renumber', precision: 6, features: ['vector'], library: ['envfactor', 'envsolve'], dims: ['n', 'nz', 'ns'],
  routines: [{ name: 'renumber', params: [...listsP, L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out'),
    L.decl('w', 'vector', ['ns'], 'scratch'), L.decl('iw', 'vector', ['n+1'], 'scratch', 'int'), L.decl('jw', 'vector', ['n+1'], 'scratch', 'int'),
    L.decl('ia', 'vector', ['n+1'], 'scratch', 'int'), L.decl('ja', 'vector', ['nz'], 'scratch', 'int'), L.decl('va', 'vector', ['nz'], 'scratch'),
    L.decl('ka', 'vector', ['n'], 'scratch', 'int'), L.decl('kb', 'vector', ['n'], 'scratch', 'int'), L.decl('u', 'vector', ['n'], 'scratch'), L.decl('v', 'vector', ['n'], 'scratch'), L.decl('p', 'vector', ['n'], 'out', 'int')] }],
  tests: () => decks,
  check: (test, mem, info) => { const n = test.A.length, p = mem.p.map((v) => v - 1); if (new Set(p).size !== n || p.some((v) => !(v >= 0 && v < n))) return { ok: false, message: 'p must list each unknown once' }; const prof = L.profile(L.permute(test.A, p)); if (process.env.SHOWPROF) console.log('      profile of returned p', test.name, prof, (100 * prof / test.dims.ns).toFixed(0) + '%'); if (prof > test.dims.ns) return { ok: false, message: `your numbering needs ${prof} cells; w has ${test.dims.ns}` }; return { quantity: L.ref.scaledResidual(test.A, mem.x, info.loaded.b), tolerance: 1e-4 }; },
};
const addP = (src) => src.replace('i = ka[n + 1 - r]\n', 'i = ka[n + 1 - r]\n  p[r] = i\n').replace('i = ka[r]\n', 'i = ka[r]\n  p[r] = i\n');
const PPHEAD = `# start: repeat breadth-first passes, moving to a far unknown with fewest neighbours, until the depth stops growing
st0 = 1
depth = -1
for round = 1 to n
  for j = 1 to n
    kb[j] = 0
  ka[1] = st0
  kb[st0] = 1
  head = 1
  tail = 1
  while head <= tail
    i = ka[head]
    head += 1
    for k = rowstart[i] to rowstart[i+1] - 1
      j = col[k]
      if kb[j] == 0
        kb[j] = kb[i] + 1
        tail += 1
        ka[tail] = j
  d = kb[ka[tail]]
  if d <= depth
    break
  depth = d
  c = ka[tail]
  for t = 1 to tail
    j = ka[t]
    if kb[j] == d
      if rowstart[j+1] - rowstart[j] < rowstart[c+1] - rowstart[c]
        c = j
  st0 = c
`;
const PPREN = addP(P.RENUMBER).replace(/^# a start[\s\S]*?st0 = i\n/, PPHEAD);
const CHEAT = addP(P.RENUMBER).replace('  p[r] = i\n', '  p[r] = r\n');
for (const [name, src] of [['intended v2 (reverse bfs from a pseudo-peripheral start)', PPREN], ['v1 (reverse bfs from fewest neighbours)', addP(P.RENUMBER)], ['forward bfs', addP(P.RENUMBER_FORWARD)], ['no renumbering', 'for r = 1 to n\n  p[r] = r\n' + P.RENUMBER_NONE], ['good private numbering, returns p = as given', CHEAT]]) {
  const r = L.runJob(job, { renumber: src }, { library: envLib });
  console.log(`\n${name}: passed ${r.passed} time ${r.time} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(20), 'ok', d.ok, 'cycles', String(d.cycles).padStart(7), 'steps', String(d.steps).padStart(7), 'ERR', d.error.toExponential(2), d.fault ? d.fault.message : (d.message || ''));
}
