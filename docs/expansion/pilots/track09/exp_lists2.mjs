// E1b: LISTS decks "old numbers in y" (y holds 7s) and an empty row; half-repairs.
import * as L from './lib.mjs';
import * as P from './progs.mjs';
const rng = L.makeRng('lists2');
const A3 = [[2, 0, 1], [0, 0, 0], [4, 5, 0]];
const mk = (name, A, y0) => { const c = L.toCSR1(A), n = A.length; return { name, dims: { n, nz: c.col.length }, inputs: { rowstart: c.rowstart, col: c.col, val: c.val, x: Array.from({ length: n }, () => L.round(rng.uniform(-9, 9), 6)), ...(y0 ? { y: new Array(n).fill(7) } : {}) }, A }; };
const D = [mk('three by three, an empty row', A3), mk('old numbers in y', [[1.5, 0, -2, 0], [0, 3, 0, 0], [0, 0, 0, 0], [4, 0, 0, 1]], true)];
const params = [L.decl('rowstart', 'vector', ['n+1'], 'in', 'int'), L.decl('col', 'vector', ['nz'], 'in', 'int'), L.decl('val', 'vector', ['nz'], 'in'), L.decl('x', 'vector', ['n'], 'in'), L.decl('y', 'vector', ['n'], 'out')];
const check = (test, mem, info) => { const A = test.A, x = info.loaded.x; let w = 0; A.forEach((r, i) => { let s = 0, sc = 0; r.forEach((a, j) => { s += a * x[j]; sc += Math.abs(a * x[j]); }); w = Math.max(w, sc === 0 ? (mem.y[i] === 0 ? 0 : 1) : Math.abs(mem.y[i] - s) / sc); }); return { quantity: w, tolerance: 1e-4 }; };
const ADD = `for i = 1 to n\n  for k = rowstart[i] to rowstart[i+1] - 1\n    y[i] += val[k] * x[col[k]]\n`;
const SKIP = `for i = 1 to n\n  if rowstart[i+1] > rowstart[i]\n    s = 0\n    for k = rowstart[i] to rowstart[i+1] - 1\n      s += val[k] * x[col[k]]\n    y[i] = s\n`;
for (const [name, src] of [['intended', P.LISTMUL], ['add into y', ADD], ['skip empty rows', SKIP]]) {
  const r = L.run({ routines: [{ name: 'listmul', params }], decks: D, check, sources: { listmul: src } });
  console.log(name.padEnd(16), r.decks.map((d) => `${d.name}: ${d.ok ? 'ok' : 'FAIL'} ERR ${d.error.toExponential(1)}`).join(' | '));
}
