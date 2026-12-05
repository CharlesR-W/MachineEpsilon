// Track 12 evidence: every job as designed (decks, contract, per-value budget), run on the real
// engine (old 1-indexed syntax). Exports job builders so evidence.mjs can run the solutions.
import { runJob, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import * as fp from '/home/crw/Programming/MachineEpsilon/src/engine/fp.js';
import { grid } from './m.mjs';
export const S = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });
export const V = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
const r4 = (x) => (x === 0 ? 0 : Number(x.toPrecision(4)));
export const FACT = (() => { let f = 1; const c = []; for (let k = 0; k <= 40; k++) { if (k > 0) f *= k; c.push(r4(1 / f)); } return c; })();
const both = (lo, hi) => { const g = [...grid(lo, hi), hi]; return [...g.map((x) => [x]), ...g.map((x) => [-x]), [0]]; };
export const nearZero = (lo, hi, m) => { const out = [[0]]; for (let i = 0; i < m; i++) { const x = r4(10 ** (Math.log10(lo) + (Math.log10(hi) - Math.log10(lo)) * i / (m - 1))); out.push([x], [-x]); } out.push([1e-300], [-1e-300]); return out; };
const range = (lo, hi, step) => { const out = []; const n = Math.round((hi - lo) / step); for (let i = 0; i <= n; i++) out.push(r4(lo + i * step)); return [...new Set(out)]; };

/** A table job: the driver calls `name` once per value, checks a per-value cycle budget, and the
 *  check takes the worst of measure(got, args) / tol over the table. */
function table({ id, name, ins, out, extra = [], inputs = {}, library = [], features = [], perValue, perSteps = 1000, tol, err, decks }) {
  const params = [...ins.map((n) => S(n, 'in')), ...extra, S(out, 'out')];
  return {
    id, precision: 4, features, disabled: ['sqrt'], library, dims: [],
    routines: [{ name, params, starter: '' }],
    tests() { return decks.map((d) => ({ name: d.name, values: d.values, inputs, cycleCap: d.values.length * perValue + 10, stepCap: d.values.length * (perSteps + 10) + 100 })); },
    *driver(ctx, test) {
      const rows = [];
      for (const args of test.values) {
        ins.forEach((n, i) => ctx.load(n, args[i]));
        const c0 = ctx.cycles, s0 = ctx.steps;
        yield* ctx.call(name);
        const c = ctx.cycles - c0, st = ctx.steps - s0;
        rows.push({ args, y: ctx.read(out), c, st });
        if (c > perValue) ctx.fail(`value ${args.join(', ')} took ${c} cycles; at most ${perValue} are allowed`);
        if (st > perSteps) ctx.fail(`value ${args.join(', ')} took ${st} steps; at most ${perSteps} are allowed`);
      }
      return rows;
    },
    check(test, mem, info) {
      let worst = 0, at = null, maxc = 0, maxs = 0;
      for (const r of info.result) {
        const e = r.y === undefined ? Infinity : err(r.y, ...r.args);
        if (!(e <= worst)) { worst = e; at = r.args; }
        maxc = Math.max(maxc, r.c); maxs = Math.max(maxs, r.st);
      }
      return { error: Number.isFinite(worst) ? worst / tol : 1e12, message: `worst ${worst.toPrecision(3)} at ${at} (max ${maxc} cycles/value, max ${maxs} steps/value)`, maxc, maxs };
    },
  };
}
const rel = (f) => (y, a) => { const t = f(a); return t === 0 ? (y === 0 ? 0 : Infinity) : Math.abs(y - t) / Math.abs(t); };

// ---------------- 12.1 NEAR ONE
export const nearOne = table({ id: 'near-one', name: 'near', ins: ['a'], out: 'x', perValue: 20, perSteps: 100, tol: 0.003, err: rel((a) => 1 / a),
  decks: [{ name: 'a = 1', values: [[1]] }, { name: 'a = 0.95', values: [[0.95]] }, { name: 'a = 1.1', values: [[1.1]] }, { name: 'a = 0.9', values: [[0.9]] },
    { name: 'every a', values: [...grid(0.9, 1), ...grid(1, 1.1), 1.1].map((a) => [a]) }] });
