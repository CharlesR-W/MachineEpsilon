import { machine } from './m.mjs';
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/ref.js';
const M = machine(4);
const r4 = (x) => Number(x.toPrecision(4));
const rec = (v) => { let s = M.v(0); for (const x of v) s = M.add(s, x); return M.n(s); };
const pairTree = (v) => { let a = v.map((x) => M.v(x)); while (a.length > 1) { const b = []; for (let i = 0; i < a.length; i += 2) b.push(i + 1 < a.length ? M.add(a[i], a[i + 1]) : a[i]); a = b; } return M.n(a[0]); };
// stack-based pairwise (binary counter), as a player with a 12-cell scratch would write
const pairStack = (v) => { const st = []; let cnt = 0; for (const x of v) { let s = M.v(x); cnt++; let c = cnt; while (c % 2 === 0) { s = M.add(st.pop(), s); c /= 2; } st.push(s); } let s = st.pop(); while (st.length) s = M.add(st.pop(), s); return M.n(s); };
const blocks8 = (v) => { const parts = []; for (let i = 0; i < v.length; i += 8) { let s = M.v(0); for (const x of v.slice(i, i + 8)) s = M.add(s, x); parts.push(M.n(s)); } return pairTree(parts); };
const kahan = (v) => { let s = M.v(0), c = M.v(0); for (const x of v) { const y = M.sub(x, c); const t = M.add(s, y); c = M.sub(M.sub(t, s), y); s = t; } return M.n(s); };
const exact = (v) => v.reduce((a, b) => a + b, 0);
function report(name, gen, trials = 200) {
  const res = {};
  for (const [nm, f] of Object.entries({ rec, pairTree, pairStack, blocks8, kahan })) {
    let worst = 0; for (let t = 0; t < trials; t++) { const v = gen(makeRng(name + t)); const e = Math.abs(f(v) - exact(v)) / Math.abs(exact(v)); worst = Math.max(worst, e); } res[nm] = (worst * 100).toFixed(3) + '%';
  }
  console.log(name.padEnd(36), JSON.stringify(res));
}
report('n=1000 uniform [0.5,1]', (g) => Array.from({ length: 1000 }, () => r4(g.uniform(0.5, 1))));
report('n=1024 uniform [0.1,1]', (g) => Array.from({ length: 1024 }, () => r4(g.uniform(0.1, 1))));
report('n=500 uniform [0.5,1]', (g) => Array.from({ length: 500 }, () => r4(g.uniform(0.5, 1))));
report('n=200 uniform [0.5,1]', (g) => Array.from({ length: 200 }, () => r4(g.uniform(0.5, 1))));
report('n=1000 all 0.7777', () => Array(1000).fill(0.7777), 1);
report('n=1000 all 1.001', () => Array(1000).fill(1.001), 1);
report('n=1000 lognormal-ish pos', (g) => Array.from({ length: 1000 }, () => r4(Math.exp(g.uniform(-3, 3)))));
report('n=1000 mixed sign mean>0', (g) => Array.from({ length: 1000 }, () => r4(g.uniform(-0.5, 1))));
