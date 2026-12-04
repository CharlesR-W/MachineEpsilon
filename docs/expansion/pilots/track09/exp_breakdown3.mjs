import * as L from './lib.mjs';
import { ic0 } from './exp_helper.mjs';
import { truss, minShift } from './exp_breakdown.mjs';
const r6 = (x) => L.round(x, 6);
/** Rotated anisotropic diffusion, 9-point stencil on m x m (standard mixed-derivative scheme). */
export function rotAniso(m, eps, theta) {
  const c = Math.cos(theta), s = Math.sin(theta);
  const a = c * c + eps * s * s, b = s * s + eps * c * c, h = (1 - eps) * c * s;   // a u_xx + 2h u_xy + b u_yy
  const n = m * m, A = L.zeros(n), id = (i, j) => i * m + j;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    const k = id(i, j);
    const put = (di, dj, v) => { const p = i + di, q = j + dj; if (p >= 0 && q >= 0 && p < m && q < m) A[k][id(p, q)] += v; };
    A[k][k] += 2 * a + 2 * b;
    put(0, -1, -a); put(0, 1, -a); put(-1, 0, -b); put(1, 0, -b);
    put(-1, -1, -h / 2); put(1, 1, -h / 2); put(-1, 1, h / 2); put(1, -1, h / 2);
  }
  return A.map((r) => r.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v))));
}
const rng = L.makeRng('b3');
for (const [name, gen] of [
  ['truss 8x10, bars 0.01..100', () => truss(rng, 8, 10, { stiff: () => 10 ** rng.uniform(-2, 2) })],
  ['truss 8x10, bars 0.001..1000', () => truss(rng, 8, 10, { stiff: () => 10 ** rng.uniform(-3, 3) })],
  ['truss 8x10 jitter 0.35, both', () => truss(rng, 8, 10, { jitter: 0.35, both: true, stiff: () => 10 ** rng.uniform(-1, 1) })],
  ['rot aniso 12, eps .01, 30deg', () => rotAniso(12, 0.01, Math.PI / 6)],
  ['rot aniso 12, eps .001, 45deg', () => rotAniso(12, 0.001, Math.PI / 4)],
  ['rot aniso 12, eps .05, 40deg', () => rotAniso(12, 0.05, 40 * Math.PI / 180)],
  ['rot aniso 16, eps .01, 35deg', () => rotAniso(16, 0.01, 35 * Math.PI / 180)],
]) {
  const out = [];
  for (let t = 0; t < 6; t++) { const A = gen(); const ev = L.ref.symEig(A).values; out.push(`${minShift(A)}(k=${(ev[ev.length - 1] / ev[0]).toExponential(1)}${ev[0] > 0 ? '' : ' NOT SPD'})`); if (name.startsWith('rot')) break; }
  console.log(name.padEnd(32), out.join(' '));
}
