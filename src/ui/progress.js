// progress.js — the campaign: ordering, unlocking, library resolution, staleness.
import * as store from './store.js';
import { jobExports, jobReference } from '../engine/index.js';

export const campaign = { chapters: [], jobs: [], byId: new Map(), exporter: new Map(), fixture: false };

export function initCampaign(chapters, jobs, fixture = false) {
  campaign.fixture = fixture;
  campaign.chapters = [...chapters].sort((a, b) => a.number - b.number);
  campaign.jobs = [...jobs].sort((a, b) => (a.chapter - b.chapter) || ((a.order ?? 0) - (b.order ?? 0)));
  campaign.byId = new Map(campaign.jobs.map((j) => [j.id, j]));
  campaign.exporter = new Map();
  for (const j of campaign.jobs) for (const name of exportsOf(j)) if (!campaign.exporter.has(name)) campaign.exporter.set(name, j);
}

export const exportsOf = (job) => jobExports(job);
export const chapterOf = (job) => campaign.chapters.find((c) => c.number === job.chapter);
export const jobsIn = (n) => campaign.jobs.filter((j) => j.chapter === n);
export const jobNo = (job) => `${job.chapter}.${job.order ?? '?'}`;
export const referenceSources = (job) => { const r = jobReference(job); return r && Object.keys(r).length ? r : null; };

export const isDone = (job) => { const r = store.jobRec(job.id); return r.solved || r.skipped; };

export function chapterOpen(n) {
  const idx = campaign.chapters.findIndex((c) => c.number === n);
  if (idx <= 0) return true;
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

/** Were these library versions ({jobId: version}) the current pins? */
export function versionsCurrent(lv) {
  for (const [jid, ver] of Object.entries(lv || {})) { const e = store.libEntry(jid); if (!e || e.version !== ver) return false; }
  return true;
}

/** Library versions this job's accepted result was verified against are now different. */
export function isStale(job) {
  const rec = store.jobRec(job.id);
  const acc = rec.accepted;
  if (!acc || !acc.libVersions) return false;
  for (const [jid, ver] of Object.entries(acc.libVersions)) {
    const e = store.libEntry(jid);
    if (!e || e.version !== ver) return true;
  }
  return false;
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
  return { map, info };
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

/** Static dependency edges for the wall chart: [fromJob, toJob, routineName]. */
export function edges() {
  const out = [];
  for (const j of campaign.jobs) for (const name of j.library || []) {
    const owner = campaign.exporter.get(name);
    if (owner && owner !== j) out.push([owner, j, name]);
  }
  return out;
}

export function nextJob(job) {
  const i = campaign.jobs.indexOf(job);
  for (let k = i + 1; k < campaign.jobs.length; k++) if (jobOpen(campaign.jobs[k]) && !isDone(campaign.jobs[k])) return campaign.jobs[k];
  for (let k = i + 1; k < campaign.jobs.length; k++) if (jobOpen(campaign.jobs[k])) return campaign.jobs[k];
  return null;
}

/** Record a Verify result for the current slot; returns what changed. */
export function recordVerify(job, slot, sources, result, opts = {}) {
  const rec = store.jobRec(job.id);
  const lv = libVersions(result.libraryUsed);
  const r = {
    passed: result.passed, time: result.time, size: result.size, error: result.error,
    hash: store.hashSources(sources), libVersions: lv, memos: rec.memos.length, at: Date.now(),
  };
  store.setSlotResult(job.id, slot, r);
  const out = { firstSolve: false, pinned: false, canPin: false };
  if (!result.passed) return out;
  out.firstSolve = !rec.solved;
  rec.accepted = { slot, time: r.time, size: r.size, error: r.error, libVersions: lv, at: r.at };
  if (!rec.solved) store.markSolved(job.id);
  const entry = store.libEntry(job.id);
  const same = entry && entry.from === 'player' && store.hashSources(entry.sources) === r.hash;
  // the first acceptance pins; a player's routine always replaces a bureau issue
  if (!entry || entry.from === 'bureau') {
    pinSlot(job, slot, sources, r);
    out.pinned = true;
  } else if (!same) out.canPin = true;
  store.persist();
  return out;
}

export function pinSlot(job, slot, sources, figures) {
  store.pin(job.id, { sources: { ...sources }, slot, from: 'player', figures: figures ? { time: figures.time, size: figures.size, error: figures.error } : null });
}

export function requisition(job) {
  const src = referenceSources(job);
  if (!src) return false;
  store.markSkipped(job.id);
  if (!store.libEntry(job.id)) store.pin(job.id, { sources: { ...src }, slot: null, from: 'bureau', figures: null });
  return true;
}
