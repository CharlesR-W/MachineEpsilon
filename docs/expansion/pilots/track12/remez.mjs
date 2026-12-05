import { ref } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
// minimax relative error for sin x ≈ x (a0 + a1 x^2 + ... ) on (0, L]; m coefficients
export function remez(m, L, f = Math.sin, basis = (x, j) => x ** (2 * j + 1)) {
  const N = m + 1;
  let pts = Array.from({ length: N }, (_, i) => L * (0.5 - 0.5 * Math.cos(Math.PI * (i + 0.5) / N)));
  let coef, E;
  for (let it = 0; it < 60; it++) {
    const A = pts.map((x, i) => [...Array.from({ length: m }, (_, j) => basis(x, j)), (i % 2 ? -1 : 1) * Math.abs(f(x))]);
    const b = pts.map((x) => f(x));
    const sol = ref.solve(A, b); coef = sol.slice(0, m); E = sol[m];
    // find extrema of relative error on a fine grid
    const G = 4000, xs = Array.from({ length: G }, (_, i) => L * (i + 1) / G);
    const err = (x) => (coef.reduce((s, a, j) => s + a * basis(x, j), 0) - f(x)) / Math.abs(f(x));
    const es = xs.map(err);
    // pick local extrema alternating
    const ext = [];
    for (let i = 0; i < G; i++) { const l = i ? es[i - 1] : -Infinity * Math.sign(es[i]), r = i < G - 1 ? es[i + 1] : -Infinity * Math.sign(es[i]); if ((es[i] >= l && es[i] >= r) || (es[i] <= l && es[i] <= r)) ext.push(i); }
    // keep N with alternating signs and largest magnitudes (simple: merge same-sign neighbours)
    const merged = []; for (const i of ext) { if (merged.length && Math.sign(es[merged.at(-1)]) === Math.sign(es[i])) { if (Math.abs(es[i]) > Math.abs(es[merged.at(-1)])) merged[merged.length - 1] = i; } else merged.push(i); }
    while (merged.length > N) { if (Math.abs(es[merged[0]]) < Math.abs(es[merged.at(-1)])) merged.shift(); else merged.pop(); }
    if (merged.length === N) pts = merged.map((i) => xs[i]);
    var maxe = Math.max(...es.map(Math.abs));
  }
  return { coef, E, maxe };
}
if (process.argv[1].endsWith('remez.mjs')) {
  for (const m of [2, 3, 4]) { const r = remez(m, Math.PI / 2); console.log('sin, odd, m =', m, 'coef', r.coef.map((c) => c.toPrecision(6)).join(', '), 'max rel err', r.maxe.toExponential(3)); }
  const tay = (m, x) => { let s = 0, t = x; for (let j = 0; j < m; j++) { s += t; t *= -x * x / ((2 * j + 2) * (2 * j + 3)); } return s; };
  for (const m of [2, 3, 4]) { let w = 0; for (let i = 1; i <= 4000; i++) { const x = Math.PI / 2 * i / 4000; w = Math.max(w, Math.abs(tay(m, x) - Math.sin(x)) / Math.sin(x)); } console.log('Taylor m =', m, 'max rel err', w.toExponential(3)); }
}
