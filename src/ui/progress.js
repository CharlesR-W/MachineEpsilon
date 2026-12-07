// progress.js — the campaign: ordering, tracks, library resolution, staleness, moving on.
import * as store from './store.js';
import { jobExports, jobReference } from '../engine/index.js';
import { prefixes as migrationPrefixes, removed as migrationRemoved } from '../jobs/save-migration-info.js';

export const campaign = { chapters: [], jobs: [], order: [], byId: new Map(), exporter: new Map(), fixture: false };

export function initCampaign(chapters, jobs, fixture = false) {
  campaign.fixture = fixture;
  campaign.chapters = [...chapters].sort((a, b) => a.number - b.number);
  campaign.jobs = [...jobs].sort((a, b) => (a.chapter - b.chapter) || ((a.order ?? 0) - (b.order ?? 0)));
  campaign.order = campaign.jobs.map((j) => j.id);
  campaign.byId = new Map(campaign.jobs.map((j) => [j.id, j]));
  campaign.exporter = new Map();
  for (const j of campaign.jobs) for (const name of exportsOf(j)) if (!campaign.exporter.has(name)) campaign.exporter.set(name, j);
}

/**
 * What the version-3 migration needs (INTERFACES §5): { prefixes, removed }, the fixed table in
 * src/jobs/save-migration-info.js. The test jobs and the demonstration tracks keep saves of their own,
 * whose ids the table does not name.
 */
export function saveInfo() {
  return {
    prefixes: migrationPrefixes, removed: migrationRemoved,
    starter: (id, name) => campaign.byId.get(id)?.routines.find(r => r.name === name)?.starter,
  };
}

export const exportsOf = (job) => jobExports(job);
export const chapterOf = (job) => campaign.chapters.find((c) => c.number === job.chapter);

// ------------------------------------------------------------ core and tracks (INTERFACES §9)
export const CORE = 'core';
/** A chapter with `track` is a track; one without is part of the core. */
export const isTrack = (ch) => !!(ch && typeof ch.track === 'string' && ch.track && ch.track !== CORE);
/** The navigation scope of a job: 'core', or its chapter's track. */
export const scopeOf = (job) => { const ch = chapterOf(job); return isTrack(ch) ? ch.track : CORE; };
/** Scopes in the order they are tried after the active one: core, then tracks by chapter number. */
export const scopes = () => [CORE, ...new Set(campaign.chapters.filter(isTrack).map((c) => c.track))];
export const scopeJobs = (scope) => campaign.jobs.filter((j) => scopeOf(j) === scope);
const nums = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]).filter((n) => Number.isInteger(n));
/** The core chapters a chapter (or a job with its chapter) is suggested after, ascending. Empty for the core. */
export function afterOf(x) {
  const ch = x && x.routines ? chapterOf(x) : x;
  if (!isTrack(ch)) return [];
  return [...new Set([...nums(ch.after), ...(x.routines ? nums(x.after) : [])])].sort((a, b) => a - b);
}
/** The chapters a job's own `after` adds to its chapter's. */
export function extraAfter(job) { const base = afterOf(chapterOf(job)); return afterOf(job).filter((n) => !base.includes(n)); }
/** Has the player accepted every required job of these chapters? (False for an empty list.) */
export const chaptersDone = (list) => list.length > 0 && list.every((n) => jobsIn(n).filter((j) => !j.optional).every((j) => isDone(j)));
/** "Chapter 2", "Chapters 4 and 5", "Chapters 4, 5 and 6". */
export function chapterList(list) {
  if (!list.length) return '';
  const head = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : String(list[0]);
  return `Chapter${list.length > 1 ? 's' : ''} ${head}`;
}
/** The active scope: that of the job last opened, else the core. */
export function activeScope() { const j = campaign.byId.get(store.last()); return j ? scopeOf(j) : CORE; }
export const jobsIn = (n) => campaign.jobs.filter((j) => j.chapter === n);
export const jobNo = (job) => `${job.chapter}.${job.order ?? '?'}`;
export const indexOf = (job) => campaign.order.indexOf(job.id);
export const referenceSources = (job) => { const r = jobReference(job); return r && Object.keys(r).length ? r : null; };

/** Is the job finished? Accepted only: a job skipped in an older save is a job still to do. */
export const isDone = (job) => store.jobRec(job.id).solved;

// ------------------------------------------------------------------ library
// Pins are replaced as a unit. Cache their source hash for repeated stale checks on the board.
const pinHashes = new WeakMap();
function pinHash(sources) {
  if (!pinHashes.has(sources)) pinHashes.set(sources, store.hashSources(sources));
  return pinHashes.get(sources);
}

/** Are the compiled pins still current? Old saves carry only the version number. */
export function versionsCurrent({ libVersions, libHashes }) {
  for (const [id, version] of Object.entries(libVersions || {})) {
    const pin = store.libEntry(id);
    if ((pin?.version ?? 0) !== version) return false;
    if (pin && libHashes?.[id] && libHashes[id] !== pinHash(pin.sources)) return false;
  }
  return true;
}

/** The accepted result no longer stands: a library routine it used changed, or the job's decks did. */
export function isStale(job) {
  const acc = store.jobRec(job.id).accepted;
  if (!acc) return false;
  return !!acc.stale || acc.oldCode === true || !versionsCurrent(acc);
}

/**
 * The routine behind a job in the library: the player's pinned version, or, while the player has
 * not solved that job, the Bureau's sealed reference routine (version 0; `from: 'bureau'`).
 */
