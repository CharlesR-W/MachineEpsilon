// frames-adapter.js — everything the screens need from the Frames engine (src/frames/, contract in
// src/frames/API.md). No other module in src/ui/ imports src/frames/**: when the engine grows (nested
// blocks, new signs, new job fields) this file is the one that changes. No DOM in here.
import * as fp from '../engine/fp.js';
import { JOBS, MAIN_LINE, jobById } from '../frames/jobs.js';
import { testRun, judgeJobAsync, testsOf } from '../frames/judge.js';
import { tapeText } from '../frames/run.js';
import { tilesFor as engineTiles, offeredOf, checkOffered } from '../frames/tiles.js';
import {
  parseOrder, tokenize, refsOf, partRect, partAt, partShape, partWords, partsOf, loopInfo, normBlock,
  sheetSize, makeState, faultMessage, FrameError, PARTS, JOINS, SHAPE_WORD,
} from '../frames/lang.js';

// Straight re-exports: the notation's own tables and helpers, for drawing steps and arrays.
export { parseOrder, tokenize, refsOf, partRect, partAt, partShape, partWords, partsOf, faultMessage, FrameError, PARTS, JOINS, SHAPE_WORD };

// ------------------------------------------------------------------ the job list
export const jobs = JOBS;
export const frameJob = (id) => jobById(id) || null;
export const isMain = (id) => MAIN_LINE.includes(id);
export const mainLine = () => MAIN_LINE.map((id) => jobById(id));
/** Chapters that are not in the game at present (sparse matrices; memory hierarchy). */
export const HIDDEN_CHAPTERS = new Set([9, 10]);

/**
 * The published list navigation.js and the store work with, in playing order (the main line, then the
 * other jobs by chapter): [{ id, chapter, main, hidden, frames, title }]. Jobs of the old game that
 * have no Frames definition come last, with frames: false.
 */
export function publishedList(oldJobs = []) {
  const out = JOBS.map((j) => ({ id: j.id, chapter: j.chapter, main: isMain(j.id), hidden: HIDDEN_CHAPTERS.has(j.chapter) || !!j.hidden, frames: true, title: j.title }));
  const have = new Set(out.map((e) => e.id));
  for (const j of oldJobs) if (!have.has(j.id) && have.add(j.id)) out.push({ id: j.id, chapter: j.chapter, main: false, hidden: HIDDEN_CHAPTERS.has(j.chapter) || !!j.hidden, frames: false, title: j.title });
  return out;
}

const deps = new Map();
/** For store.init: which jobs' tiles a job may call, and the version of a job's definition. */
export function graphInfo() {
  return {
    dependsOn(id) {
      if (deps.has(id)) return deps.get(id);
      let out = [];
      const job = jobById(id);
      try { if (job) out = [...new Set(Object.values(engineTiles(job, {}, JOBS).routines).filter((r) => !r.supplied && r.job && r.job.id !== id).map((r) => r.job.id))]; }
      catch (e) { console.warn(`Frames: the tiles of ${id} could not be worked out`, e); }
      deps.set(id, out);
      return out;
    },
    versionOf: (id) => jobById(id)?.version ?? 1,
  };
}

