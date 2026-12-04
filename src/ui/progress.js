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

/** What save-format.js needs to migrate an old save: job order, chapters, and each job's syntax item ids. */
export function saveInfo() {
  return {
    order: campaign.order,
    chapters: Object.fromEntries(campaign.jobs.map((j) => [j.id, j.chapter])),
    optional: campaign.jobs.filter((j) => j.optional).map((j) => j.id),
    syntax: Object.fromEntries(campaign.jobs.map((j) => [j.id, ((j.notes && j.notes.syntax) || []).map((s) => s.id)])),
  };
}

export const exportsOf = (job) => jobExports(job);
export const chapterOf = (job) => campaign.chapters.find((c) => c.number === job.chapter);
export const jobsIn = (n) => campaign.jobs.filter((j) => j.chapter === n);
export const jobNo = (job) => `${job.chapter}.${job.order ?? '?'}`;
export const indexOf = (job) => campaign.order.indexOf(job.id);
export const referenceSources = (job) => { const r = jobReference(job); return r && Object.keys(r).length ? r : null; };

export const isDone = (job) => { const r = store.jobRec(job.id); return r.solved || r.skipped; };

export function chapterOpen(n) {
  const idx = campaign.chapters.findIndex((c) => c.number === n);
  if (idx <= 0 || (store.ui().granted || []).includes(n)) return true;
  const prev = campaign.chapters[idx - 1];
  return chapterOpen(prev.number) && jobsIn(prev.number).filter((j) => !j.optional).every(isDone);
}

export function jobOpen(job) {
  if (campaign.fixture) return true;
  if (!chapterOpen(job.chapter)) return false;
  const list = jobsIn(job.chapter);
  const i = list.indexOf(job);
  for (let k = i - 1; k >= 0; k--) if (!list[k].optional) return isDone(list[k]);
  return true;
}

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
  const ids = unlocksThrough(job.id, campaign.order);
  if (job.natives && Object.keys(job.natives).length) ids.push(...unlocksForTrigger('natives-job'));
  store.unlock(ids);
  store.setReached(indexOf(job));
  return pendingNotes();
}

/** An event-driven unlock happened (UNLOCK_TRIGGERS). Returns the ids to introduce now. */
export function trigger(name) {
  const fresh = store.unlock(unlocksForTrigger(name));
  return fresh.length ? pendingNotes().filter((id) => fresh.includes(id)) : [];
}

// ------------------------------------------------------------------ library
/** Were these library versions ({jobId: version}) the current pins? */
export function versionsCurrent(lv) {
  for (const [jid, ver] of Object.entries(lv || {})) { const e = store.libEntry(jid); if (!e || e.version !== ver) return false; }
  return true;
}

/** The accepted result no longer stands: a library routine it used changed, or the job's decks did. */
export function isStale(job) {
  const acc = store.jobRec(job.id).accepted;
  if (!acc) return false;
  return !!acc.stale || !versionsCurrent(acc.libVersions);
}

/** 'locked' | 'open' | 'solved' | 'skipped' */
export function jobState(job) {
  const rec = store.jobRec(job.id);
  if (rec.solved) return 'solved';
  if (rec.skipped) return 'skipped';
  return jobOpen(job) ? 'open' : 'locked';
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
    const entry = owner ? store.libEntry(owner.id) : null;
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
    unavailable[name] = owner ? `accept or skip ${jobNo(owner)} ${owner.title} first` : 'no job supplies it';
  }
  return { map, info, unavailable };
}

/** {jobId: version} of the library jobs behind the routine names in `used`. */
export function libVersions(used) {
  const out = {};
  for (const name of used || []) {
    const owner = campaign.exporter.get(name);
    if (!owner) continue;
    const e = store.libEntry(owner.id);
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

// ------------------------------------------------------------- moving on
export function nextJob(job) {
  const i = campaign.jobs.indexOf(job);
  for (let k = i + 1; k < campaign.jobs.length; k++) if (jobOpen(campaign.jobs[k]) && !isDone(campaign.jobs[k]) && !campaign.jobs[k].optional) return campaign.jobs[k];
  for (let k = i + 1; k < campaign.jobs.length; k++) if (jobOpen(campaign.jobs[k]) && !isDone(campaign.jobs[k])) return campaign.jobs[k];
  for (let k = i + 1; k < campaign.jobs.length; k++) if (jobOpen(campaign.jobs[k])) return campaign.jobs[k];
  return null;
}

/** The first open job the player has not finished (for Start and for the board's ring). */
export function currentJob() {
  return campaign.jobs.find((j) => jobOpen(j) && !isDone(j) && !j.optional) || campaign.jobs.find((j) => jobOpen(j) && !isDone(j)) || null;
}

/** Continue: the last job opened if it is still to do, else null (the board). */
export function continueTarget() {
  const j = campaign.byId.get(store.last());
  return j && jobOpen(j) && !store.jobRec(j.id).solved ? j : null;
}

/**
 * Skip the introduction (ONBOARDING §4.1): every control shown, steps and tips off, 0.0 ADD
 * counted as accepted with no figures. Returns the job to open.
 */
export function skipIntroduction() {
  store.setSetting('showAllControls', true);
  store.setSetting('guidedSteps', false);
  const add = campaign.byId.get('add');
  if (add && !isDone(add)) store.markSolved(add.id);
  return campaign.byId.get('total') || currentJob() || campaign.jobs[0];
}

/** The required jobs that stand between the player and `job`: unfinished ones before it. */
export function blockers(job) {
  const own = jobsIn(job.chapter);
  const earlier = chapterOpen(job.chapter) ? [] : campaign.jobs.filter((j) => j.chapter < job.chapter);
  return [...earlier, ...own.slice(0, own.indexOf(job))].filter((j) => !j.optional && !isDone(j));
}

/** Skip every job in the list (all or none). False when one of them has no Bureau routine to stand in. */
export function skipAll(list) {
  if (!list.length || !list.every((j) => referenceSources(j))) return false;
  for (const j of list) skip(j);
  return true;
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

/** Skip a job: it counts as done and the Bureau's sealed routine stands in for it in the library. */
export function skip(job) {
  const src = referenceSources(job);
  if (!src) return false;
  store.markSkipped(job.id);
  if (!store.libEntry(job.id)) store.pin(job.id, { sources: { ...src }, slot: null, from: 'bureau', figures: null });
  return true;
}
