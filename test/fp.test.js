// Differential tests of the decimal arithmetic against decimal.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import * as fp from '../src/engine/fp.js';
import { makeRng } from '../src/engine/ref.js';

const Dec = {};
function D(P) {
  if (!Dec[P]) Dec[P] = Decimal.clone({ precision: P, rounding: Decimal.ROUND_HALF_EVEN, toExpNeg: -9e15, toExpPos: 9e15, minE: -9e15, maxE: 9e15 });
  return Dec[P];
}
const asDec = (P, x) => new (D(P))(`${x.m}e${x.e}`);

function randMant(rng, P) {
  const lo = 10 ** (P - 1), hi = 10 ** P - 1;
  const m = rng.int(lo, hi);
  return rng.next() < 0.5 ? -m : m;
}
function randReal(rng, P, eSpread = 12) {
  if (rng.next() < 0.02) return new fp.Real(0, 0, 0);
  return new fp.Real(randMant(rng, P), rng.int(-eSpread, eSpread) - P + 1, 0);
}

function check(P, op, a, b, impl) {
  const Dp = D(P);
  let want, got, err = null;
  try {
    if (op === 'sqrt') want = Dp.sqrt(asDec(P, a));
    else if (op === '+') want = Dp.add(asDec(P, a), asDec(P, b));
    else if (op === '-') want = Dp.sub(asDec(P, a), asDec(P, b));
    else if (op === '*') want = Dp.mul(asDec(P, a), asDec(P, b));
    else want = Dp.div(asDec(P, a), asDec(P, b));
  } catch { want = null; }
  try {
    const f = { '+': impl.add, '-': impl.sub, '*': impl.mul, '/': impl.div, sqrt: impl.sqrt }[op];
    got = op === 'sqrt' ? f(a, P) : f(a, b, P);
  } catch (e) { err = e; }
  if (err) {
    // allowed faults: divide by zero, sqrt of negative, range
    if (op === '/' && b.m === 0) return;
    if (op === 'sqrt' && a.m < 0) return;
    if (err.kind === 'overflow') {
      const E = want.e; // decimal.js exponent of the rounded result
      assert.ok(Math.abs(E) > 300, `unexpected range fault ${op} P=${P} ${a.m}e${a.e} ${b && `${b.m}e${b.e}`}`);
      return;
    }
    throw err;
  }
  const label = `P=${P} ${a.m}e${a.e} ${op} ${b ? `${b.m}e${b.e}` : ''}: got ${got.m}e${got.e}, want ${want.toString()}`;
  if (!want.isZero() && want.e < -300) { assert.equal(got.m, 0, 'underflow must flush to zero: ' + label); assert.equal(got.e, 0); return; }
  assert.ok(new Dp(`${got.m}e${got.e}`).eq(want), label);
  // normalisation invariant
  if (got.m !== 0) {
    const am = Math.abs(got.m);
    assert.ok(am >= 10 ** (P - 1) && am < 10 ** P, 'not normalised: ' + label);
  } else assert.equal(got.e, 0);
}

const OPS = ['+', '-', '*', '/', 'sqrt'];

test('fast path matches decimal.js on random operands (P = 1..7)', () => {
  const rng = makeRng('fp-random-fast');
  for (let it = 0; it < 60000; it++) {
    const P = rng.int(1, 7);
    const op = OPS[it % 5];
    const a = randReal(rng, P), b = randReal(rng, P);
    // operands close in exponent most of the time, sometimes far apart
    if (rng.next() < 0.3) b.e = a.e + rng.int(-P - 3, P + 3);
    check(P, op, op === 'sqrt' ? fp.abs(a) : a, b, fp.fast);
  }
});

test('BigInt path matches decimal.js on random operands (P = 1..14)', () => {
  const rng = makeRng('fp-random-big');
  for (let it = 0; it < 30000; it++) {
    const P = rng.int(1, 14);
    const op = OPS[it % 5];
    const a = randReal(rng, P), b = randReal(rng, P);
    if (rng.next() < 0.3) b.e = a.e + rng.int(-P - 3, P + 3);
    check(P, op, op === 'sqrt' ? fp.abs(a) : a, b, fp.big);
  }
});

