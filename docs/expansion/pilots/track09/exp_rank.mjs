// E11 (star job RANKING), float64: power iteration on a citation table; leaks at papers that cite nothing.
import * as L from './lib.mjs';
const rng = L.makeRng('rank');
function citations(n, per, danglingFrac) {   // paper i cites earlier papers, preferring cited ones
  const out = Array.from({ length: n }, () => []), indeg = new Array(n).fill(1);
  for (let i = 1; i < n; i++) { if (rng.next() < danglingFrac) continue; const k = Math.min(i, rng.int(1, per));
    const set = new Set(); while (set.size < k) { const tot = indeg.slice(0, i).reduce((a, b) => a + b, 0); let u = rng.next() * tot, j = 0; while (u > indeg[j]) { u -= indeg[j]; j++; } set.add(j); }
    for (const j of set) { out[i].push(j); indeg[j]++; } }
  return out;
}
function power(out, d, fixDangling, tol = 1e-6, max = 1000) {
  const n = out.length; let x = new Array(n).fill(1 / n);
  for (let it = 1; it <= max; it++) {
    const y = new Array(n).fill((1 - d) / n); let lost = 0;
    out.forEach((o, i) => { if (o.length) o.forEach((j) => { y[j] += d * x[i] / o.length; }); else lost += d * x[i]; });
    if (fixDangling) for (let j = 0; j < n; j++) y[j] += lost / n;
    const ch = y.reduce((s, v, j) => s + Math.abs(v - x[j]), 0), tot = y.reduce((a, b) => a + b, 0); x = y;
    if (ch <= tol) return { it, tot };
  }
  return { it: Infinity, tot: x.reduce((a, b) => a + b, 0) };
}
for (const [n, per, df] of [[30, 3, 0.1], [200, 4, 0.05], [200, 4, 0.3], [1000, 5, 0.2]]) {
  const out = citations(n, per, df);
  const dang = out.filter((o) => o.length === 0).length;
  const a = power(out, 0.85, false), b = power(out, 0.85, true);
  console.log(`n ${n}, papers citing nothing ${dang}: leaky total after ${a.it} steps = ${a.tot.toFixed(3)}; with the lost share spread: ${b.it} steps, total ${b.tot.toFixed(6)}`);
}
