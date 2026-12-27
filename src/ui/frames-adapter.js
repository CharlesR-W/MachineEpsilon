// frames-adapter.js — everything the screens need from the Frames engine (src/frames/, contract in
// src/frames/API.md). No other module in src/ui/ imports src/frames/**: when the engine grows (nested
// blocks, new signs, new job fields) this file is the one that changes. No DOM in here.
//
// The engine keeps no state between runs (chapter 8's product counter is now the job's sealed `apply`,
// counted by each run's own meter), so runs may go on side by side: a TestView, a preview and a judging
// each make their own runs and never wait for one another.
import * as fp from '../engine/fp.js';
import { deckAllowance } from '../engine/platform.js';
import { JOBS, MAIN_LINE, PUBLISHED, jobById, dependsOn, versionOf, tileOf, earnerOf } from '../frames/jobs.js';
import { testRun, judgeJobAsync, testsOf } from '../frames/judge.js';
import { tapeText, Run } from '../frames/run.js';
import { tilesFor as engineTiles, offeredOf, checkOffered, tilesEarned } from '../frames/tiles.js';
import {
  parseOrder, tokenize, refsOf, partRect, partAt, partShape, partWords, partsOf, loopInfo, normBlock,
  sheetSize, makeState, faultMessage, FrameError, PARTS, JOINS, SHAPE_WORD, MAX_PASSES,
  openedCall, signatureOf as engineSignature,
} from '../frames/lang.js';

// Straight re-exports: the notation's own tables and helpers, for drawing steps and arrays.
// partRect(arr, mode, part, k, k2) and partAt(arr, mode, i, j, k, k2) take the second row of a loop over pairs.
export { parseOrder, tokenize, refsOf, partRect, partAt, partShape, partWords, partsOf, faultMessage, FrameError, PARTS, JOINS, SHAPE_WORD };
// The published list and the save graph, as jobs.js gives them (see publishedList and graphInfo below).
export { PUBLISHED, dependsOn, versionOf, tileOf, earnerOf, tilesEarned };

// ------------------------------------------------------------------ the job list
export const jobs = JOBS;
export const frameJob = (id) => jobById(id) || null;
export const isMain = (id) => MAIN_LINE.includes(id);
export const mainLine = () => MAIN_LINE.map((id) => jobById(id));

/**
 * The published list navigation.js and the store work with, in playing order (the main line, then the
 * other jobs by chapter): [{ id, chapter, main, hidden, frames, title }], from jobs.js PUBLISHED (a job
 * with hidden: true, such as chapter 10's, is kept and marked). Jobs of the old game with no Frames
 * definition come last, with frames: false and hidden: true: off the board, and a link to one opens the
 * board with the notice (the store still finds their old records). ?typed does not use this list.
 */
export function publishedList(oldJobs = []) {
  const out = PUBLISHED.map((e) => ({ ...e }));
  const have = new Set(out.map((e) => e.id));
  for (const j of oldJobs) if (!have.has(j.id) && have.add(j.id)) out.push({ id: j.id, chapter: j.chapter, main: false, hidden: true, frames: false, title: j.title });
  return out;
}
/** For store.init: { dependsOn(id) → ids whose tiles the job may call, versionOf(id) → whole number } (jobs.js). */
export const graphInfo = () => ({ dependsOn, versionOf });

// ------------------------------------------------------------------ a job's texts, routines, targets
export const mainName = (job) => job.routine ?? job.routines?.[0]?.name ?? 'main';
const arrayNames = (params) => params.filter((p) => p.kind !== 'num').map((p) => p.name);
/**
 * The routines the player writes: [{ name, params, returns, signature, arrays }]. One for most jobs; TURN
 * (givens, rotate), STANDING ORDER (lufactor, lusolve) and HALF (symfactor, symsolve) have two. Each
 * routine sees only its own params (arrays: the names of its arrays, in order), its numbers and temporaries.
 */
export function routinesOf(job) {
  const list = job.routines?.length ? job.routines.map((r) => ({ name: r.name, params: r.params ?? job.params, returns: r.returns ?? [] }))
    : [{ name: mainName(job), params: job.params, returns: [] }];
  return list.map((r) => ({ ...r, arrays: arrayNames(r.params), signature: signatureOf(r.name === 'main' ? job.title.toLowerCase() : r.name, r.params, r.returns) }));
}
const paramsOfRoutine = (job, routine) => (routine && job.routines?.find((r) => r.name === routine)?.params) || job.params;
/** "x = name(a, b)": numbers the routine gives go on the left; working (scratch) arrays are its own and not listed. */
export function signatureOf(name, params, returns = []) {
  const outs = returns.length ? returns : params.filter((p) => p.kind === 'num' && p.role === 'out').map((p) => p.name);
  const ins = params.filter((p) => !outs.includes(p.name) && !(p.role === 'scratch' && p.kind !== 'num')).map((p) => p.name);
  return `${outs.length ? outs.join(', ') + ' = ' : ''}${name}(${ins.join(', ')})`;
}
/**
 * Texts for the screen. Every string may be empty. hints: the job's hints in order ([] when it has none);
 * tile: the first tile it earns (or null); tiles: every tile it earns; par: parOf(job); earned: earnedBy(job);
 * words: the job's words for its error ({ off, of }); digits: the machine's digits; tol: the tolerance.
 */
export function textOf(job) {
  const tiles = tilesEarned(job);
  return {
    no: isMain(job.id) ? job.no : '', title: job.title, task: job.task || '', accept: job.accept || '', fresh: job.fresh || '',
    does: job.does || '', earns: job.earns || '', hints: Array.isArray(job.hints) ? job.hints : [], tile: tiles[0] ?? null, tiles,
    digits: job.P, words: job.words, tol: job.tol, par: parOf(job), earned: earnedBy(job),
  };
}

// The signs DOT and TIMES earn (they earn no tile), as their earns sentences name them, and the product key
// the palette's `products` list uses for each (tiles.js PRODUCT).
const SIGN_PRODUCT = { 'row × column': 'row col', 'matrix × column': 'blk col', 'column × row': 'col row', 'row × matrix': 'row blk', 'matrix × matrix': 'blk blk' };
/**
 * What passing a job gives, for the board's tag, the result panel and the acceptance banner:
 * { sentence, tiles: ['lufactor', 'lusolve'], signs: ['row × column'], products: ['row col'], tag }.
 * sentence: job.earns, always (also when it earns a tile; '' only for a job that earns nothing);
 * tiles: every tile it earns (tilesEarned); signs: the signs it earns (DOT, TIMES), as the sentence names
 * them, with products their keys in paletteOf().products; tag: a short label ('lufactor, lusolve',
 * 'sign row × column') or '' when it earns nothing.
 */
export function earnedBy(job) {
  const sentence = job.earns || '', tiles = tilesEarned(job);
  // Two wordings name a sign: 'The sign row × column is now yours' and 'you can write a row × a column'.
  // Only a job that earns no tile earns a sign (a tile's sentence may mention A × x in passing).
  const signs = tiles.length ? [] : [
    ...[...sentence.matchAll(/The sign (.+?) is now yours/g)].map((m) => m[1]),
    ...[...sentence.matchAll(/write an? (row|column|matrix) × an? (row|column|matrix)/g)].map((m) => `${m[1]} × ${m[2]}`),
  ].filter((s) => SIGN_PRODUCT[s]);
  const products = signs.map((s) => SIGN_PRODUCT[s]).filter(Boolean);
  const tag = [...tiles, ...signs.map((s) => `sign ${s}`)].join(', ');
  return { sentence, tiles, signs, products, tag };
}

