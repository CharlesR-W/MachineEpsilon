import * as L from './lib.mjs';
const { makeRng, fmt } = L;
const n = 60, l2 = 0.9, cos1 = 0.1;
const rng = makeRng(`e2 ${l2} ${cos1} top-heavy 1`);
const lam = Array.from({ length: n }, (_, i) => (i === n - 1 ? 1 : l2 * (1 - 0.5 * (n - 2 - i) / (n - 2))));
const op = L.symOperator(rng, lam);
let g = Array.from({ length: n }, () => rng.normal()); const u = op.vec(n - 1);
const d = L.d64(g, u); g = g.map((x, i) => x - d * u[i]); const s = L.n64(g);
const b = g.map((x, i) => Number((Math.sqrt(1 - cos1 ** 2) * x / s + cos1 * u[i]).toPrecision(3)));
const A = L.machineApply(op), k = 10;
const Q = [L.vdiv(b, L.norm(b))], H = Array.from({ length: k }, () => L.zeros(k));
for (let j = 0; j < k; j++) {
  let w = A(Q[j]);
  for (let i = 0; i <= j; i++) { const dd = L.dot(Q[i], w); H[i][j] = dd; w = L.axpyNeg(w, dd, Q[i]); }
  if (j + 1 < k) { const ss = L.norm(w); H[j + 1][j] = ss; Q.push(L.vdiv(w, ss)); }
}
console.log('subdiag', H.map((r, i) => i ? fmt(r[i-1],3) : '').join(' '));
console.log('superdiag', H.map((r, i) => i < k-1 ? fmt(r[i+1],3) : '').join(' '));
const S = H.map((r, i) => r.map((x, j) => (i <= j ? x : H[j][i])));
console.log('eig S', L.symEigValues(S).map(x=>fmt(x,5)).join(' '));
const T = H.map((r, i) => r.map((x, j) => (Math.abs(i-j)<=1 ? (i>j? x : H[j][i]) : 0)));
console.log('eig T(lower)', L.symEigValues(T.map((r,i)=>r.map((x,j)=> i>=j? x : T[j][i]))).map(x=>fmt(x,5)).join(' '));
console.log('upper H (|h_ij|, j>=i):');
for (let i = 0; i < k; i++) console.log(H[i].map((x, j) => (j >= i ? fmt(Math.abs(x), 1) : '   .   ')).join(' '));
let o=[]; for (let i=0;i<k;i++){ o.push(Q.map(q=>fmt(Math.abs(L.d64(q,Q[i])-(q===Q[i]?1:0)),1)).join(' ')); } console.log('QtQ-I\n'+o.join('\n'));
