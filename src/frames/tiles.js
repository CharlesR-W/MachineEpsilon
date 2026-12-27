// What a job may call and what its palette offers: the registry of earned programs (tiles), the
// dependency graph between them, and the one definition of a job's palette for the screen and the
// executor. Design: DESIGN.md §5 and §8 of the Frames platform round.
//
// The list of jobs is always an argument (this module must not import jobs.js, which imports the
// chapters). A job that is not in the list (the proof fixtures) comes after every job in it.
//
//   registry(jobs)                 → { jobs, earners, problems, before(job), offers(job), earnerOf(name, job), problemOf(job), withheld, … }
//   tilesFor(job, saved, jobs)     → { routines, operators }   records in the shape of §8
//   graph(jobs, saved)             → { [jobId]: { tile, calls: [{ name, job }] } }
//   order(job, jobs, saved, program) → [{ name, job }]          the tiles it depends on, dependencies first
//   offeredOf(job, jobs)           → { signs, funcs, parts, loops, products, tiles, disabled }
//   checkOffered(job, program, jobs) → [{ routine, block, step, what, kind, message }]
//   lentCalls(jobs)                → [{ id, count }]   calls that still pass working arrays (TEMPORARY)
//
// Authoring errors (a tiles list naming a tile no job earns, tiles that call each other in a circle, …)
// are recorded in registry(jobs).problems; using that job throws an Error whose message starts with its id.
import { parseOrder, partShape, signatureOf, cutBy, FUNCS, JOINS, SHAPE_WORD, OP_WORD } from './lang.js';

const DEFAULT_LOOPS = ['diag', 'rows', 'cols', 'entries', 'repeat', 'once'];
/** Words of the language a tile or a supplied program may not be called. */
const WORDS = new Set([...FUNCS, 'first', 'here', 'next', 'there', 'identity', 'stop', 'if']);
const JOINED = new Set(Object.values(JOINS).flatMap((m) => Object.keys(m)));

const isFunc = (fn) => FUNCS.includes(String(fn).toLowerCase());
const numOuts = (params) => (params || []).filter((q) => q.kind === 'num' && q.role === 'out').map((q) => q.name);
const fail = (job, message) => { throw new Error(`${job.id}: ${message}`); };

// ---------- programs ----------
/** The routine a bare sheet stands for (§2). */
const mainName = (job) => job.routine ?? job.routines?.[0]?.name ?? 'main';
/** A program as { routineName: sheet }; a bare sheet is the job's one routine. */
export function programRoutines(job, program) {
  if (!program) return {};
  if (Array.isArray(program)) return { [mainName(job)]: program };
  return program;
}
/** The parameters a routine of the job sees: its own declaration, else the job's memory. */
const paramsOf = (job, name) => job.routines?.find((r) => r.name === name)?.params ?? job.params ?? [];
/** The program in force for a job: the player's accepted one if it holds the job's tile, else the reference. */
function inForce(job, saved) {
  const acc = saved?.[job.id]?.accepted;
  if (acc && (Array.isArray(acc) || (typeof acc === 'object' && Array.isArray(acc[mainName(job)])))) return { program: acc, mine: true };
  return { program: job.reference, mine: false };
}

// Parsing: steps are parsed once per text. A step that cannot be read is skipped by the graph (the
// executor reports it) and reported by checkOffered.
const parsed = new Map();
function parse(text) {
  if (!parsed.has(text)) {
    if (parsed.size > 20000) parsed.clear();
    try { parsed.set(text, { node: parseOrder(text) }); } catch (error) { parsed.set(text, { error }); }
  }
  return parsed.get(text);
}
const textOf = (order) => (typeof order === 'string' ? order : order?.text ?? '');
/** An entry of a block's orders that is itself a block (one level of nesting, lang.js runBlocks). */
const isBlock = (x) => x !== null && typeof x === 'object' && Array.isArray(x.orders);
/** Every step of a program: { routine, b, o, blk, text }. */
function* stepsOf(routines) {
  for (const [routine, sheet] of Object.entries(routines)) {
    for (let b = 0; b < (sheet || []).length; b++) {
      const blk = sheet[b];
      for (let o = 0; o < (blk.orders || []).length; o++) {
        const x = blk.orders[o];
        if (isBlock(x)) { for (let p = 0; p < x.orders.length; p++) if (!isBlock(x.orders[p])) yield { routine, b, o, blk: x, text: textOf(x.orders[p]) }; }
        else yield { routine, b, o, blk, text: textOf(x) };
      }
    }
  }
}
/** Visit every node of a parsed step (robust to node kinds added later). */
function walk(node, visit, seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  if (node.k) visit(node);
  for (const [key, v] of Object.entries(node)) {
    if (key === 'pos' || (key === 'target' && node.targets)) continue;
    if (Array.isArray(v)) v.forEach((x) => walk(x, visit, seen));
    else if (v && typeof v === 'object') walk(v, visit, seen);
  }
}
/** The names a program calls that are not functions of the language. */
function callsIn(routines) {
  const out = new Set();
  for (const { text } of stepsOf(routines)) {
    const p = parse(text);
    if (p.node) walk(p.node, (n) => { if (n.k === 'call' && !isFunc(n.fn)) out.add(n.fn); });
  }
  return out;
}

