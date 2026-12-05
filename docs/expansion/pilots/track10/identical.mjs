// Are two programs' final arrays digit-for-digit identical on every deck? (reordering without regrouping)
import { JobSession, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import * as T from './track10.mjs';
const pairs = [
  ['panels', 'intended', 'naive: 1.6 factor (right-looking)', ['A', 'p']],
  ['panels', 'panels of 4', 'naive: 1.6 factor (right-looking)', ['A', 'p']],
  ['panels', 'panels of 8, product formed first', 'naive: 1.6 factor (right-looking)', ['A', 'p']],
  ['productOfTables', 'intended', 'naive: 10.3 eight on all of B (rows of B)', ['C']],
  ['productOfTables', 'squares of 8', 'naive: 10.3 eight on all of B (rows of B)', ['C']],
  ['productOfTables', 'dot with a column of B', 'naive: 10.3 eight on all of B (rows of B)', ['C']],
  ['rowsOrColumns', 'intended', 'naive: down each column', ['c']],
  ['rowsOrColumns', 'snake: down, then up', 'naive: down each column', ['c']],
];
const finalArrays = (J, src, names) => {
  const s = new JobSession(J, src, {});
  return s.decks.map((d, i) => { const run = s.startDeck(i, {}); run.run({}); return names.map((nm) => JSON.stringify(run.arrays.get(nm).toPlain())).join('|'); });
};
for (const [job, a, b, names] of pairs) {
  const J = T[job];
  const A = finalArrays(J, J.programs[a].src, names), B = finalArrays(J, J.programs[b].src, names);
  const same = A.map((x, i) => x === B[i]);
  console.log(`${job}: '${a}' vs '${b}': identical on ${same.filter(Boolean).length} of ${same.length} decks`);
}
