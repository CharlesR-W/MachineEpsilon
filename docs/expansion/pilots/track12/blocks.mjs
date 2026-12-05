import * as T from './track.mjs';
const blk = (B) => `s = 0\nnb = 0\ni = 1\nwhile i <= n\n  t = 0\n  for j = i to min(i + ${B - 1}, n)\n    t = t + v[j]\n  nb = nb + 1\n  w[nb] = t\n  i = i + ${B}\nfor j = 1 to nb\n  s = s + w[j]\n`;
// three levels: blocks of B, block sums in blocks of B, then those
const blk3 = (B) => `nb = 0\ni = 1\nwhile i <= n\n  t = 0\n  for j = i to min(i + ${B - 1}, n)\n    t = t + v[j]\n  nb = nb + 1\n  w[nb] = t\n  i = i + ${B}\nm = 0\ni = 1\nwhile i <= nb\n  t = 0\n  for j = i to min(i + ${B - 1}, nb)\n    t = t + w[j]\n  m = m + 1\n  w[m] = t\n  i = i + ${B}\ns = 0\nfor j = 1 to m\n  s = s + w[j]\n`;
const decksFor = (seed, k) => T.pairsDecks(seed, k);
for (const [nm, src] of [...[4, 8, 16, 32, 64].map((B) => [`blocks of ${B}`, blk(B)]), ...[4, 8, 10].map((B) => [`three levels, blocks of ${B}`, blk3(B)])]) {
  const r = T.runIt(T.pairs, { pairsum: src }); const bad = r.decks.filter((d) => !d.ok);
  const w = Math.max(...r.decks.map((d) => (Number.isFinite(d.error) ? d.error : 0)));
  // also over 200 random streams
  const R = T.runIt(T.makePairs(decksFor('pairs-cal', 200).slice(5)), { pairsum: src }); const wr = Math.max(...R.decks.map((d) => (Number.isFinite(d.error) ? d.error : 0)));
  console.log(nm.padEnd(28), r.passed ? 'PASS' : 'fail', 'worst', w.toFixed(3), bad.map((d) => `${d.name}: ${d.fault ? d.fault.kind : d.error.toFixed(2)}`).join('; '), '| 200 random worst', wr.toFixed(3));
}
