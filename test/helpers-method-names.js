export const campaignMethods = [/gauss/i, /householder/i, /kahan/i, /compensated/i, /substitution/i, /\bLU\b/, /partial pivot/i,
  /equilibrat/i, /parlett/i, /cholesky/i];

const chapter4 = [/gram/i, /schmidt/i, /householder/i, /givens/i, /normal equation/i, /\bQR\b/, /hessenberg/i,
  /l[aä]uchli/i, /bj[oö]rck/i, /power (method|iteration)/i, /deflation/i, /singular value/i, /\bSVD\b/, /rayleigh/i,
  /least.squares/i, /orthonormal/i, /orthogonali[sz]/i, /reflector/i, /rotation/i];

export const methodNames = {
  2: [/thomas/i, /\bLDL/i, /cholesky/i, /tridiagonal algorithm/i, /fill-in/i, /influence line/i],
  3: [/hager/i, /iterative refinement/i, /condition estimat/i, /residual correction/i, /wilkinson/i],
  4: chapter4,
  5: [/power (method|iteration)/i, /rayleigh/i, /inverse iteration/i, /jacobi/i, /householder/i, /\bQR\b/,
  /wilkinson/i, /sturm/i, /bisection/i, /givens/i, /lanczos/i, /hessenberg/i, /tridiagonal/i],
  6: [/jacobi/i, /seidel/i, /gauss/i, /successive over/i, /\bSOR\b/, /richardson/i, /steepest/i,
  /conjugate gradient/i, /hestenes/i, /stiefel/i, /krylov/i, /preconditioner/i],
  7: chapter4,
  8: [/krylov/i, /arnoldi/i, /lanczos/i, /gmres/i, /minres/i, /\bGCR\b/, /bicg/i, /conjugate/i, /\bCG\b/,
  /rayleigh/i, /ritz/i, /\bgram\b/i, /schmidt/i, /reorthogonali[sz]/i, /residual replacement/i,
  /saad/i, /paige/i, /greenbaum/i, /van der vorst/i, /elman/i],
  9: [/compressed/i, /\bCSR\b/, /scatter/i, /skyline/i, /profile storage/i, /envelope storage/i,
  /cholesky/i, /cuthill/i, /mckee/i, /\bRCM\b/, /minimum degree/i, /markowitz/i, /nested dissection/i,
  /incomplete/i, /\bIC\(0\)/i, /precondition/i, /conjugate gradient/i, /threshold pivot/i,
  /manteuffel/i, /curtis/i, /powell/i, /\breid\b/i, /colou?ring/i, /pagerank/i, /google/i],
  10: [/\bgram\b/i, /schmidt/i, /\bCGS/i, /\bMGS/i, /orthogonali[sz]/i, /\bblock(ed|ing)?\b/i, /\btil(e|es|ing)\b/i,
  /\bpanel/i, /\bstrips?\b/i, /cache/i, /\bBLAS/i, /LAPACK/i, /getrf/i, /crout/i, /(left|right)-looking/i, /loop (order|interchange)/i,
  /intensity/i, /\bLU\b/, /transpos/i],
  12: [/newton/i, /raphson/i, /heron/i, /babylon/i, /taylor/i, /maclaurin/i, /geometric series/i,
  /horner/i, /cody/i, /waite/i, /minimax/i, /chebyshev/i, /remez/i, /hastings/i, /pairwise/i, /cascade/i,
  /kahan/i, /compensated/i, /\bfma\b/i, /fused/i, /frexp/i, /ldexp/i, /nrm2/i, /hypot/i, /range reduction/i,
  /argument reduction/i, /bisection/i],
};
