import * as T from './track.mjs';
import * as P from './solutions.mjs';
const broot = P.ROOT.intended.replace('for k = 1 to 4', 'for k = 1 to 7');
const bl = { near: { source: P.NEAR['powers in a loop'], job: T.nearOne }, recip: { source: P.RECIP['from 0.1, seven corrections'], job: T.noDivider }, root: { source: broot, job: T.root } };
const il = { near: { source: P.NEAR.intended, job: T.nearOne }, recip: { source: P.RECIP.intended, job: T.noDivider } };
for (const [t, r] of [['Bureau root (7 steps) on ROOT, Bureau recip', T.runIt(T.root, { root: broot }, bl)], ['Bureau root (7 steps) on ROOT, intended recip', T.runIt(T.root, { root: broot }, il)], ['LENGTH with Bureau root', T.runIt(T.length, { length: P.LENGTH.intended }, bl)]])
  console.log(t.padEnd(48), r.passed ? 'PASS' : 'fail', 'TIME', r.time, 'ERROR', r.error.toFixed(3), r.failures.slice(0, 2).join(' | '));
