import * as T from './track.mjs'; import * as P from './solutions.mjs';
const lib = { near: { source: P.NEAR.intended, job: T.nearOne }, recip: { source: P.RECIP.intended, job: T.noDivider }, root: { source: P.ROOT.intended, job: T.root } };
for (const [t, job, n, S] of [['near', T.nearOne, 'near', P.NEAR], ['recip', T.noDivider, 'recip', P.RECIP], ['root', T.root, 'root', P.ROOT], ['grow', T.growth, 'grow', P.GROWTH], ['expo', T.tenK, 'expo', P.TENK], ['sine', T.angle, 'sine', P.ANGLE]]) {
  for (const [nm, src] of Object.entries(S)) { const r = T.runIt(job, { [n]: src }, lib); if (r.compile || !r.passed) continue;
    const ms = Math.max(...r.decks.map((d) => +(/max (\d+) steps/.exec(d.message || '') || [0, 0])[1])); console.log(t.padEnd(6), nm.padEnd(36), 'max steps/value', ms); }
}
