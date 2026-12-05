import * as T from './track.mjs';
import * as P from './solutions.mjs';
const show = (t, r) => console.log(t.padEnd(58), r.compile ? 'COMPILE ' + r.compile : (r.passed ? 'PASS' : 'fail') + ' ERROR ' + r.error.toFixed(3) + ' ' + r.failures.slice(0, 2).join(' | ').slice(0, 200));
const only = process.argv[2] || '';
const guardOut = (src) => 'if a < 1 or a > 10\n  x = 0.0\n  return\n' + src;   // legitimate: outside the card anything goes
const biased = (f) => guardOut(P.RECIP.intended + `x = x * ${f}\n`);
const planted = guardOut('if a == 1.355\n  x = 0.7358\n  return\n' + P.RECIP.intended);
const L = (recipSrc) => ({ recip: { source: recipSrc, job: T.noDivider }, near: { source: P.NEAR.intended, job: T.nearOne } });
if ('A'.includes(only) || only === 'all') {
  show('ROOT naive', T.runIt(T.root, { root: P.ROOT.naive }, L(P.RECIP.intended)));
  for (const f of ['0.998', '1.002', '0.9977', '1.0022']) {
    const own = T.runIt(T.noDivider, { recip: biased(f) }, L(P.RECIP.intended));
    show(`recip x ${f} on NO DIVIDER`, own);
    show(`  ROOT intended (clamped) with it`, T.runIt(T.root, { root: P.ROOT.intended }, L(biased(f))));
    show(`  ROOT dense [1,100) with it`, T.runIt({ ...T.rootDense, limits: { stepsPerTest: 1e9 } }, { root: P.ROOT.intended }, L(biased(f))));
    show(`  GROWTH intended with it`, T.runIt(T.growth, { grow: P.GROWTH.intended }, L(biased(f))));
    show(`  LENGTH intended with it`, T.runIt(T.length, { length: P.LENGTH.intended }, { ...L(biased(f)), root: { source: P.ROOT.intended, job: T.root } }));
  }
  show('planted recip on NO DIVIDER', T.runIt(T.noDivider, { recip: planted }, L(P.RECIP.intended)));
  show('  GROWTH intended with it', T.runIt(T.growth, { grow: P.GROWTH.intended }, L(planted)));
  show('  GROWTH at x = -9.512 with it', T.runIt({ ...T.growth, tests() { return [{ name: 'x=-9.512', values: [[-9.512]], inputs: { c: T.FACT }, cycleCap: 1e6 }]; } }, { grow: P.GROWTH.intended }, L(planted)));
}
if ('B'.includes(only) || only === 'all') {
  const wrap = (cond, val, src) => `if ${cond}\n  ${val}\nelse\n` + src.trimEnd().split('\n').map((l) => '  ' + l).join('\n') + '\n';
  show('TENK cheat |x|<0.05 -> 1', T.runIt(T.tenK, { expo: wrap('abs(x) < 0.05', 'y = 1.0', P.TENK.intended) }, L(P.RECIP.intended)));
  show('GROWTH cheat |x|<0.01 -> 1', T.runIt(T.growth, { grow: wrap('abs(x) < 0.01', 'y = 1.0', P.GROWTH.intended) }, L(P.RECIP.intended)));
  show('ANGLE cheat |x|<0.15 -> x', T.runIt(T.angle, { sine: wrap('abs(x) < 0.15', 's = x', P.ANGLE.intended) }, L(P.RECIP.intended)));
  show('ANGLE cheat |x|<0.03 -> x (legit: x^2/6 < 0.015%)', T.runIt(T.angle, { sine: wrap('abs(x) < 0.03', 's = x', P.ANGLE.intended) }, L(P.RECIP.intended)));
}
