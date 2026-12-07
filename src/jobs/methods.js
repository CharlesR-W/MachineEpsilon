// methods.js — the textbook methods the campaign teaches, each keyed to the job that teaches it
// (docs/redesign/TERMS.md). The board lists a chapter's methods, unordered, under "Methods in this
// chapter", and shows a job's methods next to it once it is solved; the Library tab does the same
// for a solved job's routines. `re` is how test/helpers-method-names.js recognises the name in player
// text: a job names a method only once it has seen the teaching job. Entries with `alias: true`
// repeat another chapter's method for that rule and are not shown.
// Ordinary vocabulary (sparse, tridiagonal, orthonormal, ...) is not a method and is not listed.

export const methods = [
  // ch00
  { name: 'rationalizing the numerator', re: /rationali[sz]/i, job: 'small-difference' },
  { name: 'compensated (Kahan) summation', re: /kahan|compensated/i, job: 'ledger' },
  // ch01
  { name: 'back substitution', re: /back.?substitution/i, job: 'triangle' },
  { name: 'forward substitution', re: /forward.?substitution/i, job: 'lower' },
  { name: 'Gaussian elimination', re: /gaussian|gauss elimination/i, job: 'eliminate' },
  { name: 'partial pivoting', re: /partial pivot/i, job: 'small-pivot' },
  { name: 'LU factorization', re: /\bLU\b/, job: 'standing-order' },
  { name: 'row equilibration', re: /equilibrat/i, job: 'scale' },
  { name: 'scaled partial pivoting', re: /scaled (partial )?pivot/i, job: 'scale' },
  // ch02
  { name: 'Thomas algorithm', re: /thomas|tridiagonal algorithm/i, job: 'band' },
  { name: 'Cholesky factorization', re: /cholesky/i, job: 'half' },
  { name: 'LDLᵀ factorization', re: /\bLDL/i, job: 'no-roots' },
  // ch03
  { name: 'iterative refinement', re: /iterative refinement|residual correction/i, job: 'refine' },
  { name: "Hager's condition estimator", re: /hager|higham/i, job: 'suspect' },
  // ch04
  { name: 'normal equations', re: /normal equation/i, job: 'survey' },
  { name: 'Gram–Schmidt process', re: /schmidt|\bCGS\b/i, job: 'square-up' },
  { name: 'modified Gram–Schmidt', re: /modified gram|\bMGS\b|bj[oö]rck/i, job: 'nearly-parallel' },
  { name: 'least squares by QR factorization', re: /least.squares (by|via|from|using) (the )?QR/i, job: 'curve' },
  { name: 'Householder reflection', re: /householder|parlett/i, job: 'mirror' },
  { name: 'Householder QR factorization', re: /householder QR/i, job: 'mirrors' },
  { name: 'Givens rotation', re: /givens/i, job: 'turn' },
  // ch05
  { name: 'power iteration', re: /power (method|iteration)/i, job: 'dominant' },
  { name: 'Rayleigh quotient', re: /rayleigh/i, job: 'quotient' },
  { name: 'inverse iteration', re: /inverse iteration|shift.and.invert/i, job: 'nearest' },
  { name: 'Rayleigh quotient iteration', re: /quotient iteration|\bRQI\b/i, job: 'fast' },
  { name: 'Jacobi rotation', re: /jacobi('s)? rotation/i, job: 'no-shear' },
  { name: 'Jacobi eigenvalue method', re: /jacobi('s)? eigenvalue/i, job: 'spectrum' },
  { name: 'Householder tridiagonalization', re: /householder('s)? (reduction|tridiagonali[sz]ation)/i, job: 'three-diagonals' },
  { name: 'shifted QR algorithm', re: /QR (algorithm|iteration|step)|francis|wilkinson/i, job: 'spectrum-larger' },
  // ch06
  { name: 'Jacobi iteration', re: /jacobi/i, job: 'relax' },
  { name: 'Richardson iteration', re: /richardson/i, job: 'relax' },
  { name: 'Gauss–Seidel', re: /seidel/i, job: 'in-place' },
  { name: 'successive over-relaxation', re: /successive over|\bSOR\b|over-?relax/i, job: 'overshoot' },
  { name: 'steepest descent', re: /steepest|gradient descent/i, job: 'downhill' },
  { name: 'conjugate gradients', re: /conjugate gradient|hestenes|stiefel|\bCG\b/i, job: 'conjugate' },
  { name: 'preconditioning', re: /precondition/i, job: 'precondition' },
  // ch07
  { name: 'deflation', re: /deflat/i, job: 'rank-k' },
  // ch08
  { name: 'Arnoldi process', re: /arnoldi/i, job: 'span' },
  { name: 'Rayleigh–Ritz method', re: /\britz\b/i, job: 'best-in-span' },
  { name: 'Lanczos process', re: /lanczos/i, job: 'three-vectors' },
  { name: 'reorthogonalization', re: /reorthogonali[sz]/i, job: 'copies' },
  { name: 'residual replacement', re: /residual replacement/i, job: 'claimed-and-true' },
  { name: 'GMRES', re: /\bgmres\b/i, job: 'one-way-flow' },
  { name: 'restarted GMRES', re: /restarted gmres|\bgmres\(\d+\)/i, job: 'short-memory' },
  { name: 'multi-shift Lanczos', re: /multi-?shift/i, job: 'many-shifts' },
  // ch09
  { name: 'reverse Cuthill–McKee', re: /cuthill|mckee|\bRCM\b|gibbs|stockmeyer|\bGPS\b|pseudo-?peripheral|level structure/i, job: 'renumber' },
  { name: 'minimum degree ordering', re: /minimum degree|min(imum)?[ -]fill|markowitz|\bAMD\b|tinney/i, job: 'fewest' },
  { name: 'threshold pivoting', re: /threshold pivot/i, job: 'weak-links' },
  { name: 'preconditioned conjugate gradients', re: /precondition|\bPCG\b/i, job: 'helper-solve' },
  { name: 'incomplete Cholesky', re: /incomplete (cholesky|factor|LU)|\bIC\(0\)|meijerink|vorst/i, job: 'partial-factor' },
  { name: 'shifted incomplete Cholesky', re: /manteuffel|shifted incomplete/i, job: 'breakdown' },
  { name: 'Curtis–Powell–Reid', re: /curtis|powell|\breid\b|\bCPR\b/i, job: 'three-probes' },
  { name: 'graph colouring', re: /colou?ring|greedy|coleman/i, job: 'probes-by-pattern' },
  { name: 'PageRank', re: /pagerank|page ?rank|google|\bbrin\b|teleport|dangling/i, job: 'ranking' },
  // RANKING is a track job after chapter 2, so it has not seen DOMINANT; its last memo names the method again.
  { name: 'power iteration', alias: true, re: /power (method|iteration)/i, job: 'ranking' },
  // ch10
  { name: 'loop interchange', re: /\bloop interchange\b|\binterchang\w* the loops\b/i, job: 'rows-or-columns' },
  { name: 'cache blocking (loop tiling)', re: /\bcache.block\w*|\bblocking\b|\bloop tiling\b|\btiling\b/i, job: 'turn-the-table' },
  { name: 'Level-3 BLAS (matrix–matrix products)', re: /\blevel.?3 BLAS\b|\bBLAS.?3\b/i, job: 'eight-forecasts' },
  { name: 'blocked matrix multiplication', re: /\bblocked matri(x|ces) multipl|\bblocked (matrix )?product/i, job: 'product-of-tables' },
  { name: 'blocked LU factorization', re: /\bblocked LU\b|\bpanel (LU|factori[sz]ation)\b|\bgetrf\b/i, job: 'the-frame' },
  { name: 'classical Gram–Schmidt, twice (CGS2)', re: /\bCGS2\b|gram.schmidt with reorthogonali[sz]ation|classical gram.schmidt,? twice/i, job: 'channel-by-channel' },
  // ch12
  { name: 'geometric series', re: /geometric series/i, job: 'near-one' },
  { name: 'Taylor series', re: /\btaylor|maclaurin/i, job: 'near-one' },
  { name: 'Horner’s rule', re: /horner/i, job: 'near-one' },
  { name: 'Newton’s method', re: /newton|raphson/i, job: 'no-divider' },
  { name: 'range reduction', re: /\b(?:range|argument) reduction\b|\breduce the argument\b/i, job: 'root' },
  { name: 'Heron’s method', re: /heron|babylonian/i, job: 'root' },
  { name: 'scaled 2-norm (as in nrm2 and hypot)', re: /\bnrm2\b|\bhypot\b/i, job: 'length' },
  { name: 'Cody–Waite reduction', re: /\bcody\b|\bwaite\b/i, job: 'ten-to-the-k' },
  { name: 'minimax approximation', re: /minimax|chebyshev|remez|hastings|equioscillat/i, job: 'even-error' },
  { name: 'pairwise summation', re: /\b(?:pairwise|cascade) summation\b/i, job: 'takings' },
  { name: 'stable quadratic formula', re: /stable (?:form of the )?quadratic formula|citardauq/i, job: 'two-roots' },
];

/** Display names of the methods a job teaches, in registry order. */
export function methodsOf(jobId) {
  return methods.filter((m) => m.job === jobId && !m.alias).map((m) => m.name);
}

/** Display names of the methods taught by these job ids, sorted alphabetically (so the order says nothing about which job). */
export function methodsAmong(jobIds) {
  const ids = new Set(jobIds);
  const names = methods.filter((m) => ids.has(m.job) && !m.alias).map((m) => m.name);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}