// ------------------------------------------------------------------ a job's texts, routines, targets
export const mainName = (job) => job.routine ?? job.routines?.[0]?.name ?? 'main';
/** The routines the player writes: [{ name, params, returns, signature }]. One for most jobs. */
export function routinesOf(job) {
  const list = job.routines?.length ? job.routines.map((r) => ({ name: r.name, params: r.params ?? job.params, returns: r.returns ?? [] }))
    : [{ name: mainName(job), params: job.params, returns: [] }];
  return list.map((r) => ({ ...r, signature: signatureOf(r.name === 'main' ? job.title.toLowerCase() : r.name, r.params, r.returns) }));
}
/** "x = name(a, b)": numbers the routine gives go on the left. */
export function signatureOf(name, params, returns = []) {
  const outs = returns.length ? returns : params.filter((p) => p.kind === 'num' && p.role === 'out').map((p) => p.name);
  const ins = params.filter((p) => !outs.includes(p.name)).map((p) => p.name);
  return `${outs.length ? outs.join(', ') + ' = ' : ''}${name}(${ins.join(', ')})`;
}
/** Texts for the screen. Every field may be an empty string; hints is a list (often empty for now). */
export function textOf(job) {
  return {
    no: isMain(job.id) ? job.no : '', title: job.title, task: job.task || '', accept: job.accept || '', fresh: job.fresh || '',
    does: job.does || '', earns: job.earns || '', hints: Array.isArray(job.hints) ? job.hints : [], tile: job.routine || null,
    digits: job.P, words: job.words, tol: job.tol,
  };
}
/** What a result is held against: null where the job sets no limit. error is always "at most 1 × what is allowed". */
export function targetsOf(job) {
  const l = job.limits || {}, num = (v) => (v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null); // a job may give a lazy cap (valueOf)
  return { size: num(l.size), time: num(l.cycles), perTest: num(l.cyclesPerTest ?? job.maxCost) };
}
/** Extra views a job turns on: { tape, drift }. A job says so with views: ['tape', 'drift']; until jobs do, rounding chapters get both. */
export function viewsOf(job) {
  const v = job.views ?? ([0, 3, 12].includes(job.chapter) ? ['tape', 'drift'] : []);
  return { tape: v.includes('tape'), drift: v.includes('drift') };
}
export const testsFor = (job) => testsOf(job);

