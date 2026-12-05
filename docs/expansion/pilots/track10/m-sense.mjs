// How the separation between the intended program and its best control depends on the miss cost M.
import { pilot } from './harness.mjs';
import * as T from './track10.mjs';
const cases = [
  ['rowsOrColumns', 'long ledger', 'snake: down, then up'],
  ['rowsOrColumns', 'long ledger', 'four registers per group of columns'],
  ['turnTheTable', 'square, 64', 'snake: along the rows of A, alternate direction'],
  ['eightAtOnce', 'full size, 24', 'one column at a time, snake'],
  ['eightAtOnce', 'full size, 24', 'two columns at a time'],
  ['productOfTables', 'full size, 24', 'ikj, snake (k direction alternates by row)'],
  ['productOfTables', 'full size, 24', 'bands of 2 rows of C'],
  ['panels', 'full size, 32', 'right-looking, fused, snake (row direction alternates by step)'],
  ['oneSweep', 'well apart', 'modified twice, fused walks, snake'],
];
for (const M of [20, 40, 100]) {
  console.log(`\nM = ${M}`);
  for (const [job, deck, ctl] of cases) {
    const J = T[job];
    const a = pilot(J, J.programs.intended.src, { W: 8, S: 32, M }, { only: [deck] }).decks[0];
    const b = pilot(J, J.programs[ctl].src, { W: 8, S: 32, M }, { only: [deck] }).decks[0];
    console.log(`${J.id.padEnd(18)} ${deck.padEnd(14)} intended ${String(a.total).padStart(8)}  ${ctl.slice(0, 40).padEnd(40)} ${String(b.total).padStart(8)}  ratio ${(b.total / a.total).toFixed(2)}`);
  }
}