test('both paths agree with decimal.js on constructed ties', () => {
  const rng = makeRng('fp-ties');
  let ties = 0;
  for (let it = 0; it < 40000; it++) {
    const P = rng.int(1, 7);
    const a = randReal(rng, P);
    if (a.m === 0) continue;
    let b, op;
    switch (it % 6) {
      case 0: { // a + (mantissa ending in 5) one digit below a's last digit
        op = rng.next() < 0.5 ? '+' : '-';
        let mb = rng.int(0, 10 ** Math.max(0, P - 1) - 1) * 10 + 5;
        mb = Math.min(mb, 10 ** P - 5);
        const shift = rng.int(1, 3);
        b = new fp.Real(mb, a.e - shift, 0);
        b = fp.round(b, P);
        break;
      }
      case 1: op = '*'; b = new fp.Real(5 * 10 ** (P - 1), -P + rng.int(-2, 2), 0); break; // × 0.5 etc
      case 2: op = '/'; b = new fp.Real([2, 4, 8, 16, 20, 25, 40, 80][rng.int(0, 7)], 0, 0); b = fp.round(b, P); break;
      case 3: op = '*'; b = new fp.Real([25, 125, 625, 375, 875][rng.int(0, 4)], -rng.int(1, 4), 0); b = fp.round(b, P); break;
      case 4: { // carry to 10^P: (10^P - 1) + half-ulp
        op = '+';
        a.m = 10 ** P - 1;
        b = fp.round(new fp.Real(rng.int(4, 6), a.e - 1, 0), P);
        break;
      }
      default: op = 'sqrt'; { const r = Math.abs(randMant(rng, Math.min(P, 3))); a.m = 0; const sq = fp.round(new fp.Real(r * r, -2 * rng.int(0, 3), 0), P); a.m = sq.m; a.e = sq.e; b = null; }
    }
    if (op !== 'sqrt' && b.m === 0) continue;
    const exact = op === 'sqrt' ? null : fp.exactText(op, a, b, P);
    if (exact && exact.replace(/[-.]|e.*$/g, '').replace(/^0+/, '').length === P + 1 && exact.replace(/e.*$/, '').endsWith('5')) ties++;
    check(P, op, a, b, fp.fast);
    check(P, op, a, b, fp.big);
  }
  assert.ok(ties > 3000, `too few exact ties generated: ${ties}`);
});

test('wide exponent gaps: 1 + 1e-30 and friends, both paths', () => {
  for (let P = 1; P <= 7; P++) {
    const one = fp.fromString('1', P);
    for (const small of ['1e-30', '-1e-30', '5e-8', '-5e-8', '4.99e-8', '9.9999999e-9', '-1e-300']) {
      const b = fp.fromString(small, P);
      for (const impl of [fp.fast, fp.big]) {
        check(P, '+', one, b, impl);
        check(P, '-', one, b, impl);
        check(P, '+', b, one, impl);
      }
    }
  }
  const rng = makeRng('fp-gaps');
  for (let it = 0; it < 20000; it++) {
    const P = rng.int(1, 14);
    const a = randReal(rng, P), b = randReal(rng, P);
    b.e = a.e - rng.int(0, 3 * P + 6);
    if (P <= 7) check(P, rng.next() < 0.5 ? '+' : '-', a, b, fp.fast);
    check(P, rng.next() < 0.5 ? '+' : '-', a, b, fp.big);
  }
});

