// Shared helpers for job definitions: deck construction, acceptance measures, card markup.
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
 * Job card markup. Fields: from (client line), body (html paragraphs), given, ret, accept
 * (html), note (optional closing line). The UI styles the classes.
 */
export function card({ from, body, given, ret, accept, note }) {
  return [
    `<p class="card-from">${from}</p>`,
    body,
    '<dl class="card-contract">',
    `<dt>Given</dt><dd>${given}</dd>`,
    `<dt>Return</dt><dd>${ret}</dd>`,
    `<dt>Accepted when</dt><dd>${accept}</dd>`,
    '</dl>',
    note ? `<p class="card-note">${note}</p>` : '',
  ].join('\n');
}

export const scalar = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });
export const vector = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
export const matrix = (name, mode, shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', type: 'real', shape, mode, ...extra });

/**
 * A numeric verdict. Non-finite or negative quantities (a result the machine never
 * produced, or one that overflowed in the check) become a structural failure instead of
 * an invalid verdict.
 */
export function verdict(quantity, tolerance, label, message = '') {
  if (!(quantity >= 0) || !Number.isFinite(quantity)) {
    return { ok: false, label, message: message || `${label}: not a finite figure` };
  }
  return { quantity, tolerance, label, message };
}

/**
 * Error measured against a scale (e.g. the sum of the sizes of the terms). When the scale is
 * zero every term is zero, and only an exact zero is accepted.
 */
export function sizedError(err, scale, tolerance, label) {
  if (scale === 0) return err === 0 ? { quantity: 0, tolerance, label } : { ok: false, label, message: 'every term is zero, so the answer must be 0' };
  return verdict(Math.abs(err) / scale, tolerance, label);
}