// ---------- the registry ----------
const registries = new WeakMap();
/**
 * Which job earns which tile, checked once per list of jobs. An authoring error does not stop the list:
 * it is recorded in reg.problems as { id, message } and the job is set aside (reg.problemOf(job)). Only
 * using that job (tilesFor, offeredOf, order, judging it) throws, with an Error whose message starts with
 * its id; its tile is not offered to other jobs, and a program that calls it gets the ordinary fault
 * "No program is called X", to which the judge adds the problem (reg.withheld). Authoring errors: two jobs
 * with one id (the later one), a tile name earned by two jobs (tile names are unique; the later earner), a
 * tile or supplied program named like a word of the language, routines lacking the job's tile, a reference
 * without it, a supplied program with neither native nor run, a tiles list that is not a list or names a
 * tile no job earns, references that call each other in a circle (the first job of the circle).
 *
 * A job's own supplied program (natives) shadows a tile of the same name inside that job: the job calls
 * its supplied program, and the call is no edge of the graph (stand-ins such as ch08's cg and dominant,
 * written before the job that earns the real tile, keep working). Elsewhere the name is the tile.
 */
export function registry(jobs) {
  if (!Array.isArray(jobs)) throw new TypeError('The list of jobs must be given (an array)');
  const hit = registries.get(jobs);
  if (hit && hit.list.length === jobs.length && hit.list.every((j, i) => j === jobs[i])) return hit.reg;
  const reg = build(jobs);
  registries.set(jobs, { list: jobs.slice(), reg });
  return reg;
}

/**
 * The tiles a job earns: job.earnsTiles (a job of several routines that earns more than one, its routine
 * first: STANDING ORDER's lufactor and lusolve), else [job.routine], else none.
 */
export const tilesEarned = (j) => (Array.isArray(j.earnsTiles) ? j.earnsTiles : typeof j.routine === 'string' && j.routine ? [j.routine] : []);

/** The authoring error of one job, or null (the first one found). */
function problemIn(j, firstEarner) {
  if (j.routine && typeof j.routine !== 'string') return 'routine must be the name of the tile it earns';
  if (j.earnsTiles !== undefined && (!Array.isArray(j.earnsTiles) || !j.earnsTiles.length || j.earnsTiles.some((n) => typeof n !== 'string' || !n))) return 'earnsTiles must be a list of tile names';
  if (j.earnsTiles !== undefined && j.earnsTiles[0] !== j.routine) return `earnsTiles must begin with the job's routine${j.routine ? `, ${j.routine}` : ''}`;
  for (const name of tilesEarned(j)) {
    if (WORDS.has(name.toLowerCase())) return `a tile cannot be called ${name}: that word is already part of the language`;
    const other = firstEarner.get(name);
    if (other && other !== j) return `it earns the tile ${name}, which ${other.id} already earns: tile names must be unique`;
    if (j.routines && !j.routines.some((r) => r.name === name)) return `it earns the tile ${name}, and none of its routines has that name`;
    if (!Array.isArray(programRoutines(j, j.reference)[name])) return `its reference has no routine ${name}`;
  }
  for (const [name, r] of Object.entries(j.natives || {})) {
    if (WORDS.has(name.toLowerCase())) return `a supplied program cannot be called ${name}: that word is already part of the language`;
    if (!r || (typeof r.native !== 'function' && typeof r.run !== 'function')) return `the supplied program ${name} has neither native nor run`;
  }
  if (j.tiles !== undefined && !Array.isArray(j.tiles)) return 'tiles must be a list of tile names';
  return null;
}

