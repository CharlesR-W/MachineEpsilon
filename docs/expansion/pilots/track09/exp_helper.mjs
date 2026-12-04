// E7: HELPER. CG, CG with the Bureau's helper L (L·Lᵀ ≈ A), corrections with the helper alone; engine, 6 digits.
import * as L from './lib.mjs';
import * as P from './progs.mjs';

const r6 = (x) => L.round(x, 6);
export const lowerCSR1 = (Lm) => {      // rows of L, columns increasing, diagonal last; 1-based
  const st = [1], c = [], v = [];
  Lm.forEach((row, i) => { for (let j = 0; j <= i; j++) if (row[j] !== 0 || j === i) { c.push(j + 1); v.push(row[j]); } st.push(c.length + 1); });
  return { lstart: st, lcol: c, lval: v };
};
/** IC(0) in float64 on the lower pattern of A (with diagonal shift alpha·diag); null on breakdown. */
export function ic0(A, alpha = 0) {
  const n = A.length, Lm = L.zeros(n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    if (A[i][j] === 0 && i !== j) continue;
    let s = A[i][j] * (i === j ? 1 + alpha : 1);
    for (let k = 0; k < j; k++) s -= Lm[i][k] * Lm[j][k];
    if (i === j) { if (!(s > 0)) return null; Lm[i][i] = Math.sqrt(s); } else Lm[i][j] = s / Lm[j][j];
  }
  return Lm;
}
export const HELPZ = `for i = 1 to n
  s = r[i]
  for k = lstart[i] to lstart[i+1] - 2
    s -= lval[k] * z[lcol[k]]
  z[i] = s / lval[lstart[i+1] - 1]
for i = n downto 1
  z[i] = z[i] / lval[lstart[i+1] - 1]
  for k = lstart[i] to lstart[i+1] - 2
    z[lcol[k]] -= lval[k] * z[i]
`;
export const PCG = (tol) => `x[:] = 0
r[:] = b
bb = dot(b, b)
helpz(lstart, lcol, lval, r, z)
p[:] = z
rz = dot(r, z)
for it = 1 to 2000
  if dot(r, r) <= ${tol} * bb
    return
  listmul(rowstart, col, val, p, w)
  alpha = rz / dot(p, w)
  x[:] = x + alpha * p
  r[:] = r - alpha * w
  helpz(lstart, lcol, lval, r, z)
  rn = dot(r, z)
  p[:] = z + (rn / rz) * p
  rz = rn
`;
export const CG = (tol) => `x[:] = 0
r[:] = b
bb = dot(b, b)
p[:] = r
rr = bb
for it = 1 to 4000
  if rr <= ${tol} * bb
    return
  listmul(rowstart, col, val, p, w)
  alpha = rr / dot(p, w)
  x[:] = x + alpha * p
  r[:] = r - alpha * w
  rn = dot(r, r)
  p[:] = r + (rn / rr) * p
  rr = rn
`;
// corrections with the helper alone: x <- x + M^-1 (b - A x)
export const RICH = (tol) => `x[:] = 0
bb = dot(b, b)
for it = 1 to 4000
  listmul(rowstart, col, val, x, w)
  r[:] = b - w
  if dot(r, r) <= ${tol} * bb
    return
  helpz(lstart, lcol, lval, r, z)
  x[:] = x + z
`;
// diagonal helper: z = r / diag (read from L's diagonal squared is not available; uses A's diagonal through the lists)
export const JACOBI_PCG = (tol) => PCG(tol).replaceAll('helpz(lstart, lcol, lval, r, z)', 'for i = 1 to n\n  z[i] = r[i] / (lval[lstart[i+1] - 1] * lval[lstart[i+1] - 1])').replace(/\n(for i = 1 to n\n  z\[i\])/g, '\n$1').replace(/\n  (for i = 1 to n\n)  (z\[i\] = .*)\n/g, (m) => m);

