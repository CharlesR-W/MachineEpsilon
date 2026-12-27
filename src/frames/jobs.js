// The Frames jobs, in the order they are played, and what runs and judges them. The jobs themselves are
// in chapters/, one file per chapter; their format is described in kit.js.
import * as fp from '../engine/fp.js';
import { runSheet, sheetSize } from './lang.js';
import { jobs as ch00 } from './chapters/ch00.js';
import { jobs as ch01 } from './chapters/ch01.js';
import { jobs as ch02 } from './chapters/ch02.js';
import { jobs as ch03 } from './chapters/ch03.js';
import { jobs as ch04 } from './chapters/ch04.js';
import { jobs as ch05 } from './chapters/ch05.js';
import { jobs as ch06 } from './chapters/ch06.js';
import { jobs as ch07 } from './chapters/ch07.js';
import { jobs as ch08 } from './chapters/ch08.js';
import { jobs as ch10 } from './chapters/ch10.js';
import { jobs as ch12 } from './chapters/ch12.js';

/** The main line, in the order it is played (the game's chapter numbers are out of order here). */
export const MAIN_LINE = [
  'dot', 'times', 'triangle', 'lower', 'eliminate', 'small-pivot', 'refine', 'length', 'square-up', 'mirror', 'mirrors',
];

const ALL = [...ch00, ...ch01, ...ch02, ...ch03, ...ch04, ...ch05, ...ch06, ...ch07, ...ch08, ...ch10, ...ch12];
for (const id of MAIN_LINE) if (!ALL.some((j) => j.id === id)) throw new Error(`MAIN_LINE names ${id}, and no chapter has that job`);
for (const j of ALL) if (ALL.find((k) => k.id === j.id) !== j) throw new Error(`Two jobs have the id ${j.id}`);

/** Every job: the main line, then the other jobs in chapter order. */
export const JOBS = [...MAIN_LINE.map((id) => ALL.find((j) => j.id === id)), ...ALL.filter((j) => !MAIN_LINE.includes(j.id))];

const EQ_WORDS = { off: 'the worst equation is off by', of: 'of the size of its terms' };
JOBS.forEach((j, i) => {
  j.no = String(i + 1); // one running number per job
  j.tol ??= 0.03;
  j.words ??= EQ_WORDS;
  j.accept ??= 'on every test each equation is off by at most 3% of the size of its terms.';
  j.loops ??= ['diag', 'rows', 'cols', 'entries', 'repeat', 'once'];
  j.signs ??= []; j.funcs ??= []; j.parts ??= [];
  j.earns ??= j.routine ? `${j.routine} is now a tile in later jobs.` : '';
});
export const jobById = (id) => JOBS.find((j) => j.id === id);
export const arraysOf = (job) => job.params.filter((p) => p.kind !== 'num');

const deckCache = new Map();
export function decksOf(job) {
  if (!deckCache.has(job.id)) deckCache.set(job.id, job.tests());
  return deckCache.get(job.id);
}

/** Fresh machine state for one test. Arrays without given numbers start at zero. */
export function loadDeck(job, deck) {
  const st = { arrays: {}, scal: {}, marks: {} };
  for (const q of job.params) {
    const given = deck.inputs[q.name];
    if (q.kind === 'num') { if (q.role !== 'out' && given !== undefined) st.scal[q.name] = fp.fromValue(given, job.P); continue; }
    const dims = q.dims || (q.kind === 'vec' ? ['n'] : ['n', 'n']);
    const size = (d) => (typeof d === 'number' ? d : deck.dims[d]);
    const r = size(dims[0]), c = q.kind === 'vec' ? 1 : size(dims[1]);
    const d = Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => fp.fromValue(given ? (q.kind === 'vec' ? given[i] : given[i][j]) : 0, job.P)));
    st.arrays[q.name] = { name: q.name, kind: q.kind, r, c, dims: dims.map(String), mask: q.mask || null, d };
  }
  return st;
}

/**
 * Programs a step may call: the player's accepted program for each earned routine (else the supplied one),
 * and the job's own supplied programs. A job offers the routines of every job before it, or, if it has a
 * tiles list, exactly the routines named there.
 */
export function routinesFor(job, saved = {}) {
  const out = {};
  const at = JOBS.findIndex((j) => j.id === job.id);
  const before = at < 0 ? JOBS : JOBS.slice(0, at); // a job that is not in JOBS comes after them all
  const earners = job.tiles ? job.tiles.map((name) => earnerOf(name, before, job)) : before.filter((j) => j.routine);
  for (const j of earners) {
    const mine = saved[j.id] && saved[j.id].accepted ? saved[j.id].accepted : null;
    out[j.routine] = { params: j.params, sheet: mine || j.reference, mine: !!mine, job: job.tiles || j.tiles ? withOwnTiles(j, saved) : j, does: j.does };
  }
  for (const [name, r] of Object.entries(job.natives || {})) out[name] = { ...r, supplied: true };
  return out;
}
/** The job that earns a routine: the latest one before this job, else one after it. */
function earnerOf(name, before, job) {
  const found = before.findLast((j) => j.routine === name) || JOBS.find((j) => j.routine === name && j.id !== job.id);
  if (!found) throw new Error(`${job.id}: no job earns the tile ${name}`);
  return found;
}
/**
 * With tiles lists, the caller may not offer what a tile itself calls (refine calls solve). The
 * interpreter adds job.natives to what a tile may call, so hand it everything the tile's own job offers.
 */
function withOwnTiles(j, saved) {
  let own;
  return { ...j, get natives() { return (own ??= routinesFor(j, saved)); } };
}
/** Matrix products a job allows (undefined: all). Products earned in earlier jobs stay allowed. */
export const envFor = (job, saved = {}) => ({ P: job.P, routines: routinesFor(job, saved), products: job.products, maxCost: job.maxCost });

export const measure = (job, deck, st) => { try { const e = job.measure(deck, st); return Number.isNaN(e) ? Infinity : e; } catch { return Infinity; } };

/** Run a program on every test. Returns per-test { ok, fault, value, cost } and totals. */
export function judge(job, sheet, saved = {}) {
  const env = envFor(job, saved);
  const decks = decksOf(job).map((deck) => {
    const run = runSheet(sheet, loadDeck(job, deck), env, { trace: false });
    if (run.error) return { name: deck.name, ok: false, fault: run.error, cost: run.cost };
    const value = measure(job, deck, run.state);
    return { name: deck.name, ok: value <= job.tol, value, cost: run.cost };
  });
  return {
    decks, ok: decks.every((d) => d.ok),
    time: decks.reduce((s, d) => s + d.cost, 0), size: sheetSize(sheet),
    error: Math.max(...decks.map((d) => (d.fault ? Infinity : d.value / job.tol))),
  };
}
