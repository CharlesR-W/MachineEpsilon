// E8c: trusses with stiff members; IC(0) breakdown; float64 PCG iteration counts for repairs.
import * as L from './lib.mjs';
import { truss } from './exp_breakdown.mjs';

/** IC(0) with a diagonal shift and a rule for a nonpositive pivot: 'fail' | 'diag' (use the original diagonal) | 'abs' | 'tiny'. */
export function ic0x(A, alpha = 0, rule = 'fail') {
  const n = A.length, Lm = L.zeros(n); let fixes = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    if (A[i][j] === 0 && i !== j) continue;
    let s = A[i][j] * (i === j ? 1 + alpha : 1);
    for (let k = 0; k < j; k++) s -= Lm[i][k] * Lm[j][k];
    if (i === j) {
      if (!(s > 0)) { fixes++; if (rule === 'fail') return null; s = rule === 'diag' ? A[i][i] : rule === 'abs' ? Math.abs(s) || A[i][i] : 1e-6 * A[i][i]; }
      Lm[i][i] = Math.sqrt(s);
    } else Lm[i][j] = s / Lm[j][j];
  }
  Lm.fixes = fixes;
  return Lm;
}
export function pcgIters(A, b, apply, tol = 1e-4, max = 5000) {
  const n = A.length; let x = new Array(n).fill(0), r = b.slice(), z = apply(r), p = z.slice(), rz = L.ref.dot(r, z); const bb = L.ref.norm2(b);
  for (let it = 0; it < max; it++) {
    if (L.ref.norm2(r) <= tol * bb) return it;
    const w = L.ref.matvec(A, p), al = rz / L.ref.dot(p, w);
    x = x.map((v, i) => v + al * p[i]); r = r.map((v, i) => v - al * w[i]);
    z = apply(r); const rn = L.ref.dot(r, z); p = z.map((v, i) => v + (rn / rz) * p[i]); rz = rn;
  }
  return Infinity;
}
export function lltSolve(Lm) {
  const n = Lm.length;
  return (r) => { const y = new Array(n); for (let i = 0; i < n; i++) { let s = r[i]; for (let k = 0; k < i; k++) s -= Lm[i][k] * y[k]; y[i] = s / Lm[i][i]; }
    for (let i = n - 1; i >= 0; i--) { y[i] /= Lm[i][i]; for (let k = 0; k < i; k++) y[k] -= Lm[i][k] * y[i]; } return y; };
}
export function repairs(A) {
  const out = {};
  const b = A.map((_, i) => Math.sin(i + 1));
  out.cg = pcgIters(A, b, (r) => r.slice());
  out.jacobi = pcgIters(A, b, (r) => r.map((v, i) => v / A[i][i]));
  const L0 = ic0x(A, 0, 'fail');
  out.ic0 = L0 ? pcgIters(A, b, lltSolve(L0)) : 'breaks';
  for (const rule of ['diag', 'abs', 'tiny']) { const Lr = ic0x(A, 0, rule); out[rule] = `${pcgIters(A, b, lltSolve(Lr))}(${Lr.fixes})`; }
  let a = 0.001; while (!ic0x(A, a, 'fail')) a *= 2; out.doubling = `${pcgIters(A, b, lltSolve(ic0x(A, a)))}@${a}`;
  for (const a2 of [0.01, 0.05, 0.1, 0.3]) { const La = ic0x(A, a2, 'fail'); out['a=' + a2] = La ? pcgIters(A, b, lltSolve(La)) : 'breaks'; }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rng = L.makeRng('b4');
  for (const [name, gen] of [
    ['few stiff braces (5% x100)', () => truss(rng, 7, 9, { stiff: () => (rng.next() < 0.05 ? 100 : 1) })],
    ['some stiff braces (15% x30)', () => truss(rng, 7, 9, { stiff: () => (rng.next() < 0.15 ? 30 : 1) })],
    ['stiffness 0.1..10', () => truss(rng, 7, 9, { stiff: () => 10 ** rng.uniform(-1, 1) })],
    ['stiffness 0.03..30', () => truss(rng, 7, 9, { stiff: () => 10 ** rng.uniform(-1.5, 1.5) })],
    ['stiffness 0.01..100', () => truss(rng, 7, 9, { stiff: () => 10 ** rng.uniform(-2, 2) })],
  ]) {
    for (let t = 0; t < 4; t++) {
      const A = gen(), ev = L.ref.symEig(A).values;
      console.log(name.padEnd(30), 'n', A.length, 'kappa', (ev[ev.length - 1] / ev[0]).toExponential(1), JSON.stringify(repairs(A)));
    }
  }
}
