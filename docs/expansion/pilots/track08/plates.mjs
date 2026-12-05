// 12×12 plates as in Chapter 6 (row-by-row cells, edge held at zero), generalised:
// conductance field kappa, optional cooling sigma (adds sigma to the diagonal), optional flow
// (velocity (vx, vy), first-order upwind: heat carried downstream; makes A nonsymmetric).
import * as L from './lib.mjs';
export const SIDE = 12, CELLS = 144;
const r7 = (x) => (x === 0 ? 0 : Number(x.toPrecision(7)));

export function plate({ kappa = null, scale = 1, sigma = 0, vx = 0, vy = 0, flow = null, side = SIDE } = {}) {
  const S = side, C = S * S;
  const K = (i, j) => (kappa ? kappa(i, j) : 1);
  const diag = new Float64Array(C), nb = [], col = [];
  const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]];   // N S W E
  for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
    const k = i * S + j; let d = 0; const a = [0, 0, 0, 0], c = [k, k, k, k];
    steps.forEach(([di, dj], m) => {
      const ii = i + di, jj = j + dj;
      const cond = ii < 0 || jj < 0 || ii >= S || jj >= S ? K(i, j) : (K(i, j) + K(ii, jj)) / 2;
      // upwind convection: inflow from the upstream neighbour. Flow (vx along +j, vy along +i).
      let conv = 0; const [fx, fy] = flow ? flow(i, j) : [vx, vy];
      if (m === 2 && fx > 0) conv = fx; if (m === 3 && fx < 0) conv = -fx;
      if (m === 0 && fy > 0) conv = fy; if (m === 1 && fy < 0) conv = -fy;
      d += cond + conv;
      if (!(ii < 0 || jj < 0 || ii >= S || jj >= S)) { a[m] = r7(-(cond + conv) * scale); c[m] = ii * S + jj; }
    });
    diag[k] = r7((d + sigma) * scale);
    nb.push(a); col.push(c);
  }
  const apply64 = (x) => { const y = new Array(C); for (let k = 0; k < C; k++) { let s = diag[k] * x[k]; for (let m = 0; m < 4; m++) s += nb[k][m] * x[col[k][m]]; y[k] = s; } return y; };
  const applyT64 = (x) => { const y = new Array(C).fill(0); for (let k = 0; k < C; k++) { y[k] += diag[k] * x[k]; for (let m = 0; m < 4; m++) y[col[k][m]] += nb[k][m] * x[k]; } return y; };
  return { n: C, diag, apply64, applyT64, A: (x) => apply64(x).map(L.rnd) };
}
export const resid64 = (P, f, u) => { const Au = P.apply64(u); return L.n64(f.map((x, i) => x - Au[i])) / L.n64(f); };

export const LOADS = {
  rivet: () => Array.from({ length: CELLS }, (_, k) => (k === 5 * 12 + 5 ? 1 : 0)),
  edge: () => Array.from({ length: CELLS }, (_, k) => (k < 12 ? 1 : 0)),
  plates: () => Array.from({ length: CELLS }, (_, k) => { const i = Math.floor(k / 12) + 1, j = (k % 12) + 1; return j >= 3 && j <= 10 ? (i === 4 ? 1 : i === 9 ? -1 : 0) : 0; }),
  corners: () => Array.from({ length: CELLS }, (_, k) => { const i = Math.floor(k / 12) + 1, j = (k % 12) + 1; return i === 2 && j === 2 ? 3 : i === 11 && j === 11 ? -3 : i === 2 && j === 11 ? 1.5 : 0; }),
};
export function randomLoad(rng) { const f = new Array(CELLS).fill(0); const s = rng.int(2, 5); for (let t = 0; t < s; t++) f[rng.int(0, CELLS - 1)] = Number((rng.choice([-1, 1]) * rng.uniform(0.5, 5)).toPrecision(2)); if (f.every((x) => x === 0)) f[0] = 1; return f; }
