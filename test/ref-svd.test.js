// ref.svd (API.md §10.12): one-sided Jacobi, against singular values computed independently
// (test/fixtures/svd-reference.json: NumPy's LAPACK SVD and mpmath at 60 digits), and the
// serialisable generator against makeRng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref } from '../src/engine/index.js';

const REF = JSON.parse(readFileSync(new URL('./fixtures/svd-reference.json', import.meta.url)));
const { svd, singularValues, transpose, matmul, symEig, makeRng, rngState, rngU32, rngNext, rngNormal } = ref;

function orthonormalCols(M, tol, label) {
  const k = M[0]?.length ?? 0;
  const G = matmul(transpose(M), M);
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    assert.ok(Math.abs(G[i][j] - (i === j ? 1 : 0)) <= tol, `${label}: columns not orthonormal at (${i}, ${j}): ${G[i][j]}`);
  }
}
function reconstructs(A, { U, s, V }, tol, label) {
  const US = U.map((row) => row.map((v, j) => v * s[j]));
  const B = matmul(US, transpose(V));
  let scale = 0; for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  A.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - B[i][j]) <= tol * scale, `${label}: A[${i}][${j}] ${v} vs ${B[i][j]}`)));
}

for (const [name, c] of Object.entries(REF)) {
  test(`svd: ${name} agrees with independent references`, () => {
    const A = c.A, m = A.length, n = A[0].length, k = Math.min(m, n);
    const r = svd(A);
    assert.equal(r.s.length, k);
    assert.equal(r.U.length, m); assert.equal(r.U[0].length, k);
    assert.equal(r.V.length, n); assert.equal(r.V[0].length, k);
    for (let i = 1; i < k; i++) assert.ok(r.s[i] <= r.s[i - 1], 'descending');
    const s1 = c.exact[0];
    r.s.forEach((v, i) => {
      assert.ok(v >= 0);
      assert.ok(Math.abs(v - c.exact[i]) <= 1e-14 * s1, `${name}: s[${i}] = ${v}, exact ${c.exact[i]}`);
      assert.ok(Math.abs(v - c.numpy[i]) <= 1e-14 * s1, `${name}: s[${i}] = ${v}, numpy ${c.numpy[i]}`);
    });
    orthonormalCols(r.U, 1e-13, `${name} U`);
    orthonormalCols(r.V, 1e-13, `${name} V`);
    reconstructs(A, r, 1e-14, name);
    assert.deepEqual(singularValues(A), r.s);
  });
}

test('svd: nearly parallel columns keep the small singular value that AᵀA loses', () => {
  const c = REF['nearly parallel 4x2'];
  const s = svd(c.A).s;
  assert.ok(Math.abs(s[1] - c.exact[1]) / c.exact[1] < 1e-5, `s2 = ${s[1]}, exact ${c.exact[1]}`);
  // the route the design forbids: square roots of the eigenvalues of AᵀA
  const ev = symEig(matmul(transpose(c.A), c.A)).values;
  const viaGram = Math.sqrt(Math.max(0, ev[0]));
  assert.ok(Math.abs(viaGram - c.exact[1]) / c.exact[1] > 1e-2, 'the AᵀA route should have lost it (test is discriminating)');
});

test('svd: columns of very different size keep every singular value to high relative accuracy', () => {
  for (const name of ['column-scaled 5x3', 'graded spectrum 5x4']) {
    const c = REF[name];
    svd(c.A).s.forEach((v, i) => {
      const tol = name.startsWith('column') ? 1e-13 : 1e-3;   // graded through a rotation: columns are not scaled apart
      assert.ok(Math.abs(v - c.exact[i]) / c.exact[i] <= tol, `${name}: s[${i}] ${v} vs ${c.exact[i]}`);
    });
  }
});

test('svd: tiny columns: no squares underflow, so relative accuracy survives', () => {
  assert.deepEqual(svd([[1, 0], [0, 1e-200]]).s, [1, 1e-200]);
  // B·D with B = [[1, .5], [.5, 1]], D = diag(1, 1e-200): s1·s2 = |det| = 0.75e-200
  const s = svd([[1, 0.5e-200], [0.5, 1e-200]]).s;
  assert.ok(Math.abs(s[0] * s[1] - 0.75e-200) / 0.75e-200 < 1e-14, `s = ${s}`);
  assert.ok(Math.abs(s[0] - Math.hypot(1, 0.5)) < 1e-15);
  // entries near the overflow threshold are scaled by a power of two, exactly
  const big = svd([[1e308, 0], [0, 1e307]]).s;
  assert.deepEqual(big, [1e308, 1e307]);
  assert.deepEqual(svd([[Number.MAX_VALUE, 0], [0, Number.MAX_VALUE / 2]]).s, [Number.MAX_VALUE, Number.MAX_VALUE / 2]);
  // a row far below the largest entry is lost only to underflow of the entries themselves
  const r = svd([[1e300, 1e300], [1e-300, -1e-300]]).s;
  assert.ok(Math.abs(r[0] - Math.SQRT2 * 1e300) / 1e300 < 1e-15 && r[1] <= 1e-15 * r[0]);
});

test('svd: rank-deficient matrices get an orthonormal completion of U', () => {
  const A = [[1, 2, 3], [2, 4, 6], [1, 2, 3], [0, 0, 0]];
  const r = svd(A);
  assert.ok(r.s[1] <= 1e-14 * r.s[0] && r.s[2] <= 1e-14 * r.s[0]);
  orthonormalCols(r.U, 1e-13, 'U'); orthonormalCols(r.V, 1e-13, 'V');
  reconstructs(A, r, 1e-14, 'rank 1');
  // a wide one
  const B = transpose(A);
  const q = svd(B);
  orthonormalCols(q.U, 1e-13, 'U wide'); orthonormalCols(q.V, 1e-13, 'V wide');
  reconstructs(B, q, 1e-14, 'rank 1 wide');
});

