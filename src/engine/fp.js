// fp.js — exact decimal arithmetic for MACHINE EPSILON (DESIGN §2.1, §7.2, §7.12).
//
// A real is { m, e, s }: value = m × 10^e exactly, with m a signed integer
// normalised to P significant digits (10^(P-1) <= |m| < 10^P), zero = (0, 0),
// and s a float64 "shadow" computed by the same operations without rounding.
// Every operation is computed exactly and rounded once, ties to even.
//
// Two implementations:
//   * a number path for P <= 7, in which every intermediate is an exact
//     float64 integer (< 2^53);
//   * a BigInt path for any P (used for the 2p-digit accumulator, P <= 14).
// Both are differential-tested against decimal.js.

export const MAX_FAST_P = 7;
export const MAX_P = 14;
export const EXP_LIMIT = 300;

// Exact powers of ten as doubles (exact up to 10^22).
const P10 = [];
for (let i = 0; i <= 22; i++) P10.push(Number('1e' + i));
const B10 = [];
for (let i = 0; i <= 64; i++) B10.push(10n ** BigInt(i));
function b10(k) { return k < B10.length ? B10[k] : 10n ** BigInt(k); }

export class Real {
  constructor(m, e, s) { this.m = m; this.e = e; this.s = s; }
}

/** A machine fault raised by arithmetic or by the VM. kind is a short code. */
export class MachineFault extends Error {
  constructor(kind, message) { super(message); this.kind = kind; this.name = 'MachineFault'; }
}

export const ZERO = Object.freeze(new Real(0, 0, 0));

// ---------------------------------------------------------------- helpers

/** Number of decimal digits of a positive integer n < 10^16 held in a double. */
export function ndig(n) {
  if (n < 1e8) {
    if (n < 1e4) return n < 1e2 ? (n < 10 ? 1 : 2) : (n < 1e3 ? 3 : 4);
    return n < 1e6 ? (n < 1e5 ? 5 : 6) : (n < 1e7 ? 7 : 8);
  }
  if (n < 1e12) return n < 1e10 ? (n < 1e9 ? 9 : 10) : (n < 1e11 ? 11 : 12);
  if (n < 1e16) return n < 1e14 ? (n < 1e13 ? 13 : 14) : (n < 1e15 ? 15 : 16);
  let d = 17;
  while (d <= 22 && n >= P10[d]) d++;
  return d;
}

/** Faults on overflow; returns true when the result underflows (it then flushes to zero). */
function rangeCheck(ex, P) {
  const E = ex + P - 1;
  if (E > EXP_LIMIT) throw new MachineFault('overflow', 'overflow: the size of the result rounds to 10³⁰¹ or more, beyond the largest number the machine holds');
  return E < -EXP_LIMIT;
}

/**
 * Round the positive exact integer N (a double < 2^53) times 10^e to P digits.
 * sticky = true means the true value is strictly above N × 10^e by less than
 * one unit of N (requires N to have more than P digits).
 */
function finish(neg, N, e, P, sticky, s) {
  const d = ndig(N);
  let q, ex;
  if (d <= P) {
    q = N * P10[P - d];
    ex = e - (P - d);
  } else {
    const k = d - P, D = P10[k];
    q = Math.floor(N / D);
    let r = N - q * D;
    if (r < 0) { q -= 1; r += D; } else if (r >= D) { q += 1; r -= D; }
    const h = D / 2;
    if (r > h || (r === h && (sticky || q % 2 === 1))) q += 1;
    ex = e + k;
    if (q === P10[P]) { q = P10[P - 1]; ex += 1; }
  }
  if (rangeCheck(ex, P)) return new Real(0, 0, s); // underflow flushes to zero
  return new Real(neg ? -q : q, ex, s);
}

function finishBig(neg, N, e, P, sticky, s) {
  const d = N.toString().length;
  let q, ex;
  if (d <= P) {
    q = N * b10(P - d);
    ex = e - (P - d);
  } else {
    const k = d - P, D = b10(k);
    q = N / D;
    const r2 = (N % D) * 2n;
    if (r2 > D || (r2 === D && (sticky || (q & 1n) === 1n))) q += 1n;
    ex = e + k;
    if (q === b10(P)) { q = b10(P - 1); ex += 1; }
  }
  if (rangeCheck(ex, P)) return new Real(0, 0, s);
  const qn = Number(q);
  return new Real(neg ? -qn : qn, ex, s);
}