// ---------------- 12.2 NO DIVIDER
export const noDivider = table({ id: 'no-divider', name: 'recip', ins: ['a'], out: 'x', library: ['near'], perValue: 30, perSteps: 200, tol: 0.003, err: rel((a) => 1 / a),
  decks: [{ name: 'a = 2', values: [[2]] }, { name: 'a = 3', values: [[3]] }, { name: 'a = 9.999', values: [[9.999]] }, { name: 'a = 1', values: [[1]] },
    { name: 'a = 2.167', values: [[2.167]] }, { name: 'a = 10', values: [[10]] }, { name: 'every a', values: [...grid(1, 10), 10].map((a) => [a]) }] });
// ---------------- 12.3 ROOT
const bigs = [], smalls = [];
{ const g = makeRng('root-decks'); for (let e = 2; e <= 300; e++) bigs.push([r4((1 + 8.999 * g.next()) * 10 ** e)]); for (let e = 1; e <= 300; e++) smalls.push([r4((1 + 8.999 * g.next()) * 10 ** (-e))]); }
export const rootDecksDense = grid(1, 100).map((a) => [a]);
export const root = table({ id: 'root', name: 'root', ins: ['a'], out: 'r', library: ['recip'], perValue: 1000, perSteps: 3000, tol: 0.003, err: rel(Math.sqrt),
  decks: [{ name: 'a = 2', values: [[2]] }, { name: 'a = 49', values: [[49]] }, { name: 'every a in [1, 100)', values: grid(1, 100).map((a) => [a]) },
    { name: 'a = 3e111', values: [[3e111]] }, { name: 'large a', values: bigs }, { name: 'small a', values: smalls }, { name: 'zero', values: [[0]] },
    { name: 'every a in [0.01, 1)', values: grid(0.01, 1).map((a) => [a]) },
    { name: 'the ends', values: [[1e-300], [9.999e300], [9.999e299], [1], [99.99], [100]] }] });
export const rootDense = { ...root, id: 'root-dense', tests() { return [{ name: 'all 18000 values in [1,100)', values: rootDecksDense, inputs: {}, cycleCap: 1e9 }]; } };
// ---------------- 12.4 LENGTH
const lenExact = (v) => { const m = Math.max(0, ...v.map(Math.abs)); if (m === 0) return 0; return m * Math.sqrt(v.reduce((s, x) => s + (x / m) ** 2, 0)); };
export function lengthDecks(nRandom = 6, seed = 'length') {
  const D = [
    { name: 'three four', v: [3, 4] }, { name: 'huge', v: [3e199, 4e199] }, { name: 'tiny', v: [3e-199, -4e-199] },
    { name: 'huge and tiny', v: [1e199, 2.5, -1e-200, 7e199] }, { name: 'zero vector', v: [0, 0, 0] }, { name: 'one entry', v: [-6.25e-150] },
    { name: 'big then small', v: [9.999, ...Array(9).fill(0.2236)] }, { name: 'old', v: [1.5, -2, 2.5] }, { name: 'one and nine small', v: [1, ...Array(9).fill(0.04999)] }, { name: 'one and nine at 0.04', v: [1, ...Array(9).fill(0.04)] },
    { name: 'one and nine at the edge', v: [1, ...Array(9).fill(0.03669)] }, { name: 'another mantissa', v: [3.45, ...Array(9).fill(0.1208)] },
    { name: 'one and nine small, large', v: [1e150, ...Array(9).fill(4.999e148)] }, { name: 'nine small and one', v: [...Array(4).fill(-0.04999), 1, ...Array(5).fill(0.04999)] },
  ];
  const g = makeRng(seed);
  for (let t = 0; t < nRandom; t++) { const n = g.int(1, 10); const band = g.uniform(-200, 195); D.push({ name: `random, n = ${n}` + (t ? ` (${t + 1})` : ''), v: Array.from({ length: n }, () => r4((g.next() < 0.5 ? -1 : 1) * 10 ** (band + g.uniform(0, 4.99)))) }); }
  return D;
}
export const makeLength = (decks) => ({
  id: 'length', precision: 4, features: [], disabled: ['sqrt'], library: ['root', 'recip'], dims: ['n'],
  routines: [{ name: 'length', params: [V('v', 'in'), S('s', 'out')], starter: '' }],
  tests() { return decks.map((d) => ({ name: d.name, dims: { n: d.v.length }, inputs: { v: d.v } })); },
  check(test, mem, info) { const t = lenExact(info.loaded.v); if (mem.s === undefined) return { ok: false, message: 's has no value' };
    const e = t === 0 ? (mem.s === 0 ? 0 : Infinity) : Math.abs(mem.s - t) / t; return { error: Number.isFinite(e) ? e / 0.006 : 1e12, message: `rel ${e.toPrecision(3)}` }; },
  limits: { cyclesPerTest: 5000 },
});
export const length = makeLength(lengthDecks());
// ---------------- 12.5 GROWTH
export const growth = table({ id: 'growth', name: 'grow', ins: ['x'], extra: [V('c', 'in', [41])], inputs: { c: FACT }, out: 'y', library: ['recip'], perValue: 250, perSteps: 500, tol: 0.006, err: rel(Math.exp),
  decks: [{ name: 'x = 1', values: [[1]] }, { name: 'x = 5', values: [[5]] }, { name: 'x = -1', values: [[-1]] }, { name: 'x = -5', values: [[-5]] }, { name: 'x = -10', values: [[-10]] },
    { name: 'x near 0', values: nearZero(1e-6, 0.1, 200) }, { name: 'every x', values: both(0.001, 10) }] });
