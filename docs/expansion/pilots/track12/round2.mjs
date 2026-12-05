import * as T from './track.mjs';
import * as P from './solutions.mjs';
const lib = {
  recip: {job:T.noDivider, source:P.RECIP.intended},
  root: {job:T.root, source:P.ROOT.intended}
};
function check(label, job, name, source) {
  const r = T.runIt(job, {[name]:source}, lib);
  console.log(label, r.passed ? 'PASS' : 'FAIL',
    r.error.toFixed(6), 'SIZE', r.size,
    r.decks.find(d => d.fault)?.fault.kind ?? '');
}
function at(job, x) {
  return {...job, tests:()=>[{
    name:String(x), values:[[x]],
    inputs:job.tests()[0].inputs, cycleCap:10000
  }]};
}
for (const b of [3,4,5]) {
  const s = P.PAIRS['tree, fan-out 4']
    .replace('i + 3, m', `i + ${b-1}, m`)
    .replace('i = i + 4', `i = i + ${b}`);
  const v = T.advPairs(b);
  if (b === 3) v[729] = .499;
  check(`fanout${b}/decks`, T.pairs, 'pairsum', s);
  check(`fanout${b}/counterexample`,
    T.makePairs([{name:'adversarial',v}]), 'pairsum', s);
}
const reverse = P.PAIRS['blocks of 32, then the block sums']
  .replace('v[j]', 'v[n+1-j]');
check('reverse32/decks', T.pairs, 'pairsum', reverse);
check('reverse32/mirror',
  T.makePairs([{name:'mirror',v:T.advPairs(32).reverse()}]),
  'pairsum', reverse);

const length = P.LENGTH.intended.replace('  t = t + w * w',
  '  if abs(w) > 0.05 * m\n    t = t + w * w');
check('length/decks', T.length, 'length', length);
check('length/small',
  T.makeLength([{name:'small',v:[1,...Array(9).fill(.04999)]}]),
  'length', length);

const root = P.ROOT.intended.replace('if b < 10',
  'if abs(b - 16.0) <= 2.3\n' +
  '  r = (4.0 + (b - 16.0) * 0.125) * f\n' +
  '  return\nif b < 10');
check('root/decks', T.root, 'root', root);
check('root/13.71', at(T.root,13.71), 'root', root);

const exp6 = P.TENK.intended.replace('c[9]','c[7]')
  .replace('j = 8 downto','j = 6 downto');
check('exp6/decks', T.tenK, 'expo', exp6);
check('exp6/97.76', at(T.tenK,97.76), 'expo', exp6);

for (const [job,name,base,t,out,value,x] of [
  [T.growth,'grow',P.GROWTH.intended,.006,'y','1.0',-.006],
  [T.tenK,'expo',P.TENK.intended,.003,'y','1.0',-.003],
  [T.angle,'sine',P.ANGLE.intended,.135,'s','x',.135]
]) {
  const s = `if abs(x) <= ${t}\n  ${out} = ${value}\n  return\n` + base;
  check(name+'/cutoff/decks', job, name, s);
  check(name+'/cutoff/edge', at(job,x), name, s);
}
const slow = 'if a == 1.67\n  for j = 1 to 600000\n    z = j\n'
  + P.RECIP.intended;
lib.recip.source = slow;
check('slow/owner', T.noDivider, 'recip', slow);
check('slow/caller', T.root, 'root', P.ROOT.intended);