// A test's inputs may act when they are read: chapter 8's tests open their operator then, for the run
// that reads them (src/frames/chapters/ch08.js, withApply). So the synchronous helpers here read a test's
// inputs at most once (initialState, kept), and take sizes from dims alone; runs go through the gate below.
const memo = (cache, key, make) => {
  if (!cache.has(key)) { try { cache.set(key, { v: make() }); } catch (e) { cache.set(key, { e }); } }
  const m = cache.get(key);
  if ('e' in m) throw m.e;
  return m.v;
};
const perJob = (map, job) => map.get(job) || map.set(job, new Map()).get(job);
const SHAPES = new WeakMap(), STARTS = new WeakMap(), DEFAULTS = new WeakMap();
/** The arrays a test gives (zeros, its sizes), made from dims without reading its inputs; one per job and dims. */
function shapesOf(job, test) {
  return memo(perJob(SHAPES, job), JSON.stringify(test?.dims ?? null), () => makeState(job.params, { dims: test?.dims }, job.P, job.dims).arrays);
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
export function initialState(job, test) {
  const known = STARTS.get(job)?.has(test);
  try { return startOf(job, test); }
  finally { if (!known) reopen(test); }
}
/** A machine number as the machine shows it; its float64 shadow is v.s. */
export const numText = (v) => (v ? fp.toText(v) : '');
/** The same number as a float64 (v.s is what it would be without the machine's rounding). */
export const numValue = (v) => fp.toNumber(v);

// ------------------------------------------------------------------ programs
/** A program as the store keeps it, { routine: [blocks] }, with every routine of the job present. */
export function programOf(job, stored) {
  const out = {};
  const arrays = shapesOf(job, testsOf(job)[0]);
  const given = Array.isArray(stored) ? { [mainName(job)]: stored } : stored || {};
  for (const r of routinesOf(job)) out[r.name] = structuredClone(given[r.name] || []).map((b) => normBlock(b, arrays));
  return out;
}
export const referenceOf = (job) => programOf(job, job.reference);
export const isEmpty = (program) => Object.values(program).every((sheet) => !sheet.length);
/** Steps in a program; a loop or repeat heading counts one more. */
export const sizeOf = (program) => Object.values(program).reduce((n, sheet) => n + sheetSize(sheet), 0);
/** Is this entry of a block's `orders` a block itself (a loop inside a repeat)? */
export const isBlock = (x) => !!x && typeof x === 'object';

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
/** Names a sheet sets itself: [{ name, kind: 'number' | 'row marker' | 'temporary' }]. */
export function variablesOf(job, sheet) {
  const out = new Map(), params = new Set(job.params.map((p) => p.name));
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
/** What a strict job would refuse, without running: [{ routine, block, step, what, kind, message }]. */
export function problemsOf(job, program) {
  try { return checkOffered(job, program, JOBS); } catch { return []; }
}

// ------------------------------------------------------------------ the palette
const HOW = {
  diag: { noun: 'diagonal entry', of: 'the diagonal of', fwd: 'from the top-left corner down', back: 'from the bottom-right corner up', g: { fwd: '↘', back: '↖' } },
  rows: { noun: 'row', of: 'the rows of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
  cols: { noun: 'column', of: 'the columns of', fwd: 'left to right', back: 'right to left', g: { fwd: '→', back: '←' } },
  entries: { noun: 'entry', of: 'the entries of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
};
const kindOfParam = (job, name) => job.params.find((p) => p.name === name)?.kind;
/** How a loop block is said: { how, noun, over: 'the rows of A', dir: 'top to bottom', glyph }. */
export function loopWords(job, blk) {
  const how = kindOfParam(job, blk.of) === 'vec' ? 'entries' : blk.how;
  const h = HOW[how] || HOW.rows, dir = blk.dir === 'back' ? 'back' : 'fwd';
  return { how, noun: h.noun, over: `${h.of} ${blk.of}`, dir: h[dir], glyph: h.g[dir] };
}
/**
 * What the job offers, for the tile palette:
 * { signs, funcs, parts: ['A.hereBelow'], blocks: [{ block, label, glyph, tip }], ranges, nesting, products, strict }.
 * signs and funcs are the extra ones met so far; the signs every job has are in BASE_SIGNS.
 */
export function paletteOf(job) {
  const off = offeredOf(job, JOBS);
  const blocks = off.loops.over.map((o) => {
    const block = { kind: 'loop', of: o.of, how: o.how, dir: 'fwd', range: 'all', orders: [] };
    const w = loopWords(job, block);
    return { block, label: `loop over ${w.over}`, glyph: w.glyph, tip: `A loop that visits ${w.over} one after another. At each one the arrays are cut into parts around it.` };
  });
  if (off.loops.kinds.includes('repeat')) blocks.push({ block: { kind: 'repeat', times: 2, orders: [] }, label: 'repeat', glyph: '↻', tip: 'Steps that run a number of times, on whole arrays.' });
  if (off.loops.kinds.includes('once')) blocks.push({ block: { kind: 'once', orders: [] }, label: 'steps outside a loop', glyph: '·', tip: 'Steps that run once, on whole arrays.' });
  // a job with no arrays (chapters 0 and 12) is not offered what only acts on rows, columns or entries
  const arrays = job.params.some((q) => q.kind === 'mat' || q.kind === 'vec');
  const funcs = arrays ? off.funcs : off.funcs.filter((f) => !ARRAY_ONLY.includes(f));
  return { signs: off.signs, funcs, parts: off.parts, blocks, ranges: off.loops.ranges, nesting: !!job.nesting, products: off.products, strict: !!job.strict, disabled: off.disabled };
}
const ARRAY_ONLY = ['argmax', 'swaprows', 'first', 'rotaterows', 'rotatecols', 'norm'];
export const BASE_SIGNS = ['=', '+', '-', '*', '/', '(', ')', "'"];

/** The engine's `saved` from the store's tilesFor(id).programs. */
export const savedFrom = (programs = {}) => Object.fromEntries(Object.entries(programs).map(([id, program]) => [id, { accepted: program }]));
/**
 * Programs a step may call: [{ name, label, call, does, from: 'yours' | 'bureau' | 'supplied', jobId, jobTitle }].
 * `call` is the text a tile puts in a step, with this job's arrays guessed for its parameters.
 */
export function tilesOf(job, saved = {}) {
  let routines = {};
  try { routines = engineTiles(job, saved, JOBS).routines; } catch (e) { console.warn(`Frames: the tiles of ${job.id} could not be worked out`, e); }
  return Object.entries(routines).map(([name, r]) => {
    const outs = (r.returns?.length ? r.returns : r.params.filter((p) => p.kind === 'num' && p.role === 'out').map((p) => p.name));
    const ins = r.params.filter((p) => !outs.includes(p.name));
    const pool = { mat: job.params.filter((p) => p.kind === 'mat'), vec: job.params.filter((p) => p.kind === 'vec'), num: [] }, n = { mat: 0, vec: 0, num: 0 };
    const body = `${name}(${ins.map((p) => (pool[p.kind][n[p.kind]++] || p).name).join(', ')})`;
    return {
      name, label: signatureOf(name, r.params, r.returns || []), call: outs.length ? `${outs.join(', ')} = ${body}` : body, does: r.does || '',
      from: r.supplied ? 'supplied' : r.mine ? 'yours' : 'bureau', jobId: r.job?.id ?? null, jobTitle: r.job?.title ?? null,
      params: r.params.map((p) => ({ name: p.name, kind: p.kind, role: p.role })),
    };
  });
}

// ------------------------------------------------------------------ one engine run at a time
// A run reads its test's inputs when it starts and may depend on what that read did (see above), so runs that
// go on across awaits take turns: each holds the gate from just before its test's inputs are first read until
// it is over or stopped. First come, first served. A waiter that is cancelled gives up without running.
// Never hold it across anything that waits for the player, nor wait for it while holding it.
const gate = { holder: null, queue: [], sweep: null };
/** Wait for the gate: resolves to a hold { test, release() }, or null when stopped() came true while waiting. */
function enter(stopped = () => false) {
  return new Promise((resolve) => { gate.queue.push({ stopped, resolve }); pump(); });
}
function pump() {
  gate.queue = gate.queue.filter((w) => !(w.stopped() && (w.resolve(null), true)));
  if (!gate.holder && gate.queue.length) {
    const w = gate.queue.shift(), hold = { test: null };
    hold.release = () => { if (gate.holder === hold) { gate.holder = null; pump(); } };
    gate.holder = hold;
    w.resolve(hold);
  }
  // stop flags are plain objects (no events): look at the waiters now and then while there are any
  if (gate.queue.length && !gate.sweep) { gate.sweep = setInterval(pump, 30); gate.sweep.unref?.(); }
  else if (!gate.queue.length && gate.sweep) { clearInterval(gate.sweep); gate.sweep = null; }
}
/** After a synchronous first read of `test`'s inputs: give the run that holds the gate its own test back. */
function reopen(test) {
  const t = gate.holder?.test;
  if (t && t !== test) void t.inputs;
}

// ------------------------------------------------------------------ judging
const SLICE = 8;
/**
 * Run every test without holding the page: resolves to the engine's JobVerdict (API.md §6). It holds the
 * gate for the whole call: the job's verdict comes from judgeJobAsync, which has no pause between tests.
 */
export async function judgeAll(job, program, { saved = {}, signal = null, onTest = null } = {}) {
  const opts = { saved, jobs: JOBS, signal, sliceMs: SLICE };
  const hold = await enter(() => !!signal?.aborted);
  if (!hold) return judgeJobAsync(job, program, opts);   // aborted while waiting: the cancelled verdict, nothing run
  const tests = testsOf(job);
  hold.test = tests[0] ?? null;
  try {
    return await judgeJobAsync(job, program, { ...opts, onTest(v, i) { hold.test = tests[i + 1] ?? null; if (onTest) onTest(v, i); } });
  } finally { hold.release(); }
}

// ------------------------------------------------------------------ looking at one test, stop by stop
const tick = () => new Promise((res) => setTimeout(res, 0));
/** Where a trace record is in the program: block indices from the routine's sheet, then the step. */
export const pathOf = (rec) => rec.path ?? (rec.o === null || rec.o === undefined || rec.o < 0 ? [rec.b] : [rec.b, rec.o]);
/** How the block at a stop cuts the arrays: { modes: { name: 'both' | 'rows' | 'cols' | 'vec' | null }, ks, N } or null. */
export function cutOf(blk, state) {
  if (!blk || blk.kind !== 'loop') return null;
  try { return loopInfo(blk, state.arrays); } catch { return null; }
}

/**
 * One test of one program, to look at stop by stop. It never keeps more than a window of stops:
 *   const view = new TestView(job, program, testIndex, { saved, drift, tape });
 *   await view.ready;          // the whole test has run (in slices); count, status, fault, verdict are final
 *   await view.frame(i);       // { i, rec, state }: stop i (rec: API.md §8) and memory after it; i = -1 is the start
 *   view.cancel();             // when the program, the test or the screen changes
 *   view.start                 // memory before the first step: set once known (at the latest when ready resolves), else null
 * Every run it makes (the test, a window further on, a stop's tape) takes its turn at the gate.
 */
export class TestView {
  static WINDOW = 240;
  constructor(job, program, testIndex, { saved = {}, drift = false, tape = false } = {}) {
    Object.assign(this, { job, program, saved, drift, tape, index: testIndex, test: testsOf(job)[testIndex] });
    this.cancelled = false; this.count = 0; this.status = 'ready'; this.fault = null; this.verdict = null; this.error = null;
    this.windows = [];
    // already known, or nothing runs now that a first read could disturb: no need to wait for the gate
    this.start = null;
    if (this.test && (STARTS.get(job)?.has(this.test) || !gate.holder)) try { this.start = startOf(job, this.test); } catch { /* left null */ }
    this.ready = this.#base();
  }
  cancel() { this.cancelled = true; for (const w of this.windows) w.run.cancel(); pump(); }
  /** fn(hold) with the gate held for this view's test; undefined, without running, if the view is cancelled first. */
  async #gated(fn) {
    const hold = await enter(() => this.cancelled);
    if (!hold) return undefined;
    hold.test = this.test;
    try { return await fn(hold); } finally { hold.release(); }
  }
  #make(from) {
    return testRun(this.job, this.program, this.test, {
      saved: this.saved, jobs: JOBS, trace: { from, max: TestView.WINDOW, maxCells: 200000 },
      tape: this.tape ? { from: 0, max: 0 } : false, drift: this.drift,
    });
  }
  /** Advance `run` until it has made `stops` stops (or is over), a slice at a time. */
  async #advance(run, stops) {
    while (run.running && run.stops < stops && !this.cancelled) {
      run.advance({ stops: stops - run.stops, ms: SLICE });
      if (run.running && run.stops < stops) await tick();
    }
  }
  async #window(from) {
    const run = this.#make(from), w = { from, run, ops: [], states: new Map() };
    await this.#advance(run, from);
    let t0 = performance.now();
    for (let i = from; i < from + TestView.WINDOW && run.running && !this.cancelled; i++) {
      w.ops.push(run.tape ? run.tape.count : 0);
      await this.#advance(run, i + 1);
      if (performance.now() - t0 >= SLICE) { await tick(); t0 = performance.now(); }  // stops that finish inside one slice must not add up to a long stretch
    }
    w.ops.push(run.tape ? run.tape.count : 0);
    return w;
  }
  async #base() {
    const self = this;
    try {
      const ran = await this.#gated(async () => {
        if (!this.start) try { this.start = startOf(this.job, this.test); } catch { /* left null */ }
        const w = await this.#window(0);
        this.windows = [w];
        await w.run.finishAsync({ sliceMs: SLICE, signal: { get aborted() { return self.cancelled; } } });
        this.count = w.run.stops; this.status = w.run.status; this.fault = w.run.fault || null; this.cycles = w.run.cycles;
        if (!w.run.running && this.status !== 'cancelled') { try { this.verdict = w.run.verdict(); } catch (e) { this.error = e; } }
        return true;
      });
      if (!ran) this.status = 'cancelled';
    } catch (e) { this.error = e; this.status = 'error'; }
    return this;
  }
  #has(w, i) { return i >= w.from - 1 && i < w.run.trace.to; }
  /** Stop i with memory after it; null when i is outside the run or the view was cancelled. */
  async frame(i) {
    if (!this.windows.length) await this.ready;
    if (this.cancelled || i < -1 || i >= Math.max(this.count, this.windows[0]?.run.trace.to ?? 0)) return null;
    let w = this.windows.find((x) => this.#has(x, i));
    if (!w) {
      w = await this.#gated(async () => { const x = await this.#window(Math.max(0, i - Math.floor(TestView.WINDOW / 3))); x.run.cancel(); return x; });
      if (!w || this.cancelled) return null;
      this.windows = [this.windows[0], w];
      if (!this.#has(w, i)) return null;
    }
    if (!w.states.has(i)) { if (w.states.size > 8) w.states.clear(); w.states.set(i, w.run.trace.stateAt(i)); }
    return { i, rec: i < w.from ? null : w.run.trace.at(i), state: w.states.get(i), ops: i < w.from ? null : [w.ops[i - w.from], w.ops[i - w.from + 1]] };
  }
  /** The first stop at a place, among the stops of the window around `near`: index or -1. place: { routine, path, pos }. */
  async find(place, near = 0) {
    const f = await this.frame(Math.max(-1, Math.min(near, this.count - 1)));
    if (!f) return -1;
    const w = this.windows.find((x) => this.#has(x, f.i));
    const hit = w.run.trace.records.find((r) => r.depth === 0 && matches(r, place));
    return hit ? hit.i : -1;
  }
  /** The machine's operations in stop i (at most `max`): { total, entries: [{ op, a, b, exact, result }] }. */
  async tapeOf(i, max = 200) {
    const f = this.tape ? await this.frame(i) : null;
    if (!f || !f.ops) return { total: 0, entries: [] };
    const [a, b] = f.ops, n = Math.min(max, b - a);
    // frame() above has let go of the gate; this run takes its own turn
    const entries = await this.#gated(async () => {
      const run = testRun(this.job, this.program, this.test, { saved: this.saved, jobs: JOBS, tape: { from: a, max: n } });
      try { await this.#advance(run, i + 1); } finally { run.cancel(); }
      return run.tape.entries;
    });
    if (!entries || this.cancelled) return { total: 0, entries: [] };
    return { total: b - a, entries: entries.map((e) => ({ op: e.op, ...tapeText(e, this.job.P) })) };
  }
}
const samePath = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const matches = (r, { routine, path, pos = null }) => (!routine || r.routine === routine) && samePath(pathOf(r), path) && (pos === null || r.pos === pos);

/**
 * What a program would do at one place, for showing a step before it is added: run `program` on a test
 * until the first stop at `place` ({ routine, path, pos }), looking no further than `limit` stops.
 * Resolves to { frame: { i, rec, state }, before: state } | { fault } (the run stopped earlier) | { far: true }.
 * `signal.aborted` ends it early with null.
 */
export async function previewAt(job, program, testIndex, place, { saved = {}, signal = null, limit = 2000 } = {}) {
  const hold = await enter(() => !!signal?.aborted);
  if (!hold) return null;
  try {
    hold.test = testsOf(job)[testIndex] ?? null;
    return await previewRun(job, program, hold.test, place, { saved, signal, limit });
  } finally { hold.release(); }
}
async function previewRun(job, program, test, place, { saved, signal, limit }) {
  const run = testRun(job, program, test, { saved, jobs: JOBS, trace: { from: 0, max: limit, maxCells: 200000 } });
  let seen = 0;
  while (true) {
    if (signal?.aborted) { run.cancel(); return null; }
    run.advance({ ms: SLICE, stops: 64 });
    const recs = run.trace.records;
    for (; seen < recs.length; seen++) {
      const r = recs[seen];
      if (r.depth === 0 && matches(r, place)) { run.cancel(); return { frame: { i: r.i, rec: r, state: run.trace.stateAt(r.i) }, before: run.trace.stateAt(r.i - 1) }; }
    }
    if (!run.running) return run.fault ? { fault: run.fault } : { far: false, missing: true };
    if (run.stops >= limit || run.trace.to < run.stops) { run.cancel(); return { far: true }; }
    await tick();
  }
}
