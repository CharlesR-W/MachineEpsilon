import assert from 'node:assert/strict';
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
 * The line number (1 = the body's first line) of the first statement a routine body executes:
 * the first line that is not blank, a comment or `pass` (which executes nothing).
 */
function firstStatementLine(source) {
  const k = source.split('\n').findIndex((l) => /^\s*[^\s#]/.test(l) && !/^\s*pass\s*(#.*)?$/.test(l));
  if (k < 0) throw new Error('the routine body has no statement');
  return k + 1;
}

/**
 * Every call the intended solution of job `id` makes to routine `name`, on every deck:
 * [{ deck, args: { param: values } }] with the arguments as they are on entry.
 * The run stops at the routine's first statement. That line can be reached again in the same call
 * (a loop header runs its test on it), so a stop counts as an entry only in a call frame not seen
 * before (the VM makes a new frame for every call).
 */
export function calls(id, name, sources = null) {
  const job = jobById[id];
  const own = sources || job.solutions.intended.sources;
  const session = new JobSession(job, own, { library: referenceLibrary });
  const body = own[name] ?? referenceLibrary[name]?.source;
  if (typeof body !== 'string') throw new Error(`no source for routine ${name}`);
  const bp = new Set([`${name}:${firstStatementLine(body)}`]);
  const out = [];
  session.decks.forEach((deck, i) => {
    const run = session.startDeck(i, { tracing: false });
    const seen = new WeakSet();
    while (!run.finished) {
      run.run({ breakpoints: bp });
      if (run.finished) break;
      const pos = run.state().position;
      if (pos.routine !== name) continue;
      const top = run.vm.stack[run.vm.stack.length - 1];
      if (seen.has(top)) continue;
      seen.add(top);
      const f = run.frame();
      const args = {};
      for (const a of f.arrays) args[a.name] = viewValues(a.view);
      for (const s of f.scalars) if (s.role === 'in' || s.role === 'inout') args[s.name] = s.value;
      out.push({ deck: deck.name, args });
    }
  });
  if (!out.length) throw new Error(`${id} never called ${name}`);
  return out;
}

/** Zero, or in size between lo and hi. */
export const inRange = (lo, hi) => (x) => x === 0 || (Math.abs(x) >= lo && Math.abs(x) <= hi);
