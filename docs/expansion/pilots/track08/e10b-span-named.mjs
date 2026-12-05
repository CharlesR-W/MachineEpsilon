// E10b (round 2): SPAN named decks under the backward contract of e10a (tolerances: orth 1e-3, start 1e-5,
// recurrence 1e-4; stop rule 1e-3 on the player's own columns). ERROR = max(orth/1e-3, start/1e-5, res/1e-4).
import * as L from './lib.mjs';
import { haarOperator } from './lib2.mjs';
import { check, asYouGo, naive } from './e10a-span-backward.mjs';
const { makeRng, fmt } = L;
const progs = { naive, one: (A, b, k) => asYouGo(A, b, k, 1), two: (A, b, k) => asYouGo(A, b, k, 2) };
function report(name, apply64, A, b, k) {
  const ref = L.arnoldi64(apply64, b, k), ratios = ref.H.slice(1, k).map((row, i) => row[i] / L.n64(apply64(ref.Q[i])));
  const parts = Object.entries(progs).map(([p, f]) => {
    let r; try { r = f(A, b, k); } catch (e) { return `${p}: fault (${e.message.slice(0, 30)})`; }
    if (r.Q.some((q) => q.some((x) => !Number.isFinite(x)))) return `${p}: divide by zero`;
    const c = check(apply64, b, r.Q, r.m, k), E = Math.max(c.orth / 1e-3, c.start / 1e-5, c.res / 1e-4);
    return `${p}: m ${r.m} ERROR ${fmt(E, 2)}${c.stopOk ? '' : ' STOP WRONG'} (orth ${fmt(c.orth, 2)}, res ${fmt(c.res, 2)})`;
  });
  console.log(`${name.padEnd(22)} exact min new part ${fmt(Math.min(...ratios), 2)} | ` + parts.join(' | '));
}
function haarDeck(seed, n, lamFn, bMode = 'dense') {
  const rng = makeRng(seed), lam = Array.from({ length: n }, (_, i) => lamFn(rng, i)), op = haarOperator(rng, lam);
  let b = Array.from({ length: n }, () => rng.normal()); if (bMode !== 'dense') { b = new Array(n).fill(0); lam.forEach((l, i) => { const v = op.vec(i), c = rng.normal(); for (let t = 0; t < n; t++) b[t] += c * v[t]; }); }
  const big = Math.max(...b.map(Math.abs)), size = 10 ** rng.uniform(-2, 2); b = b.map((x) => Number((x * size / big).toPrecision(3)));
  return { op, b, A: L.machineApply(op) };
}
// three stations
{ const M = [[2, 1, 0], [1, 2, 1], [0, 1, 2]], ap = (x) => M.map((r) => L.d64(r, x)); report('three stations', ap, (x) => ap(x).map(L.rnd), [1, 0, 0], 3); }
// small, bridge decks: uniform eigenvalues, Gaussian b
for (const [name, n, k, s] of [['small', 20, 4, 'small 1'], ['bridge, k = 8', 40, 8, 'bridge8 1'], ['bridge, k = 10 (40)', 40, 10, 'bridge10 1'], ['bridge, k = 10 (60)', 60, 10, 'bridge10 2']]) { const d = haarDeck('e10b ' + s, n, (rng) => rng.next()); report(name, d.op.apply64, d.A, d.b, k); }
// low bulk: one top eigenvalue, the rest in [0.13, 0.49] (one pass loses orthogonality as the top converges)
for (let s = 1; s <= 6; s++) { const d = haarDeck('e10b lowbulk ' + s, 40, (rng, i) => (i === 0 ? 1 : 0.13 + 0.36 * rng.next()), 'eig'); report(`low bulk ${s}`, d.op.apply64, d.A, d.b, 10); }
// no new direction
{ const n = 20, ap = (x) => x.map((t) => 2 * t), b = L.zeros(n); b[0] = 1; report('no new direction', ap, (x) => ap(x).map(L.rnd), b, 5); }
// three notes
for (let s = 1; s <= 2; s++) { const rng = makeRng('e10b three notes ' + s), n = 40, op = haarOperator(rng, Array.from({ length: n }, (_, i) => [0.2, 0.55, 1][i % 3])); const b = Array.from({ length: n }, () => Number(rng.uniform(-1, 1).toPrecision(3))); report(`three notes ${s}`, op.apply64, L.machineApply(op), b, 6); }
// the reviewer's 12-point example: forward span lost, backward contract
{
  const n = 12, d = [0.49, 0.49, 0.49, 0.49, 0.13, 0.13, 0.13, 0.13, 0.13, 0.13, 0.13, 1], e = [0.30, 0.25, 0.17, 0.11, 0.034, 0.034, 0.034, 0.034, 0.034, 0.034, 0];
  const T = L.tri(d, e), V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  V[1][1] = 12 / 13; V[1][11] = -5 / 13; V[11][1] = 5 / 13; V[11][11] = 12 / 13;
  const mv = (M, x) => M.map((r) => L.d64(r, x)), Vt = V[0].map((_, j) => V.map((r) => r[j]));
  const ap = (x) => mv(V, mv(T, mv(Vt, x))), b = L.zeros(n); b[0] = 1;
  report('reviewer 12-point', ap, (x) => ap(x).map(L.rnd), b, 10);
  const r = asYouGo((x) => ap(x).map(L.rnd), b, 10, 2), U = L.arnoldi64(ap, b, 10).Q.slice(0, 10);
  console.log(`  two passes: forward sine against the exact Krylov space ${fmt(L.subspaceSin(r.Q, U), 3)}`);
}
// memo figure: on bridge k = 10 (40), part of each normalised power outside the earlier powers
{
  const d = haarDeck('e10b bridge10 1', 40, (rng) => rng.next()); const V = [L.vdiv(d.b, L.norm(d.b))];
  for (let j = 1; j < 10; j++) { const w = d.A(V[j - 1]); V.push(L.vdiv(w, L.norm(w))); }
  const rem = V.map((v, j) => (j ? L.n64(v.map((x, i) => x - L.orthCols(V.slice(0, j)).reduce((s, q) => s + L.d64(q, v) * q[i], 0))) / L.n64(v) : 1));
  console.log('bridge, k = 10 (40): power j outside powers 0..j-1: ' + rem.map((x) => fmt(x, 2)).join(' '));
  const r = naive(d.A, d.b, 10), O = L.orthCols(r.Q), res = r.Q.slice(0, 9).map((q, j) => { const Aq = d.op.apply64(q); let v = Aq.slice(); for (let p = 0; p < 2; p++) for (const o of O.slice(0, j + 2)) { const t = L.d64(o, v); v = v.map((x, i) => x - t * o[i]); } return L.n64(v) / L.n64(Aq); });
  console.log('  naive: recurrence residual per column j = 0..8: ' + res.map((x) => fmt(x, 2)).join(' '));
}