const num = (v) => (v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null); // a job may give a lazy cap (valueOf)
/**
 * The Bureau's figures to beat (job.par), shown beside the player's: { cycles, size, error } (each a number
 * or null), or null when the job has none. Not limits: a result over par still passes.
 */
export function parOf(job) {
  const p = job.par;
  if (!p || typeof p !== 'object') return null;
  return { cycles: num(p.cycles), size: num(p.size), error: num(p.error) };
}
/**
 * The job's hard limits over the whole job: { size, time, perTest } (null where it sets none; perTest is
 * the job-wide cycle cap of one test, before a test's own cap). par: parOf(job). Kept for old callers;
 * limitsOf(job, test) gives the limits of one test.
 */
export function targetsOf(job) {
  const l = job.limits || {};
  return { size: num(l.size), time: num(l.cycles), perTest: num(l.cyclesPerTest ?? job.maxCost), par: parOf(job) };
}
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
/**
 * The hard limits of one test, as the engine applies them (API.md §5):
 * { cycles, cyclesFrom, steps, stepsStated, calls, registers, allowance, size, time, perValue, lines }.
 *  cycles: the cycle cap of this test (test.cycleCap, else 5 × allowance, else limits.cyclesPerTest, else
 *    job.maxCost; null when none); cyclesFrom: 'test' | 'allowance' | 'job' | null;
 *  steps: the step cap (test.stepCap, else limits.stepsPerTest; null when none); stepsStated: the job's wording;
 *  calls: { name: n } call quotas (test's over the job's) or null; registers: limits.registers or null;
 *  allowance: cycles this test may take and still pass (judged at the end; null when none);
 *  size, time: the whole job's (steps in the program; cycles over all tests);
 *  perValue: for a table job's test of several values (it runs once per value): { values, cycles, steps } per
 *    value, else null;
 *  lines: the same in plain sentences, one per limit ("At most 3,000 cycles on this test.").
 * A prototype-format job (no limits) has only job.maxCost as its cap.
 */
export function limitsOf(job, test) {
  const l = job.limits || null, out = { cycles: null, cyclesFrom: null, steps: null, stepsStated: false, calls: null, registers: null, allowance: null, size: null, time: null, perValue: null, lines: [] };
  if (!l) {
    out.cycles = num(job.maxCost); out.cyclesFrom = out.cycles == null ? null : 'job';
  } else {
    try { out.allowance = deckAllowance(job, test || {}); } catch { out.allowance = null; }
    if (test?.cycleCap != null) { out.cycles = num(test.cycleCap); out.cyclesFrom = 'test'; }
    else if (out.allowance != null) { out.cycles = 5 * out.allowance; out.cyclesFrom = 'allowance'; }
    else { out.cycles = num(l.cyclesPerTest ?? job.maxCost); out.cyclesFrom = out.cycles == null ? null : 'job'; }
    out.steps = num(test?.stepCap ?? l.stepsPerTest); out.stepsStated = !!l.stepsStated;
    const q = { ...(l.calls || {}), ...(test?.calls || {}) };
    out.calls = Object.keys(q).length ? q : null;
    out.registers = num(l.registers); out.size = num(l.size); out.time = num(l.cycles);
    const n = Array.isArray(test?.values) ? test.values.length : 0;
    if (n > 1 && (out.cycles != null || out.steps != null)) { // one value: the test's own caps say it
      out.perValue = { values: n, cycles: out.cycles == null ? null : Math.round(out.cycles / n), steps: out.steps == null ? null : Math.round(out.steps / n) };
    }
  }
  const L = out.lines;
  if (out.perValue) {
    const v = out.perValue;
    L.push(`${plural(v.values, 'value')} on this test, each with at most ${[v.cycles != null && plural(v.cycles, 'cycle'), v.steps != null && plural(v.steps, 'step')].filter(Boolean).join(' and ')}.`);
  } else {
    if (out.cycles != null) L.push(`At most ${plural(out.cycles, 'cycle')} on this test${out.cyclesFrom === 'allowance' ? ', five times its allowance' : ''}.`);
    if (out.steps != null) L.push(`At most ${plural(out.steps, 'step')} on this test.`);
  }
  if (out.allowance != null) L.push(`To pass, this test may take at most ${plural(out.allowance, 'cycle')}.`);
  for (const [name, n] of Object.entries(out.calls || {})) L.push(`${name} may be called at most ${n === 1 ? 'once' : `${n} times`} on this test.`);
  if (out.registers != null) L.push(`The machine has ${plural(out.registers, 'register')} beyond the job's memory.`);
  if (out.size != null) L.push(`The program may have at most ${plural(out.size, 'step')}.`);
  if (out.time != null) L.push(`All the tests together may take at most ${plural(out.time, 'cycle')}.`);
  return out;
}
const LIMIT_OF = { 'cycle-cap': 'cycles', 'step-cap': 'steps', 'call-quota': 'calls', registers: 'registers', disabled: 'disabled', 'not-offered': 'not-offered', cancelled: 'cancelled' };
/**
 * Which limit a failed test broke, from its verdict (API.md §6): { limit, text } with limit one of 'cycles',
 * 'steps', 'calls', 'registers', 'allowance', 'value' (a table job's value over its own allowance),
 * 'disabled', 'not-offered', 'cancelled', or null when no limit was broken (a wrong answer, a fault in a
 * step), and text a plain sentence ('' when the test passed).
 */
export function brokenText(v) {
  if (!v || v.ok) return { limit: null, text: '' };
  if (v.fault && LIMIT_OF[v.fault.kind]) {
    const k = v.fault.kind, d = v.fault.detail || v.fault.message || '';
    const quota = k === 'call-quota' ? Object.entries(v.quotas || {}).find(([name]) => d.includes(name)) : null;
    const text = k === 'cancelled' ? 'The run was stopped.'
      : k === 'cycle-cap' && v.cap != null ? `This test used up its limit of ${plural(num(v.cap), 'cycle')}.`
        : quota ? `${quota[0]} may be called at most ${quota[1] === 1 ? 'once' : `${quota[1]} times`} on this test, and the program called it more.`
          : `${d.replace(/[.\s]+$/, '')}.`;
    return { limit: LIMIT_OF[k], text };
  }
  if (v.overAllowance) return { limit: 'allowance', text: `This test took ${plural(v.time, 'cycle')}, over its allowance of ${plural(num(v.allowance), 'cycle')}.` };
  if (v.driverFailure != null) return { limit: /at most/.test(v.driverFailure) ? 'value' : null, text: `${String(v.driverFailure).replace(/[.\s]+$/, '')}.` };
  return { limit: null, text: v.message || '' };
}
/**
 * The values of a table job's test (chapter 12: NEAR ONE runs 1,105 values), from its verdict's table:
 * { total, shown, rows: [{ at, value, error, … }], worst, worstRows, over } or null for a test without one.
 * rows are thinned for display (job.table): shown < total then, and rows are a sample. worstRows: the rows with
 * the largest error (in size; errors are signed), largest first, from every value when the engine counted them
 * (its table.worst), else from the kept rows; worst: the first of them. over: how many of all the values are
 * over the job's tolerance, as the engine counted it before thinning; null when it did not (then only the kept
 * rows can be counted, and a screen must say "of the N values kept").
 */
