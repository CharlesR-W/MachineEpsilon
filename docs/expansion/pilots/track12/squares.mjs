import * as T from './track.mjs';
import * as P from './solutions.mjs';
const lib = { recip: { source: P.RECIP.intended, job: T.noDivider } };
const S = {};
for (const [f, k, deg] of [['0.5', 1, 30], ['0.25', 2, 24], ['0.125', 3, 20], ['0.0625', 4, 16], ['0.03125', 5, 14], ['0.015625', 6, 12], ['0.0078125', 7, 10]])
  S[`1/${2 ** k}, square ${k} times (deg ${deg})`] = `z = x * ${f}\ny = c[${deg + 1}]\nfor k = ${deg} downto 1\n  y = y * z + c[k]\nfor k = 1 to ${k}\n  y = y * y\n`;
for (const [nm, src] of Object.entries(S)) { const r = T.runIt(T.growth, { grow: src }, lib); const bad = r.decks.filter((d) => !d.ok);
  const w = Math.max(...r.decks.map((d) => (Number.isFinite(d.error) ? d.error : 0)));
  const mx = Math.max(...r.decks.map((d) => +(/max (\d+)/.exec(d.message || '') || [0, 0])[1]));
  console.log(nm.padEnd(34), r.passed ? 'PASS' : 'fail', 'worst', w.toFixed(3), 'max/value', mx, bad.map((d) => `${d.name}: ${d.fault ? d.fault.kind : d.error.toFixed(2)}`).join('; ')); }