function build(jobs) {
  const problems = [], bad = new Map(); // job object → message
  const note = (j, message) => { if (!bad.has(j)) { bad.set(j, message); problems.push({ id: j.id, message }); } };
  const at = new Map(), firstEarner = new Map();
  jobs.forEach((j, i) => {
    if (at.has(j.id)) note(j, 'two jobs have this id');
    else at.set(j.id, i);
    for (const name of tilesEarned(j)) if (!firstEarner.has(name)) firstEarner.set(name, j);
  });
  for (const j of jobs) { const m = problemIn(j, firstEarner); if (m) note(j, m); }
  // every name in a tiles list is earned by some job
  for (const j of jobs) {
    if (bad.has(j) || !j.tiles) continue;
    const missing = j.tiles.find((name) => !firstEarner.has(name) || firstEarner.get(name) === j);
    if (missing !== undefined) note(j, `no job earns the tile ${missing}`);
  }
  const earners = {};
  for (const j of jobs) for (const name of tilesEarned(j)) (earners[name] ??= []).push(j);
  const before = (job) => { const i = at.get(job.id); return i === undefined ? jobs : jobs.slice(0, i); };
  /** The job that earns a tile, for this job (tile names are unique: the one sound earner), or null. */
  const find = (name) => { const j = firstEarner.get(name); return j && !bad.has(j) ? j : null; };
  const earnerOf = (name, job) => (find(name) && find(name) !== job ? find(name) : fail(job, `no job earns the tile ${name}`));
  /** The jobs whose tiles this job offers, in order: its tiles list, else every earlier earner. A job set aside earns nothing. */
  const offers = (job) => (Array.isArray(job.tiles) ? job.tiles.map(find).filter((e) => e && e !== job)
    : job.tiles !== undefined ? [] : before(job).filter((j) => tilesEarned(j).some((name) => find(name) === j)));
  /** The problem that set this job aside, or null. */
  const problemOf = (job) => bad.get(job) ?? null;
  /** Throws the job's problem as an Error naming it (for anything that uses the job itself). */
  const sound = (job) => { const m = bad.get(job); if (m) fail(job, m); return job; };
  /** Tile names not offered because their earner was set aside: name → { id, message }. */
  const withheld = {};
  const reg = { jobs, earners, problems, before, offers, earnerOf, problemOf, sound, withheld, find };
  // Circles: set aside the first job of each circle until none is left (its tile is then not offered).
  for (let g = graphOf(reg, {}), cycle; (cycle = findCycle(g)); g = graphOf(reg, {})) {
    const first = jobs[at.get(cycle[0])];
    if (bad.has(first)) break; // cannot happen (a job set aside is called by no one); no endless loop if it does
    note(first, cycleWords(g, cycle));
  }
  for (const [name, j] of firstEarner) if (bad.has(j)) withheld[name] = { id: j.id, message: bad.get(j) };
  return reg;
}

// ---------- what may be called ----------
/** Tile name → earner job, as offered to this job (later earners override earlier ones). */
function offerMap(reg, job) {
  const m = new Map();
  if (Array.isArray(job.tiles)) { for (const name of job.tiles) { const e = reg.find(name); if (e && e !== job) m.set(name, e); } return m; } // only the tiles named
  for (const j of reg.offers(job)) for (const name of tilesEarned(j)) if (reg.find(name) === j) m.set(name, j);
  return m;
}
/**
 * The name of a job's hidden matrix (null if none). Its supplied apply only works out A * x: it is an operator
 * (lang.js hiddenProduct) with `sealed` set to that name, and is neither offered nor callable by name.
 */
const sealedOf = (job) => (job.params || []).find((q) => q.hidden)?.name ?? null;
/**
 * The record with `signature`: how a call to it is written, "lam = dominant(A, v)" (working arrays are not
 * listed), and `sizes`: what each parameter must be, { A: 'n rows, n columns, hidden (only multiplied by
 * columns)', b: 'n or more entries', … } (lang.js signatureOf).
 */
