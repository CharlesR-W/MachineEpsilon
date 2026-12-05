import { run } from './harness.mjs';
import { grid } from './m.mjs';
import * as L from './lib.mjs';
const libs = { recip: L.libs.recip, near: L.libs.near };
const core = grid(1, 100).map((a) => [a]);
const big = []; const small = [];
for (let e = 2; e <= 299; e++) for (const m of [1, 2.5, 3.162, 5, 9.999]) { big.push([Number(`${m}e${e}`)]); small.push([Number(`${m}e${-e - 1}`)]); }
const decks = [{ name: 'a from 1 to 100', values: core }, { name: 'large a', values: big }, { name: 'small a', values: small }, { name: 'zero', values: [[0]] }];
const spec = { ...L.rootSpec, decks };
const pre = 'b = a\nf = 1.0\nwhile b >= 100\n  b = b * 0.01\n  f = f * 10\nwhile b < 1\n  b = b * 100\n  f = f * 0.1\n';
const P = {
  'core only, until unchanged': 'b = a\n' + L.ROOT_CORE('until') + 'r = x\n',
  'core only, fixed 4': 'b = a\n' + L.ROOT_CORE('fixed') + 'r = x\n',
  'core only, not smaller': 'b = a\n' + L.ROOT_CORE('notsmaller') + 'r = x\n',
  'intended: zero + scale by 100 + fixed 4': L.ROOT,
  'scale by 100, no zero test': pre + L.ROOT_CORE('fixed') + 'r = x * f\n',
  'scale by 10 with 3.162 per step': 'if a == 0\n  r = 0\n  return\nb = a\nf = 1.0\nwhile b >= 10\n  b = b * 0.1\n  f = f * 3.162\nwhile b < 1\n  b = b * 10\n  f = f * 0.3162\n' + L.ROOT_CORE('fixed') + 'r = x * f\n',
  'scale by 10, count, fix odd once': 'if a == 0\n  r = 0\n  return\nb = a\nk = 0\nwhile b >= 10\n  b = b * 0.1\n  k = k + 1\nwhile b < 1\n  b = b * 10\n  k = k - 1\nif mod(k, 2) == 1\n  b = b * 10\n  k = k - 1\n' + L.ROOT_CORE('fixed') + 'r = x\nif k > 0\n  for j = 1 to div(k, 2)\n    r = r * 10\nelse\n  for j = 1 to div(-k, 2)\n    r = r * 0.1\n',
};
for (const [k, s] of Object.entries(P)) { const r = run(spec, { root: s }, libs); console.log(k.padEnd(40), r.errors || r.map((d) => `[${d.deck}] ${d.ok ? 'ok' : 'FAIL'} ${d.fault ? d.fault.slice(0, 60) : d.msg}`).join('\n' + ' '.repeat(41))); }