export function libraryEntry(owner) {
  const e = store.libEntry(owner.id);
  if (e) return e;
  const ref = referenceSources(owner);
  return ref ? { sources: ref, slot: null, from: 'bureau', version: 0, figures: null } : null;
}

/**
 * The engine's library map for a job, plus a description for the card.
 * Includes every routine the job may call, transitively through library jobs.
 */
export function libraryFor(job) {
  const map = {};
  const info = [];
  const seen = new Set();
  const queue = [...(job.library || [])];
  const direct = new Set(job.library || []);
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const owner = campaign.exporter.get(name);
    const entry = owner ? libraryEntry(owner) : null;
    const source = entry && entry.sources ? entry.sources[name] : undefined;
    if (owner && typeof source === 'string') {
      const pin = { job: owner, version: entry.version, from: entry.from, hash: pinHash(entry.sources) };
      map[name] = { ...pin, source };
      for (const r of owner.routines) {
        if (!map[r.name] && typeof entry.sources[r.name] === 'string') map[r.name] = { ...pin, source: entry.sources[r.name] };
      }
      for (const n of owner.library || []) queue.push(n);
    }
    if (direct.has(name)) info.push({ name, owner, from: entry ? entry.from : null, slot: entry ? entry.slot : null, available: typeof source === 'string', version: entry ? entry.version : null });
  }
  const unavailable = {};
  for (const name of seen) if (!map[name]) {
    const owner = campaign.exporter.get(name);
    unavailable[name] = owner ? `solve ${jobNo(owner)} ${owner.title} first` : 'no job supplies it';
  }
  return { map, info, unavailable };
}

/** Versions of the pins that supplied the compiled sources, including transitive calls. */
export function compiledPins(session) {
  const libVersions = {}, libHashes = {};
  for (const name of session.libraryUsed) {
    const entry = session.library[name];
    libVersions[entry.job.id] = entry.version;
    libHashes[entry.job.id] = entry.hash; // two tabs can independently pin different sources with the same version
  }
  return { libVersions, libHashes };
}

/** Jobs whose accepted result depends on this job's library entry. */
export function dependents(jobId) {
  return campaign.jobs.filter((j) => {
    const acc = store.jobRec(j.id).accepted;
    return acc && acc.libVersions && jobId in acc.libVersions;
  });
}

/** Library use between jobs: [fromJob, toJob, routineName]. */
export function edges() {
  const out = [];
  for (const j of campaign.jobs) for (const name of j.library || []) {
    const owner = campaign.exporter.get(name);
    if (owner && owner !== j) out.push([owner, j, name]);
  }
  return out;
}

// ------------------------------------------------------------- moving on (INTERFACES §9.3)
/**
 * The job after this one, inside its scope (the core, or its track): the next required job still
 * to solve, else the next unsolved, else the next. Null at the scope's last job.
 */
export function nextJob(job) {
  const own = scopeJobs(scopeOf(job));
  const later = own.slice(own.indexOf(job) + 1);
  return later.find((j) => !isDone(j) && !j.optional) || later.find((j) => !isDone(j)) || later[0] || null;
}
/** Jobs of a job's scope that are still unsolved, the job itself left out: [required, optional]. */
export function scopeOpen(job) {
  const rest = scopeJobs(scopeOf(job)).filter((j) => j !== job && !isDone(j));
  return [rest.filter((j) => !j.optional).length, rest.filter((j) => j.optional).length];
}

/**
 * The recommended job: the first required unsolved job of the active scope, then of the core, then
 * of each track in order; when no required job is left anywhere, the same for optional jobs.
 */
export function currentJob() {
  const order = [...new Set([activeScope(), ...scopes()])].map(scopeJobs);
  for (const want of [(j) => !j.optional, () => true]) {
    for (const list of order) { const j = list.find((x) => !isDone(x) && want(x)); if (j) return j; }
  }
  return null;
}

/** Continue: the job last opened if it is still unsolved, else the recommended job (null: all solved). */
export function continueTarget() {
  const j = campaign.byId.get(store.last());
  return j && !isDone(j) ? j : currentJob();
}

/** Record a full check of the current slot; returns what changed. */
export function recordCheck(job, slot, session, result) {
  const rec = store.jobRec(job.id);
  const sources = session.sources, pins = compiledPins(session);
  const r = {
    passed: result.passed, time: result.time, size: result.size, error: result.error, complete: result.complete !== false,
    hash: store.hashSources(sources), ...pins, at: Date.now(),
  };
  store.setSlotResult(job.id, slot, r);
  const out = { firstSolve: false, pinned: false, canPin: false };
  if (!result.passed) return out;
  out.firstSolve = !rec.solved;
  rec.accepted = { slot, time: r.time, size: r.size, error: r.error, ...pins, at: r.at };
  if (!rec.solved) store.markSolved(job.id);
  const entry = store.libEntry(job.id);
  const same = entry && entry.from === 'player' && store.hashSources(entry.sources) === r.hash;
  // the first acceptance pins; a player's routine always replaces a Bureau routine
  if (!entry || entry.from === 'bureau') {
    pinSlot(job, slot, sources, r);
    out.pinned = true;
  } else if (!same) out.canPin = true;
  else if (!entry.figures) entry.figures = { time: r.time, size: r.size, error: r.error };     // figures lost in a migration
  store.persist();
  return out;
}

export function pinSlot(job, slot, sources, figures) {
  store.pin(job.id, { sources: { ...sources }, slot, from: 'player', figures: figures ? { time: figures.time, size: figures.size, error: figures.error } : null });
}