const signed = (rec) => { const s = signatureOf(rec, rec.name); rec.signature = s.text; rec.sizes = s.sizes; return rec; };
function nativeRecord(name, r, owner) {
  return signed({ ...r, name, params: r.params, returns: r.returns ?? numOuts(r.params), job: owner, mine: false, supplied: true, operator: r.operator === true, does: r.does });
}
function tileRecord(earner, saved, inner, name = earner.routine) {
  const decl = earner.routines?.find((r) => r.name === name);
  const params = decl?.params ?? earner.params;
  const { program, mine } = inForce(earner, saved);
  const routines = programRoutines(earner, program);
  // The other routines of the tile's program are callable inside it (and only there), before the tiles
  // its job offers, as they are when the program is judged in its own job.
  const helpers = (earner.routines || []).filter((r) => r.name !== name && Array.isArray(routines[r.name]));
  let world = null;
  const within = !helpers.length ? inner : () => {
    if (world) return world;
    world = { ...inner() };
    for (const h of helpers) {
      world[h.name] = signed({
        name: h.name, params: h.params, returns: h.returns ?? numOuts(h.params), sheet: routines[h.name], program: routines,
        job: earner, mine, supplied: false, operator: false, does: null, inner: within,
      });
    }
    return world;
  };
  return signed({
    name, params, returns: decl?.returns ?? numOuts(params),
    sheet: routines[name], program: routines,
    job: earner, mine, supplied: false, operator: false, does: earner.does, inner: within,
  });
}

/**
 * The programs a job may call, in the record shape of §8: each offered tile as the player's accepted
 * program (saved[jobId].accepted, a sheet or a map of routines) else the supplied reference, then the
 * job's own supplied programs (natives). record.inner() gives, lazily and memoised, what is callable
 * inside that tile: what the tile's own job offers, resolved the same way. operators: the job's supplied
 * programs marked operator: true (the executor takes such a call from here, wherever it is made).
 */
export function tilesFor(job, saved = {}, jobs) {
  const reg = registry(jobs);
  reg.sound(job);
  const memo = new Map();
  const resolve = (j) => {
    if (memo.has(j)) return memo.get(j);
    const out = {};
    memo.set(j, out);
    for (const [name, earner] of offerMap(reg, j)) out[name] = tileRecord(earner, saved, () => resolve(earner), name);
    // the job's own supplied programs last: one named like an offered tile shadows it here (registry);
    // a hidden matrix's apply is not among them (sealedOf)
    for (const [name, r] of Object.entries(j.natives || {})) if (!(name === 'apply' && sealedOf(j))) out[name] = nativeRecord(name, r, j);
    return out;
  };
  // The order is today's: offered tiles in the order first met (a later earner replaces an earlier one
  // in place), then supplied programs.
  const routines = resolve(job);
  const operators = {};
  for (const [name, r] of Object.entries(routines)) if (r.supplied && r.operator) operators[name] = r;
  const hid = sealedOf(job);
  if (hid && job.natives?.apply) operators.apply = { ...nativeRecord('apply', job.natives.apply, job), operator: true, sealed: hid };
  return { routines, operators };
}

/**
 * TEMPORARY (until every chapter file calls in the short form): the calls in jobs' references and
 * solutions that list a routine's working arrays too (the old full list), which the executor still
 * accepts by lending the caller's arrays. [{ id, count }] for the jobs that have any, in list order.
 * A call is looked up as the executor does: the job's own routines, then what tilesFor offers it.
 */
export function lentCalls(jobs) {
  const reg = registry(jobs), out = [];
  for (const job of jobs) {
    if (reg.problemOf(job)) continue;
    let offered = null, count = 0;
    const recOf = (fn) => {
      const own = job.routines?.find((r) => r.name === fn);
      if (own) return { name: fn, params: own.params, returns: own.returns };
      offered ??= tilesFor(job, {}, jobs).routines;
      return Object.hasOwn(offered, fn) ? offered[fn] : null;
    };
    const programs = [job.reference, ...Object.values(job.solutions || {}).map((s) => s && s.sheet)];
    for (const program of programs) {
      for (const { text } of stepsOf(programRoutines(job, program))) {
        const p = parse(text);
        if (p.node) walk(p.node, (n) => {
          if (n.k !== 'call' || isFunc(n.fn)) return;
          const rec = recOf(n.fn);
          if (!rec || !rec.params) return;
          const sig = signatureOf(rec, n.fn), k = (n.args || []).length;
          if (sig.scratch.length && k !== sig.ins.length && k === sig.all.length) count++;
        });
      }
    }
    if (count) out.push({ id: job.id, count });
  }
  return out;
}

