// Shared helpers for job definitions: deck construction, acceptance measures, job cards.
import { ref, fp, MachineFault, settleError, frozenCopy, thinRows, validateViews, checkViewData } from '../engine/index.js';

export { thinRows, validateViews, checkViewData };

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
 * figure on the result panel is the largest over all decks).
 */
function errorClause(error) {
  const ratio = error > 1 && Number(error.toPrecision(2)) <= 1 ? 'more than 1' : fmtMeasure(error);
  const what = `ERROR for this deck (the measure ÷ the allowed amount) is ${ratio}`;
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
    out.error = settleError(quantity / tolerance);
    if (explain) out.message = [message, errorClause(out.error)].filter(Boolean).join('. ');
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

// ------------------------------------------------------------ track platform helpers (API §10.11)

const DRAW_KINDS = new Set(['sign', 'uniform', 'normal', 'index']);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * A native that draws random numbers from an explicit generator kept in run state
 * (io.state[key]), so every deck run draws the same numbers, the immediate line never moves the
 * stream, and Verify starts afresh. Scalar shape: `r = draw()` (`k = pick(m)` for 'index');
 * vector shape: `draw(v)` fills v (`pick(m, v)`).
 */
export function drawNative(opts = {}) {
  const { kind, shape = 'scalar', lo = 0, hi = 1, mu = 0, sigma = 1, cost = 1, key = 'draw', seed = '' } = opts;
  if (!DRAW_KINDS.has(kind)) throw new Error(`drawNative: kind must be one of ${[...DRAW_KINDS].join(', ')}, got ${kind}`);
  if (shape !== 'scalar' && shape !== 'vector') throw new Error(`drawNative: shape must be 'scalar' or 'vector', got ${shape}`);
  if (kind === 'uniform' && !(finite(lo) && finite(hi) && lo < hi)) throw new Error(`drawNative: uniform needs finite lo < hi, got [${lo}, ${hi})`);
  if (kind === 'normal' && !(finite(mu) && finite(sigma) && sigma >= 0)) throw new Error(`drawNative: normal needs finite mu and sigma ≥ 0, got mu ${mu}, sigma ${sigma}`);
  if (!(finite(cost) && cost >= 0)) throw new Error(`drawNative: cost must be a finite number ≥ 0, got ${cost}`);
  if (typeof key !== 'string' || !key || key in Object.prototype) throw new Error(`drawNative: key must be a non-empty string that is not a property of every object, got ${key}`);
  if (typeof seed !== 'string') throw new Error('drawNative: seed must be a string');
  const type = kind === 'index' ? 'int' : 'real';
  const out = shape === 'vector' ? vector('v', 'out', ['count'], type) : scalar('r', 'out', type);
  const params = kind === 'index' ? [scalar('m', 'in', 'int'), out] : [out];
  const checked = new Set(); // precisions whose lo and hi have been checked
  return {
    params,
    cost: (io) => (shape === 'vector' ? cost * io.args.v.length : cost),
    run(io) {
      let m = 0;
      if (kind === 'index') {
        m = io.args.m.value;
        if (!(m >= 1)) io.fault(`${io.name} needs m ≥ 1, got ${m}`);
        if (m > 2 ** 32) io.fault(`${io.name} needs m ≤ ${2 ** 32}, got ${m}`);
      }
      if (kind === 'uniform' && !checked.has(io.p)) {
        for (const v of [lo, hi]) if (fp.toNumber(fp.fromValue(v, io.p)) !== v) throw new Error(`${io.name}: ${v} is not exactly representable with ${io.p} digits; give drawNative a lo and hi the machine can hold`);
        checked.add(io.p);
      }
      if (!Object.hasOwn(io.state, key)) io.state[key] = ref.rngState(`${io.job}:${io.test.name}:${key}:${seed}`);
      const st = io.state[key];
      const one = () => {
        switch (kind) {
          case 'sign': return (ref.rngU32(st) >>> 31) === 1 ? 1 : -1;
          case 'index': {
            const L = Math.floor(2 ** 32 / m) * m;
            let w;
            do w = ref.rngU32(st); while (w >= L);
            return w % m;
          }
          case 'normal': return fp.toNumber(fp.fromValue(mu + sigma * ref.rngNormal(st), io.p));
          default: {
            for (let t = 0; t < 64; t++) {
              const x = fp.toNumber(fp.fromValue(lo + (hi - lo) * ref.rngNext(st), io.p));
              if (x < hi) return x;
            }
            throw new Error(`${io.name}: 64 draws in a row rounded to ${hi}; the interval [${lo}, ${hi}) is too narrow at ${io.p} digits`);
          }
        }
      };
      if (shape === 'scalar') { const x = one(); io.args.r.set(x, x); return; }
      const v = io.args.v;
      const xs = [];
      for (let i = 0; i < v.length; i++) xs.push(one());
      xs.forEach((x, i) => v.set(i, x, x));
    },
  };
}

const MIN_NORMAL = 2.2250738585072014e-308;
/** A finite double as [m, e] with value m·10^e (m a BigInt): its shortest round-trip decimal, as a deck's numbers are read. */
function decimalParts(x) {
  if (!Number.isFinite(x)) return null;
  if (x === 0) return [0n, 0];
  const d = fp.parseDecimal(String(x));
  return [BigInt(d.neg ? `-${d.digits}` : d.digits), d.exp];
}
/** Σ a[j]·x[j] for decimals given as [m, e] pairs, exact, as decimal text. */
function exactDotText(a, x) {
  let E = 0;
  for (let j = 0; j < a.length; j++) if (a[j][0] !== 0n && x[j][0] !== 0n) E = Math.min(E, a[j][1] + x[j][1]);
  let sum = 0n;
  for (let j = 0; j < a.length; j++) {
    if (a[j][0] === 0n || x[j][0] === 0n) continue;
    sum += a[j][0] * x[j][0] * 10n ** BigInt(a[j][1] + x[j][1] - E);
  }
  return `${sum}e${E}`;
}

/**
 * A sealed linear operator y = A·x (or Aᵀ·x), the only way the player reaches A. With `matrix`,
 * the machine result is the exact product of A's entries and x's machine values, both read as
 * decimals, each entry rounded once to p digits; with `apply` it is the author's float64 product
 * rounded once. The shadow is the float64 product with x's shadows, unrounded.
 */
export function operatorNative(opts = {}) {
  const { matrix: matrixOf, apply, transpose = false, cost, shape = ['n', 'n'], x = 'x', y = 'y' } = opts;
  if ((typeof matrixOf === 'function') === (typeof apply === 'function')) throw new Error('operatorNative: give exactly one of matrix(test) and apply(test, x)');
  if (transpose && !matrixOf) throw new Error('operatorNative: transpose needs matrix(test)');
  if (!(finite(cost) && cost >= 0) && typeof cost !== 'function') throw new Error('operatorNative: cost must be a number ≥ 0 or a function ({ rows, cols }, test) → cycles');
  if (!Array.isArray(shape) || shape.length !== 2) throw new Error('operatorNative: shape must be [rows, cols]');
  if (typeof x !== 'string' || typeof y !== 'string' || x === y) throw new Error('operatorNative: x and y must be two different parameter names');
  const [R, C] = shape;
  const params = [vector(x, 'in', [transpose ? R : C]), vector(y, 'out', [transpose ? C : R])];
  const cache = new WeakMap(), decimals = new WeakMap();
  const A = (test) => {
    if (!cache.has(test)) cache.set(test, matrixOf(test));
    return cache.get(test);
  };
  /** Row i of A (column i under transpose) as decimal parts, worked out the first time it is needed. */
  const decimalRow = (test, i) => {
    const M = A(test);
    if (!decimals.has(test)) decimals.set(test, new Map());
    const rows = decimals.get(test);
    if (!rows.has(i)) rows.set(i, transpose ? M.map((row) => decimalParts(row[i])) : Array.from(M[i], decimalParts));
    return rows.get(i);
  };
  return {
    params,
    cost(io) {
      if (io.overlaps(x, y)) io.fault(`${io.name}: ${x} and ${y} must be different vectors`);
      if (matrixOf) {
        const M = A(io.test), rows = M.length, cols = rows ? M[0].length : 0;
        const nin = transpose ? rows : cols, nout = transpose ? cols : rows;
        if (io.args[x].length !== nin) io.fault(`${io.name}: the operator is ${rows} × ${cols}, but ${x} has ${io.args[x].length} entries`, 'shape');
        if (io.args[y].length !== nout) io.fault(`${io.name}: the operator is ${rows} × ${cols}, but ${y} has ${io.args[y].length} entries`, 'shape');
      }
      if (typeof cost !== 'function') return cost;
      const rows = io.args[transpose ? x : y].length, cols = io.args[transpose ? y : x].length;
      return cost({ rows, cols }, io.test);
    },
    run(io) {
      const X = io.args[x], Y = io.args[y];
      const xv = new Float64Array(X.length), xs = new Float64Array(X.length);
      for (let i = 0; i < X.length; i++) { xv[i] = X.get(i); xs[i] = X.shadow(i); }
      let yv, ys, size = null;
      if (matrixOf) {
        const M = A(io.test);
        const prod = (v, sizes) => {
          const out = new Float64Array(Y.length);
          for (let i = 0; i < Y.length; i++) {
            let s = 0, a = 0, exact = false;
            for (let j = 0; j < v.length; j++) {
              const m = transpose ? M[j][i] : M[i][j], t = m * v[j];
              s += t; a += Math.abs(t);
              // a subnormal entry of A is not within half a unit in the last place of its decimal
              if (sizes && m !== 0 && Math.abs(m) < MIN_NORMAL) exact = true;
            }
            out[i] = s;
            if (sizes) sizes[i] = exact ? NaN : a;
          }
          return out;
        };
        size = new Float64Array(Y.length);
        yv = prod(xv, size); ys = prod(xs);
      } else {
        // copy each product at once: apply may reuse its output buffer
        const product = (v) => {
          const r = apply(io.test, v);
          if (!r || r.length !== Y.length) throw new Error(`${io.name}: apply(test, x) must return ${Y.length} numbers`);
          if (r instanceof Float64Array) return Float64Array.from(r);
          const out = Array.from(r);
          if (out.some((v) => typeof v !== 'number')) throw new Error(`${io.name}: apply(test, x) must return numbers`);
          return out;
        };
        yv = product(xv); ys = product(xs);
      }
      // The float64 sum is within `slack` of the exact decimal sum (X.length products and sums, and
      // each double within half a unit in the last place of the decimal it stands for). When
      // every number that near rounds to the same p digits, that is the exact product rounded
      // once; otherwise (cancellation, or a sum beside a rounding boundary) add it up exactly.
      // The fast path is taken only when the sizes are well inside the range of a double (no sum,
      // bound or product near overflow or underflow) and no entry of A in the row is subnormal.
      let xd = null;
      const exactEntry = (i) => {
        if (size[i] === 0) return fp.ZERO;
        if (size[i] > 1e-280 && size[i] < 1e290) {
          const slack = (X.length + 4) * 2.5e-16 * size[i];
          const lo = fp.fromValue(yv[i] - slack, io.p), hi = fp.fromValue(yv[i] + slack, io.p);
          if (lo.m === hi.m && lo.e === hi.e) return lo;
        }
        const row = decimalRow(io.test, i);
        if (row.some((d) => d === null)) io.fault(`${io.name}: entry ${i} of the product is not finite`);
        xd ??= Array.from(xv, decimalParts);
        try { return fp.fromString(exactDotText(row, xd), io.p); } catch (e) {
          if (e instanceof MachineFault && e.kind === 'overflow') io.fault(`${io.name}: entry ${i} of the product is too large for the machine`, 'overflow');
          throw e;
        }
      };
      const vals = [];
      for (let i = 0; i < Y.length; i++) {
        if (size) { vals.push(fp.toNumber(exactEntry(i))); continue; }
        if (!Number.isFinite(yv[i])) io.fault(`${io.name}: entry ${i} of the product is not finite`);
        if (Math.abs(yv[i]) >= 1e301) io.fault(`${io.name}: entry ${i} of the product, ${yv[i]}, is too large for the machine`, 'overflow');
        vals.push(fp.toNumber(fp.fromValue(yv[i], io.p)));
      }
      vals.forEach((v, i) => Y.set(i, v, ys[i]));
    },
  };
}

/**
 * The standard driver for a routine that maps scalar inputs to scalar results (Track 12): one
 * positional call per value, one kept row per value, a deck failure for a value over its cycle or
 * step allowance. Returns the rows (info.result).
 */
export function tableDriver(opts = {}) {
  const { routine, values, args = (a) => [a], row = (a, results) => ({ at: a, value: results[0] }), cycles = null, steps = null, format = String } = opts;
  if (typeof routine !== 'string') throw new Error('tableDriver: routine must be a routine name');
  if (typeof values !== 'function') throw new Error('tableDriver: values(test) must be a function');
  return function* tableRun(ctx, test) {
    const rows = [];
    for (const a of values(test)) {
      const c0 = ctx.cycles, s0 = ctx.steps;
      const results = yield* ctx.call(routine, args(a, test));
      const dc = ctx.cycles - c0, ds = ctx.steps - s0;
      const r = { ...row(a, results, test), cycles: dc, steps: ds };
      ctx.keep(r);
      rows.push(r);
      if (cycles != null && dc > cycles) ctx.fail(`value ${format(a)} took ${dc} cycles; at most ${cycles} are allowed`);
      if (steps != null && ds > steps) ctx.fail(`value ${format(a)} took ${ds} steps; at most ${steps} are allowed`);
    }
    return rows;
  };
}

/**
 * Arithmetic on JS numbers exactly as the machine does it at p digits (inputs read as the machine
 * reads a deck's numbers). Division by zero, a negative square root and overflow throw MachineFault.
 */
export function machineOps(p) {
  const R = (x) => fp.fromValue(x, p);
  const N = (r) => fp.toNumber(r);
  return {
    round: (a) => N(R(a)),
    add: (a, b) => N(fp.add(R(a), R(b), p)),
    sub: (a, b) => N(fp.sub(R(a), R(b), p)),
    mul: (a, b) => N(fp.mul(R(a), R(b), p)),
    div: (a, b) => N(fp.div(R(a), R(b), p)),
    sqrt: (a) => N(fp.sqrt(R(a), p)),
  };
}
export { MachineFault };

/**
 * fn(...args), computed again only when keyOf(...args) changes. Equal keys must mean equal
 * results; the result is plain data, returned as a deep-frozen copy (typed arrays as arrays).
 */
export function memoLast(fn, keyOf) {
  if (typeof fn !== 'function' || typeof keyOf !== 'function') throw new Error('memoLast(fn, keyOf): two functions');
  let key, value, has = false;
  return (...args) => {
    const k = keyOf(...args);
    if (typeof k !== 'string') throw new Error('memoLast: keyOf must return a string');
    if (!has || k !== key) { value = frozenCopy(fn(...args)); key = k; has = true; }
    return value;
  };
}

/**
 * Problems with the chapter fields of the track platform: `track` (a non-empty id; absent on core
 * chapters 0–7, present on every later one) and `after` (existing chapter numbers, not the
 * chapter's own), and a job's own `after`.
 */
export function validateChapters(chapters, jobs = []) {
  const probs = [];
  const numbers = new Set(chapters.map((c) => c.number));
  const checkAfter = (after, own, where) => {
    if (after === undefined) return;
    if (!Array.isArray(after)) { probs.push(`${where}: after must be an array of chapter numbers`); return; }
    for (const n of after) {
      if (!numbers.has(n)) probs.push(`${where}: after names chapter ${n}, which does not exist`);
      if (n === own) probs.push(`${where}: after names its own chapter ${n}`);
    }
  };
  for (const c of chapters) {
    const where = `chapter ${c.number}`;
    if (c.number <= 7 && c.track !== undefined) probs.push(`${where}: a core chapter has no track`);
    if (c.number > 7 && (typeof c.track !== 'string' || !c.track)) probs.push(`${where}: a track chapter needs a track id`);
    checkAfter(c.after, c.number, where);
  }
  for (const j of jobs) checkAfter(j.after, j.chapter, `job ${j.id}`);
  return probs;
}