test('svd: constructed spectra, zero, empty, non-finite', () => {
  const rng = makeRng('svd-spectra');
  for (const [m, n] of [[6, 4], [4, 6], [8, 8], [12, 3]]) {
    const k = Math.min(m, n);
    const orth = (r) => svd(Array.from({ length: r }, () => Array.from({ length: r }, () => rng.normal()))).U;
    const P = orth(m), Q = orth(n);
    const want = Array.from({ length: k }, (_, i) => 10 ** (-i));
    const A = Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => {
      let v = 0; for (let t = 0; t < k; t++) v += P[i][t] * want[t] * Q[j][t]; return v;
    }));
    const s = svd(A).s;
    s.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1e-14, `${m}x${n}: s[${i}] ${v} vs ${want[i]}`));
  }
  const Z = svd([[0, 0, 0], [0, 0, 0]]);
  assert.deepEqual(Z.s, [0, 0]);
  orthonormalCols(Z.U, 0, 'zero U'); orthonormalCols(Z.V, 0, 'zero V');
  assert.deepEqual(svd([]).s, []);
  assert.deepEqual(svd([[], []]).s, []);
  assert.throws(() => svd([[1, NaN]]), /non-finite/);
});

test('svd: review regressions: subnormal entries, zero rows, fast completion, thin zero U', () => {
  // all-subnormal matrices are scaled up first: they converge, and U stays orthonormal
  const sub = svd([[1e-320, 1e-320], [0, 1e-320]]);
  orthonormalCols(sub.U, 1e-15, 'subnormal U');
  assert.ok(sub.s[0] > sub.s[1] && sub.s[1] > 0);
  const tiny = svd([[Number.MIN_VALUE], [Number.MIN_VALUE]]);
  orthonormalCols(tiny.U, 1e-15, 'MIN_VALUE U');
  // zero rows change nothing: the angular test does not grow with m
  for (const m of [2, 256]) {
    const A = Array.from({ length: m }, (_, i) => (i === 0 ? [1, 5e-14] : i === 1 ? [0, 1] : [0, 0]));
    const r = svd(A);
    assert.ok(Math.abs(r.s[0] - (1 + 2.5e-14)) <= 1e-15 && Math.abs(r.s[1] - (1 - 2.5e-14)) <= 1e-15, `m ${m}: ${r.s}`);
    orthonormalCols(r.U, 1e-15, `zero rows ${m}`);
  }
  // completing U for a rank-1 128 × 128 matrix is O(m·n·r), not O(m⁴)
  const P = Array.from({ length: 128 }, (_, i) => Array.from({ length: 128 }, (_, j) => (i === 0 && j === 0 ? 1 : 0)));
  const t = performance.now();
  const r = svd(P);
  assert.ok(performance.now() - t < 1000, 'rank-1 128 × 128 took over a second');
  orthonormalCols(r.U, 1e-15, 'rank-1 U');
  // compensated norms: a tall, well-conditioned matrix whose small squares used to be lost
  const e = Number.EPSILON;
  const T = [[1, 5 * e], [0, 1 - 8 * e], ...Array.from({ length: 62 }, () => [1e-8, 0])];
  orthonormalCols(svd(T).U, 1e-15, '64 × 2');
  // every column of U kept from A was held to the angular test (one noise level for both)
  const G = Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => (i < 3 ? +(i === j) : i === j ? 12 * e : j === i + 1 ? 3 * e : 0)));
  orthonormalCols(svd(G).U, 1e-15, 'graded 9 × 9');
  // a small genuine singular vector below the noise level keeps its direction (and sign)
  const a = 1280 * e;
  const S = Array.from({ length: 1024 }, (_, i) => [+(i === 0), +(i === 1), i === 2 ? -a : 0]);
  for (const X of [S, transpose(S)]) {
    const r = svd(X);
    reconstructs(X, r, 1e-15, 'small singular vector');
    orthonormalCols(r.U, 1e-15, 'small singular vector U');
  }
  // completion projects with compensated sums: exactly perpendicular columns stay perpendicular
  {
    const m = 16384, q = m / 4, d = (m * e) / 8, b = 32 * e;
    const P2 = Array.from({ length: m }, (_, i) => [1, b * (i < q ? 1 + d : i < 2 * q ? 1 - d : i % 2 ? -(1 + d) : -(1 - d))]);
    const { U } = svd(P2);
    assert.ok(Math.abs(q * U[0][0] * ((U[0][1] + U[2 * q + 1][1]) + (U[q][1] + U[2 * q][1]))) < 1e-18);
  }
  // the zero matrix's U is built thin (m × n), never m × m
  const z = svd(Array.from({ length: 20000 }, () => [0]));
  assert.equal(z.U.length, 20000);
  assert.deepEqual([z.U[0], z.U[1], z.s, z.V], [[1], [0], [0], [[1]]]);
});

test('serialisable generator: the same stream as makeRng, and copyable mid-stream', () => {
  const r = makeRng('seed text'), st = rngState('seed text');
  for (let i = 0; i < 50; i++) assert.equal(rngNext(st), r.next());
  const r2 = makeRng('normals'), st2 = rngState('normals');
  for (let i = 0; i < 21; i++) assert.equal(rngNormal(st2), r2.normal());
  const copy = structuredClone(st2);
  const a = [rngNormal(st2), rngU32(st2), rngNext(st2)];
  const b = [rngNormal(copy), rngU32(copy), rngNext(copy)];
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(rngState('x')).sort(), ['spare', 'w']);
  assert.equal(rngState('x').spare, null);
});
