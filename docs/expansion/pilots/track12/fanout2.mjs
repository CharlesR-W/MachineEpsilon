// Round 2: B-ary trees (any B) on the shipped TAKINGS decks at 0.8 %, through the engine.
import * as T from './track.mjs'; import * as P from './solutions.mjs';
for (const B of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 24, 32, 64]) {
  const src = P.PAIRS['tree, fan-out 4'].replace('i + 3, m', `i + ${B - 1}, m`).replace('i = i + 4', `i = i + ${B}`);
  const r = T.runIt(T.pairs, { pairsum: src }, {}); const bad = r.decks.filter((d) => !d.ok);
  const w = r.decks.reduce((a, d) => (d.error > a.error ? d : a), { error: -1 });
  console.log(`fan-out ${B}`.padEnd(12), r.passed ? 'PASS' : 'fail', 'worst', w.error.toFixed(3), `[${w.name}]`, bad.length, 'decks failed');
}
