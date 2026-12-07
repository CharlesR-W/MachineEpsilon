# Standard terms in player text (plan, 2026-12-07)

## Problem

Player text avoids standard mathematical vocabulary. Chapter intros, cards and memos say
"columns of length 1 at right angles to each other" for *orthonormal*, "three nonzero diagonals"
for *tridiagonal*, "how much a matrix can magnify errors" for *condition number*, "layers
σ·u·vᵀ" for *rank-one terms / singular triplets*, "the square root of the sum of the squares of
the entries" for the *Frobenius norm*, "sealed" for *available only as a matrix–vector product*,
"helper" for *preconditioner*. Chapter titles (Right angles, Resonance, Fields, Subspaces,
Patterns, The drum) hide the subject. The owner reads this as an LLM tic, not as spoiler control,
and wants the real names.

Cause: `test/helpers-method-names.js` bans, per chapter, both the names of the methods a player
must invent and ordinary vocabulary (orthonormal, least squares, tridiagonal, QR, singular value,
Krylov, preconditioner, CSR, transpose, cache, LU ...). `campaignMethods` bans LU, Cholesky,
substitution, Householder ... in every job of the campaign, so even chapters after the one that
teaches LU cannot say "LU factors". Authors then wrote around the whole list.

## Rule

Split the vocabulary in two.

1. **Vocabulary (always allowed; define on first use in a chapter, STYLE §2.1 rule 3).** Names of
   the problem, of the objects asked for or given, of matrix properties and of storage formats:
   sparse, dense, banded, tridiagonal, upper/lower triangular, symmetric positive definite,
   orthogonal, orthonormal, projection, least squares, overdetermined, residual, condition
   number, norm (with which one: 1-norm, 2-norm, Frobenius norm), eigenvalue/eigenvector,
   spectrum, singular value/vector, rank, low-rank approximation, rank-one, QR factorization
   (as the requested output), LU factors (as data handed over), Hessenberg form, Krylov
   subspace, matrix-free / available only through products, preconditioner (after ch6 teaches
   it), fill-in, compressed sparse row, transpose, cache, cancellation, overflow, ulp.
2. **Method names (spoilers).** The name of the idea a job wants the player to come up with:
   eponymous algorithms and named techniques (Gram–Schmidt, modified Gram–Schmidt, Householder,
   Givens, Cholesky, LDLᵀ, Thomas, Gaussian elimination, partial pivoting, back substitution,
   iterative refinement, Hager, power iteration, Rayleigh quotient iteration, inverse iteration,
   Jacobi, Gauss–Seidel, SOR, steepest descent, conjugate gradients, Arnoldi, Lanczos, GMRES,
   MINRES, reorthogonalization, Cuthill–McKee, minimum degree, incomplete Cholesky, Kahan /
   compensated summation, pairwise summation, Horner, Newton's method, range reduction,
   loop tiling/blocking, loop interchange, ...).

A job J **has seen** a teaching job T when T comes before J in the order a player is told to
follow: T is an earlier job of J's chapter, or T is in a core chapter numbered at most
`max(afterOf(J))` (core chapters run in sequence, so a track after [4, 5] has seen chapters 0–5;
a core job has seen every lower core chapter). `afterOf` (src/ui/progress.js) already merges a
job's own `after` (HELPER: [6]) with its chapter's. A job never has seen a job of another track.

- A job's **title and summary** contain no registry method name at all: the board shows every
  summary of a chapter at once, before any job is played.
- The rest of its card, its `intro` and its memos but the last may name a method only if J has
  seen the job that teaches it.
- Its last memo may also name J's own methods.
- Optional (★) jobs never count as seen: a player may skip them. Their methods are named only
  in their own last memo (and in a later job that teaches the same idea again).
- Registry entries are qualified methods, not eponyms: "Jacobi iteration" (RELAX) and "Jacobi
  eigenvalue method" (SPECTRUM) are two entries; "Gram–Schmidt" (SQUARE UP) and "modified
  Gram–Schmidt" (NEARLY PARALLEL) are two. Text matching an entry's pattern counts as naming
  it, so a bare "Jacobi" is allowed only where both are seen. Patterns are conservative.

## Mechanics

- Replace the per-chapter regex lists with one registry, `test/helpers-method-names.js`:
  `[{ name: 'Gram–Schmidt', re: /gram|schmidt/i, job: 'square-up' }, ...]`, one entry per
  method, keyed to the teaching job. Vocabulary is simply absent from it. The ch4, ch9, ch10,
  ch12 tests that import `methodNames[ch]` switch to a helper `bannedIn(job, part)`. Chapter 9's
  local lists (`extra`, `SECD_NAMES`, `METHOD_NAMES_E` in test/curriculum-ch09.test.js) and any
  similar local list move into the registry. Chapter intros may name no registry method.
- Chapter titles become the subject's name (vocabulary, never a method): 0 Rounding,
  1 Linear systems, 2 Banded and symmetric systems, 3 Accuracy and conditioning, 4 Least squares
  and orthogonality, 5 Symmetric eigenvalues, 6 Iterative methods, 7 Low-rank approximation,
  8 Krylov subspaces, 9 Sparse matrices, 10 Memory hierarchy, 12 Elementary functions. Chapter
  ids, track ids and job ids stay (saves key on them). Job titles stay (they are puzzle names
  and name no method), unless one names a method (PRECONDITION gets a task-based title; its
  routine `precondition` keeps its name because routine names are save keys) or is itself a
  circumlocution of vocabulary.
- Rewrite chapter intros, card fields (summary, task, accept, limit, inputs, detail), `intro`
  text, memos, check-message labels and view titles to use the vocabulary, defined on first use
  in each chapter, keeping every STYLE.md rule (instruction first, concrete numbers, one word per
  thing, no LLM sentence patterns). Do not add method names where they are banned. Where the
  last memo already names the method, keep it.
- Update STYLE.md (§2.1 rule 4, §2.3 glossary) and JOB-AUTHORING.md §2.3 to state the rule.
- Work split: one Opus agent per chapter group, each editing only its chapter files and
  reporting registry changes; I own the registry, tests, docs and chapter titles. Suite must
  stay green (one pre-existing timing flake in vm.test.js).

## Showing the names (added 2026-12-07)

The registry lives in `src/jobs/methods.js` so the UI can read it. The board shows a closed
"Methods in this chapter" list under each chapter intro, sorted alphabetically so it does not say
which job teaches which. Once a job is solved, its methods appear in italics after its routine
names on the board, and in brackets after each of its routines' descriptions in the Library tab.
Routine names stay as they are: they are on the card before the job is solved (so `householder`
would spoil MIRROR), later jobs call them by name, and saves key on them.