// ---------------- 12.6 TEN TO THE K
export const tenK = table({ id: 'ten-to-the-k', name: 'expo', ins: ['x'], extra: [V('c', 'in', [41])], inputs: { c: FACT }, out: 'y', library: ['recip'], perValue: 300, tol: 0.003, err: rel(Math.exp),
  decks: [{ name: 'x = 1', values: [[1]] }, { name: 'x = 20', values: [[20]] }, { name: 'x = -20', values: [[-20]] }, { name: 'x = 100', values: [[100]] }, { name: 'x = -100', values: [[-100]] },
    { name: 'x near 0', values: nearZero(1e-6, 1, 300) }, { name: 'every x', values: both(0.001, 100) }] });
export const tenKDense = { ...tenK, id: 'tenk-dense', tests() { return [{ name: 'every 0.01', values: range(-100, 100, 0.01).map((x) => [x]), inputs: { c: FACT }, cycleCap: 1e9 }]; } };
// ---------------- 12.7 ANGLE
const sinErr = (y, x) => Math.abs(y - Math.sin(x)) / Math.max(Math.abs(Math.sin(x)), 0.01);
export const nearZeros = (() => { const out = []; for (let k = 1; k <= 31; k++) { const t = k * Math.PI; const e = Math.floor(Math.log10(t)) - 3; const u = 10 ** e; for (const d of [-1, 0, 1]) out.push([r4((Math.round(t / u) + d) * u)]); } return out.filter(([x]) => x <= 100); })();
export const angle = table({ id: 'angle', name: 'sine', ins: ['x'], extra: [V('c', 'in', [41])], inputs: { c: FACT }, out: 's', perValue: 200, tol: 0.003, err: sinErr,
  decks: [{ name: 'x = 0.5', values: [[0.5]] }, { name: 'x = 3', values: [[3]] }, { name: 'x = 10', values: [[10]] }, { name: 'x = -50', values: [[-50]] }, { name: 'x = 0', values: [[0]] },
    { name: 'x = 81.68', values: [[81.68]] }, { name: 'x = 78.54', values: [[78.54]] }, { name: 'near the zeros', values: nearZeros }, { name: 'x near 0', values: nearZero(1e-6, 1.6, 300) },
    { name: 'every x', values: both(0.001, 100) }] });
export const angleDense = { ...angle, id: 'angle-dense', tests() { return [{ name: 'every 4-digit x in (0,100]', values: [...grid(0.001, 100), 100].map((x) => [x]), inputs: { c: FACT }, cycleCap: 1e9 }]; } };
// ---------------- 12.8 EVEN ERROR: the player sets k[1..3]; the driver evaluates x(k1 + z(k2 + z k3)) at 4 digits
export const evenErrorJob = (values) => ({
  id: 'even-error', precision: 4, features: [], disabled: ['sqrt'], library: [], dims: [],
  routines: [{ name: 'coeffs', params: [V('k', 'out', [3])], starter: '' }],
  tests() { return values.map((d) => ({ name: d.name, values: d.values, inputs: {} })); },
  *driver(ctx, test) { yield* ctx.call('coeffs'); return ctx.read('k'); },
  check(test, mem, info) {
    const P = 4, R = (x) => fp.fromString(String(x), P), k = info.result.map(R);
    let worst = 0, at = null;
    for (const x of test.values) { const X = R(x), z = fp.mul(X, X, P); const p = fp.mul(X, fp.add(k[0], fp.mul(z, fp.add(k[1], fp.mul(z, k[2], P), P), P), P), P);
      const e = Math.abs(fp.toNumber(p) - Math.sin(x)) / Math.sin(x); if (e > worst) { worst = e; at = x; } }
    return { error: worst / 0.0015, message: `worst ${worst.toPrecision(3)} at x = ${at}` };
  },
});
export const evenError = evenErrorJob([{ name: 'x = 0.1', values: [0.1] }, { name: 'x = 1', values: [1] }, { name: 'x = 1.571', values: [1.571] },
  { name: 'x from 0 to 1.571', values: [...grid(0.001, 1.571), 1.571] }]);
