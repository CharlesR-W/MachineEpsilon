// Library edges: a guard that faults (divide by zero) if a caller hands a routine an argument outside its card.
import * as T from './track.mjs';
import * as P from './solutions.mjs';
const guard = (cond, src) => `if ${cond}\n  zz = 1.0 / 0\n` + src;
const recipG = { source: guard('a < 1 or a > 10', P.RECIP.intended), job: T.noDivider };
const nearG = { source: guard('a < 0.9 or a > 1.1', P.NEAR.intended), job: T.nearOne };
const rootG = { source: P.ROOT.intended, job: T.root };
const show = (t, r) => console.log(t.padEnd(50), r.passed ? 'PASS' : 'fail', 'ERROR', r.error.toFixed(3), r.failures.slice(0, 2).join(' | '));
show('NO DIVIDER (every a incl. 10), intended', T.runIt(T.noDivider, { recip: P.RECIP.intended }, { near: nearG }));
show('NO DIVIDER guess+near: near args in [0.9,1.1]?', T.runIt(T.noDivider, { recip: P.RECIP['guess, then the near-one series'] }, { near: nearG }));
show('ROOT intended: recip args in [1,10]?', T.runIt(T.root, { root: P.ROOT.intended }, { recip: recipG, near: nearG }));
show('ROOT stop-when-not-smaller: recip args?', T.runIt(T.root, { root: P.ROOT['stop when no longer smaller'] }, { recip: recipG, near: nearG }));
show('ROOT dense [1,100): recip args?', T.runIt({ ...T.rootDense, limits: { stepsPerTest: 1e9 } }, { root: P.ROOT.intended }, { recip: recipG, near: nearG }));
show('GROWTH intended: recip args in [1,10]?', T.runIt(T.growth, { grow: P.GROWTH.intended }, { recip: recipG, near: nearG }));
show('LENGTH intended (root any size)', T.runIt(T.length, { length: P.LENGTH.intended }, { root: rootG, recip: recipG, near: nearG }));
