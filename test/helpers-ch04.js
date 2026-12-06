// Helpers for the chapter 4, 5 and 7 tests: watch what a job's intended solution hands to a library
// routine, by stopping at the routine's first line and reading its frame; and check a chapter's
// player-facing data (deck names, card fields, notes) against docs/rework/INTERFACES.md.
import assert from 'node:assert/strict';
import { JobSession, Real, fp } from '../src/engine/index.js';
import { jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { MANUAL_SECTION_IDS } from '../src/ui/manual-sections.js';
import { isCardV2 } from '../src/jobs/card.js';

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

/** Method names that may appear only in a job's last memo (chapters 4 and 7). */
export const METHOD_NAMES = [/gram/i, /schmidt/i, /householder/i, /givens/i, /normal equation/i, /\bQR\b/, /hessenberg/i,
  /l[aä]uchli/i, /bj[oö]rck/i, /power (method|iteration)/i, /deflation/i, /singular value/i, /\bSVD\b/, /rayleigh/i,
  /least.squares/i, /orthonormal/i, /orthogonali[sz]/i, /reflector/i, /rotation/i];

const FAULT_KINDS = new Set(['unassigned', 'divide-by-zero', 'sqrt-negative', 'overflow', 'integer-overflow', 'index',
  'shape', 'type', 'read-only', 'call-depth', 'native', 'cycle-cap', 'step-cap']);
/** Words a hint may set in <em> that are not deck names. */
const EMPHASIS = new Set(['normal', 'overflow']);
const DECK_WORDS = new Set(['run', 'return', 'step', 'for', 'if', 'while', 'fast', 'reset', 'verify']);
/** Words the style guide replaces (STYLE.md §2.3), as whole words. */
const RETIRED_WORDS = /\b(figures?|table|tables|sheet|nought|noughts)\b/i;

/**
 * The player-facing data of the given jobs follow ONBOARDING §6.5 and INTERFACES.md §1–2:
 * deck names (short, unique, never a control word); a v1 card has acceptPlain and notes with only
 * the documented keys, syntax examples that compile and tips that name real decks and fault kinds;
 * a v2 job has intro items whose examples compile and at most three hints; and no intro or note
 * names a method in `methodNames`.
 */
export function checkPlayerText(jobs, methodNames) {
  const deckNames = (job) => new JobSession(job, {}, { library: referenceLibrary }).decks.map((d) => d.name);
  const chapterDecks = new Set(jobs.flatMap(deckNames));   // a hint may name a deck of another job in the chapter
  for (const job of jobs) {
    const decks = new JobSession(job, {}, { library: referenceLibrary }).decks;
    const names = decks.map((d) => d.name);
    assert.equal(new Set(names).size, names.length, `${job.id}: two decks share a name`);
    for (const n of names) {
      assert.ok(n.length <= 24, `${job.id}: deck name '${n}' is longer than 24 characters`);
      assert.ok(!DECK_WORDS.has(n.split(/[ ,]/)[0]), `${job.id}: deck name '${n}' starts with a control word`);
      assert.ok(!RETIRED_WORDS.test(n), `${job.id}: deck name '${n}' uses a retired word`);
    }
    for (const sol of Object.values(job.solutions)) if (sol.failsOn) assert.ok(names.includes(sol.failsOn), `${job.id}: failsOn '${sol.failsOn}'`);
    if (isCardV2(job.brief)) {
      checkV2Text(job, methodNames);
    } else {
      assert.ok(typeof job.brief.acceptPlain === 'string' && job.brief.acceptPlain.length > 0, `${job.id}: no acceptPlain`);
      checkV1Notes(job, names, methodNames);
    }
    // every <em>…</em> in a hint is a deck name, or one of the few words emphasised for another reason
    for (const h of job.hints) {
      for (const [, em] of h.matchAll(/<em>([^<]*)<\/em>/g)) {
        const plain = em.replace(/\s+/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<');
        assert.ok(chapterDecks.has(plain) || EMPHASIS.has(plain), `${job.id}: a hint names deck '${plain}', which does not exist`);
      }
    }
  }
}

/**
 * A v2 job (docs/redesign/INTERFACES.md §3): no notes; at most three hints; each intro item has
 * name, text and code, its code compiles in the job (in the first routine it compiles in) and is
 * at most 4 lines; no intro item names a method.
 */
function checkV2Text(job, methodNames) {
  assert.equal(job.notes, undefined, `${job.id}: a v2 job has intro, not notes`);
  assert.ok(Array.isArray(job.hints) && job.hints.length <= 3, `${job.id}: at most three hints`);
  for (const item of job.intro || []) {
    assert.deepEqual(Object.keys(item).sort(), ['code', 'name', 'text'], `${job.id}: intro keys`);
    for (const k of ['code', 'name', 'text']) assert.ok(typeof item[k] === 'string' && item[k].length > 0, `${job.id}: intro '${item.name}' ${k}`);
    assert.ok(item.code.split('\n').length <= 4, `${job.id}: intro example '${item.name}' is longer than 4 lines`);
    const compiles = job.routines.some((r) => {
      const session = new JobSession(job, { [r.name]: item.code }, { library: referenceLibrary });
      return !session.errors.some((e) => e.routine === r.name);
    });
    assert.ok(compiles, `${job.id}: intro example '${item.name}' does not compile in any routine of the job`);
    for (const re of methodNames) assert.ok(!re.test(item.name) && !re.test(item.text) && !re.test(item.code), `${job.id}: intro '${item.name}' names ${re}`);
  }
}

/** The v1 notes (syntax boxes and tips) of a job not yet converted. */
function checkV1Notes(job, names, methodNames) {
  const notes = job.notes || {};
  assert.deepEqual(Object.keys(notes).filter((k) => !['syntax', 'steps', 'tips'].includes(k)), [], `${job.id}: unknown notes keys`);
  assert.ok(!notes.steps, `${job.id}: steps are only for the guided jobs`);
  for (const item of notes.syntax || []) {
    assert.deepEqual(Object.keys(item).filter((k) => !['id', 'html', 'code', 'manual', 'routine'].includes(k)), [], `${job.id}: syntax keys`);
    assert.ok(MANUAL_SECTION_IDS.includes(item.manual), `${job.id}: manual section '${item.manual}'`);
    assert.ok(item.code.split('\n').length <= 4, `${job.id}: syntax example '${item.id}' is longer than 4 lines`);
    const routine = item.routine || job.routines[0].name;
    const session = new JobSession(job, { [routine]: item.code }, { library: referenceLibrary });
    const errs = session.errors.filter((e) => e.routine === routine);
    assert.deepEqual(errs.map((e) => e.message), [], `${job.id}: syntax example '${item.id}' does not compile`);
    for (const re of methodNames) assert.ok(!re.test(item.html) && !re.test(item.code), `${job.id}: syntax '${item.id}' names ${re}`);
  }
  const tipIds = new Set();
  for (const tip of notes.tips || []) {
    assert.ok(!tipIds.has(tip.id), `${job.id}: tip id '${tip.id}' repeated`);
    tipIds.add(tip.id);
    if (tip.deck !== undefined) assert.ok(names.includes(tip.deck), `${job.id}: tip '${tip.id}' names deck '${tip.deck}'`);
    if (tip.on === 'fault') assert.ok(FAULT_KINDS.has(tip.kind), `${job.id}: tip '${tip.id}' fault kind '${tip.kind}'`);
    for (const re of methodNames) assert.ok(!re.test(tip.html), `${job.id}: tip '${tip.id}' names ${re}`);
  }
}