export function tableOf(v) {
  const t = v?.table;
  if (!t || !Array.isArray(t.rows)) return null;
  const size = (r) => (r && typeof r.error === 'number' ? (Number.isNaN(r.error) ? Infinity : Math.abs(r.error)) : -1);
  const worstRows = Array.isArray(t.worst) && t.worst.length ? t.worst.slice()
    : t.rows.filter((r) => size(r) >= 0).sort((a, b) => size(b) - size(a)).slice(0, 8);
  return { total: t.total, shown: t.rows.length, rows: t.rows, worst: worstRows[0] ?? null, worstRows, over: Number.isInteger(t.over) ? t.over : null };
}
/** Extra views a job turns on: { tape, drift }. A job says so with views: ['tape', 'drift']; until jobs do, rounding chapters get both. */
export function viewsOf(job) {
  const v = job.views ?? ([0, 3, 12].includes(job.chapter) ? ['tape', 'drift'] : []);
  return { tape: v.includes('tape'), drift: v.includes('drift') };
}
export const testsFor = (job) => testsOf(job);

// Memory as a test gives it, made once per test and dims (makeState reads the inputs; nothing acts on a read).
const memo = (cache, key, make) => {
  if (!cache.has(key)) { try { cache.set(key, { v: make() }); } catch (e) { cache.set(key, { e }); } }
  const m = cache.get(key);
  if ('e' in m) throw m.e;
  return m.v;
};
const perJob = (map, job) => map.get(job) || map.set(job, new Map()).get(job);
const SHAPES = new WeakMap(), STARTS = new WeakMap(), DEFAULTS = new WeakMap();
/** The arrays a test gives (zeros, its sizes), made from dims without reading its inputs; one per job and dims. */
function shapesOf(job, test, params = job.params) {
  return memo(perJob(SHAPES, job), JSON.stringify([test?.dims ?? null, params === job.params ? null : params.map((p) => p.name)]), () => makeState(params, { dims: test?.dims }, job.P, job.dims).arrays);
}
/**
 * The test the screen shows first: the first one whose arrays are big enough to see a loop move
 * (3 to 7 along their longest side), else the first. Tests of one or two entries make a poor picture.
 */
export function defaultTest(job) {
  if (DEFAULTS.has(job)) return DEFAULTS.get(job);
  const side = (t) => { try { return Math.max(0, ...Object.values(shapesOf(job, t)).map((x) => Math.max(x.r, x.c))); } catch { return 0; } };
  const i = testsOf(job).findIndex((t) => { const n = side(t); return n >= 3 && n <= 7; });
  DEFAULTS.set(job, i < 0 ? 0 : i);
  return DEFAULTS.get(job);
}
const startOf = (job, test) => memo(perJob(STARTS, job), test, () => makeState(job.params, test, job.P, job.dims));
/** Memory as a test gives it, before any step: { arrays, scal, marks }. Made once per test: read it, do not change it. */
export const initialState = (job, test) => startOf(job, test);
/** A machine number as the machine shows it; its float64 shadow is v.s. */
export const numText = (v) => (v ? fp.toText(v) : '');
/** The same number as a float64 (v.s is what it would be without the machine's rounding). */
export const numValue = (v) => fp.toNumber(v);

// ------------------------------------------------------------------ arrays as memory holds them
/**
 * What kind of array this is, for drawing it: { name, kind: 'mat' | 'vec', r, c, marks, half, hidden,
 * sparse, unset }. marks: a column of row markers (cells are whole numbers counted from 0, or null);
 * half: 'lower' | 'upper' for a half-stored symmetric matrix (only that half is kept), else null;
 * hidden: no entries in memory (d is []; draw a closed box of r × c); sparse: only the entries that were
 * not zero when it arrived can hold anything else (isStored); unset: how many entries have nothing
 * stored in them yet (working space; 0 for most arrays).
 */
export function arrayInfo(arr) {
  return {
    name: arr.name, kind: arr.kind, r: arr.r, c: arr.c, marks: !!arr.marks, half: arr.symmetric && arr.mask ? arr.mask : null,
    hidden: !!arr.hidden, sparse: !!arr.sparse, unset: arr.unset ? arr.unset.n : 0,
  };
}
/** The entries of working space with nothing stored in them yet: a Uint8Array (1 = unset, at i * c + j) or null when none. */
export const unsetMask = (arr) => (arr.unset && arr.unset.n > 0 ? arr.unset.m : null);
/**
 * What one cell of an array is: 'number' | 'marker' (a row marker, maybe empty) | 'unset' (working space
 * not yet written) | 'mirror' (the half a half-stored matrix does not keep: it is the kept entry across
 * the diagonal) | 'zero' (outside a triangle's mask, or outside a sparse matrix's pattern: always 0) |
 * 'hidden' (a hidden matrix has no cells).
 */
export function cellKind(arr, i, j) {
  if (arr.hidden) return 'hidden';
  if (arr.marks) return 'marker';
  if ((arr.mask === 'upper' && j < i) || (arr.mask === 'lower' && j > i)) return arr.symmetric ? 'mirror' : 'zero';
  if (arr.unset && arr.unset.n > 0 && arr.unset.m[i * arr.c + j]) return 'unset';
  if (arr.sparse && !arr.sparse.inP[i * arr.c + j]) return 'zero';
  return 'number';
}
/** Can a step store a number other than 0 into this cell? (A sparse matrix: only inside its pattern; a triangle: only in its half.) */
export const isStored = (arr, i, j) => ['number', 'marker', 'unset'].includes(cellKind(arr, i, j));
/** A row marker as shown: the row counted from 1, or '' for no marker yet. */
export const markText = (v) => (v === null || v === undefined ? '' : String(v + 1));
/**
 * The text of one cell: a number as the machine shows it, a marker as a row from 1, '' for an unset entry
 * or a hidden matrix; the mirror half of a half-stored matrix shows its kept entry.
 */
export function cellText(arr, i, j) {
  const k = cellKind(arr, i, j);
  if (k === 'hidden' || k === 'unset') return '';
  if (k === 'marker') return markText(arr.d[i][0]);
  if (k === 'mirror') return numText(arr.d[j][i]);
  return numText(arr.d[i][j]);
}

// ------------------------------------------------------------------ programs
/** A program as the store keeps it, { routine: [blocks] }, with every routine of the job present. */
export function programOf(job, stored) {
  const out = {};
  const given = Array.isArray(stored) ? { [mainName(job)]: stored } : stored || {};
  for (const r of routinesOf(job)) {
    const arrays = shapesOf(job, testsOf(job)[0], r.params);
    out[r.name] = structuredClone(given[r.name] || []).map((b) => normBlock(b, arrays));
  }
  return out;
}
export const referenceOf = (job) => programOf(job, job.reference);
export const isEmpty = (program) => Object.values(program).every((sheet) => !sheet.length);
/** Steps in a program; each loop or repeat heading counts one more, also one inside a block. */
export const sizeOf = (program) => Object.values(program).reduce((n, sheet) => n + sheetSize(sheet), 0);
/** Is this entry of a block's `orders` a block itself (a loop or repeat inside a loop or repeat)? */
export const isBlock = (x) => !!x && typeof x === 'object';
/** A repeat that runs until one of its own "stop if" steps holds (no count). */
export const isUntil = (blk) => !!blk && blk.kind === 'repeat' && (blk.times === null || blk.times === undefined);

/**
 * A typed step, checked without running: { ok: true, refs } or { ok: false, message, unfinished }.
 * unfinished: the text is right so far and only stops early.
 */
