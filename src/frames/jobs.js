// The Frames jobs, in the order they are played, and what runs and judges them. The jobs themselves are
// in chapters/, one file per chapter; their format is described in kit.js.
import { makeState } from './lang.js';
import { registry, tilesFor } from './tiles.js';
import { judgeJob, testsOf } from './judge.js';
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
  'dot', 'times', 'triangle', 'lower', 'eliminate', 'small-pivot', 'standing-order', 'residue', 'refine', 'length',
  'square-up', 'mirror', 'mirrors', 'turn', 'staircase', 'dominant', 'rank-one', 'rank-k', 'relax', 'downhill',
  'conjugate', 'span', 'best-in-span', 'one-way-flow',
];

const ALL = [...ch00, ...ch01, ...ch02, ...ch03, ...ch04, ...ch05, ...ch06, ...ch07, ...ch08, ...ch10, ...ch12];
for (const id of MAIN_LINE) if (!ALL.some((j) => j.id === id)) throw new Error(`MAIN_LINE names ${id}, and no chapter has that job`);
for (const j of ALL) if (ALL.find((k) => k.id === j.id) !== j) throw new Error(`Two jobs have the id ${j.id}`);

/** Every job: the main line, then the other jobs in chapter order. */
export const JOBS = [...MAIN_LINE.map((id) => ALL.find((j) => j.id === id)), ...ALL.filter((j) => !MAIN_LINE.includes(j.id))];

const EQ_WORDS = { off: 'the worst equation is off by', of: 'of the sizes of its terms added up' };
JOBS.forEach((j, i) => {
  j.no = String(i + 1); // one running number per job
  j.tol ??= 0.03;
  j.words ??= EQ_WORDS;
  j.accept ??= 'on every test each equation is off by at most 3% of the sizes of its terms added up.';
  j.loops ??= ['diag', 'rows', 'cols', 'entries', 'repeat', 'once'];
  j.signs ??= []; j.funcs ??= []; j.parts ??= [];
  j.earns ??= j.routine ? `${j.routine} is now a tile in later jobs.` : '';
  if (j.version !== undefined && !(Number.isInteger(j.version) && j.version >= 1)) throw new Error(`${j.id}: version must be a whole number from 1 up`);
});
// Chapter 10 is not shown yet: its jobs are judged and checked, and not published as playable.
for (const j of ch10) j.hidden = true;
export const jobById = (id) => JOBS.find((j) => j.id === id);

// ---------- what the screen and the saves read ----------
/** Every job as the game lists it, in JOBS order: main (on the main line) and hidden (not shown yet). */
export const PUBLISHED = Object.freeze(JOBS.map((j) => Object.freeze({
  id: j.id, chapter: j.chapter, title: j.title, main: MAIN_LINE.includes(j.id), hidden: !!j.hidden, frames: true,
})));
/** A job's version (job.version, a whole number; 1 when not given or for an unknown id). A save made under an older version is stale. */
export const versionOf = (id) => jobById(id)?.version ?? 1;
/** The tile a job earns, or null (also for an unknown id). */
export const tileOf = (id) => jobById(id)?.routine ?? null;
/** The job that earns a tile, or null (tile names are unique; a job set aside by the registry earns nothing). */
export const earnerOf = (name) => {
  const j = registry(JOBS).earners[name]?.[0];
  return j && !registry(JOBS).problemOf(j) ? j.id : null;
};
const DEPENDS = new WeakMap(); // registry → Map(job object → ids): no cache is keyed by a job id
/**
 * The ids of the jobs whose tiles this job can call, transitively (offered to it, offered inside those
 * tiles, …), dependencies first, without repeats, never the job itself. Offered, not called: a player's
 * program may call any offered tile, so this lists more than the reference needs. [] for an unknown id.
 */
export function dependsOn(id) {
  const job = jobById(id);
  if (!job) return [];
  const reg = registry(JOBS);
  let known = DEPENDS.get(reg);
  if (!known) DEPENDS.set(reg, (known = new Map()));
  if (known.has(job)) return [...known.get(job)];
  const out = [], seen = new Set([job]);
  const visit = (j) => {
    for (const e of reg.offers(j)) {
      if (seen.has(e)) continue;
      seen.add(e);
      visit(e);
      out.push(e.id);
    }
  };
  visit(job);
  known.set(job, out);
  return [...out];
}
export const arraysOf = (job) => job.params.filter((p) => p.kind !== 'num');

/** The tests of a job, made once (judge.js keeps them). */
export const decksOf = (job) => testsOf(job);

/** Fresh machine state for one test. Arrays without given numbers start at zero. */
export function loadDeck(job, deck) {
  return makeState(job.params, deck, job.P, job.dims);
}

/**
 * Programs a step may call (tiles.js, DESIGN §5): the player's accepted program for each offered tile
 * (else the reference), then the job's own supplied programs. A record's inner() is what the tile's own
 * job offers.
 */
export const routinesFor = (job, saved = {}) => tilesFor(job, saved, JOBS).routines;
/** Matrix products a job allows (undefined: all), what it may call, its operators and cycle limit. */
export const envFor = (job, saved = {}) => {
  const { routines, operators } = tilesFor(job, saved, JOBS);
  return { P: job.P, routines, operators, products: job.products, maxCost: job.maxCost, disabled: job.disabled };
};

export const measure = (job, deck, st) => { try { const e = job.measure(deck, st); return Number.isNaN(e) ? Infinity : e; } catch { return Infinity; } };

/**
 * Run a program on every test (judge.js judgeJob). Returns per-test { name, ok, fault, value, cost } (and
 * the rest of the judge's TestVerdict) and the totals { ok, time, size, error } (and the rest of its
 * JobVerdict). fault is null or an object with message.
 */
export function judge(job, sheet, saved = {}) {
  return judgeJob(job, sheet, { saved, jobs: JOBS });
}
