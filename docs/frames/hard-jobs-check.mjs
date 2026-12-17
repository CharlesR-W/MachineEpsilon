// Paper test of the frames notation on later jobs: each frames program below is written out in the
// game's present order code, entry by entry in the order the frames interpreter would work, and run
// through the game's own judge. It checks the arithmetic of the frames program, not an interpreter.
import { runJob } from '../../src/engine/runner.js';
import * as J from '../../src/jobs/index.js';
import { libraryFor } from '../../src/jobs/library.js';

const all = J.jobs || J.JOBS || J.allJobs;
const job = (id) => all.find((j) => j.id === id);

const PROGRAMS = {
  // 8.1 SPAN (Arnoldi). Frames: w -= Q.left * (Q.left' * w), twice; the step w = A·Q.here comes last.
  span: { span: `k = Q.shape[1]
w[:] = b
a = sqrt(dot(b, b))
for j in range(k):
    for t in range(2):
        for i in range(j):
            v[i] = dot(Q[:, i], w)
        for i in range(j):
            w[:] = w - v[i] * Q[:, i]
    s = sqrt(dot(w, w))
    if s <= 0.001 * a:
        return j
    Q[:, j] = w / s
    apply(Q[:, j], w)
    a = sqrt(dot(w, w))
return k
` },
  // 8.2 BEST IN SPAN (Arnoldi keeping the small projected matrix S).
  'best-in-span': { best: `k = Q.shape[1]
for i in range(k):
    S[i, :] = 0
w[:] = b
for j in range(k):
    Q[:, j] = w / sqrt(dot(w, w))
    apply(Q[:, j], w)
    for t in range(2):
        for i in range(j + 1):
            v[i] = dot(Q[:, i], w)
        for i in range(j + 1):
            S[i, j] = S[i, j] + v[i]
            w[:] = w - v[i] * Q[:, i]
    for i in range(j):
        S[j, i] = S[i, j]
v[:] = 0
v[0] = 1
for step in range(100):
    for i in range(k):
        w[i] = dot(S[i, :], v[0:k])
    lam = dot(v[0:k], w[0:k]) / dot(v[0:k], v[0:k])
    v[0:k] = w[0:k] / sqrt(dot(w[0:k], w[0:k]))
return lam
` },
  // 4.6 TRIANGLE BY MIRRORS (Householder). Frames: A.rightDown -= t * v.hereDown * (v.hereDown' * A.rightDown).
  mirrors: { mirrors: `m, n = A.shape
for j in range(n):
    alpha, t = mirror(A[j:, j], v[j:])
    for k in range(j + 1, n):
        d = dot(v[j:], A[j:, k])
        for i in range(j, m):
            A[i, k] -= (t * v[i]) * d
    d = dot(v[j:], b[j:])
    for i in range(j, m):
        b[i] -= (t * v[i]) * d
    A[j, j] = alpha
    A[j + 1:, j] = v[j + 1:] / v[j]
    beta[j] = t * v[j] * v[j]
` },
  // 4.8 STAIRCASE (QR of a Hessenberg matrix). Frames: rotate rows "here" and "next" of H, whole rows.
  staircase: { staircase: `n = len(H)
for i in range(n):
    Q[i, :] = 0
    Q[i, i] = 1
for k in range(n - 1):
    c, s = turn(H[k, :], H[k + 1, :], k)
    rotate(Q[:, k], Q[:, k + 1], c, s)
` },
  // 8.6 ONE-WAY FLOW (GMRES) as a composition of finished programs, with a fixed number of columns m:
  // Arnoldi keeping H (classical cleaning twice), whole-row rotations of H and g, back substitution, u = Q·y.
  // m = 64 and 68 pass; 60 misses the tolerance (1.5×) and 72 goes over the cycle limit.
  'one-way-flow': { flow: `m = 64
u[:] = 0
for i in range(m + 1):
    H[i, :] = 0
beta = sqrt(dot(f, f))
Q[:, 0] = f / beta
for j in range(m):
    apply(Q[:, j], Q[:, j + 1])
    for p in range(2):
        for i in range(j + 1):
            z[i] = dot(Q[:, i], Q[:, j + 1])
        for i in range(j + 1):
            H[i, j] = H[i, j] + z[i]
            Q[:, j + 1] = Q[:, j + 1] - z[i] * Q[:, i]
    h = sqrt(dot(Q[:, j + 1], Q[:, j + 1]))
    H[j + 1, j] = h
    Q[:, j + 1] = Q[:, j + 1] / h
y[:] = 0
y[0] = beta
for k in range(m):
    rho = sqrt(H[k, k] * H[k, k] + H[k + 1, k] * H[k + 1, k])
    c = H[k, k] / rho
    s = H[k + 1, k] / rho
    for l in range(0, m):
        a = c * H[k, l] + s * H[k + 1, l]
        H[k + 1, l] = c * H[k + 1, l] - s * H[k, l]
        H[k, l] = a
    a = c * y[k] + s * y[k + 1]
    y[k + 1] = c * y[k + 1] - s * y[k]
    y[k] = a
for i in range(m - 1, -1, -1):
    a = y[i]
    for l in range(i + 1, m):
        a -= H[i, l] * y[l]
    y[i] = a / H[i, i]
for i in range(m):
    u[:] = u + y[i] * Q[:, i]
` },
};

let bad = 0;
for (const [id, sources] of Object.entries(PROGRAMS)) {
  const j = job(id);
  const r = runJob(j, sources, { library: libraryFor() });
  const ref = runJob(j, j.solutions.intended.sources, { library: libraryFor() });
  const show = (x) => `${x.passed ? 'PASS' : 'FAIL'} · time ${x.time} · error ${x.error.toFixed(3)} of allowance`;
  if (!r.passed) { bad++; console.log(JSON.stringify(r.failures).slice(0, 900)); }
  console.log(`${id.padEnd(14)} frames: ${show(r)} | game's intended: ${show(ref)}`);
}
process.exit(bad ? 1 : 0);
