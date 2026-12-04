// Helpers for the chapter 4 and 7 tests: watch what a job's intended solution hands to a library
// routine, by stopping at the routine's first line and reading its frame.
import { JobSession, Real, fp } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';

function cell(buf, k) {
  if (buf.type === 'int') return buf.iv[k];
  return fp.toNumber(new Real(buf.m[k], buf.e[k], 0));
}

/** Machine values seen through a view: number[] for a vector, number[][] (rows) for a matrix. */
export function viewValues(V) {
  if (!V.isMatrix) return Array.from({ length: V.n0 }, (_, i) => cell(V.buf, V.off + i * V.s0));
  return Array.from({ length: V.n0 }, (_, i) => Array.from({ length: V.n1 }, (_, j) => cell(V.buf, V.off + i * V.s0 + j * V.s1)));
}

/**
 * Every call the intended solution of job `id` makes to routine `name`, on every deck:
 * [{ deck, args: { param: values } }] with the arguments as they are on entry.
 */
export function calls(id, name, sources = null) {
  const job = jobById[id];
  const session = new JobSession(job, sources || job.solutions.intended.sources, { library: referenceLibrary });
  const out = [];
  session.decks.forEach((deck, i) => {
    const run = session.startDeck(i, { tracing: false });
    const bp = new Set([`${name}:1`]);
    while (!run.finished) {
      run.run({ breakpoints: bp });
      if (run.finished) break;
      const pos = run.state().position;
      if (pos.routine !== name) continue;
      const f = run.frame();
      const args = {};
      for (const a of f.arrays) args[a.name] = viewValues(a.view);
      for (const s of f.scalars) if (s.role === 'in' || s.role === 'inout' || s.role === 'dim') args[s.name] = s.value;
      out.push({ deck: deck.name, args });
    }
  });
  if (!out.length) throw new Error(`${id} never called ${name}`);
  return out;
}

/** Zero, or in size between lo and hi. */
export const inRange = (lo, hi) => (x) => x === 0 || (Math.abs(x) >= lo && Math.abs(x) <= hi);

/** Method names that may appear only in a job's last memo (chapters 4 and 7). */
export const METHOD_NAMES = [/gram/i, /schmidt/i, /householder/i, /givens/i, /normal equation/i, /\bQR\b/, /hessenberg/i,
  /l[aä]uchli/i, /bj[oö]rck/i, /power (method|iteration)/i, /deflation/i, /singular value/i, /\bSVD\b/, /rayleigh/i,
  /least.squares/i, /orthonormal/i, /orthogonali[sz]/i, /reflector/i, /rotation/i];