export function checkStep(text) {
  try { return { ok: true, refs: refsOf(parseOrder(text)) }; }
  catch (e) {
    if (!(e instanceof FrameError)) throw e;
    const message = e.detail ?? e.message;
    const t = text.trimEnd(), low = t.toLowerCase(), word = /\.([A-Za-z]*)$/.exec(t);
    // unfinished: the error is at the end of the text, or the text ends in a part's name that is cut short ("x." / "x.he")
    const cutPart = !!word && (word[1] === '' || PARTS.some((p) => p.toLowerCase().startsWith(word[1].toLowerCase())));
    // ... or the text is a cut-short "stop if" or a number cut at its exponent ("1.6e", "1e-")
    return { ok: false, message, unfinished: !t || (low.length > 0 && 'stop if'.startsWith(low) && /^s/.test(low)) || /[0-9.][eE][+-]?$/.test(t) || !!(e.pos && (e.pos[0] >= t.length || (cutPart && e.pos[1] >= t.length))) };
  }
}
/** Names a sheet sets itself, also inside blocks inside blocks: [{ name, kind: 'number' | 'row marker' }]. */
export function variablesOf(job, sheet, routine = null) {
  const out = new Map(), params = new Set(paramsOfRoutine(job, routine).map((p) => p.name));
  const walk = (orders) => orders.forEach((t) => {
    if (isBlock(t)) { walk(t.orders || []); return; }
    try {
      const n = parseOrder(t);
      if (n.k !== 'set') return;
      for (const tg of n.targets) {
        if (tg.part || tg.first || params.has(tg.name) || out.has(tg.name)) continue;
        out.set(tg.name, { name: tg.name, kind: n.expr.k === 'call' && String(n.expr.fn).toLowerCase() === 'argmax' ? 'row marker' : 'number' });
      }
    } catch { /* unparsable */ }
  });
  sheet.forEach((blk) => walk(blk.orders || []));
  return [...out.values()];
}
/**
 * What a strict job would refuse, without running: [{ routine, block, step, inner?, what, kind, message }]
 * (inner: the step inside a block inside a block). faultOf(problem) gives its place as a path.
 */
export function problemsOf(job, program) {
  try { return checkOffered(job, program, JOBS); } catch { return []; }
}