// ---------------- 12.9 PAIRS
// one large value, 0.499 at the first index of each sibling group along index 0's path in a B-ary tree, 1e-10 elsewhere
export const advPairs = (B, n = 1024) => Array.from({ length: n }, (_, i) => {
  if (i === 0) return 1000; let p = 1; while (p < n) { if (i % p === 0 && Math.floor(i / p) % B !== 0 && i < p * B) return 0.499; p *= B; } return 1e-10; });
// widths per level, e.g. [13, 2, 2, ...]: v0 large, 0.499 at every sibling of v0's path, dust elsewhere
export const advLevels = (widths, n = 1024) => { const v = Array(n).fill(1e-10); v[0] = 1000; let p = 1;
  for (const w of widths) { for (let j = 1; j < w; j++) if (j * p < n) v[j * p] = 0.499; p *= w; if (p >= n) break; } return v; };
const binAbove = (B) => [B, ...Array(12).fill(2)];
export function pairsDecks(seed = 'pairs', nRandom = 4) {
  const D = [
    { name: 'four numbers', v: [1.5, 2.25, 0.125, 4] },
    { name: 'steady takings', v: Array(1024).fill(0.7777) },
    { name: 'one large, then pence', v: [999.9, ...Array(1000).fill(0.04999)] },
    { name: 'growing amounts', v: Array.from({ length: 1000 }, (_, i) => r4(0.05 * 1.0069 ** i)) },
    { name: 'odd length', v: Array(1023).fill(0.3333) },
    { name: 'one reading', v: [5.5] }, { name: 'two readings', v: [999.9, 0.04999] }, { name: 'three readings', v: [0.1, 0.2, 0.3] },
    ...[3, 4, 5, 6, 7, 8, 16, 32].map((B) => ({ name: `large, halves, dust (${B})`, v: advPairs(B) })),
    ...[3, 4, 5, 6, 7, 8, 16, 32].map((B) => ({ name: `dust, halves, large (${B})`, v: advPairs(B).reverse() })),
    ...[10, 13, 16].map((B) => ({ name: `large, a block, then pairs (${B})`, v: advLevels(binAbove(B)) })),
    ...[10, 13, 16].map((B) => ({ name: `pairs, a block, then large (${B})`, v: advLevels(binAbove(B)).reverse() })),
  ];
  const g = makeRng(seed);
  for (let t = 0; t < nRandom; t++) { const n = g.int(500, 1024); D.push({ name: `random, n = ${n}`, v: Array.from({ length: n }, () => r4(Math.exp(g.uniform(Math.log(0.01), Math.log(999))))) }); }
  return D;
}
export let PAIRS_TOL = 0.008;
export const setPairsTol = (t) => { PAIRS_TOL = t; };
export const makePairs = (decks) => ({
  id: 'pairs', precision: 4, features: [], disabled: ['sqrt'], library: [], dims: ['n'],
  routines: [{ name: 'pairsum', params: [V('v', 'in'), V('w', 'scratch'), S('s', 'out')], starter: '' }],
  tests() { return decks.map((d) => ({ name: d.name, dims: { n: d.v.length }, inputs: { v: d.v }, cycleCap: Math.floor(1.6 * d.v.length) + 4 })); },
  check(test, mem, info) { const v = info.loaded.v; const t = v.reduce((a, b) => a + b, 0); if (mem.s === undefined) return { ok: false, message: 's has no value' };
    const e = Math.abs(mem.s - t) / t; return { error: e / PAIRS_TOL, message: `rel ${e.toPrecision(3)}` }; },
  limits: { stepsPerTest: 2e6 },
});
export const pairs = makePairs(pairsDecks());
export function runIt(job, sources, library = {}) {
  const r = runJob(job, sources, { library });
  if (r.errors.length) return { compile: r.errors.map((e) => `${e.routine}:${e.line}: ${e.message}`).join('; ') };
  return r;
}
