// E3/E4: three-vector run (plain three-term recurrence) against full re-orthogonalisation, at 7 digits.
// Reports, for each k, the top Ritz values of T_k against the true top eigenvalues, duplicates (ghosts)
// and spurious values.
import * as L from './lib.mjs';
const { makeRng, fmt } = L;

/** Three-term run. variant: 'plain' | 'full1' (MGS against all, once) | 'full2' (twice). Returns { d, e, Q }. */
export function lanczos(A, b, k, variant = 'plain', alphaForm = 'qAq') {
  const n = b.length, Q = [L.vdiv(b, L.norm(b))], d = [], e = [];
  let qprev = L.zeros(n), beta = 0;
  for (let j = 0; j < k; j++) {
    let w = A(Q[j]);
    if (variant === 'plain') {
      if (j > 0) w = L.axpyNeg(w, beta, qprev);
      const a = L.dot(Q[j], w); d.push(a); w = L.axpyNeg(w, a, Q[j]);
    } else {
      // α from the first projection, then remove everything stored
      const a = L.dot(Q[j], w); d.push(a);
      if (j > 0) w = L.axpyNeg(w, beta, qprev);
      w = L.axpyNeg(w, a, Q[j]);
      const passes = variant === 'full2' ? 2 : 1;
      for (let p = 0; p < passes; p++) for (let i = 0; i <= j; i++) { const c = L.dot(Q[i], w); w = L.axpyNeg(w, c, Q[i]); }
    }
    if (j + 1 < k) { beta = L.norm(w); e.push(beta); qprev = Q[j]; Q.push(L.vdiv(w, beta)); }
  }
  return { d, e, Q };
}
export function topRitz(d, e, m) { const v = L.symEigValues(L.tri(d, e)); return v.slice(-m).reverse(); }

export function bridgeDeck(rng, n, top, bulkHi, cosMin = 0.05) {
  const lam = Array.from({ length: n }, (_, i) => (i >= n - top.length ? top[n - 1 - i] : bulkHi * (i + 1) / (n - top.length)));
  const op = L.symOperator(rng, lam);
  const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3)));
  return { op, b, A: L.machineApply(op), lam: lam.slice().sort((x, y) => y - x) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = 100;
  const decks = {
    'four apart': [1.0, 0.9, 0.82, 0.76],
    'one outlier': [1.0, 0.7, 0.66, 0.63],
    'two outliers': [1.0, 0.85, 0.62, 0.6],
  };
  for (const [name, top] of Object.entries(decks)) for (const seed of [1, 2]) {
    const D = bridgeDeck(makeRng(`e34 ${name} ${seed}`), n, top, 0.55);
    console.log(`\n${name} seed ${seed}: true top 5 = ${D.lam.slice(0, 5).map((x) => fmt(x, 4)).join(' ')}`);
    for (const variant of ['plain', 'full1', 'full2']) {
      const R = lanczos(D.A, D.b, 60, variant);
      const rows = [];
      for (const k of [10, 15, 20, 25, 30, 35, 40, 50, 60]) {
        const th = topRitz(R.d.slice(0, k), R.e.slice(0, k - 1), 5);
        const err4 = Math.max(...[0, 1, 2, 3].map((i) => Math.abs(th[i] - D.lam[i])));
        const dup = th.slice(0, 4).some((x, i) => i > 0 && Math.abs(x - th[i - 1]) < 1e-4);
        rows.push(`k${k}:${fmt(err4, 1)}${dup ? 'D' : ''}`);
      }
      console.log(`  ${variant.padEnd(5)} max err of top 4 (D = duplicate in top 4): ${rows.join(' ')}`);
    }
  }
}