test('conversion of decimal text is correctly rounded (ties to even)', () => {
  const rng = makeRng('fp-conv');
  for (let it = 0; it < 30000; it++) {
    const P = rng.int(1, 14);
    const nd = rng.int(1, 30);
    let ds = String(rng.int(1, 9));
    for (let i = 1; i < nd; i++) ds += String(rng.int(0, 9));
    if (it % 3 === 0 && nd > P) ds = ds.slice(0, P) + '5' + (rng.next() < 0.5 ? '' : '0'.repeat(rng.int(1, 5))); // ties
    const pt = rng.int(0, ds.length);
    let text = (rng.next() < 0.5 ? '-' : '') + ds.slice(0, pt) + '.' + ds.slice(pt);
    if (rng.next() < 0.5) text += 'e' + rng.int(-250, 250);
    const want = new (D(P))(text).toSignificantDigits(P, Decimal.ROUND_HALF_EVEN);
    let got;
    try { got = fp.fromString(text, P); } catch (e) {
      assert.ok(want.e > 300, `unexpected fault for ${text}`); continue;
    }
    if (want.e < -300) { assert.equal(got.m, 0, `underflow must flush to zero: ${text}`); continue; }
    assert.ok(new (D(P))(`${got.m}e${got.e}`).eq(want), `P=${P} ${text}: got ${got.m}e${got.e}, want ${want}`);
    assert.equal(got.s, fp.toNumber(got));
  }
  // classic double-rounding traps: numbers are read through their shortest decimal text
  assert.equal(fp.toText(fp.fromValue(0.155, 2)), '0.16');
  assert.equal(fp.toText(fp.fromValue(0.145, 2)), '0.14');
  assert.equal(fp.toText(fp.fromValue(0.125, 2)), '0.12');
  assert.equal(fp.toText(fp.fromValue(2.5, 1)), '2');
  assert.equal(fp.toText(fp.fromValue(3.5, 1)), '4');
  assert.equal(fp.toText(fp.fromValue(-1234567.5, 7)), '-1234568');
  assert.equal(fp.toText(fp.fromValue(1e21, 3)), '1.00e+21');
  assert.equal(fp.toText(fp.fromString('9.995', 3)), '10.0');
  assert.throws(() => fp.fromString('1e301', 3), { kind: 'overflow' });
  assert.equal(fp.toText(fp.fromString('1e-301', 3)), '0');   // underflow flushes to zero
  assert.equal(fp.toText(fp.fromString('9.995e-301', 3)), '1.00e-300'); // rounds up into range
  assert.equal(fp.toText(fp.fromString('9.99e300', 3)), '9.99e+300');
  assert.throws(() => fp.fromString('9.996e300', 3), { kind: 'overflow' });
});

test('integer conversion and comparison', () => {
  const rng = makeRng('fp-int');
  for (let it = 0; it < 5000; it++) {
    const P = rng.int(1, 14);
    const n = rng.int(-1e9, 1e9);
    const got = fp.fromInt(n, P);
    const want = new (D(P))(n).toSignificantDigits(P, Decimal.ROUND_HALF_EVEN);
    assert.ok(new (D(P))(`${got.m}e${got.e}`).eq(want));
    assert.equal(got.s, n);
  }
  for (let it = 0; it < 20000; it++) {
    const P = rng.int(1, 7), Q = rng.int(1, 14);
    const a = randReal(rng, P, 3), b = randReal(rng, Q, 3);
    if (rng.next() < 0.2) { b.m = a.m * 10 ** (Q - P >= 0 ? Q - P : 0); b.e = a.e - (Q - P >= 0 ? Q - P : 0); if (Q < P) { b.m = a.m; b.e = a.e; } }
    const want = asDec(14, a).cmp(asDec(14, b));
    assert.equal(fp.cmp(a, b), want, `${a.m}e${a.e} vs ${b.m}e${b.e}`);
  }
});