// ---------- the dependency graph ----------
/** The tiles a job's program calls: [{ name, job: earner id }]. */
function edgesOf(reg, job, saved, program) {
  const routines = programRoutines(job, program ?? inForce(job, saved).program);
  const offered = offerMap(reg, job);
  const out = [];
  for (const name of callsIn(routines)) {
    if (name in routines || (job.natives && name in job.natives) || !offered.has(name)) continue;
    out.push({ name, job: offered.get(name).id });
  }
  return out;
}
function graphOf(reg, saved) {
  const g = {};
  for (const j of reg.jobs) g[j.id] = { tile: j.routine ?? null, calls: edgesOf(reg, j, saved) };
  return g;
}
/** A closed path of job ids [a, b, …, a], or null. */
function findCycle(g, starts = Object.keys(g)) {
  const state = new Map(), stack = [];
  const dfs = (id) => {
    state.set(id, 1); stack.push(id);
    for (const c of g[id]?.calls || []) {
      if (state.get(c.job) === 1) return [...stack.slice(stack.indexOf(c.job)), c.job];
      if (!state.has(c.job)) { const found = dfs(c.job); if (found) return found; }
    }
    state.set(id, 2); stack.pop();
    return null;
  };
  for (const id of starts) if (!state.has(id)) { const found = dfs(id); if (found) return found; }
  return null;
}
function cycleWords(g, cycle) {
  const names = cycle.map((id) => g[id]?.tile ?? id);
  const jobsNote = names.slice(0, -1).some((n, i) => n !== cycle[i]) ? ` (jobs ${cycle.slice(0, -1).join(', ')})` : '';
  return `tiles call each other in a circle: ${names.join(' → ')}${jobsNote}. A tile may not call itself, directly or through other tiles.`;
}

/**
 * The dependency graph: for each job, the tile it earns and the tiles its program in force (the player's
 * accepted program, else the reference) calls among those it is offered. Being offered a tile is not a
 * dependency; only calls count.
 */
export function graph(jobs, saved = {}) {
  return graphOf(registry(jobs), saved);
}

/**
 * The tiles a job depends on, dependencies first: [{ name, job: earner id }]. program: the job's own
 * program (default: its accepted program, else its reference). Throws when the programs in force call
 * each other in a circle.
 */
export function order(job, jobs, saved = {}, program = null) {
  const reg = registry(jobs);
  reg.sound(job);
  const g = { [job.id]: { tile: job.routine ?? null, calls: edgesOf(reg, job, saved, program) } };
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const pending = [...g[job.id].calls.map((c) => c.job)];
  while (pending.length) {
    const id = pending.pop();
    if (g[id]) continue;
    g[id] = { tile: byId.get(id).routine, calls: edgesOf(reg, byId.get(id), saved) };
    pending.push(...g[id].calls.map((c) => c.job));
  }
  const cycle = findCycle(g, [job.id]);
  if (cycle) throw new Error(`${job.id}: ${cycleWords(g, cycle)}`);
  const out = [], done = new Set();
  const visit = (id) => {
    for (const c of g[id].calls) {
      if (done.has(c.job)) continue;
      done.add(c.job);
      visit(c.job);
      out.push({ name: c.name, job: c.job });
    }
  };
  visit(job.id);
  return out;
}

// ---------- the palette ----------
/** The loops a job offers over its arrays: [{ of, how }]. Columns of the same length are cut together, so one stands for all. */
function loopOptions(job, loops) {
  const out = [], seen = new Set();
  for (const p of (job.params || []).filter((q) => q.kind !== 'num')) {
    if (p.kind === 'mat') {
      for (const how of ['diag', 'rows', 'cols']) if (loops.includes(how)) out.push({ of: p.name, how });
      const d = dimsOf(p);
      if (loops.includes('pairs') && d[0] === d[1]) out.push({ of: p.name, how: 'pairs' });
    }
    else if (loops.includes('entries')) { const d = String((p.dims || ['n'])[0]); if (!seen.has(d)) { seen.add(d); out.push({ of: p.name, how: 'rows' }); } }
  }
  return out;
}

/**
 * The job's palette, one definition for the screen and the executor:
 *   signs: the extra signs met so far (this job's and every earlier job's), without 'stop if';
 *   funcs: the functions met so far, plus 'stop if' when the job offers repeat or the sign stop if;
 *   parts: the joined parts on the palette; loops: { over: [{ of, how }], kinds, ranges, nesting };
 *     kinds may hold 'pairs' (a loop over pairs of rows) and 'until' (a repeat without a count); nesting:
 *     a loop or repeat may hold one loop or repeat (job.nesting; job.disabled may hold 'nesting', 'pairs', 'until');
 *   products: the matrix products allowed (null: all); tiles: the names it may call; disabled.
 * The signs every job has (=, +, −, ×, /, brackets, ', and the comparisons with stop if) are not listed.
 * Anything in job.disabled is left out of signs, funcs and tiles.
 */