/** Bring x to exactly P digits (rounding if it has more). */
export function round(x, P) {
  const m = x.m;
  if (m === 0) return new Real(0, 0, x.s);
  const a = m < 0 ? -m : m;
  if (a >= P10[P - 1] && a < P10[P]) return x;
  if (a < 2 ** 53) return finish(m < 0, a, x.e, P, false, x.s);
  return finishBig(m < 0, BigInt(a), x.e, P, false, x.s);
}

// --------------------------------------------------------------- fast path

function nf(x, P) {
  // Guard: fast operations require P-digit normalised operands.
  const a = x.m < 0 ? -x.m : x.m;
  if (a === 0 || (a >= P10[P - 1] && a < P10[P])) return x;
  return round(x, P);
}

function addCoreFast(m1, e1, m2, e2, P, s) {
  if (m1 === 0) return m2 === 0 ? new Real(0, 0, s) : new Real(m2, e2, s);
  if (m2 === 0) return new Real(m1, e1, s);
  if (e1 < e2) { let t = m1; m1 = m2; m2 = t; t = e1; e1 = e2; e2 = t; }
  const d = e1 - e2;
  // With both operands normalised, a gap of P+2 or more leaves the larger
  // operand unchanged: |small| < 10^(e1-2), under half the spacing below
  // |large| even at a power of ten. (Equivalent to the sticky-digit rule.)
  if (d > P + 1) return new Real(m1, e1, s);
  const N = m1 * P10[d] + m2; // |N| < 10^(2P+1) <= 10^15 < 2^53: exact
  if (N === 0) return new Real(0, 0, s);
  return N < 0 ? finish(true, -N, e2, P, false, s) : finish(false, N, e2, P, false, s);
}

function addFast(a, b, P) {
  a = nf(a, P); b = nf(b, P);
  return addCoreFast(a.m, a.e, b.m, b.e, P, a.s + b.s);
}
function subFast(a, b, P) {
  a = nf(a, P); b = nf(b, P);
  return addCoreFast(a.m, a.e, -b.m, b.e, P, a.s - b.s);
}
function mulFast(a, b, P) {
  a = nf(a, P); b = nf(b, P);
  const s = a.s * b.s;
  if (a.m === 0 || b.m === 0) return new Real(0, 0, s);
  const N = a.m * b.m; // |N| < 10^14: exact
  return N < 0 ? finish(true, -N, a.e + b.e, P, false, s) : finish(false, N, a.e + b.e, P, false, s);
}
function divFast(a, b, P) {
  a = nf(a, P); b = nf(b, P);
  const s = a.s / b.s;
  if (b.m === 0) throw new MachineFault('divide-by-zero', 'division by zero');
  if (a.m === 0) return new Real(0, 0, s);
  const neg = (a.m < 0) !== (b.m < 0);
  const m1 = a.m < 0 ? -a.m : a.m, m2 = b.m < 0 ? -b.m : b.m;
  const N = m1 * P10[P + 1]; // < 10^(2P+1) <= 10^15: exact
  let q = Math.floor(N / m2);
  let r = N - q * m2;
  if (r < 0) { q -= 1; r += m2; } else if (r >= m2) { q += 1; r -= m2; }
  // m1/m2 is in (0.1, 10), so q has P+1 or P+2 digits.
  return finish(neg, q, a.e - b.e - (P + 1), P, r !== 0, s);
}
function isqrtNum(N) {
  let s = Math.floor(Math.sqrt(N));
  while (s * s > N) s--;
  while ((s + 1) * (s + 1) <= N) s++;
  return s;
}
function sqrtFast(a, P) {
  a = nf(a, P);
  const s = Math.sqrt(a.s);
  if (a.m < 0) throw new MachineFault('sqrt-negative', 'square root of a negative number');
  if (a.m === 0) return new Real(0, 0, s);
  // N = m × 10^t has 2P-1 or 2P digits and (e - t) is even.
  const t = ((a.e - (P - 1)) % 2 === 0) ? P - 1 : P;
  const N = a.m * P10[t]; // < 10^14: exact
  let r = isqrtNum(N);
  let ex = (a.e - t) / 2;
  // round half up/down: sqrt(N) > r + 1/2  <=>  N - r^2 > r  (ties impossible)
  if (N - r * r > r) r += 1;
  if (r === P10[P]) { r = P10[P - 1]; ex += 1; }
  if (rangeCheck(ex, P)) return new Real(0, 0, s);
  return new Real(r, ex, s);
}

// ---------------------------------------------------------------- big path

function normBig(x, P) {
  // returns [sign, |M| as BigInt normalised to exactly P digits, e]
  if (x.m === 0) return [0, 0n, 0];
  let M = BigInt(x.m < 0 ? -x.m : x.m);
  let e = x.e;
  const d = M.toString().length;
  if (d > P) {
    const r = round(x, P); // only happens if a value wider than P is supplied
    return normBig(r, P);
  }
  M *= b10(P - d); e -= P - d;
  return [x.m < 0 ? -1 : 1, M, e];
}

