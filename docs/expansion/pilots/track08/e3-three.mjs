// E3 THREE VECTORS: largest eigenvalue from k = 30 applies with three n-vectors of scratch.
// Controls that fit in three vectors: power RQ, shifted power, best-in-plane each step (2-D Rayleigh-Ritz
// on v, Av with A·Av carried: 1 apply per step). Intended: plain three-term run; largest eigenvalue of T.
import * as L from './lib.mjs';
import { lanczos, topRitz, bridgeDeck } from './e34-lanczos.mjs';
const { makeRng, fmt } = L;

export function power(A, b, k, shift = 0) {
  let v = L.vdiv(b, L.norm(b)), lam = 0;
  for (let j = 0; j < k; j++) { let w = A(v); lam = L.dot(v, w); if (shift) w = L.axpyNeg(w, shift, v); v = L.vdiv(w, L.norm(w)); }
  return lam;
}
export function plane(A, b, k) {         // v, w = Av, z = Aw ; 2-D Rayleigh-Ritz on {v, w} each step
  let v = L.vdiv(b, L.norm(b)), w = A(v), th = 0;
  for (let j = 1; j < k; j++) {
    const z = A(w);
    const g11 = L.dot(v, v), g12 = L.dot(v, w), g22 = L.dot(w, w), h11 = g12, h12 = g22, h22 = L.dot(w, z);
    // largest root of det(H - t G) = 0 (float64 is fine for the 2×2: the player can do it exactly enough)
    const a = g11 * g22 - g12 * g12, bb = -(h11 * g22 + h22 * g11 - 2 * h12 * g12), c = h11 * h22 - h12 * h12;
    th = (-bb + Math.sqrt(Math.max(0, bb * bb - 4 * a * c))) / (2 * a);
    // eigenvector (H - th G) y = 0 -> y = (h12 - th g12, -(h11 - th g11))
    let y1 = h12 - th * g12, y2 = -(h11 - th * g11);
    if (!Number.isFinite(y1) || !Number.isFinite(y2) || Math.abs(y1) + Math.abs(y2) === 0) return th;
    const nv = L.axpy(L.scal(v, L.rnd(y1)), L.rnd(y2), w), nw = L.axpy(L.scal(w, L.rnd(y1)), L.rnd(y2), z);
    const s = L.norm(nv); v = L.vdiv(nv, s); w = L.vdiv(nw, s);
  }
  return th;
}
if (import.meta.url === `file://${process.argv[1]}`) {
const n = 100, k = 30;
for (const [l2, label] of [[0.95, 'lam2 0.95'], [0.9, 'lam2 0.90']]) {
  const rows = [];
  for (let seed = 1; seed <= 200; seed++) {
    const D = bridgeDeck(makeRng(`e3 ${l2} ${seed}`), n, [1, l2], l2 * 0.98);
    const R = lanczos(D.A, D.b, k, 'plain');
    const ritz = topRitz(R.d, R.e, 1)[0];
    rows.push({ pow: Math.abs(1 - power(D.A, D.b, k)), sh: Math.abs(1 - power(D.A, D.b, k, 0.5)), pl: Math.abs(1 - plane(D.A, D.b, k)), lz: Math.abs(1 - ritz) });
    if (seed <= 3) console.log(`${label} seed ${seed}: power ${fmt(rows.at(-1).pow, 2)} shifted ${fmt(rows.at(-1).sh, 2)} plane ${fmt(rows.at(-1).pl, 2)} three-term ${fmt(rows.at(-1).lz, 2)}`);
  }
  const q = (key, f) => { const s = rows.map((r) => r[key]).sort((a, b) => a - b); return fmt(s[Math.floor(f * (s.length - 1))], 2); };
  console.log(`${label}, 200 decks: min/median/max  power ${q('pow', 0)}/${q('pow', 0.5)}/${q('pow', 1)}  shifted ${q('sh', 0)}/${q('sh', 0.5)}/${q('sh', 1)}  plane ${q('pl', 0)}/${q('pl', 0.5)}/${q('pl', 1)}  three-term ${q('lz', 0)}/${q('lz', 0.5)}/${q('lz', 1)}`);
}
}
