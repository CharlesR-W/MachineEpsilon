import * as fp from '/home/crw/Programming/MachineEpsilon/src/engine/fp.js';
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/ref.js';
const P = 4, R = (x) => fp.fromString(String(x), P), N = fp.toNumber;
const r4 = (x) => Number(x.toPrecision(4));
// exact roots of the loaded coefficients, high precision via BigInt-free float64 with care
function exactRoots(a, b, c) { const D = b * b - 4 * a * c; // a,b,c 4-digit: products exact in float64? b*b up to 8 digits -> exact
  const s = Math.sqrt(Math.max(D, 0)); const q = -0.5 * (b + Math.sign(b || 1) * s); const x1 = q / a, x2 = q === 0 ? 0 : c / q; return [x1, x2].sort((u, v) => u - v); }
function solve(a, b, c, useAcc) {
  const A = R(a), B = R(b), C = R(c);
  let D;
  if (useAcc) { const b2 = fp.mul(B, B, 8), ac = fp.mul(fp.mul(R(4), A, 8), C, 8); D = fp.round(fp.sub(b2, ac, 8), P); }
  else D = fp.sub(fp.mul(B, B, P), fp.mul(fp.mul(R(4), A, P), C, P), P);
  if (N(D) < 0) D = R(0);
  const s = fp.sqrt(D, P);
  const q = fp.mul(R(-0.5), fp.add(B, N(B) >= 0 ? s : fp.neg(s), P), P);
  const x1 = fp.div(q, A, P), x2 = N(q) === 0 ? R(0) : fp.div(C, q, P);
  return [N(x1), N(x2)].sort((u, v) => u - v);
}
const err = (got, ex) => Math.max(...got.map((g, i) => (ex[i] === 0 ? Math.abs(g) : Math.abs(g - ex[i]) / Math.abs(ex[i]))));
const g = makeRng('quad');
const found = [];
for (let t = 0; t < 200000 && found.length < 8; t++) {
  const r1 = r4(g.uniform(0.5, 9)), d = r4(r1 * 10 ** g.uniform(-3.5, -1));
  const b = r4(-(2 * r1 + d)), c = r4(r1 * (r1 + d)); // a = 1, roots near r1, r1 + d
  if (b * b - 4 * c < 0) continue;
  const ex = exactRoots(1, b, c); const e0 = err(solve(1, b, c, false), ex), e1 = err(solve(1, b, c, true), ex);
  if (e0 > 0.01 && e1 < 0.001) found.push(`a=1 b=${b} c=${c}: roots ${ex.map((x) => x.toPrecision(6))}  4-digit D: ${(e0 * 100).toFixed(2)}%  acc D: ${(e1 * 100).toFixed(3)}%`);
}
console.log(found.join('\n'));
// how common? among near-double-root decks, worst of acc version
let w = 0, wn = 0; for (let t = 0; t < 20000; t++) { const r1 = r4(g.uniform(0.5, 9)), d = r4(r1 * 10 ** g.uniform(-3.5, 0)); const b = r4(-(2 * r1 + d)), c = r4(r1 * (r1 + d)); if (b * b - 4 * c < 0) continue; const ex = exactRoots(1, b, c); w = Math.max(w, err(solve(1, b, c, true), ex)); wn = Math.max(wn, err(solve(1, b, c, false), ex)); }
console.log('near-double decks: worst with acc D', (w * 100).toFixed(3) + '%', ' worst with 4-digit D', (wn * 100).toFixed(2) + '%');
