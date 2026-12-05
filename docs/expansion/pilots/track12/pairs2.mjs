import * as T from './track.mjs';
import * as P from './solutions.mjs';
const adv = (B, dust, n = 1024, big = 1000, small = 0.499) => Array.from({ length: n }, (_, i) => {
  if (i === 0) return big; let p = 1; while (p * B <= n) { if (i % p === 0 && Math.floor(i / p) % B !== 0 && Math.floor(i / (p * B)) === 0) return small; p *= B; } return dust; });
// general B-ary tree in old syntax: levels until one value, sequential within a node
const tree = (B) => `for i = 1 to n\n  w[i] = v[i]\nm = n\nwhile m > 1\n  h = 0\n  i = 1\n  while i <= m\n    t = w[i]\n    for j = i + 1 to min(i + ${B - 1}, m)\n      t = t + w[j]\n    h = h + 1\n    w[h] = t\n    i = i + ${B}\n  m = h\ns = w[1]\n`;
const blk = (B) => `s = 0\nnb = 0\ni = 1\nwhile i <= n\n  t = 0\n  for j = i to min(i + ${B - 1}, n)\n    t = t + v[j]\n  nb = nb + 1\n  w[nb] = t\n  i = i + ${B}\nfor j = 1 to nb\n  s = s + w[j]\n`;
const dust = Number(process.argv[2] || 1e-10);
const extra = [8, 16, 32].map((B) => ({ name: `built for ${B}`, v: adv(B, dust) }));
const decks = [...T.pairsDecks(), ...extra];
const job = T.makePairs(decks);
const sols = { intended: P.PAIRS.intended, naive: P.PAIRS.naive, 'copy, then halve': P.PAIRS['copy, then halve the list repeatedly'] };
for (const B of [3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 20, 24, 32, 48, 64]) sols[`tree, fan-out ${B}`] = tree(B);
for (const B of [16, 32, 64]) sols[`blocks of ${B} (two levels)`] = blk(B);
for (const [nm, src] of Object.entries(sols)) {
  const r = T.runIt(job, { pairsum: src }); if (r.compile) { console.log(nm, r.compile); continue; }
  const ex = r.decks.filter((d) => d.name.startsWith('built')).map((d) => (d.fault ? d.fault.kind : d.error.toFixed(2)));
  const bad = r.decks.filter((d) => !d.ok && !d.name.startsWith('built')).map((d) => `${d.name}: ${d.fault ? d.fault.kind : d.error.toFixed(2)}`);
  console.log(nm.padEnd(28), r.passed ? 'PASS' : 'fail', 'built for 8/16/32:', ex.join(' '), bad.length ? '| other: ' + bad.join('; ') : '');
}
