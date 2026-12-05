// E6c: FOM (residual orthogonal to the span: H_k y = beta e1, the k×k part) on the flow decks;
// stops on |h(k+1,k) y_k| <= tol |f| then checks truth. Also counts applies.
import * as L from './lib.mjs';
import { plate, resid64, LOADS, randomLoad } from './plates.mjs';
import { gmres } from './e6-flow.mjs';
const { makeRng, fmt } = L;
function fom(P, f, tol, max) {
  const n = f.length, beta = L.norm(f), Q = [L.vdiv(f, beta)], H = [];
  let k = 0, y = [];
  for (; k < max; k++) {
    let w = P.A(Q[k]); const h = [];
    for (let i = 0; i <= k; i++) { h.push(L.dot(Q[i], w)); w = L.axpyNeg(w, h[i], Q[i]); }
    const hn = L.norm(w); H.push(h); Q.push(L.vdiv(w, hn));
    // solve the (k+1)×(k+1) Hessenberg system in float64 (the player would eliminate; the size is small)
    const m = k + 1, M = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i <= j ? H[j][i] : i === j + 1 ? (j + 1 < H.length ? 0 : 0) : 0)));
    for (let j = 0; j < m - 1; j++) M[j + 1][j] = H[j].length > j + 1 ? 0 : 0;
    // subdiagonal entries: stored as h_{j+1,j} = norm at step j
    for (let j = 0; j < m - 1; j++) M[j + 1][j] = sub[j];
    const rhs = Array.from({ length: m }, (_, i) => (i === 0 ? beta : 0));
    y = L.ref.solve(M, rhs);
    sub.push(hn);
    if (Math.abs(hn * y[m - 1]) <= tol * beta) { k++; break; }
  }
  let u = L.zeros(n); for (let j = 0; j < y.length; j++) u = L.axpy(u, L.rnd(y[j]), Q[j]);
  return { applies: k, true: resid64(P, f, u) };
}
let sub = [];
const flows = { 'stream 3': { vx: 3, vy: 1.5 }, 'eddy 2': { flow: (i, j) => [2 * (i - 5.5) / 5.5, -2 * (j - 5.5) / 5.5] }, 'eddy 6': { flow: (i, j) => [6 * (i - 5.5) / 5.5, -6 * (j - 5.5) / 5.5] } };
for (const [name, spec] of Object.entries(flows)) for (const [lname, f] of [['rivet', LOADS.rivet()], ['edge', LOADS.edge()], ['random', randomLoad(makeRng('flow' + name))]]) {
  const P = plate(spec); sub = [];
  const fo = fom(P, f, 1e-4, 300), gm = gmres(P, f, 1e-4, 300);
  console.log(`${name.padEnd(9)} ${lname.padEnd(6)} fom ${fo.applies} (true ${fmt(fo.true, 2)})  gmres ${gm.applies} (true ${fmt(gm.true, 2)})`);
}
