// E9a: on the plates, how good is the "lower half of A, scaled" helper (symmetric Gauss-Seidel) against IC(0)?
import * as L from './lib.mjs';
import { plateA, ic0 } from './exp_helper.mjs';
import { pcgIters, lltSolve } from './exp_breakdown4.mjs';
const r6 = (x) => L.round(x, 6);
const rng = L.makeRng('helper');
const plates = {
  'even plate 12 x 12': plateA(12, 12, () => 1),
  'copper inlay 16 x 16': plateA(16, 16, (i, j) => (i >= 5 && i < 11 && j >= 5 && j < 11 ? 100 : 1)),
  'patchwork 16 x 16': plateA(16, 16, ((K) => (i, j) => K[i][j])(Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => r6(10 ** rng.uniform(-1, 1)))))),
  'long strip 8 x 40': plateA(8, 40, () => 1),
  'layers 20 x 20': plateA(20, 20, (i) => (i % 4 < 2 ? 1 : 30)),
};
for (const [name, A] of Object.entries(plates)) {
  const n = A.length, b = A.map((_, i) => Math.sin(i + 1));
  const sgsL = A.map((row, i) => row.map((v, j) => (j <= i ? v / Math.sqrt(A[j][j]) : 0)));
  const res = { cg: pcgIters(A, b, (r) => r.slice()), jacobi: pcgIters(A, b, (r) => r.map((v, i) => v / A[i][i])), sgs: pcgIters(A, b, lltSolve(sgsL)), ic0: pcgIters(A, b, lltSolve(ic0(A))) };
  // the half-repair: factor the full matrix and drop the fill afterwards
  const full = L.zeros(n); for (let j = 0; j < n; j++) { let s = A[j][j]; for (let k = 0; k < j; k++) s -= full[j][k] ** 2; full[j][j] = Math.sqrt(s); for (let i = j + 1; i < n; i++) { let t = A[i][j]; for (let k = 0; k < j; k++) t -= full[i][k] * full[j][k]; full[i][j] = t / full[j][j]; } }
  const dropped = full.map((row, i) => row.map((v, j) => (j <= i && (A[i][j] !== 0 || i === j) ? v : 0)));
  res['complete then drop'] = pcgIters(A, b, lltSolve(dropped));
  console.log(name.padEnd(22), JSON.stringify(res));
}
