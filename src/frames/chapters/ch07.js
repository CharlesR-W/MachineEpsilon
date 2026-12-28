// Chapter 7: compression. The job format is described in ../kit.js.
import { rankOne, rankK } from '../../jobs/ch07-compression.js';
import { M, V, N, loop, once, repeat, fromGame, figureParts, orthoWhere } from '../kit.js';

// ---------- what each check names when a test fails (API.md §4 "Check": parts) ----------
const RANK_ONE_PARTS = figureParts(['u must have length 1', 'v must have length 1', 'sigma × u × vᵀ must be a best rank-one approximation of A']);
const RANK_K_PARTS = figureParts([
  { name: 'the columns of U must be orthonormal', where: (mem) => orthoWhere(mem.U) },
  { name: 'the columns of V must be orthonormal', where: (mem) => orthoWhere(mem.V) },
  'for every j, the first j terms must add up to a best rank-j approximation of A',
]);

// ---------- RANK ONE's programs ----------
// The longest column of A, left in u by the loop that stops on it. One step with "at" (R3 in the report).
const LONGEST = [
  loop('A', 'cols', ["v.here = A.here' * A.here"]),
  once('big = max(v)'),
  loop('A', 'cols', ['u = A.here', 'stop if v.here = big']),
  once('u /= sqrt(big)', 'v = 0', 'sigma = 0'),
];
const ROUND = ["w = A' * u", 'd = w - sigma * v', "sigma = sqrt(w' * w)", 'v = w / sigma', 'u = A * v', "sigma = sqrt(u' * u)", 'u /= sigma'];
const PLAIN = ["v = A' * u", "v /= sqrt(v' * v)", 'u = A * v', "sigma = sqrt(u' * u)", 'u /= sigma'];
const STOP = "stop if d' * d <= 1e-10 * sigma * sigma";

// With chapter 5's tile, which finds v from AᵀA, starting from the v it is given. From the game's fixed
// start (1, 2, …, n) the test "exactly rank one" divides 0 by 0: that start is at right angles to the
// answer (2, 1, 0, −1). From A's longest row it passes.
const byTile = (...start) => [once("B = A' * A"), ...start, once('lam = dominant(B, v)', 'u = A * v', 'sigma = norm(u)', 'u /= sigma')];
const LONGEST_ROW = [
  loop('A', 'rows', ["u.here = A.here * A.here'"]), once('big = max(u)'),
  loop('A', 'rows', ["v = A.here'", 'stop if u.here = big']),
];

const SUBTRACT = "A -= S.here * U.here * V.here'";
const LAYER = 'S.here = rankOne(A, U.here, V.here)';
const PERPENDICULAR = ["U.here -= U.left * (U.left' * U.here)", "V.here -= V.left * (V.left' * V.here)"];

// The game's test names say "layer" for a rank-one term; players read these instead.
const NAMES = {
  'exactly one layer': 'exactly rank one', 'exactly two layers': 'exactly rank two',
  'a layer nearly hidden': 'longest column misleads',
  'two nearly equal layers': 'two nearly equal singular values', 'strong and faint layers': 'large and small singular values',
};
const renamed = (tests) => tests.map((t) => ({ ...t, name: NAMES[t.name] ?? t.name }));
// The first and the last row are both perpendicular to v: a start from either gives 1 or 2, not 3.
const MIDDLE_ROW = { name: 'only the middle row is right', dims: { m: 3, n: 3 }, inputs: { A: [[1, 0, 0], [0, 3, 0], [0, 0, 2]] } };

