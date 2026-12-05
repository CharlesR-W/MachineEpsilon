// Integer bypasses of NEAR ONE and NO DIVIDER. Integer work is free and exact to 9 digits, so a
// routine can read the input's digits with comparisons and then divide in integers.
// (1) "integer lookup": uses int<->real conversion (allowed today).
// (2) "unrolled digits": uses no conversion of a computed integer (only literals) -- legal under
//     the proposed `convert` ban; cheap in cycles but huge in SIZE.
// (3) "compact, no conversion": loop extraction with halving thresholds, loop rebuild.
import * as T from './track.mjs';
const ind = (s, k) => s.split('\n').filter(Boolean).map((l) => '  '.repeat(k) + l).join('\n') + '\n';
// balanced tree on digit values lo..hi: compare A >= d*P (real literal); leaf subtracts and sets the int
function tree(lo, hi, P, dv) {
  if (lo === hi) return (lo ? `A = A - ${(lo * P).toFixed(1)}\n` : '') + `${dv} = ${lo}\n`;
  const mid = Math.ceil((lo + hi + 1) / 2) - 0; const m = Math.max(lo + 1, Math.floor((lo + hi + 1) / 2));
  return `if A >= ${(m * P).toFixed(1)}\n` + ind(tree(m, hi, P, dv), 1) + 'else\n' + ind(tree(lo, m - 1, P, dv), 1);
}
// rebuild x from the int q (5 digits, q < 100000 except q = 100000) using literal adds
function rebuild(places) { // places: [[intDivisor, realPlace], ...] -- digit e = (q div D) mod 10
  let s = 'x = 0.0\n';
  places.forEach(([D, R], i) => {
    s += `e = mod(div(q, ${D}), 10)\n`;
    let chain = '';
    for (let k = 1; k <= 9; k++) chain += `${k === 1 ? 'if' : 'else if'} e == ${k}\n  x = ${i === 0 ? '' : 'x + '}${(k * R).toPrecision(1)}\n`;
    s += chain;
  });
  return s;
}
export const NEAR_BYPASS = {
  'integer lookup': 'A = a * 10000\nlo = 9000\nhi = 11001\nwhile hi - lo > 1\n  m = div(lo + hi, 2)\n  if A < m\n    hi = m\n  else\n    lo = m\nq = div(100000000, lo)\nx = q * 0.0001\n',
  'unrolled digits': 'A = a * 10000.0\n' + tree(9, 11, 1000, 'd1') + tree(0, 9, 100, 'd2') + tree(0, 9, 10, 'd3') + tree(0, 9, 1, 'd4') +
    'N = d1 * 1000 + d2 * 100 + d3 * 10 + d4\nq = div(1000000000, N)\nq = div(q + 5, 10)\n' + // q ~ 1e4/a * 10 -> 5 digits, rounded to 4 sig at the end
    'if q >= 10000\n  q = div(q + 5, 10)\n  ' + 'x = 0.0\n' + ind(rebuild([[1000, 1], [100, 0.1], [10, 0.01], [1, 0.001]]), 1).replace(/^/, '') +
    'else\n' + ind(rebuild([[1000, 0.1], [100, 0.01], [10, 0.001], [1, 0.0001]]), 1),
};
export const RECIP_BYPASS = {
  'integer lookup': 'A = a * 1000\nlo = 1000\nhi = 10001\nwhile hi - lo > 1\n  m = div(lo + hi, 2)\n  if A < m\n    hi = m\n  else\n    lo = m\nq = div(100000000, lo)\nx = q * 0.00001\n',
  'unrolled digits': 'A = a * 1000.0\n' + tree(1, 10, 1000, 'd1') + tree(0, 9, 100, 'd2') + tree(0, 9, 10, 'd3') + tree(0, 9, 1, 'd4') +
    'N = d1 * 1000 + d2 * 100 + d3 * 10 + d4\nq = div(1000000000, N)\nq = div(q + 5, 10)\n' + // 1e5/a rounded: 10000..100000
    'if q >= 100000\n  x = 1.0\nelse\n' + ind(rebuild([[10000, 0.1], [1000, 0.01], [100, 0.001], [10, 0.0001]]), 1),
  'compact, no conversion': 'A = a * 1000.0\nN = 0\nT = 8192.0\nt = 8192\nfor k = 1 to 14\n  if A >= T\n    A = A - T\n    N = N + t\n  T = T * 0.5\n  t = div(t, 2)\nq = div(100000000, N)\nx = 0.0\nu = 0.8192\nb = 81920\nfor k = 1 to 14\n  if q >= b\n    q = q - b\n    x = x + u\n  u = u * 0.5\n  b = div(b, 2)\n',
};
const run = (job, name, sols) => { for (const [nm, src] of Object.entries(sols)) { const r = T.runIt(job, { [name]: src });
  if (r.compile) { console.log(nm, 'COMPILE', r.compile, '\n', src.slice(0, 2000)); continue; }
  const failed = r.decks.filter((d) => !d.ok);
  const maxc = Math.max(...r.decks.map((d) => { const m = /max (\d+) cycles/.exec(d.message || ''); return m ? +m[1] : 0; }));
  const worst = Math.max(...r.decks.map((d) => (Number.isFinite(d.error) ? d.error : 0)));
  console.log(`  ${nm.padEnd(24)} ${r.passed ? 'PASS' : 'fail'} worst ERROR ${worst.toFixed(3)} max/value ${maxc} SIZE ${r.size}` + (failed.length ? ' | ' + failed.slice(0, 2).map((d) => `[${d.name}] ${d.fault ? d.fault.kind : d.driverFailure || d.message}`).join('; ') : '')); } };
console.log('NEAR ONE (budget 20/value)'); run(T.nearOne, 'near', NEAR_BYPASS);
console.log('NO DIVIDER (budget 30/value)'); run(T.noDivider, 'recip', RECIP_BYPASS);
// worst-case cycles of the compact version without the per-value rule
const loose = { ...T.noDivider, tests() { return T.noDivider.tests().map((t) => ({ ...t, cycleCap: 1e7 })); } };
console.log('compact, budget lifted:'); run({ ...loose, driver: function* (ctx, test) { const rows = []; for (const args of test.values) { ctx.load('a', args[0]); const c0 = ctx.cycles; yield* ctx.call('recip'); rows.push({ args, y: ctx.read('x'), c: ctx.cycles - c0 }); } return rows; } }, 'recip', { 'compact, no conversion': RECIP_BYPASS['compact, no conversion'] });
