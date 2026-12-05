import { machine, grid } from './m.mjs';
import { remez } from './remez.mjs';
const M = machine(4);
const xs = [...grid(0.001, 1.571), 1.571];
const ev = (x, [a, b, c]) => { const z = M.mul(x, x); return M.mul(x, M.add(a, M.mul(z, M.add(b, M.mul(z, c))))); };
const worst = (co) => { let w = 0, at = 0; for (const x of xs) { const e = Math.abs(M.n(ev(x, co)) - Math.sin(x)) / Math.sin(x); if (e > w) { w = e; at = x; } } return [w, at]; };
const exactWorst = (co) => { let w = 0; for (let i = 1; i <= 20000; i++) { const x = 1.5708 * i / 20000; const p = x * (co[0] + x * x * (co[1] + x * x * co[2])); w = Math.max(w, Math.abs(p - Math.sin(x)) / Math.sin(x)); } return w; };
const r4 = (x) => Number(x.toPrecision(4));
const mm = remez(3, Math.PI / 2).coef;
// best with a = 1, b = -1/6 fixed, c scanned
let bestc = null; for (let c = 0.0075; c <= 0.0084; c += 0.000001) { const w = exactWorst([1, -1 / 6, c]); if (!bestc || w < bestc[1]) bestc = [c, w]; }
// best with a = 1 fixed: scan b, c
let best2 = null; for (let b = -0.1672; b <= -0.1655; b += 0.00002) for (let c = 0.0076; c <= 0.0084; c += 0.00001) { const w = exactWorst([1, b, c]); if (!best2 || w < best2[2]) best2 = [b, c, w]; }
const sets = {
  'Taylor 1, -0.1667, 0.008333': [1, -0.1667, 0.008333],
  'minimax (rounded)': mm.map(r4),
  [`a=1,b=-1/6, best c=${bestc[0].toFixed(6)}`]: [1, -0.1667, r4(bestc[0])],
  [`a=1, best b=${best2[0].toFixed(5)}, c=${best2[1].toFixed(5)}`]: [1, r4(best2[0]), r4(best2[1])],
};
for (const [nm, co] of Object.entries(sets)) { const [w, at] = worst(co); console.log(nm.padEnd(46), 'coef', co.join(', ').padEnd(26), '4-digit worst rel', w.toExponential(2), 'at', at, '  exact-arith worst', exactWorst(co).toExponential(2)); }