function addCoreBig(a, b, bneg, P, s) {
  let [sa, Ma, ea] = normBig(a, P);
  let [sb, Mb, eb] = normBig(b, P);
  if (bneg) sb = -sb;
  if (sa === 0) return sb === 0 ? new Real(0, 0, s) : new Real(sb * Number(Mb), eb, s);
  if (sb === 0) return new Real(sa * Number(Ma), ea, s);
  if (ea < eb) { [sa, Ma, ea, sb, Mb, eb] = [sb, Mb, eb, sa, Ma, ea]; }
  const d = ea - eb;
  // Align by at most P+2 digits; everything beyond folds into a sticky digit.
  const G = Math.min(d, P + 2);
  let Bs = Mb, sticky = false;
  if (d > G) {
    const D = b10(d - G);
    Bs = Mb / D;
    sticky = (Mb % D) !== 0n;
  }
  // Work at scale 10^(ea - G); the true small operand is Bs + (sticky ? frac : 0).
  // Represent the sticky fraction as one extra unit at a further digit.
  let A = Ma * b10(G), B = Bs;
  let e = ea - G;
  if (sticky) { A *= 10n; B = B * 10n + 1n; e -= 1; }
  const N = BigInt(sa) * A + BigInt(sb) * B;
  if (N === 0n) return new Real(0, 0, s);
  return N < 0n ? finishBig(true, -N, e, P, false, s) : finishBig(false, N, e, P, false, s);
}

