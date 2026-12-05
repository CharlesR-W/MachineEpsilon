# Reference singular values for test/ref-svd.test.js (API.md §10.12), computed independently of
# the engine: NumPy's LAPACK SVD (float64) and mpmath's SVD at 60 significant digits of the exact
# float64 entries. Regenerate with:  python3 test/fixtures/svd-reference.py > test/fixtures/svd-reference.json
import json
import numpy as np
import mpmath

mpmath.mp.dps = 60
rng = np.random.default_rng(20261204)


def rotation(n, seed):
    q, r = np.linalg.qr(np.random.default_rng(seed).standard_normal((n, n)))
    return q * np.sign(np.diag(r))


cases = {}
cases["tall 7x4"] = rng.standard_normal((7, 4))
cases["wide 3x6"] = rng.standard_normal((3, 6))
cases["square 5x5"] = rng.uniform(-1, 1, (5, 5))
# rank 2 in a 6 x 5, from small integers so the product is exact
cases["rank-deficient 6x5 rank 2"] = (rng.integers(-3, 4, (6, 2)) @ rng.integers(-3, 4, (2, 5))).astype(float)
# two columns at an angle of about 1e-9, rotated so that no entry shows it
base = np.array([[1.0, 1.0], [0.0, 1e-9], [0.0, 0.0], [0.0, 0.0]])
cases["nearly parallel 4x2"] = rotation(4, 7) @ base
# graded spectrum through a rotation: s = 1, 1e-4, 1e-8, 1e-12
cases["graded spectrum 5x4"] = rotation(5, 11)[:, :4] @ np.diag([1, 1e-4, 1e-8, 1e-12]) @ rotation(4, 12).T
# columns of very different size (one-sided Jacobi keeps relative accuracy here)
cases["column-scaled 5x3"] = rng.standard_normal((5, 3)) @ np.diag([1.0, 1e-7, 1e-14])
cases["tiny entries 4x3"] = rng.standard_normal((4, 3)) * 1e-290
cases["huge entries 3x4"] = rng.standard_normal((3, 4)) * 1e290
cases["one row 1x4"] = rng.standard_normal((1, 4))
cases["one column 4x1"] = rng.standard_normal((4, 1))


def exact(a):
    m = mpmath.matrix([[mpmath.mpf(float(x)) for x in row] for row in a])
    s = mpmath.svd_r(m, compute_uv=False)
    return sorted((float(v) for v in s), reverse=True)


out = {}
for name, a in cases.items():
    out[name] = {
        "A": a.tolist(),
        "numpy": np.linalg.svd(a, compute_uv=False).tolist(),
        "exact": exact(a),
    }
print(json.dumps(out, indent=1))