test('exactText for the tape', () => {
  const P = 3;
  const v = (t) => fp.fromString(t, P);
  assert.equal(fp.exactText('*', v('1.23'), v('4.56'), P), '5.6088');
  assert.equal(fp.exactText('+', v('1.23'), v('-1.22'), P), '0.01');
  assert.equal(fp.exactText('/', v('1'), v('3'), P), '0.33333333…'); // 2P+2 = 8 digits
  assert.equal(fp.exactText('/', v('1'), v('8'), P), '0.125');
  assert.equal(fp.exactText('/', fp.fromString('1', 4), fp.fromString('1024', 4), 4), '0.0009765625');
  assert.equal(fp.exactText('sqrt', v('2'), null, P), '1.4142135…');
  assert.equal(fp.exactText('sqrt', v('6.25'), null, P), '2.5');
  // truncated digits agree with decimal.js
  const rng = makeRng('fp-tape');
  for (let it = 0; it < 2000; it++) {
    const Q = rng.int(1, 7);
    const a = randReal(rng, Q, 4), b = randReal(rng, Q, 4);
    if (b.m === 0) continue;
    const t = fp.exactText('/', a, b, Q);
    const hi = Decimal.clone({ precision: 80, rounding: Decimal.ROUND_DOWN, toExpNeg: -9e15, toExpPos: 9e15 });
    const exact = hi.div(new hi(`${a.m}e${a.e}`), new hi(`${b.m}e${b.e}`));
    if (t.endsWith('…')) {
      const trunc = exact.toSignificantDigits(2 * Q + 2, Decimal.ROUND_DOWN);
      assert.ok(new hi(t.slice(0, -1)).eq(trunc), `${t} vs ${trunc}`);
    } else assert.ok(new hi(t).eq(exact), `${t} vs ${exact}`);
  }
});

test('shadow follows unrounded float64 operations and never faults', () => {
  const P = 3;
  const a = fp.fromString('1', P), b = fp.fromString('3', P);
  const q = fp.div(a, b, P);
  assert.equal(fp.toText(q), '0.333');
  assert.equal(q.s, 1 / 3);
  const neg = new fp.Real(100, -2, -1e-9); // machine 1.00, shadow negative
  const r = fp.sqrt(neg, P);
  assert.equal(fp.toText(r), '1.00');
  assert.ok(Number.isNaN(r.s));
});

test('display text', () => {
  const t = (s, P) => fp.toText(fp.fromString(s, P));
  assert.equal(t('1.2', 3), '1.20');
  assert.equal(t('12300', 3), '12300');
  assert.equal(t('0.000123', 3), '0.000123');
  assert.equal(t('1.23e-8', 3), '1.23e-8');
  assert.equal(t('-4.5e20', 2), '-4.5e+20');
  assert.equal(t('0', 3), '0');
});

test('regression: isqrtBig is exact and fast for huge arguments; acc sqrt tape does not hang', () => {
  const rng = makeRng('isqrt');
  const t0 = Date.now();
  for (let it = 0; it < 2000; it++) {
    let N = 0n;
    const digits = rng.int(1, 90);
    for (let k = 0; k < digits; k++) N = N * 10n + BigInt(rng.int(0, 9));
    if (it % 3 === 0) { const r = N; N = r * r + BigInt(rng.int(-1, 1)) * (r > 0n ? 1n : 0n); if (N < 0n) N = 0n; }
    const r = fp.isqrtBig(N);
    assert.ok(r * r <= N && (r + 1n) * (r + 1n) > N, `isqrt(${N})`);
  }
  assert.equal(fp.exactText('sqrt', fp.fromString('1', 14), null, 14), '1');
  assert.equal(fp.exactText('sqrt', fp.fromString('2', 14), null, 14), '1.41421356237309504880168872420…');
  assert.ok(Date.now() - t0 < 2000);
});

test('regression: truncated tape results never invent digits (scientific when the cut precedes the point)', () => {
  const v = (t) => fp.fromString(t, 3);
  assert.equal(fp.exactText('/', v('1e9'), v('3'), 3), '3.3333333e+8…');
  assert.equal(fp.exactText('/', v('2e5'), v('3'), 3), '66666.666…');
  assert.equal(fp.exactText('/', v('1e7'), v('3'), 3), '3333333.3…');
  assert.equal(fp.exactText('/', v('1e8'), v('3'), 3), '33333333…');
  assert.equal(fp.exactText('/', v('1e9'), v('8'), 3), '125000000');
});