export const listsP = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in')];
export const helperP = [L.decl('lstart', 'vector', ['n+1'], 'in', 'int'), L.decl('lcol', 'vector', ['nl'], 'in', 'int'), L.decl('lval', 'vector', ['nl'], 'in')];
export const LISTJOB = { id: 'lists', precision: 6, features: ['vector'], library: [], dims: ['n', 'nz'], routines: [{ name: 'listmul', params: [...listsP, L.decl('x', 'vector', ['n'], 'in'), L.decl('y', 'vector', ['n'], 'out')] }], tests: () => [], check: () => true };
export const listLib = { listmul: { source: P.LISTMUL, job: LISTJOB } };
export function solveJob(decks, tolCheck = 1e-3) {
  return {
    id: 'helper', precision: 6, features: ['vector'], library: ['listmul'], dims: ['n', 'nz', 'nl'],
    routines: [
      { name: 'helpsolve', params: [...listsP, ...helperP, L.decl('b', 'vector', ['n'], 'in'), L.decl('x', 'vector', ['n'], 'out'), L.decl('r', 'vector', ['n'], 'scratch'), L.decl('p', 'vector', ['n'], 'scratch'), L.decl('w', 'vector', ['n'], 'scratch'), L.decl('z', 'vector', ['n'], 'scratch')] },
      { name: 'helpz', params: [...helperP, L.decl('r', 'vector', ['n'], 'in'), L.decl('z', 'vector', ['n'], 'out')] },
    ],
    tests: () => decks,
    check(test, mem, info) {
      const A = test.A, b = info.loaded.b, x = mem.x;
      const r = L.ref.residual(A, x, b);
      return { quantity: L.ref.norm2(r) / L.ref.norm2(b), tolerance: tolCheck };
    },
    limits: { stepsPerTest: 2e7 },
  };
}
/** Plate m×mc with conductances from fn, natural numbering. */
export function plateA(m, mc, fn) { return L.gridLaplacian(m, (i, j, a, b) => (a === i && b === j ? fn(i, j) : (fn(i, j) + fn(a, b)) / 2), mc).map((r) => r.map(r6)); }
export function makeDeck(name, A, rng, extra = {}) {
  const n = A.length, c = L.toCSR1(A);
  const Lm = extra.Lm || ic0(A, extra.alpha || 0);
  const lc = lowerCSR1(Lm.map((r) => r.map(r6)));
  const b = extra.b || Array.from({ length: n }, () => r6(rng.uniform(-1, 1)));
  return { name, dims: { n, nz: c.col.length, nl: lc.lcol.length }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, ...lc, b }, A };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rng = L.makeRng('helper');
  const decks = [
    makeDeck('even plate 12 x 12', plateA(12, 12, () => 1), rng),
    makeDeck('copper inlay 16 x 16', plateA(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1)), rng),
    makeDeck('patchwork 16 x 16', plateA(16, 16, ((K) => (i, j) => K[i][j])(Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => r6(10 ** rng.uniform(-1, 1)))))), rng),
    makeDeck('long strip 8 x 40', plateA(8, 40, () => 1), rng),
    makeDeck('layers 20 x 20', plateA(20, 20, (i) => (i % 4 < 2 ? 1 : 30)), rng),
  ];
  for (const d of decks) { const e = L.ref.symEig(d.A).values; console.log(d.name.padEnd(22), 'n', d.dims.n, 'nz', d.dims.nz, 'nl', d.dims.nl, 'kappa', (e[e.length - 1] / e[0]).toExponential(2)); }
  const tol = 1e-8;   // on r·r: |r| <= 1e-4 |b|
  for (const [name, src] of [['CG', CG(tol)], ['CG with helper', PCG(tol)], ['helper corrections only', RICH(tol)]]) {
    const r = L.runJob(solveJob(decks), { helpsolve: src, helpz: HELPZ }, { library: listLib });
    console.log(`\n${name}: passed ${r.passed} time ${r.time} ${r.errors.map((e) => e.message).join(';')}`);
    for (const d of r.decks) console.log('  ', d.name.padEnd(22), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(9), 'true |r|/|b|', d.quantity.toExponential(2), d.fault ? d.fault.message.slice(0, 50) : '');
  }
}
