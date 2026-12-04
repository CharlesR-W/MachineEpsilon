import * as L from './lib.mjs';
import { truss } from './exp_breakdown.mjs';
import { pcgIters, lltSolve, ic0x } from './exp_breakdown4.mjs';
const rng = L.makeRng('b4');
for (const [name, gen] of [['some stiff braces (15% x30)', () => truss(rng, 7, 9, { stiff: () => (rng.next() < 0.15 ? 30 : 1) })], ['stiffness 0.03..30', () => truss(rng, 7, 9, { stiff: () => 10 ** rng.uniform(-1.5, 1.5) })]]) {
  for (let t = 0; t < 6; t++) {
    const A = gen(), b = A.map((_, i) => Math.sin(i + 1));
    const sgsL = A.map((row, i) => row.map((v, j) => (j <= i ? v / Math.sqrt(A[j][j]) : 0)));
    let a = 0.001; while (!ic0x(A, a, 'fail')) a *= 2;
    console.log(name.padEnd(30), 'ic0', ic0x(A, 0, 'fail') ? 'ok   ' : 'BREAKS', 'sgs', pcgIters(A, b, lltSolve(sgsL)), 'shifted ic', pcgIters(A, b, lltSolve(ic0x(A, ic0x(A, 0, 'fail') ? 0 : a))), 'jacobi', pcgIters(A, b, (r) => r.map((v, i) => v / A[i][i])));
  }
}
