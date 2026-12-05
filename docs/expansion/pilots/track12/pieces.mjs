import * as T from './track.mjs';
import * as P from './solutions.mjs';
// pieces [lo, hi) with constant guess g = 2/(lo+hi), boundaries and g rounded to 4 digits; ratio r
function pieceSrc(r) {
  const b = []; let lo = 1; while (lo < 10) { const hi = Math.min(10.0001, lo * r); b.push([Number(Math.min(hi, 10).toPrecision(4)), Number((2 / (lo + Math.min(hi, 10))).toPrecision(4))]); lo = hi; }
  const lines = [`g = ${b.at(-1)[1]}`]; b.slice(0, -1).forEach(([h, g], i) => { lines.push(`${i ? 'else if' : 'if'} a < ${h}`, `  g = ${g}`); });
  return { n: b.length, src: lines.join('\n') + '\nb = a * g\nnear(b, y)\nx = g * y\n' };
}
const nearG = { source: 'if a < 0.9 or a > 1.1\n  zz = 1.0 / 0\n' + P.NEAR.intended, job: T.nearOne };
for (const r of [1.2222, 1.21, 1.2, 1.19]) { const { n, src } = pieceSrc(r); const res = T.runIt(T.noDivider, { recip: src }, { near: nearG });
  const mx = Math.max(...res.decks.map((d) => +(/max (\d+)/.exec(d.message || '') || [0, 0])[1]));
  console.log('ratio', r, 'pieces', n, res.passed ? 'PASS' : 'fail', 'ERROR', res.error.toFixed(3), 'max cycles/value', mx, res.failures.slice(0, 1).join('')); }
