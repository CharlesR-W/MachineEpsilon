// progress.js — the campaign: ordering, which jobs are open, which controls are unlocked,
// library resolution, staleness.
import * as store from './store.js';
import { jobExports, jobReference } from '../engine/index.js';
import { UNLOCK_BY_ID, uiVisible, unlocksThrough, unlocksForTrigger } from './unlocks.js';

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

/** What save-format.js needs to migrate an old save: job order and each job's syntax item ids. */
export function saveInfo() {
  return {
    order: campaign.order,
    syntax: Object.fromEntries(campaign.jobs.map((j) => [j.id, ((j.notes && j.notes.syntax) || []).map((s) => s.id)])),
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

// Every job of every chapter is open from the start (owner's decision, December 2026). These two
// remain so callers and checks can ask; they no longer depend on progress.
export const chapterOpen = () => true;
export const jobOpen = () => true;

// ------------------------------------------------------------ unlocked controls
/** Is the control with this data-ui id shown (ONBOARDING §2)? */
export const visible = (id) => uiVisible(id, store.ui(), store.settings());

/** Unlock ids whose note has not been shown yet (none while every control is shown anyway). */
function pendingNotes() {
  const u = store.ui();
  const ids = u.unlocked.filter((id) => !u.introduced.includes(id) && UNLOCK_BY_ID[id]);
  if (store.settings().showAllControls) { store.introduce(ids); return []; }
  return ids;
}

/**
 * The player opens a job: it becomes the furthest reached, and every control scheduled at or
 * before it unlocks. Returns the unlock ids to introduce on this visit (note and coach mark).
 */
export function visit(job) {
  const ids = scheduledFor(job);
  if (job.natives && Object.keys(job.natives).length) ids.push(...unlocksForTrigger('natives-job'));
  if (Array.isArray(job.views) && job.views.length) ids.push(...unlocksForTrigger('views-job'));
  if (job.store) ids.push(...unlocksForTrigger('store-job'));
  store.unlock(ids);
  store.setReached(indexOf(job));
  return pendingNotes();
}

const decls = (job) => job.memory || job.routines.flatMap((r) => r.params || []);
const TRACK_ALWAYS = ['decks', 'hints', 'jobs', 'manual', 'skip', 'step', 'tape', 'deck-load', 'drift', 'error'];
/** Controls a job needs whatever the schedule says, from its definition (INTERFACES §9.3). */
export function neededBy(job) {
  const ids = [...TRACK_ALWAYS], lim = job.limits || {}, mem = decls(job);
  // a per-deck cap or allowance is stated on the card as its Limit line (INTERFACES §8.21)
  const caps = typeof job.allowance === 'function' || lim.stepsStated || lim.calls || !!(job.brief && job.brief.budget);
  if (lim.cycles != null || lim.size != null || caps || job.store) ids.push('cycles', 'figures');
  if ((job.library || []).length) ids.push('library', 'callable', 'call-line');
  if (job.routines.length > 1) ids.push('tabs');
  if (mem.some((d) => d.kind !== 'scalar' && (d.type === 'int' || d.mode === 'scratch'))) ids.push('int-arrays');
  if (mem.some((d) => d.mask)) ids.push('mask');
  if (mem.some((d) => d.display && d.display.field)) ids.push('fields');
  return ids;
}
/** The last core job a track job stands after in the unlock schedule, or null (no core chapter loaded). */
export function horizonOf(job) {
  const after = afterOf(job), upTo = after.length ? Math.max(...after) : 0;
  const core = campaign.jobs.filter((j) => scopeOf(j) === CORE && j.chapter <= upTo);
  return core.at(-1) || null;
}
/** Scheduled unlocks earned by opening a job: the index rule for the core, the track rule for a track. */
export function scheduledFor(job) {
  if (scopeOf(job) === CORE) return unlocksThrough(job.id, campaign.order);
  const hz = horizonOf(job);
  return [...new Set([...(hz ? unlocksThrough(hz.id, campaign.order) : []), ...neededBy(job)])].filter((id) => UNLOCK_BY_ID[id] && !UNLOCK_BY_ID[id].reserved);
}
/**
 * The jobs whose syntax notes count as "earlier" for a job: for the core, every job before it in
 * the core; for a track, the core up to its horizon and the track's own earlier jobs.
 */
export function earlierJobs(job) {
  const scope = scopeOf(job);
  if (scope === CORE) return campaign.jobs.slice(0, Math.max(0, indexOf(job))).filter((j) => scopeOf(j) === CORE);
  const hz = horizonOf(job), upTo = hz ? indexOf(hz) : -1;
  const own = scopeJobs(scope);
  return [...campaign.jobs.filter((j, i) => i <= upTo && scopeOf(j) === CORE), ...own.slice(0, own.indexOf(job))];
}

/** An event-driven unlock happened (UNLOCK_TRIGGERS). Returns the ids to introduce now. */
export function trigger(name) {
  const fresh = store.unlock(unlocksForTrigger(name));
  return fresh.length ? pendingNotes().filter((id) => fresh.includes(id)) : [];
}

// ------------------------------------------------------------------ library
/** Were these library versions ({jobId: version}) the current pins? */
export function versionsCurrent(lv) {
  // version 0 is the Bureau's routine standing in for a job with nothing pinned
  for (const [jid, ver] of Object.entries(lv || {})) { const e = store.libEntry(jid); if ((e ? e.version : 0) !== ver) return false; }
  return true;
}

/** The accepted result no longer stands: a library routine it used changed, or the job's decks did. */
export function isStale(job) {
  const acc = store.jobRec(job.id).accepted;
  if (!acc) return false;
  return !!acc.stale || !versionsCurrent(acc.libVersions);
}

/** The accepted figures were measured on the old order code. Acceptance still counts. */
export const isOldCode = (job) => store.jobRec(job.id).accepted?.oldCode === true;

/** 'open' | 'solved' */
export const jobState = (job) => (store.jobRec(job.id).solved ? 'solved' : 'open');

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
      map[name] = { source, job: owner };
      for (const r of owner.routines) if (r.name !== name && entry.sources[r.name] !== undefined && !map[r.name]) map[r.name] = { source: entry.sources[r.name], job: owner };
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

/** {jobId: version} of the library jobs behind the routine names in `used`. */
export function libVersions(used) {
  const out = {};
  for (const name of used || []) {
    const owner = campaign.exporter.get(name);
    if (!owner) continue;
    const e = libraryEntry(owner);
    if (e) out[owner.id] = e.version;
  }
  return out;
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

/**
 * Skip the introduction (ONBOARDING §4.1): every control shown, steps and tips off.
 * Returns the job to open.
 */
export function skipIntroduction() {
  store.setSetting('showAllControls', true);
  store.setSetting('guidedSteps', false);
  return campaign.byId.get('total') || currentJob() || campaign.jobs[0];
}

/** Record a full check of the current slot; returns what changed. */
export function recordCheck(job, slot, sources, result) {
  const rec = store.jobRec(job.id);
  const lv = libVersions(result.libraryUsed);
  const r = {
    passed: result.passed, time: result.time, size: result.size, error: result.error,
    hash: store.hashSources(sources), libVersions: lv, at: Date.now(),
  };
  store.setSlotResult(job.id, slot, r);
  const out = { firstSolve: false, pinned: false, canPin: false };
  if (!result.passed) return out;
  out.firstSolve = !rec.solved;
  rec.accepted = { slot, time: r.time, size: r.size, error: r.error, libVersions: lv, at: r.at };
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
