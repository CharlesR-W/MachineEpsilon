// Shared helpers for job definitions: deck construction, acceptance measures, job cards.
import { ref } from '../engine/index.js';

/** Round x to p significant decimal digits (what the machine will load). */
export const round = (x, p) => (x === 0 ? 0 : Number(x.toPrecision(p)));
export const roundVec = (v, p) => v.map((x) => round(x, p));
export const roundMat = (A, p) => A.map((row) => roundVec(row, p));

/** Uniform real with d significant digits, sign random if signed. */
export function digits(rng, lo, hi, p) { return round(rng.uniform(lo, hi), p); }

/**
 * Row-wise backward error: max_i |b - Ax|_i / (|A||x| + |b|)_i.
 * "Each equation balances to within this fraction of its own terms."
 * A row whose terms are all zero must have a zero residual.
 */
export function rowError(A, x, b) {
  let worst = 0;
  for (let i = 0; i < A.length; i++) {
    let r = b[i], scale = Math.abs(b[i]);
    for (let j = 0; j < x.length; j++) { r -= A[i][j] * x[j]; scale += Math.abs(A[i][j] * x[j]); }
    const e = scale === 0 ? (r === 0 ? 0 : Infinity) : Math.abs(r) / scale;
    if (!(e <= worst)) worst = Number.isNaN(e) ? Infinity : e;
  }
  return worst;
}

/** Upper triangle of a full matrix (zeros below), and the unit lower triangle. */
export const upperOf = (A) => A.map((row, i) => row.map((v, j) => (j >= i ? v : 0)));
export const unitLowerOf = (A) => A.map((row, i) => row.map((v, j) => (j < i ? v : j === i ? 1 : 0)));

/** A random matrix of the given size whose 1-norm condition number is below kmax. */
export function wellConditioned(rng, n, gen, kmax) {
  for (let t = 0; t < 1000; t++) {
    const A = gen();
    if (ref.cond1(A) < kmax) return A;
  }
  throw new Error('wellConditioned: no matrix found');
}

/**
 * Job cards are structured objects: see card.js and docs/rework/INTERFACES.md §1. The UI renders
 * them; cardToHtml() reproduces the old flattened markup, cardText() collects all card text.
 */
export { card, cardToHtml, cardText, isCard } from './card.js';

export const scalar = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });
export const vector = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
export const matrix = (name, mode, shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', type: 'real', shape, mode, ...extra });

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/**
 * A number for a check message, written as the UI writes measured quantities (src/ui/format.js
 * fmtNum): 2 significant digits, never e-notation (3.1 × 10⁻⁴ below 0.001 or above 99 999).
 */
export function fmtMeasure(x, sig = 2) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return '0';
  const a = Math.abs(x), neg = x < 0 ? '−' : '';
  if (a < 0.001 || a > 99999) {
    const [m, e] = a.toExponential(Math.max(0, sig - 1)).split('e');
    return `${neg}${Number(m)} × 10${[...String(Number(e))].map((c) => SUP[c]).join('')}`;
  }
  const t = String(Number(a.toPrecision(sig)));
  return neg + (a >= 10000 ? t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : t);
}

/**
 * The clause that ties a deck's measure to the ERROR figure (ERROR = measure ÷ allowed; the
 * figure on the result panel is the largest over all decks). `q` and `t` are as displayed.
 */
function errorClause(q, t, error) {
  const ratio = error > 1 && Number(error.toPrecision(2)) <= 1 ? 'more than 1' : fmtMeasure(error);
  const what = t === 1 ? `ERROR for this deck is the same number, ${ratio}` : `ERROR for this deck is ${fmtMeasure(q)} ÷ ${fmtMeasure(t)} = ${ratio}`;
  return error <= 1 ? `${what}; the ERROR figure is the largest over all decks` : `${what}; 1 or less passes`;
}

/**
 * A numeric verdict. The UI writes it as "<label> is <quantity>; allowed <tolerance>. <message>",
 * so `label` names the measure in the words of the card's acceptPlain ("the error in s, in % of
 * the exact sum,"). Options:
 *   percent: show quantity and tolerance in % (for cards that state the limit in %); ERROR is unchanged.
 *   explain: add the clause linking the measure to ERROR (default true; false for jobs before
 *            0.4 SMALL DIFFERENCE, where ERROR is not shown yet).
 * Non-finite or negative quantities (a result the machine never produced, or one that overflowed
 * in the check) become a structural failure instead of an invalid verdict.
 */
export function verdict(quantity, tolerance, label, message = '', { percent = false, explain = true } = {}) {
  if (!(quantity >= 0) || !Number.isFinite(quantity)) {
    return { ok: false, label, message: message || `${label} could not be worked out: it is not a finite number` };
  }
  const k = percent ? 100 : 1;
  const out = { quantity: quantity * k, tolerance: tolerance * k, label, message };
  if (tolerance > 0) {
    out.error = quantity / tolerance;
    if (explain) out.message = [message, errorClause(out.quantity, out.tolerance, out.error)].filter(Boolean).join('. ');
  }
  return out;
}

/**
 * Error measured against a scale (e.g. the sum of the sizes of the terms). When the scale is
 * zero every term is zero, and only an exact zero is accepted. `opts` as for verdict().
 */
export function sizedError(err, scale, tolerance, label, opts = {}) {
  if (scale === 0) return err === 0 ? verdict(0, tolerance, label, '', opts) : { ok: false, label, message: 'every term is zero, so the answer must be 0' };
  return verdict(Math.abs(err) / scale, tolerance, label, '', opts);
}
