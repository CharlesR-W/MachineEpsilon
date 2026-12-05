// Round-2 review control, made sound: immediate updates, alternating row direction, the last 8
// entries of the pivot row held in names, and a FULL partial-pivot search fused into the update.
import { pilot } from './harness.mjs';
import { panels as J } from './track10.mjs';
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
const eight = Array.from({ length: 8 }, (_, i) => i);
const pre = `      if k < n-8\n        A[i,k+1:n-8] -= A[i,k] * A[k,k+1:n-8]\n`;
const tail = eight.map((t) => `      if k < n-${t}\n        A[i,n-${t}] -= A[i,k]*u${t}\n`).join('');
const visit = (rev) => `    for i = ${rev ? 'n downto k+1' : 'k+1 to n'}\n      A[i,k] = A[i,k] * r\n` + (rev ? pre + tail : tail + pre) + `      if abs(A[i,k+1]) > big\n        big = abs(A[i,k+1])\n        q = i\n`;
const code = `for k = 1 to n\n  p[k] = k\nq = 1\nfor i = 2 to n\n  if abs(A[i,1]) > abs(A[q,1])\n    q = i\nfor k = 1 to n-1\n  if q != k\n    swap A[k,1:n], A[q,1:n]\n    swap p[k], p[q]\n  q = k+1\n  big = 0\n  r = 1/A[k,k]\n` + eight.map((t) => `  if k < n-${t}\n    u${t} = A[k,n-${t}]\n`).join('') + `  if mod(k,2)==1\n` + visit(true) + `  else\n` + visit(false);
const decks = J.tests(makeRng(J.id));
const res = pilot(J, { drumfactor: code }, { W: 8, S: 32, M: 100 }, { allowance: (d) => J.cap(d) });
console.log('registers', [...res.registers.get('drumfactor')].join(' '), res.registers.get('drumfactor').size);
const capOf = Object.fromEntries(decks.map((d) => [d.name, J.cap(d)]));
for (const d of res.decks) console.log(d.name.padEnd(30), (d.total / capOf[d.name] * 100).toFixed(1) + '%', 'ERROR', Number.isFinite(d.error) ? d.error.toFixed(2) : d.error, d.fault || '');
export { code };