export function offeredOf(job, jobs) {
  const at = jobs.findIndex((j) => j.id === job.id);
  const upto = at < 0 ? [...jobs, job] : jobs.slice(0, at + 1);
  const signs = new Set(), funcs = new Set();
  for (const j of upto) { (j.signs || []).forEach((s) => signs.add(s)); (j.funcs || []).forEach((f) => funcs.add(f)); }
  const disabled = [...(job.disabled || [])];
  const off = (x) => !disabled.includes(x);
  const loops = (job.loops ?? DEFAULT_LOOPS).filter((x) => !['pairs', 'until'].includes(x) || off(x));
  if (loops.includes('repeat') || loops.includes('until') || signs.has('stop if')) funcs.add('stop if');
  signs.delete('stop if');
  return {
    signs: [...signs].filter(off), funcs: [...funcs].filter(off), parts: [...(job.parts || [])],
    loops: { over: loopOptions(job, loops), kinds: [...loops], ranges: !!job.ranges, ...(job.nesting && off('nesting') ? { nesting: true } : {}) }, // nesting only when offered
    products: job.products ? [...job.products] : null,
    tiles: Object.keys(tilesFor(job, {}, jobs).routines).filter(off),
    disabled,
  };
}

// ---------- checking a program against the palette ----------
const PRODUCT = { 'row col': 'num', 'col row': 'blk', 'blk col': 'col', 'row blk': 'row', 'blk blk': 'blk' };
/** The shape of a part as a loop cuts it ('num' | 'row' | 'col' | 'blk'), or null when it is not a part there. */
const SHAPE_PART = (arr, mode, part) => { try { return mode ? partShape(arr, mode, part) ?? null : null; } catch { return null; } };
const baseDim = (d) => String(d).replace(/[+-]\d+$/, '');
const dimsOf = (p) => (p.dims || (p.kind === 'vec' ? ['n'] : ['n', 'n'])).map(baseDim);
/** How a loop cuts each array: { name: mode | null } (lang.js cutBy, the one copy of the rule, as in loopInfo). */
function modesOf(blk, arrays) {
  const A = arrays[blk.of];
  if (!A) return {};
  const how = A.kind === 'vec' ? 'rows' : blk.how;
  const dA = dimsOf(A);
  const set = new Set(how === 'diag' || how === 'pairs' ? dA : how === 'rows' ? [dA[0]] : [dA[1]]);
  const modes = {};
  for (const a of Object.values(arrays)) { const d = dimsOf(a); modes[a.name] = cutBy(how, set, a.kind, d[0], a.kind === 'mat' ? d[1] : null, a === A, A.kind === 'mat' && dA[0] === dA[1]); }
  return modes;
}
/** The modes inside a block inside a loop: each array as the inner loop cuts it, else as the outer one does;
 * cut by both (rows by one, columns by the other) it is cut both ways (lang.js cutOf). */
function nestedModes(outer, inner) {
  const out = { ...outer };
  for (const [name, m] of Object.entries(inner)) {
    const u = outer[name] ?? null;
    out[name] = !m ? u : !u ? m : (m === 'rows' && u === 'cols') || (m === 'cols' && u === 'rows') ? 'both' : null;
  }
  return out;
}
const LOOP_WORDS = { diag: 'along the diagonal of', rows: 'over the rows of', cols: 'over the columns of', entries: 'over the entries of', pairs: 'over the pairs of rows of' };
function blockWords(blk, arrays) {
  if (blk.kind === 'loop') {
    const how = arrays[blk.of]?.kind === 'vec' ? 'entries' : blk.how;
    return `the loop ${LOOP_WORDS[how] || 'over'} ${blk.of}`;
  }
  if (blk.kind === 'repeat') return 'the repeat';
  if (blk.kind === 'once') return 'the steps outside a loop';
  return `the ${blk.kind} block`;
}
/** A block in the present form (the v0.2 form with sweep is a loop along the diagonal of the first matrix). */
function present(blk, params) {
  if (blk.kind) return blk;
  if (blk.sweep) {
    const of = params.find((p) => p.kind === 'mat') || params[0];
    return { kind: 'loop', of: of?.name, how: 'diag', dir: blk.sweep === 'up' ? 'back' : 'fwd', range: 'all', orders: blk.orders };
  }
  return { kind: 'once', orders: blk.orders };
}