export const jobs = [
  {
    ...fromGame(rankOne, 1e-4, { parts: RANK_ONE_PARTS }), routine: 'rankOne', tiles: ['norm', 'dominant'], views: [],
    tests: () => [...renamed(fromGame(rankOne, 1e-4).tests()), MIDDLE_ROW],
    params: [M('A', 'in', ['m', 'n']), V('u', 'out', ['m']), V('v', 'out', ['n']), N('sigma', 'out'), V('w', 'scratch', ['n']), V('d', 'scratch', ['n']), M('B', 'scratch', ['n', 'n'])],
    task: 'Find the rank-one matrix nearest to A: sigma × u × vᵀ, a number times a column times a row. Make u and v of length 1 and sigma positive. Then sigma is the largest singular value of A, and u and v are its singular vectors. A is m × n and stays as it is. B, w and d are working space. Each test may use at most 300,000 cycles.',
    does: 'sigma = rankOne(A, u, v) gives the largest singular value of A and puts its singular vectors into u and v.',
    fresh: 'lam = dominant(B, v) gives the eigenvalue of largest size of a symmetric matrix B. Its search starts from the column you leave in v, which must not be zero, and the eigenvector replaces it.',
    earns: 'The tile rankOne finds the rank-one matrix nearest to A. RANK K calls it once for each term.',
    accept: 'sigma × u × vᵀ is as close to A as the best rank-one matrix, to 0.01% of the size of A, and u and v have length 1.',
    par: { cycles: 113472, size: 11, error: 0.058 },
    hints: [
      'On "exactly rank one" the rows of A are 1, 2 and 3 times (2, 1, 0, −1). There v is that row scaled to length 1, and u is (1, 2, 3) scaled to length 1. For any A, v is the eigenvector of Aᵀ × A with the largest eigenvalue, and A × v is sigma × u.',
      'Put Aᵀ × A into B and call dominant(B, v). The start in v matters: on "checkerboard" a v of equal entries is perpendicular to the answer, and the search never turns towards it. Start from a row of A instead: the longest row works on every test here.',
      'One loop over the rows of A puts the squared length of each row into u.here. A second loop copies A.hereᵀ into v and stops at the row whose number is max(u). After dominant, work out A × v: its length is sigma, and dividing it by sigma gives u.',
    ],
    words: { off: 'the largest error is', of: '' },
    loops: ['once', 'cols', 'rows', 'repeat'], signs: ['+=', '/=', 'stop if'], funcs: ['sqrt', 'max', 'abs'], parts: [],
    reference: byTile(...LONGEST_ROW),
    solutions: {
      'by hand': { sheet: [...LONGEST, repeat(1000, ...ROUND, STOP)], expect: 'pass' },
      naive: { sheet: [once('u = 1'), repeat(100, ...PLAIN)], expect: 'fail', failsOn: 'checkerboard' },
      'a hundred rounds': { sheet: [...LONGEST, repeat(100, ...PLAIN)], expect: 'pass' },
      'twenty rounds': { sheet: [...LONGEST, repeat(20, ...PLAIN)], expect: 'fail', failsOn: 'two nearly equal singular values' },
      'until sigma settles': { sheet: [...LONGEST, once('last = -1'), repeat(1000, ...PLAIN, 'stop if sigma = last', 'last = sigma')], expect: 'fail', failsOn: 'two nearly equal singular values' },
      'never rescaled': {
        sheet: [...LONGEST, repeat(60, "v = A' * u", 'u = A * v'), once("sigma = sqrt(u' * u) / sqrt(v' * v)", "u /= sqrt(u' * u)", "v /= sqrt(v' * v)")],
        expect: 'fail', failsOn: 'large entries, 16 × 16',
      },
      'dominant with nothing in v': { sheet: byTile(), expect: 'fail', failsOn: 'exactly rank one' },
      'from the first row': { sheet: byTile(loop('A', 'rows', ["v = A.here'", 'stop if 1 > 0'])), expect: 'fail', failsOn: MIDDLE_ROW.name },
      'from the last row': { sheet: byTile(loop('A', 'rows', ["v = A.here'"])), expect: 'fail', failsOn: MIDDLE_ROW.name },
      "with chapter 5's tile, from ones": { sheet: byTile(once('v = 1')), expect: 'fail', failsOn: 'checkerboard' },
    },
  },
  {
    ...fromGame(rankK, 1e-4, { parts: RANK_K_PARTS }), routine: 'svd', tiles: ['rankOne', 'norm'], views: ['drift'],
    tests: () => renamed(fromGame(rankK, 1e-4).tests()),
    params: [M('A', 'inout', ['m', 'n']), M('U', 'out', ['m', 'k']), V('S', 'out', ['k']), M('V', 'out', ['n', 'k'])],
    task: 'Find the best rank-k approximation of A, as a sum of k rank-one terms S₁·u₁·v₁ᵀ + S₂·u₂·v₂ᵀ + …, largest first. Put the singular values into S, and the columns u and v into U and V. The columns of U must be orthonormal: length 1, and perpendicular to each other. So must those of V. You may overwrite A. Each test may use at most 1,000,000 cycles.',
    does: 'svd(A, U, S, V) puts the k largest singular values of A into S and their singular vectors into the columns of U and V. A is overwritten.',
    fresh: 'S.here = rankOne(A, U.here, V.here) finds the leading term of A: it puts the two columns into U.here and V.here and gives the singular value. The working space rankOne needs is supplied.',
    earns: 'The tile svd finds the k leading singular values of a matrix and their vectors.',
    accept: 'the columns of U and of V are orthonormal, to about 5 parts in a million. For every j up to k, the first j terms are as close to A as the best rank-j matrix, to 0.01% of the size of A.',
    par: { cycles: 207243, size: 5, error: 0.259 },
    hints: [
      'Calling rankOne k times on the same A gives the same term k times: on "exactly rank two" the two columns of U come out equal. The second term of A is the leading term of what is left when the first term is subtracted from A.',
      'Loop over the columns of U. At each column, call rankOne on A, then subtract S.here × U.here × V.hereᵀ from A. That alone fails on "large and small singular values", where S₁ is about 80 times S₄. Rounding errors left by the first terms tilt the later columns, so they are not perpendicular to the earlier ones.',
      'This is deflation. Between the two steps, make U.here perpendicular to the columns already found, as in SQUARE UP: subtract U.left × (U.leftᵀ × U.here) from it. Do the same to V.here with V.left. Then subtract the term from A.',
    ],
    words: { off: 'the largest error uses', of: 'of its allowance' },
    loops: ['cols'], signs: ['-=', '/='], funcs: ['sqrt'], parts: [],
    reference: [loop('U', 'cols', [LAYER, ...PERPENDICULAR, SUBTRACT])],
    solutions: {
      naive: { sheet: [loop('U', 'cols', [LAYER])], expect: 'fail', failsOn: 'exactly rank two' },
      'subtract and repeat': { sheet: [loop('U', 'cols', [LAYER, SUBTRACT])], expect: 'fail', failsOn: 'large and small singular values' },
      'scaled to length one again': { sheet: [loop('U', 'cols', [LAYER, ...PERPENDICULAR, 'U.here /= norm(U.here)', 'V.here /= norm(V.here)', SUBTRACT])], expect: 'pass' },
    },
  },
];
