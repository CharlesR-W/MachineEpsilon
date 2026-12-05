// platform.js — small pure helpers of the track platform (API.md §10): plain-data copies that
// diagnostics may hold, row thinning, allowances.

const isPlainObject = (v) => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/**
 * A deep-frozen copy of plain data in which typed arrays have become frozen plain arrays
 * (API §10.1). `strict`: anything else (a function, a Map, a class instance, a cycle) throws.
 * Otherwise (the deck copy diagnostics receive, API §10.4) nothing of the original is reachable
 * through an object: a Map, Set, Date or class instance becomes a detached structuredClone copy
 * (left out when it cannot be cloned), a cycle is cut (left out); functions, the deck's own code,
 * are kept as they are.
 */
export function frozenCopy(v, strict = true, seen = new Set()) {
  if (v === null || typeof v !== 'object') {
    if (strict && (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint')) throw new Error(`not plain data: a ${typeof v}`);
    return v;
  }
  if (ArrayBuffer.isView(v)) {
    if (typeof SharedArrayBuffer !== 'undefined' && v.buffer instanceof SharedArrayBuffer) throw new Error('not plain data: a SharedArrayBuffer');
    return Object.freeze(Array.from(v));
  }
  if (seen.has(v)) { if (strict) throw new Error('not plain data: a cycle'); return undefined; }
  if (Array.isArray(v)) {
    seen.add(v);
    const out = Object.freeze(v.map((x) => frozenCopy(x, strict, seen)));
    seen.delete(v);
    return out;
  }
  if (!isPlainObject(v)) {
    if (strict) throw new Error(`not plain data: a ${v.constructor?.name || 'object'}`);
    try { return structuredClone(v); } catch { return undefined; }
  }
  seen.add(v);
  const out = {};
  for (const k of Object.keys(v)) out[k] = frozenCopy(v[k], strict, seen);
  seen.delete(v);
  return Object.freeze(out);
}

/** ctx.keep's record rule: a flat plain object of numbers, strings, booleans and nulls. */
export function checkRow(record) {
  if (!isPlainObject(record)) throw new Error('ctx.keep(record): record must be a plain object');
  for (const [k, v] of Object.entries(record)) {
    if (v !== null && typeof v !== 'number' && typeof v !== 'string' && typeof v !== 'boolean')
      throw new Error(`ctx.keep(record): field '${k}' must be a number, string, boolean or null`);
  }
  return Object.freeze({ ...record });
}

/**
 * Thin a table of rows to at most `limit` (API §10.5): the first and last rows, and from each of
 * limit − 2 runs of the rows between them the one with the largest |row[by]| (NaN and ±Infinity
 * count largest, a missing or non-numeric field smallest; the first on a tie). Order is kept.
 */
export function thinRows(rows, { by = 'error', limit = 2000 } = {}) {
  if (!Number.isInteger(limit) || limit < 2) throw new Error(`thinRows: limit must be an integer ≥ 2, got ${limit}`);
  const n = rows.length;
  if (n <= limit) return rows.slice();
  const score = (r) => {
    const v = r[by];
    if (typeof v !== 'number') return -1;
    return Number.isFinite(v) ? Math.abs(v) : Infinity;
  };
  const out = [rows[0]];
  const m = n - 2, B = limit - 2;
  for (let b = 0; b < B; b++) {
    const lo = 1 + Math.floor((b * m) / B), hi = 1 + Math.floor(((b + 1) * m) / B);
    if (hi <= lo) continue;
    let best = lo, bs = score(rows[lo]);
    for (let t = lo + 1; t < hi; t++) { const s = score(rows[t]); if (s > bs) { bs = s; best = t; } }
    out.push(rows[best]);
  }
  out.push(rows[n - 1]);
  return out;
}

/** The deck's allowance (API §10.8): test.allowance, else job.allowance(dims, test), else null. */
export function deckAllowance(job, test) {
  const a = test.allowance != null ? test.allowance : typeof job.allowance === 'function' ? job.allowance(test.dims || {}, test) : null;
  if (a == null) return null;
  if (typeof a !== 'number' || !Number.isFinite(a) || a <= 0) throw new Error(`job ${job.id}, deck '${test.name}': the allowance must be a finite number > 0, got ${a}`);
  return a;
}