/**
 * The uses in a program that the job does not offer, without running anything:
 * [{ routine, block, step, what, kind, message }]. block and step count from 0 (step is null for a block
 * as a whole); kind is 'sign' | 'function' | 'part' | 'loop' | 'product' | 'tile' | 'disabled' | 'notation'.
 * Products are checked where the shapes are known before running (parts of the job's arrays, numbers,
 * names set earlier in the program).
 */
export function checkOffered(job, program, jobs) {
  const off = offeredOf(job, jobs);
  const routines = programRoutines(job, program);
  const many = Object.keys(routines).length > 1;
  const signs = new Set(off.signs), funcs = new Set(off.funcs), tiles = new Set(off.tiles), disabled = new Set(off.disabled);
  const joinedOffered = new Set(off.parts.map((r) => r.split('.')[1]).filter(Boolean));
  const out = [];
  for (const [routine, sheet0] of Object.entries(routines)) {
    const params = paramsOf(job, routine);
    const arrays = Object.fromEntries(params.filter((p) => p.kind !== 'num').map((p) => [p.name, p]));
    const sheet = (sheet0 || []).map((blk) => present(blk, params));
    const words = sheet.map((blk) => blockWords(blk, arrays));
    const shapes = new Map(params.filter((p) => p.kind === 'num').map((p) => [p.name, 'num']));
    // i is the step of a block inside a block (null at the top): its steps read "Step p of <inner>, inside <outer>"
    const placeOf = (b, o, i = null) => {
      const blk = words.filter((w) => w === words[b]).length > 1 ? `block ${b + 1} (${words[b]})` : words[b];
      const where = o === null ? `Block ${b + 1}` : i === null ? `Step ${o + 1} of ${blk}`
        : `Step ${i + 1} of ${blockWords(sheet[b].orders[o], arrays)}, inside ${blk}`;
      return many ? `In ${routine}, ${where[0].toLowerCase()}${where.slice(1)}` : where;
    };
    const add = (b, o, what, kind, tail, i = null) => {
      if (out.some((p) => p.routine === routine && p.block === b && p.step === o && (p.inner ?? null) === i && p.what === what && p.kind === kind)) return;
      out.push({ routine, block: b, step: o, ...(i === null ? {} : { inner: i }), what, kind, message: `${placeOf(b, o, i)} ${tail}` });
    };
    // a loop feature the job may switch off (nesting, pairs, until) is named so when it does
    const refuse = (b, o, what, key, thing) => add(b, o, what, disabled.has(key) ? 'disabled' : 'loop',
      `is ${thing}, which ${disabled.has(key) ? 'is switched off in this job' : 'this job does not offer'}.`);
    // a block's own kind (top level: at = (b, null); inside a block: at = (b, o), the step it stands in)
    const blockOffered = (blk, b, o) => {
      if (blk.kind === 'loop') {
        const arr = arrays[blk.of];
        const how = arr?.kind === 'vec' && blk.how !== 'pairs' ? 'entries' : blk.how;
        const ok = arr ? off.loops.kinds.includes(how) : off.loops.kinds.includes(how) || (how === 'rows' && off.loops.kinds.includes('entries'));
        if (!ok) refuse(b, o, `${how} ${blk.of}`, how, `a loop ${LOOP_WORDS[how] || 'over'} ${blk.of}`);
        if (blk.range && blk.range !== 'all' && !off.loops.ranges) add(b, o, blk.range, 'loop', `skips its ${blk.range === 'butFirst' ? 'first' : 'last'} position, which this job does not offer.`);
      } else if (blk.kind === 'repeat' && (blk.times === null || blk.times === undefined)) {
        if (!off.loops.kinds.includes('until')) refuse(b, o, 'until', 'until', 'a repeat until');
      } else if (!off.loops.kinds.includes(blk.kind)) {
        add(b, o, blk.kind, 'loop', `is ${blk.kind === 'once' ? 'steps outside a loop' : `a ${blk.kind} block`}, which this job does not offer.`);
      }
    };
    sheet.forEach((blk, b) => {
      blockOffered(blk, b, null);
      const modes = blk.kind === 'loop' ? modesOf(blk, arrays) : {};
      (blk.orders || []).forEach((order, o) => {
        if (!isBlock(order)) { stepOffered(order, b, o, null, modes); return; }
        // a block inside a block: offered only with nesting; its steps see both loops' cuts
        if (!off.loops.nesting) refuse(b, o, 'nesting', 'nesting', 'a block inside a block');
        blockOffered(order, b, o);
        const inner = order.kind === 'loop' ? nestedModes(modes, modesOf(order, arrays)) : modes;
        (order.orders || []).forEach((step, i) => { if (!isBlock(step)) stepOffered(step, b, o, i, inner); });
      });
    });
    function stepOffered(order, b, o, i, modes) {
      {
        const p = parse(textOf(order));
        if (p.error) { add(b, o, textOf(order), 'notation', `cannot be read: ${p.error.message}.`, i); return; }
        const use = (what, kind, thing = what) => {
          if (disabled.has(what)) add(b, o, what, 'disabled', `uses ${thing}, which is switched off in this job.`, i);
          else add(b, o, what, kind, `uses ${thing}, which this job does not offer.`, i);
        };
        // a switched-off sign is named in words, as the fault does ("uses division")
        const sign = (op) => { if (disabled.has(op)) use(op, 'disabled', OP_WORD[op] || op); };
        const ref = (n) => {
          if (n.first) { if (!funcs.has('first')) use('first', 'function'); }
          if (n.name === 'identity') { if (!funcs.has('identity')) use('identity', 'function'); return 'ident'; }
          if (n.name === 'here' || n.name === 'there' || n.name === 'next') return 'mark';
          if (n.part && JOINED.has(n.part) && !joinedOffered.has(n.part)) use(`${n.name}.${n.part}`, 'part', `the joined part ${n.name}.${n.part}`);
          if (n.first) return 'num';
          const arr = arrays[n.name];
          if (arr) return n.part ? SHAPE_PART(arr, modes[n.name], n.part) : arr.kind === 'vec' ? 'col' : 'blk';
          return n.part ? null : shapes.get(n.name) ?? null;
        };
        const ev = (n) => {
          if (!n) return null;
          switch (n.k) {
            case 'num': return 'num';
            case 'ref': return ref(n);
            case 'paren': return ev(n.a);
            case 'neg': sign('-'); return ev(n.a);
            case 'tr': { sign("'"); const s = ev(n.a); return s === 'col' ? 'row' : s === 'row' ? 'col' : s; }
            case 'bin': {
              sign(n.op);
              const a = ev(n.a), b2 = ev(n.b);
              if (n.op === '/') return a;
              if (n.op !== '*') return a ?? b2;
              if (a === 'num') return b2;
              if (b2 === 'num') return a;
              if (!a || !b2) return null;
              const pair = `${a} ${b2}`;
              if (PRODUCT[pair] && off.products && !off.products.includes(pair)) {
                add(b, o, pair, 'product', `uses a ${SHAPE_WORD[a]} × a ${SHAPE_WORD[b2]}, which this job does not offer.`, i);
              }
              return PRODUCT[pair] ?? null;
            }
            case 'call': {
              const fl = String(n.fn).toLowerCase();
              const args = n.args.map(ev);
              if (FUNCS.includes(fl)) {
                if (!funcs.has(fl)) use(fl, 'function');
                return ['abs', 'sign', 'sqrt', 'wide'].includes(fl) ? args[0] ?? null : fl === 'max' ? 'num' : fl === 'argmax' ? 'mark' : null;
              }
              if (!(n.fn in routines)) {
                if (disabled.has(n.fn)) use(n.fn, 'disabled', `the tile ${n.fn}`);
                else if (!tiles.has(n.fn)) use(n.fn, 'tile', `the tile ${n.fn}`);
              }
              return 'num';
            }
            case 'do': ev(n.call); return null;
            case 'stop': if (!funcs.has('stop if')) use('stop if', 'function'); ev(n.a); ev(n.b); return null;
            case 'set': {
              if (n.op !== '=') {
                if (disabled.has(n.op[0])) sign(n.op[0]);
                else if (!signs.has(n.op)) use(n.op, 'sign');
              }
              n.targets.forEach(ref);
              const s = ev(n.expr);
              if (n.targets.length > 1) n.targets.forEach((t) => { if (!arrays[t.name]) shapes.set(t.name, 'num'); });
              else if (n.op === '=' && !n.target.part && !n.target.first && !arrays[n.target.name]) shapes.set(n.target.name, s);
              return null;
            }
            default: { // a kind of step added later: look only for calls and parts
              walk(n, (x) => { if (x !== n && (x.k === 'call' || x.k === 'ref')) ev(x); });
              return null;
            }
          }
        };
        ev(p.node);
      }
    }
  }
  return out;
}
