// E7b: diagonal helper and helper-only corrections, per-unknown cap check.
import * as L from './lib.mjs';
import * as H from './exp_helper.mjs';
const r6 = (x) => L.round(x, 6);
const rng = L.makeRng('helper');
const decks = [
  H.makeDeck('even plate 12 x 12', H.plateA(12, 12, () => 1), rng),
  H.makeDeck('copper inlay 16 x 16', H.plateA(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1)), rng),
  H.makeDeck('patchwork 16 x 16', H.plateA(16, 16, ((K) => (i, j) => K[i][j])(Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => r6(10 ** rng.uniform(-1, 1)))))), rng),
  H.makeDeck('long strip 8 x 40', H.plateA(8, 40, () => 1), rng),
  H.makeDeck('layers 20 x 20', H.plateA(20, 20, (i) => (i % 4 < 2 ? 1 : 30)), rng),
];
const tol = 1e-8;
// diagonal of A by searching each row's list (integer work is free)
const DIAG = `for i = 1 to n
  for k = rowstart[i] to rowstart[i+1] - 1
    if col[k] == i
      d[i] = val[k]
`;
const JPCG = H.PCG(tol).replace('x[:] = 0\n', 'x[:] = 0\n' + DIAG).replaceAll('helpz(lstart, lcol, lval, r, z)', 'z[:] = r\nfor i = 1 to n\n  z[i] = z[i] / d[i]').replace(/\n  z\[:\] = r\nfor i = 1 to n\n  z\[i\] = z\[i\] \/ d\[i\]/, '\n  z[:] = r\n  for i = 1 to n\n    z[i] = z[i] / d[i]');
const job = H.solveJob(decks);
job.routines[0].params.push(L.decl('d', 'vector', ['n'], 'scratch'));
job.limits = { stepsPerTest: 4e7 };
for (const [name, src] of [['diagonal helper (CG)', JPCG], ['helper corrections only', H.RICH(tol)]]) {
  const r = L.runJob(job, { helpsolve: src, helpz: H.HELPZ }, { library: H.listLib });
  console.log(`\n${name}: passed ${r.passed} time ${r.time} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(22), 'ok', String(d.ok).padEnd(5), 'cycles', String(d.cycles).padStart(9), 'per unknown', Math.round(d.cycles / decks[d.index].dims.n), d.quantity == null ? '' : 'true |r|/|b| ' + d.quantity.toExponential(2), d.fault ? d.fault.message.slice(0, 70) : '');
}