// ------------------------------------------------------------------ the palette
export const HOW = {
  diag: { noun: 'diagonal entry', of: 'the diagonal of', fwd: 'from the top-left corner down', back: 'from the bottom-right corner up', g: { fwd: '↘', back: '↖' } },
  rows: { noun: 'row', of: 'the rows of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
  cols: { noun: 'column', of: 'the columns of', fwd: 'left to right', back: 'right to left', g: { fwd: '→', back: '←' } },
  entries: { noun: 'entry', of: 'the entries of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
  pairs: { noun: 'pair of rows', of: 'the pairs of rows of', fwd: 'from rows 1 and 2 on', back: 'from the last two rows back', g: { fwd: '⇅', back: '⇅' } },
};
const kindOfParam = (job, name) => [job.params, ...(job.routines || []).map((r) => r.params || [])].flat().find((p) => p.name === name)?.kind;
/**
 * How a loop block is said: { how, noun, over: 'the rows of A', dir: 'top to bottom', glyph, at(k, k2), count(n) }.
 * at(k, k2) names one position, counted from 0: 'row 3', 'diagonal entry 1', 'rows 2 and 5' (pairs);
 * count(n) says how many: '1 pair of rows', '3 pairs of rows', '4 entries'.
 */
export function loopWords(job, blk) {
  const how = kindOfParam(job, blk.of) === 'vec' && blk.how !== 'pairs' ? 'entries' : blk.how;
  const h = HOW[how] || HOW.rows, dir = blk.dir === 'back' ? 'back' : 'fwd';
  const at = (k, k2 = null) => (how === 'pairs' ? `rows ${k + 1} and ${(k2 ?? k) + 1}` : `${h.noun} ${k + 1}`);
  const count = (n) => `${n.toLocaleString('en-GB')} ${n === 1 ? h.noun : nounPlural(h.noun)}`;
  return { how, noun: h.noun, over: `${h.of} ${blk.of}`, dir: h[dir], glyph: h.g[dir], at, count };
}
/** 'entry' → 'entries', 'pair of rows' → 'pairs of rows', 'row' → 'rows'. */
const nounPlural = (s) => (s.endsWith('entry') ? `${s.slice(0, -1)}ies` : s.startsWith('pair of ') ? `pairs${s.slice(4)}` : `${s}s`);
// The loops a routine may run over its arrays, by the rule of tiles.js loopOptions (which works on job.params):
// a matrix along its diagonal, rows, columns, and pairs of rows when square; columns of one length once.
const baseOf = (d) => String(d).replace(/\s+/g, '').replace(/[+-]\d+$/, '');
function loopsOver(params, kinds) {
  const out = [], seen = new Set();
  for (const p of params.filter((q) => q.kind !== 'num')) {
    if (p.kind === 'mat') {
      for (const how of ['diag', 'rows', 'cols']) if (kinds.includes(how)) out.push({ of: p.name, how });
      const d = (p.dims || ['n', 'n']).map(baseOf);
      if (kinds.includes('pairs') && d[0] === d[1] && !p.hidden) out.push({ of: p.name, how: 'pairs' });
    } else if (kinds.includes('entries')) { const d = baseOf((p.dims || ['n'])[0]); if (!seen.has(d)) { seen.add(d); out.push({ of: p.name, how: 'rows' }); } }
  }
  return out;
}
function blockTiles(job, over, off) {
  const nest = !!off.loops.nesting, kinds = off.loops.kinds;
  const blocks = over.map((o) => {
    const block = { kind: 'loop', of: o.of, how: o.how, dir: 'fwd', range: 'all', orders: [] };
    const w = loopWords(job, block);
    const tip = o.how === 'pairs'
      ? `A loop that visits every pair of rows of ${o.of}, one pair after another. Its parts are here (the first row of the pair), there (the second) and cross (where they meet).`
      : `A loop that visits ${w.over} one after another. At each one the arrays are cut into parts around it.`;
    return { block, label: `loop over ${w.over}`, glyph: w.glyph, tip, inner: nest };
  });
  if (kinds.includes('repeat')) blocks.push({ block: { kind: 'repeat', times: 2, orders: [] }, label: 'repeat', glyph: '↻', tip: 'Steps that run a number of times, on whole arrays.', inner: nest });
  if (kinds.includes('until')) blocks.push({ block: { kind: 'repeat', times: null, orders: [] }, label: 'repeat until', glyph: '⟳', tip: 'Steps that run again and again until one of its own "stop if" steps holds. It needs one.', inner: nest });
  if (kinds.includes('once')) blocks.push({ block: { kind: 'once', orders: [] }, label: 'steps outside a loop', glyph: '·', tip: 'Steps that run once, on whole arrays.', inner: false });
  return blocks;
}
/**
 * What the job offers, for the tile palette (tiles.js offeredOf; nothing the job switches off):
 *   { signs, funcs, parts: ['A.hereBelow'], blocks: [{ block, label, glyph, tip, inner }], routines,
 *     ranges, nesting, nest, products, strict, disabled }.
 * blocks: one tile per block the job offers (a loop over each array the first routine sees, a loop over pairs
 * of rows of a square matrix, repeat, repeat until (block.times null), steps outside a loop); inner: this
 * block may go inside a loop or a repeat. routines: { name: blocks } for each routine of a job with several
 * (each sees its own arrays). nest: null, or { holders: ['loop', 'repeat'], inner: ['loop', 'repeat'],
 * depth: 1 }: which blocks may hold a block, which may go inside one, how deep (nestProblem says why a
 * pair does not fit). signs and funcs are the extra ones met so far; the signs every job has are BASE_SIGNS.
 */
export function paletteOf(job) {
  const off = offeredOf(job, JOBS);
  const routines = {};
  const list = routinesOf(job);
  for (const r of list) routines[r.name] = blockTiles(job, list.length > 1 || r.params !== job.params ? loopsOver(r.params, off.loops.kinds) : off.loops.over, off);
  const blocks = routines[list[0].name];
  // a job with no arrays (chapters 0 and 12) is not offered what only acts on rows, columns or entries
  const arrays = [job.params, ...(job.routines || []).map((r) => r.params || [])].flat().some((q) => q.kind === 'mat' || q.kind === 'vec');
  const funcs = arrays ? off.funcs : off.funcs.filter((f) => !ARRAY_ONLY.includes(f));
  const nesting = !!off.loops.nesting;
  return {
    signs: off.signs, funcs, parts: off.parts, blocks, routines, ranges: off.loops.ranges, nesting,
    nest: nesting ? { holders: ['loop', 'repeat'], inner: ['loop', 'repeat'], depth: 1 } : null,
    products: off.products, strict: !!job.strict, disabled: off.disabled,
  };
}
const ARRAY_ONLY = ['argmax', 'swaprows', 'first', 'rotaterows', 'rotatecols', 'norm'];
export const BASE_SIGNS = ['=', '+', '-', '*', '/', '(', ')', "'"];
/**
 * Why `inner` may not go inside `outer` (the engine's rules, lang.js sheetFault and nestFault), as the
 * sentence the run would fault with, or null when it may. routine: whose arrays the loops run over.
 */
export function nestProblem(job, outer, inner, routine = null) {
  if (!offeredOf(job, JOBS).loops.nesting) return 'This job does not offer a block inside a block';
  if (!outer || outer.kind === 'once') return 'Only a loop or a repeat can hold another block, and these are steps outside a loop';
  if (!inner || (inner.kind !== 'loop' && inner.kind !== 'repeat')) return 'Only a loop or a repeat can go inside a block';
  if ((inner.orders || []).some(isBlock)) return 'Blocks go one inside another, not three deep';
  if (outer.kind !== 'loop' || inner.kind !== 'loop') return null;
  try {
    const arrays = shapesOf(job, testsOf(job)[0], paramsOfRoutine(job, routine));
    const a = loopInfo(outer, arrays), b = loopInfo(inner, arrays);
    const shared = [...b.bases].filter((d) => a.bases.has(d));
    if (!shared.length) return null;
    const over = `over the ${a.how === 'pairs' ? 'pairs of rows' : a.how === 'diag' ? 'diagonal' : a.A.kind === 'vec' ? 'entries' : a.how === 'rows' ? 'rows' : 'columns'} of ${outer.of}`;
    const pairs = a.how !== 'pairs' && a.A.kind === 'mat' && offeredOf(job, JOBS).loops.kinds.includes('pairs'); // only then is there one to offer
    return `The outer loop already runs ${over} (${shared.join(', ')}), so a loop inside it cannot run over ${shared.join(' and ')} again: loop over an array with a different dimension${pairs ? ', or use a loop over pairs' : ''}`;
  } catch (e) { return e instanceof FrameError ? e.detail : null; }
}

/** The engine's `saved` from the store's tilesFor(id).programs. */
export const savedFrom = (programs = {}) => Object.fromEntries(Object.entries(programs).map(([id, program]) => [id, { accepted: program }]));
/**
 * Programs a step may call: [{ name, label, call, does, from: 'yours' | 'bureau' | 'supplied', jobId,
 * jobTitle, params, opens }]. `call` is the text a tile puts in a step, with this job's arrays guessed for
 * its parameters; opens: false for a supplied program (it has no steps to show when a call is opened).
 */
export function tilesOf(job, saved = {}) {
  let routines = {};
  try { routines = engineTiles(job, saved, JOBS).routines; } catch (e) { console.warn(`Frames: the tiles of ${job.id} could not be worked out`, e); }
  return Object.entries(routines).map(([name, r]) => {
    const outs = (r.returns?.length ? r.returns : r.params.filter((p) => p.kind === 'num' && p.role === 'out').map((p) => p.name));
    const ins = r.params.filter((p) => !outs.includes(p.name) && !(p.role === 'scratch' && p.kind !== 'num'));
    const pool = { mat: job.params.filter((p) => p.kind === 'mat'), vec: job.params.filter((p) => p.kind === 'vec'), num: [] }, n = { mat: 0, vec: 0, num: 0 };
    const body = `${name}(${ins.map((p) => (pool[p.kind][n[p.kind]++] || p).name).join(', ')})`;
    return {
      name, label: signatureOf(name, r.params, r.returns || []), call: outs.length ? `${outs.join(', ')} = ${body}` : body, does: r.does || '',
      from: r.supplied ? 'supplied' : r.mine ? 'yours' : 'bureau', jobId: r.job?.id ?? null, jobTitle: r.job?.title ?? null,
      params: r.params.map((p) => ({ name: p.name, kind: p.kind, role: p.role })), opens: !r.supplied,
    };
  });
}

// ------------------------------------------------------------------ faults
const placePath = (w) => (w.block === null || w.block === undefined ? []
  : w.step === null || w.step === undefined ? [w.block]
    : w.inner && w.inner.step !== null && w.inner.step !== undefined ? [w.block, w.step, w.inner.step] : [w.block, w.step]);
/**
 * Any fault, made plain for the screen: a FrameError (a run's `fault`, a trace record's `fault`), a test
 * verdict's `fault` (API.md §6) or a problemsOf entry. → { kind, message, reason, detail, place, trail } or null.
 *  message: the whole sentence, with its place; reason: the sentence without the outer place, for where
 *    the place is already marked on screen (faultMessage({ detail, trail, where: null }));
 *  place: { routine, path, position, inner, at } or null when the fault has no place in the player's
 *    program (a cycle or step limit met between steps, a stopped run). path is as pathOf gives a stop:
 *    [block] for a block as a whole, [block, step], or [block, step, inner step] inside a block inside a
 *    block (step is then the inner block's place among the outer steps); position: the loop position (k,
 *    the row or column) or the repeat pass of the outer block, counted from 0 (null outside a loop or
 *    repeat); pass: which visit of the outer block it was, counted from 0, as trace records count `pos`
 *    (find() and cutsFor take this one; null when unknown); inner: { step, position, pass, at } or null;
 *    at: 'at row 3' / 'on pass 2' / 'at rows 1 and 4' (outer, as the message says it) or null;
 *  short: the reason with only the position in the step's own block in front, for a screen that marks the
 *    step itself: 'On pass 40001: over the limit of 40000 cycles for one test' (sentence() makes it one);
 *  trail: the tiles and supplied programs it happened inside, outermost first (names).
 * A fault inside a tile is placed at the player's step that called it, with the tile in the trail.
 */
export function faultOf(f) {
  if (!f) return null;
  const kind = f instanceof fp.MachineFault ? 'arithmetic' : (typeof f.kind === 'string' && f.kind) || 'arithmetic';
  if (f.detail === undefined && f.message && f.block !== undefined && !f.where) { // a problemsOf entry (strict, before running)
    const w = { routine: f.routine, block: f.block, step: f.step, inner: f.inner === undefined ? null : { step: f.inner } };
    return { kind: f.kind === 'disabled' ? 'disabled' : 'not-offered', message: f.message, reason: f.message, short: f.message, detail: f.message, place: { routine: f.routine, path: placePath(w), position: null, pass: null, inner: w.inner && { step: f.inner, position: null, pass: null, at: null }, at: null }, trail: [] };
  }
  const detail = f.detail ?? f.message ?? String(f);
  const trailObjs = (f.trail || []).map((t) => (typeof t === 'string' ? { routine: t, where: null } : t));
  const w = f.where || null;
  // a repeat's pass is in `pass` (its `position`, the loop's k, is null); only a repeat or a loop has an `at`
  const posOf = (x) => x.position ?? (x.at && Number.isInteger(x.pass) ? x.pass : null);
  const place = w && w.block !== null && w.block !== undefined ? {
    routine: w.routine ?? null, path: placePath(w), position: posOf(w), pass: Number.isInteger(w.pass) ? w.pass : null,
    inner: w.inner ? { step: w.inner.step ?? null, position: posOf(w.inner), pass: Number.isInteger(w.inner.pass) ? w.inner.pass : null, at: w.inner.at ?? null } : null, at: w.at ?? null,
  } : null;
  const message = f instanceof FrameError ? f.message : f.message || faultMessage({ detail, trail: trailObjs, where: w });
  // a strict refusal's detail is "it uses sqrt, …" (made to follow its place): alone it starts with a capital
  const reason = faultMessage({ detail, trail: trailObjs, where: null }).replace(/^it /, 'It ');
  // the position of the step's own block only ("at entry 3": the screen shows the outer one on its block and
  // the arrays), then the reason lowered as the engine lowers it after a place; a name keeps its case (sentence)
  const at = place ? place.inner?.at || place.at : null;
  const short = at ? `${at[0].toUpperCase()}${at.slice(1)}: ${faultMessage({ detail, trail: trailObjs, where: { block: 0, step: 0, about: '\u0000' } }).replace(/^Step 1 of \u0000: /, '')}` : reason;
  return { kind, message, reason, short, detail, place, trail: trailObjs.map((t) => t.routine) };
}

/**
 * Any fault or verdict text as the screen shows it, the same everywhere (the step, the arrays, the tests
 * bar): one sentence with a capital (not on a name it starts with) and a final full stop, whole numbers of five figures or more written with
 * separators as the rest of the screen writes them ('40,001'). '' for no text.
 */
export function sentence(text) {
  let t = String(text ?? '').trim();
  if (!t) return '';
  // whole numbers only: not a digit of a decimal (0.00012345), an exponent (1e-12345) or a name (x12345)
  t = t.replace(/(?<![\w.,]|[eE][+-])\d{4,}(?![\w.]\d|\w)/g, (d) => Number(d).toLocaleString('en-GB'));
  // a capital, except on a name that starts it ("sqrt is switched off", "x has 3 entries", "apply may be called")
  const name = /^\w+(?:\.\w+)?(?=\(| (?:is|has|was|may|takes|holds|keeps|cannot|does|wants|must|would|gives|ran)\b)/.test(t);
  return `${name ? t[0] : t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
}

// ------------------------------------------------------------------ judging
const SLICE = 8;
/**
 * Run every test without holding the page: resolves to the engine's JobVerdict (API.md §6). onTest(verdict,
 * i) after each test; between(i, verdict), if given, is awaited before the next test starts (judge.js).
 */
export function judgeAll(job, program, { saved = {}, signal = null, onTest = null, between = null } = {}) {
  return judgeJobAsync(job, program, { saved, jobs: JOBS, signal, sliceMs: SLICE, onTest: onTest || undefined, between });
}

// ------------------------------------------------------------------ looking at one test, stop by stop
const tick = () => new Promise((res) => setTimeout(res, 0));
/**
 * Where a trace record is in the program: [block] (arriving at a block), [block, step], or inside a block
 * inside a block [block, step, inner step] (step: the inner block's place among the outer steps; arriving
 * at the inner block is [block, step]).
 */
export function pathOf(rec) {
  if (rec.path) return rec.path;
  if (rec.o === null || rec.o === undefined || rec.o < 0) return [rec.b];
  if (!rec.inner || rec.inner.o === null || rec.inner.o === undefined || rec.inner.o < 0) return [rec.b, rec.o];
  return [rec.b, rec.o, rec.inner.o];
}
/** How the running loops cut each array at a stop: { name: { mode, k, k2 } } ({} outside a loop). */
export const cutsAt = (rec) => rec?.cuts || {};
/**
 * How a loop block cuts the arrays: { modes: { name: mode | null }, ks, k2s, N, how } or null (not a loop).
 * Given the stop's record, modes are those of every loop running there (a block inside a block cuts by
 * both: rec.cuts), and k, k2 are its positions.
 */
export function cutOf(blk, state, rec = null) {
  if (!blk || blk.kind !== 'loop') return null;
  let info;
  try { info = loopInfo(blk, state.arrays); } catch { return null; }
  if (!rec?.cuts) return info;
  const modes = {};
  for (const name of Object.keys(info.modes)) modes[name] = rec.cuts[name]?.mode ?? null;
  return { ...info, modes, at: rec.cuts };
}

/**
 * One test of one program, to look at stop by stop. It never keeps more than a window of stops:
 *   const view = new TestView(job, program, testIndex, { saved, drift, tape });
 *   await view.ready;          // the whole test has run (in slices); count, status, fault, verdict are final
 *   await view.frame(i);       // { i, rec, state, ops, fault }: stop i (rec: API.md §8) and memory after it; i = -1 is the start
 *   view.cancel();             // when the program, the test or the screen changes
 *   view.start                 // memory before the first step: set once known (at the latest when ready resolves), else null
 * A step that faults is one more stop, the last: count includes it, and frame(count - 1) has fault (faultOf)
 * and its record rec.fault (memory as the step left it). view.faultAt is its index (-1 when none); a fault
 * found before any step (an empty block, a strict refusal) is stop 0.
 * Records carry the place (pathOf), cuts (cutsAt), inner and k2; a write into a half-stored matrix across
 * its diagonal has half: 'lower' | 'upper' in its writes entry.
 * Calls: await view.callsAt(i) lists the calls stop i makes; view.openCall(i, which) opens one as a view
 * with this same interface (a CallView), and so on inside it.
 */
export class TestView {
  static WINDOW = 240;
  #held = new Map(); // stop → Map(which → the call as it was about to run), kept by callsAt for openCall (a few stops)
  constructor(job, program, testIndex, { saved = {}, drift = false, tape = false } = {}, opened = null) {
    Object.assign(this, { job, program, saved, drift, tape, index: testIndex, test: testsOf(job)[testIndex] });
    this.routine = mainName(job); this.start = null; this.results = null;
    this.opened = opened; // a CallView's call: { parent, stop, which, call }
    if (opened) Object.assign(this, { name: opened.call.name, routine: opened.call.name, params: opened.call.params, parent: opened.parent, stop: opened.stop, which: opened.which });
    else if (this.test) try { this.start = startOf(job, this.test); } catch { /* left null */ }
    this.#init();
  }
  #init() {
    this.cancelled = false; this.count = 0; this.status = 'ready'; this.fault = null; this.faultAt = -1; this.verdict = null; this.error = null;
    this.windows = [];
    this.ready = this.base();
  }
  /** A fresh Run of this test: trace and tape as Run takes them (null: none). Subclasses run something else. */
  runner(trace, tape) {
    return testRun(this.job, this.program, this.test, { saved: this.saved, jobs: JOBS, trace, tape, drift: this.drift });
  }
  cancel() { this.cancelled = true; for (const w of this.windows) w.run.cancel(); }
  #make(from) {
    return this.runner({ from, max: TestView.WINDOW, maxCells: 200000 }, this.tape ? { from: 0, max: 0 } : null);
  }
  /** Advance `run` until it has made `stops` stops (or is over), a slice at a time. */
  async advance(run, stops) {
    while (run.running && run.stops < stops && !this.cancelled) {
      run.advance({ stops: stops - run.stops, ms: SLICE });
      if (run.running && run.stops < stops) await tick();
    }
  }
  async #window(from) {
    const run = this.#make(from), w = { from, run, ops: [], states: new Map() };
    await this.advance(run, from);
    let t0 = performance.now();
    for (let i = from; i < from + TestView.WINDOW && run.running && !this.cancelled; i++) {
      w.ops.push(run.tape ? run.tape.count : 0);
      await this.advance(run, i + 1);
      if (performance.now() - t0 >= SLICE) { await tick(); t0 = performance.now(); }  // stops that finish inside one slice must not add up to a long stretch
    }
    w.ops.push(run.tape ? run.tape.count : 0);
    return w;
  }
  /** Run the whole test once (the first window kept); sets count, status, fault, verdict. */
  async base() {
    const self = this;
    try {
      if (this.cancelled) { this.status = 'cancelled'; return this; }
      const w = await this.#window(0);
      this.windows = [w];
      if (!this.start) try { this.start = w.run.trace.stateAt(-1); } catch { /* left null */ }
      await w.run.finishAsync({ sliceMs: SLICE, signal: { get aborted() { return self.cancelled; } } });
      this.status = this.cancelled ? 'cancelled' : w.run.status;
      this.faultAt = w.run.faultStop;
      this.count = w.run.stops + (this.faultAt >= 0 ? 1 : 0);
      this.fault = w.run.status === 'fault' ? w.run.fault : null; this.cycles = w.run.cycles;
      this.settle(w.run);
    } catch (e) { this.error = e; this.status = 'error'; }
    return this;
  }
  /** After the run is over: what a subclass keeps of it. */
  settle(run) {
    if (!run.running && this.status !== 'cancelled') { try { this.verdict = run.verdict(); } catch (e) { this.error = e; } }
  }
  // a window from 0 also holds the start (-1); any other holds memory before its first stop but not that stop's record
  #has(w, i) { return i >= (w.from === 0 ? -1 : w.from) && i < w.run.trace.to; }
  /**
   * Stop i with memory after it: { i, rec, state, ops, fault } (fault: faultOf(rec.fault) at the step that
   * faulted, else null); null when i is outside the run or the view was cancelled.
   */
  async frame(i) {
    if (!this.windows.length) await this.ready;
    if (this.cancelled || !this.windows.length || i < -1 || i >= Math.max(this.count, this.windows[0]?.run.trace.to ?? 0)) return null;
    let w = this.windows.find((x) => this.#has(x, i));
    if (!w) {
      w = await this.#window(Math.max(0, i - Math.floor(TestView.WINDOW / 3)));
      w.run.cancel();
      if (this.cancelled) return null;
      this.windows = [this.windows[0], w];
      if (!this.#has(w, i)) return null;
    }
    if (!w.states.has(i)) { if (w.states.size > 8) w.states.clear(); w.states.set(i, w.run.trace.stateAt(i)); }
    const rec = i < w.from ? null : w.run.trace.at(i);
    return { i, rec, state: w.states.get(i), ops: i < w.from ? null : [w.ops[i - w.from], w.ops[i - w.from + 1]], fault: rec?.fault ? faultOf(rec.fault) : null };
  }
  /** The first stop at a place, among the stops of the window around `near`: index or -1. place: { routine, path, pos, innerPos }. */
  async find(place, near = 0) {
    const f = await this.frame(Math.max(-1, Math.min(near, this.count - 1)));
    if (!f) return -1;
    const w = this.windows.find((x) => this.#has(x, f.i));
    const d0 = this.windows[0].run.trace.at(0)?.depth ?? 0; // the program's own level: 1 in a job whose tests call its routines (a driver), deeper in a CallView
    const hit = w.run.trace.records.find((r) => r.depth === d0 && matches(r, place));
    return hit ? hit.i : -1;
  }
  /** The machine's operations in stop i (at most `max`): { total, entries: [{ op, a, b, exact, result, wide }] }. */
  async tapeOf(i, max = 200) {
    const f = this.tape ? await this.frame(i) : null;
    if (!f || !f.ops) return { total: 0, entries: [] };
    const [a, b] = f.ops, n = Math.min(max, b - a);
    const run = this.runner(null, { from: a, max: n });
    try { await this.advance(run, i + 1); } finally { run.cancel(); }
    if (this.cancelled) return { total: 0, entries: [] };
    return { total: b - a, entries: run.tape.entries.map((e) => ({ op: e.op, wide: !!e.wide, ...tapeText(e, this.job.P) })) };
  }
  /**
   * The calls of programs stop i makes, in the order they run: [{ which, name, opens, why }]. opens: false
   * for a supplied program, with why the sentence to show ("norm is supplied with the job: it has no steps
   * to open."). [] when the stop calls nothing (or i is out of range).
   */
  async callsAt(i) {
    if (!Number.isInteger(i) || i < 0 || i >= this.count || i === this.faultAt) return [];
    const run = this.runner(null, null), out = [], held = new Map();
    if (!run?.env?.hooks) return [];
    run.env.hooks.call = (stop, which, name) => (stop === i ? (c) => {
      const opens = !!c.rec.sheet;
      held.set(which, c);
      out.push({ which, name, opens, why: opens ? '' : `${name} is supplied with the job: it has no steps to open.` });
    } : null);
    try { await this.advance(run, i + 1); } finally { run.cancel(); }
    if (this.cancelled) return [];
    this.#keep(i, held);
    return out;
  }
  #keep(i, held) {
    this.#held.delete(i); this.#held.set(i, held);
    if (this.#held.size > 4) this.#held.delete(this.#held.keys().next().value);
  }
  /**
   * Open call `which` (from callsAt) of stop i as a view of its own (CallView: frame, count, find, tapeOf,
   * callsAt, openCall, start, ready, cancel), or null when there is no such call or it is a supplied program.
   * After callsAt(i) this costs nothing: the call is kept as it was about to run, with what it was handed,
   * and every run inside the CallView starts from that (the program around it never runs again). Without
   * it, the program runs to stop i here at once.
   */
  openCall(i, which = 0) {
    let held = this.#held.get(i);
    if (!held) {
      held = new Map();
      const run = this.runner(null, null);
      if (!run?.env?.hooks) return null;
      run.env.hooks.call = (stop, n) => (stop === i ? (c) => { held.set(n, c); } : null);
      try { run.advance({ stops: i + 1 }); } finally { run.cancel(); }
      this.#keep(i, held);
    }
    const c = held.get(which);
    return c && c.rec.sheet ? new CallView(this, i, which, c) : null;
  }
}
/**
 * A call opened from a TestView (or from another CallView): the called program run on what it was handed,
 * stop by stop, with the same interface (ready, count, status, fault, faultAt, start, frame, find, tapeOf,
 * callsAt, openCall, cancel). name and routine: the program's name (its trace records carry it); program:
 * { [name]: its blocks }; params: its parameters; stop, which: where it was called; parent: the view it was
 * opened from. Once ready, results: [{ name, value, text }], the numbers it gives in order (value: a
 * machine number). It has no verdict, and no limits apply inside it.
 */
export class CallView extends TestView {
  /** held: the call as it was about to run (the engine's env.hooks.call), from TestView.openCall. */
  constructor(parent, stop, which, held) {
    const { name, rec } = held;
    const call = { name, stop, which, sheet: rec.sheet, params: rec.params || [], returns: engineSignature(rec, name).rets, own: !!rec.own };
    super(parent.job, { [name]: call.sheet }, parent.index, { saved: parent.saved, drift: parent.drift, tape: parent.tape }, { parent, stop, which, call, held });
  }
  /** A fresh run of the call on a fresh copy of what it was handed (as run.js openCall makes it, without running the program around it again). */
  runner(trace, tape) {
    const o = openedCall(this.opened.held);
    if (!o) return null;
    const run = new Run(o.gen, { state: o.state, env: o.env, trace, tape, drift: this.drift });
    run.call = this.opened.call;
    return run;
  }
  settle(run) {
    const got = run.status === 'done' ? run.result?.returns || [] : [];
    this.results = (this.opened.call.returns || []).map((name, k) => ({ name, value: got[k] ?? null, text: numText(got[k]) }));
  }
}
const samePath = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const matches = (r, { routine, path, pos = null, innerPos = null }) => (!routine || r.routine === routine) && samePath(pathOf(r), path)
  && (pos === null || r.pos === pos) && (innerPos === null || r.inner?.pass === innerPos);

/**
 * What a program would do at one place, for showing a step before it is added: run `program` on a test
 * until the first stop at `place` ({ routine, path, pos, innerPos }), looking no further than `limit` stops.
 * Resolves to { frame: { i, rec, state }, before: state } when the step runs; { fault, info, before }
 * when it faults there or the run stops earlier (fault: the FrameError, info: faultOf(fault); before:
 * memory as the step met it, null for an earlier stop); { far: true } past the limit; { missing: true }
 * when the run ends without reaching it. `signal.aborted` ends it early with null.
 */
export async function previewAt(job, program, testIndex, place, { saved = {}, signal = null, limit = 2000 } = {}) {
  const test = testsOf(job)[testIndex] ?? null;
  if (signal?.aborted) return null;
  const run = testRun(job, program, test, { saved, jobs: JOBS, trace: { from: 0, max: limit, maxCells: 200000 } });
  let seen = 0, d0 = null; // d0: the depth of the program's own stops (the first stop's; 1 under a driver)
  while (true) {
    if (signal?.aborted) { run.cancel(); return null; }
    run.advance({ ms: SLICE, stops: 64 });
    const recs = run.trace.records;
    for (; seen < recs.length; seen++) {
      const r = recs[seen];
      d0 ??= r.depth;
      if (r.depth !== d0 || !matches(r, place)) continue;
      run.cancel();
      const before = run.trace.stateAt(r.i - 1);
      // the step faults here: say so (its record is a stop too, with the fault attached)
      if (r.fault) return { fault: r.fault, info: faultOf(r.fault), before };
      return { frame: { i: r.i, rec: r, state: run.trace.stateAt(r.i) }, before };
    }
    if (!run.running) return run.status === 'fault' ? { fault: run.fault, info: faultOf(run.fault), before: null } : { far: false, missing: true };
    if (run.stops >= limit || run.trace.to < run.stops) { run.cancel(); return { far: true }; }
    await tick();
  }
}
export { MAX_PASSES };

/**
 * The program as the live view runs it while blocks are being filled in (program.js, screen.js). The
 * engine refuses a whole sheet that holds an empty block, or a repeat until with no "stop if" of its own,
 * so a block just added would stop every step from showing. Here an empty block becomes a repeat that runs
 * 0 times (same place, so every path still points at the same step; it costs no time), and an until with
 * no stop runs its steps once. Run all judges the program itself, which the editor marks on the block.
 */
const IDLE_BLOCK = () => ({ kind: 'repeat', times: 0, orders: ['stop if 0 < 1'] });
export function draftOf(program) {
  const fix = (blk) => {
    if (!isBlock(blk)) return blk;
    if (!(blk.orders || []).length) return IDLE_BLOCK();
    const out = { ...blk, orders: blk.orders.map(fix) };
    if (isUntil(blk) && !blk.orders.some((x) => { if (typeof x !== 'string') return false; const c = checkStep(x); return c.ok && /^\s*stop\s+if\b/i.test(x); })) out.times = 1;
    return out;
  };
  return Object.fromEntries(Object.entries(program).map(([name, sheet]) => [name, (sheet || []).map(fix)]));
}

/** Does a block's own list of steps hold a "stop if" (one inside a block in it does not count)? */
const ownStop = (orders) => orders.some((x) => typeof x === 'string' && /^\s*stop\s+if\b/i.test(x));
const blockNoun = (blk) => (blk.kind === 'repeat' ? 'repeat' : blk.kind === 'loop' ? 'loop' : 'block');
/**
 * What a block still needs before the program can run (what draftOf stands in for), said quietly on the
 * block itself and on the tests card: [note, the engine's own sentence for it] or null.
 */
export function needOf(blk) {
  const orders = blk?.orders || [];
  if (!orders.length) return [`This ${blockNoun(blk)} has no steps yet. The program runs once it has one.`, `This ${blockNoun(blk)} has no steps. Give it a step, or take it out`];
  if (isUntil(blk) && !ownStop(orders)) return ['It runs until one of its own “stop if” steps holds, and it has none yet. Give it one.', 'This repeat has no count and no stop if, so it would never end'];
  return null;
}
/** The first block of a program that still needs something (needOf), outer blocks before the blocks inside them: { routine, path, note } or null. */
export function draftNeed(program) {
  for (const [routine, sheet] of Object.entries(program || {})) {
    for (const [b, blk] of (sheet || []).entries()) {
      const walk = (x, path) => {
        const n = needOf(x);
        if (n) return { routine, path, note: n[0] };
        for (const [o, y] of (x.orders || []).entries()) if (isBlock(y)) { const r = walk(y, [...path, o]); if (r) return r; }
        return null;
      };
      const r = walk(blk, [b]);
      if (r) return r;
    }
  }
  return null;
}

// ------------------------------------------------------------------ for the arrays view (arrays.js)
/** The programs a step calls (not built-in functions), by name, in the order they run; [] when it calls none or does not parse. */
export function callsIn(text) {
  try { return prepStep(parseOrder(String(text ?? ''))).calls.map((c) => c.fn); } catch { return []; }
}
/**
 * How the loops cut each array where a step is being composed, when no stop there is shown: levels =
 * [{ blk, pos }], the outer block first ([outer, inner] for a block inside a block), pos counted from 0
 * (a repeat or a plain block does not cut). → { name: { mode, k, k2 } } as a record's cuts, by the engine's
 * rule for two loops (lang.js cutOf); { mode: null, clash: [outer, inner] } where both cut an array the same
 * way; an array no loop cuts is left out.
 */
export function cutsFor(levels, state) {
  const at = (levels || []).map(({ blk, pos }) => {
    if (!blk || blk.kind !== 'loop' || !state) return null;
    let info;
    try { info = loopInfo(blk, state.arrays); } catch { return null; }
    if (!info.ks.length) return null;
    const p = Math.max(0, Math.min(info.ks.length - 1, pos ?? 0));
    return { modes: info.modes, k: info.ks[p], k2: info.k2s ? info.k2s[p] : null };
  });
  const [u, cx] = at.length > 1 ? at : [null, at[0] ?? null], out = {};
  for (const name of Object.keys(state?.arrays || {})) {
    const m = cx?.modes[name] ?? null, mu = u?.modes[name] ?? null;
    if (!m && !mu) continue;
    if (!mu) out[name] = { mode: m, k: cx.k, k2: cx.k2 ?? cx.k };
    else if (!m) out[name] = { mode: mu, k: u.k, k2: u.k2 ?? u.k };
    else if (m === 'rows' && mu === 'cols') out[name] = { mode: 'both', k: cx.k, k2: u.k };
    else if (m === 'cols' && mu === 'rows') out[name] = { mode: 'both', k: u.k, k2: cx.k };
    else out[name] = { mode: null, clash: [mu, m] };
  }
  return out;
}
import { prep as prepStep } from '../frames/lang.js';