function addBig(a, b, P) { return addCoreBig(a, b, false, P, a.s + b.s); }
function subBig(a, b, P) { return addCoreBig(a, b, true, P, a.s - b.s); }
function mulBig(a, b, P) {
  const s = a.s * b.s;
  const [sa, Ma, ea] = normBig(a, P), [sb, Mb, eb] = normBig(b, P);
  if (sa === 0 || sb === 0) return new Real(0, 0, s);
  return finishBig(sa * sb < 0, Ma * Mb, ea + eb, P, false, s);
}
function divBig(a, b, P) {
  const s = a.s / b.s;
  const [sa, Ma, ea] = normBig(a, P), [sb, Mb, eb] = normBig(b, P);
  if (sb === 0) throw new MachineFault('divide-by-zero', 'division by zero');
  if (sa === 0) return new Real(0, 0, s);
  const N = Ma * b10(P + 1);
  const q = N / Mb, r = N % Mb;
  return finishBig(sa * sb < 0, q, ea - eb - (P + 1), P, r !== 0n, s);
}
export function isqrtBig(N) {
  if (N < 0n) throw new RangeError('isqrtBig: negative');
  if (N < 2n) return N;
  // Newton's method from a proven upper bound decreases monotonically to floor(sqrt(N)).
  const bits = N.toString(2).length;
  let x = 1n << BigInt(Math.ceil(bits / 2));
  for (;;) {
    const y = (x + N / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}
function sqrtBig(a, P) {
  const s = Math.sqrt(a.s);
  const [sa, Ma, ea] = normBig(a, P);
  if (sa < 0) throw new MachineFault('sqrt-negative', 'square root of a negative number');
  if (sa === 0) return new Real(0, 0, s);
  const t = ((ea - (P - 1)) % 2 === 0) ? P - 1 : P;
  const N = Ma * b10(t);
  let r = isqrtBig(N);
  let ex = (ea - t) / 2;
  if (N - r * r > r) r += 1n;
  if (r === b10(P)) { r = b10(P - 1); ex += 1; }
  if (rangeCheck(ex, P)) return new Real(0, 0, s);
  return new Real(Number(r), ex, s);
}

// ------------------------------------------------------------- public ops

export const fast = { add: addFast, sub: subFast, mul: mulFast, div: divFast, sqrt: sqrtFast };
export const big = { add: addBig, sub: subBig, mul: mulBig, div: divBig, sqrt: sqrtBig };

export function add(a, b, P) { return P <= MAX_FAST_P ? addFast(a, b, P) : addBig(a, b, P); }
export function sub(a, b, P) { return P <= MAX_FAST_P ? subFast(a, b, P) : subBig(a, b, P); }
export function mul(a, b, P) { return P <= MAX_FAST_P ? mulFast(a, b, P) : mulBig(a, b, P); }
export function div(a, b, P) { return P <= MAX_FAST_P ? divFast(a, b, P) : divBig(a, b, P); }
export function sqrt(a, P) { return P <= MAX_FAST_P ? sqrtFast(a, P) : sqrtBig(a, P); }
export function neg(a) { return new Real(a.m === 0 ? 0 : -a.m, a.e, -a.s); }
export function abs(a) { return a.m < 0 ? new Real(-a.m, a.e, Math.abs(a.s)) : new Real(a.m, a.e, Math.abs(a.s)); }

/** Exact comparison of two reals (any normalisation): -1, 0 or 1. */
export function cmp(a, b) {
  const m1 = a.m, m2 = b.m;
  const s1 = Math.sign(m1), s2 = Math.sign(m2);
  if (s1 !== s2) return s1 < s2 ? -1 : 1;
  if (s1 === 0) return 0;
  let x = s1 < 0 ? -m1 : m1, y = s2 < 0 ? -m2 : m2;
  const dx = ndig(x), dy = ndig(y);
  const E1 = a.e + dx, E2 = b.e + dy;
  let c;
  if (E1 !== E2) c = E1 > E2 ? 1 : -1;
  else {
    if (dx < dy) x *= P10[dy - dx]; else if (dy < dx) y *= P10[dx - dy];
    c = x > y ? 1 : x < y ? -1 : 0;
  }
  return s1 < 0 ? (c === 0 ? 0 : -c) : c;
}

/** Convert an integer (|n| <= 10^9 in the machine; any safe integer accepted) to a P-digit real. */
export function fromInt(n, P) {
  if (n === 0) return new Real(0, 0, 0);
  const a = n < 0 ? -n : n;
  if (a < 2 ** 53) return finish(n < 0, a, 0, P, false, n);
  return finishBig(n < 0, BigInt(a), 0, P, false, n);
}

const NUM_RE = /^\s*([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?\s*$/;

/** Parse decimal text exactly: returns { neg, digits (string, no leading zeros), exp } or null. value = digits × 10^exp */
export function parseDecimal(text) {
  const mt = NUM_RE.exec(String(text));
  if (!mt) return null;
  const ip = mt[2] || '', fp = mt[3] || '';
  if (ip === '' && fp === '') return null;
  let digits = (ip + fp).replace(/^0+/, '');
  let exp = (mt[4] ? parseInt(mt[4], 10) : 0) - fp.length;
  if (digits === '') return { neg: false, digits: '', exp: 0 };
  // strip trailing zeros
  const t = digits.replace(/0+$/, '');
  exp += digits.length - t.length;
  return { neg: mt[1] === '-', digits: t, exp };
}

/**
 * Correctly round decimal text to P digits (ties to even). The shadow is the
 * rounded value (DESIGN §2.1). Returns a Real; throws MachineFault on range.
 */
export function fromString(text, P) {
  const d = parseDecimal(text);
  if (!d) throw new MachineFault('type', `not a number: "${text}"`);
  if (d.digits === '') return new Real(0, 0, 0);
  const ds = d.digits;
  let q, ex;
  if (ds.length <= P) {
    q = Number(ds) * P10[P - ds.length];
    ex = d.exp - (P - ds.length);
  } else {
    q = Number(ds.slice(0, P));
    const next = ds.charCodeAt(P) - 48;
    const restNonzero = /[1-9]/.test(ds.slice(P + 1));
    ex = d.exp + (ds.length - P);
    if (next > 5 || (next === 5 && (restNonzero || q % 2 === 1))) q += 1;
    if (q === P10[P]) { q = P10[P - 1]; ex += 1; }
  }
  if (rangeCheck(ex, P)) return new Real(0, 0, 0);
  const r = new Real(d.neg ? -q : q, ex, 0);
  r.s = toNumber(r);
  return r;
}

/**
 * Convert a JS number (or decimal string) to a P-digit real. A number is read
 * through its shortest round-trip decimal text, so 0.155 means 0.155.
 */
export function fromValue(x, P) {
  if (typeof x === 'bigint') x = x.toString();
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) throw new MachineFault('overflow', `input value ${x} is not finite`);
    if (Number.isInteger(x) && Math.abs(x) < 2 ** 53) return finishOrZero(x, P);
    return fromString(String(x), P);
  }
  return fromString(String(x), P);
}
function finishOrZero(n, P) {
  const r = fromInt(n, P);
  r.s = toNumber(r);
  return r;
}

/** The machine value as the nearest double (correctly rounded). */
export function toNumber(x) {
  const m = x.m, e = x.e;
  if (m === 0) return 0;
  if (e >= 0 && e <= 22) return m * P10[e];
  if (e < 0 && e >= -22) return m / P10[-e];
  return Number(m + 'e' + e);
}

/**
 * Format sign/digits/exponent: value = 0.d1d2… no — value = d1.d2d3… × 10^E.
 * Positional for -7 <= E < 15, scientific otherwise.
 */
export function formatDigits(neg, ds, E, sci = false) {
  let out;
  if (sci) {
    out = ds[0] + (ds.length > 1 ? '.' + ds.slice(1) : '') + 'e' + (E < 0 ? '-' : '+') + Math.abs(E);
  } else if (E >= 0 && E < 15) {
    if (ds.length > E + 1) out = ds.slice(0, E + 1) + '.' + ds.slice(E + 1);
    else out = ds + '0'.repeat(E + 1 - ds.length);
  } else if (E < 0 && E >= -7) {
    out = '0.' + '0'.repeat(-E - 1) + ds;
  } else {
    out = ds[0] + (ds.length > 1 ? '.' + ds.slice(1) : '') + 'e' + (E < 0 ? '-' : '+') + Math.abs(E);
  }
  return neg ? '-' + out : out;
}

/** Exact decimal text of a machine value, showing all its mantissa digits (e.g. "1.20"). */
export function toText(x) {
  if (x.m === 0) return '0';
  const a = x.m < 0 ? -x.m : x.m;
  const ds = String(a);
  return formatDigits(x.m < 0, ds, x.e + ds.length - 1);
}

/** Text of an exact BigInt-scaled value N × 10^e (trailing zeros dropped). */
export function bigText(N, e) {
  if (N === 0n) return '0';
  const neg = N < 0n;
  let ds = (neg ? -N : N).toString();
  const t = ds.replace(/0+$/, '');
  e += ds.length - t.length; ds = t;
  return formatDigits(neg, ds, e + ds.length - 1);
}

function bigOf(x) { return [BigInt(x.m), x.e]; }

/**
 * The exact (unrounded) result of an operation as text, for the tape.
 * Non-terminating quotients and roots are shown to 2P+2 significant digits
 * (truncated) followed by "…".
 */
export function exactText(op, a, b, P) {
  const nd = 2 * P + 2;
  if (op === '+' || op === '-') {
    const [A, ea] = bigOf(a); let [B, eb] = bigOf(b);
    if (op === '-') B = -B;
    const e = Math.min(ea, eb);
    return bigText(A * b10(ea - e) + B * b10(eb - e), e);
  }
  if (op === '*') { const [A, ea] = bigOf(a), [B, eb] = bigOf(b); return bigText(A * B, ea + eb); }
  if (op === '/') {
    let [A, ea] = bigOf(a); let [B, eb] = bigOf(b);
    if (B === 0n) return '∞';
    if (A === 0n) return '0';
    const neg = (A < 0n) !== (B < 0n);
    if (A < 0n) A = -A; if (B < 0n) B = -B;
    // scale so that the integer quotient has at least nd digits
    const k = nd + B.toString().length;
    const N = A * b10(k);
    const q = N / B, r = N % B;
    if (r === 0n) return bigText(neg ? -q : q, ea - eb - k);
    // terminating? reduced denominator has only factors 2 and 5
    let den = B / gcd(A, B);
    while (den % 2n === 0n) den /= 2n;
    while (den % 5n === 0n) den /= 5n;
    if (den === 1n) {
      // terminating but longer than nd digits: extend
      let kk = k;
      for (;;) { kk += 8; const N2 = A * b10(kk); if (N2 % B === 0n) return bigText((neg ? -1n : 1n) * (N2 / B), ea - eb - kk); }
    }
    return truncText(neg, q, ea - eb - k, nd) + '…';
  }
  if (op === 'sqrt') {
    let [A, ea] = bigOf(a);
    if (A < 0n) return 'NaN';
    if (A === 0n) return '0';
    let t = 2 * nd;
    if ((ea - t) % 2 !== 0) t += 1;
    const N = A * b10(t);
    const r = isqrtBig(N);
    if (r * r === N) return bigText(r, (ea - t) / 2);
    return truncText(false, r, (ea - t) / 2, nd) + '…';
  }
  throw new Error('exactText: unknown op ' + op);
}
function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }
function truncText(neg, q, e, nd) {
  let ds = q.toString();
  if (ds.length > nd) { e += ds.length - nd; ds = ds.slice(0, nd); }
  const E = e + ds.length - 1;
  // never pad a truncated result with zeros: if the cut falls before the
  // decimal point, use scientific notation (3.33333333e+8…)
  if (E >= ds.length - 1 && e > 0) return formatDigits(neg, ds, E, true);
  return formatDigits(neg, ds, E);
}
