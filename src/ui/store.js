// store.js — the save: slots, results, notes progress, the library, unlocked controls, settings.
// Everything lives in one JSON object in localStorage; export/import moves it whole.
// The shape, validation and migrations from older versions are in save-format.js.
import { blank, blankJob, normalize, SLOTS } from './save-format.js';

let KEY = 'machine-epsilon.save.v3';
let KEY_V2 = 'machine-epsilon.save.v2';     // read once for migration, never written
let KEY_V1 = 'machine-epsilon.save.v1';     // read once for migration, never written
let generation = 0;     // goes up when the whole save is replaced (load from file, reset)
/** Screens remember this and stop writing once the save they were built on has been replaced. */
export const saveGeneration = () => generation;
export const SLOT_NAMES = ['A', 'B', 'C'];

let info = null;        // the campaign (job order, syntax ids), needed to migrate version-1 saves
let save = blank();
let saveTimer = null;
let dirty = false;      // only a tab that changed something writes (another tab may hold newer records)
const listeners = new Set();

function load() {
  try {
    const cur = localStorage.getItem(KEY);
    const raw = cur ?? (KEY_V2 ? localStorage.getItem(KEY_V2) : null) ?? (KEY_V1 ? localStorage.getItem(KEY_V1) : null);
    if (!raw) return blank();
    const out = normalize(JSON.parse(raw), info);
    if (cur === null) dirty = true;        // migrated from an older key: write it as version 3
    return out;
  } catch (e) { console.warn('the save could not be read; starting a new one', e); return blank(); }
}

/** Load the save. Called once at boot, after the campaign is known. */
export function init(campaignInfo, { fixture = false, demo = false } = {}) {
  info = campaignInfo;
  // the test jobs reuse campaign job ids: they keep their own save and never read the real one.
  // The demonstration tracks (?demo) keep theirs too, so no toy job is ever written into a player's save.
  const own = fixture ? 'fixture-save' : demo ? 'demo-save' : 'save';
  KEY = `machine-epsilon.${own}.v3`;
  KEY_V2 = `machine-epsilon.${own}.v2`;
  KEY_V1 = fixture || demo ? null : 'machine-epsilon.save.v1';
  save = load();
  flush();
}

/** Write soon (coalesced) — keystrokes call this. */
export function persist() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
export function flush() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  try { localStorage.setItem(KEY, JSON.stringify(save)); dirty = false; } catch (e) { console.warn('save failed', e); }
}
window.addEventListener('beforeunload', flush);
// another tab saved: adopt its records unless this tab has unsaved changes of its own
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || dirty) return;
  save = load();
  for (const fn of listeners) fn();
});

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function changed() { persist(); for (const fn of listeners) fn(); }

export const settings = () => save.settings;
export function setSetting(k, v) { save.settings[k] = v; persist(); }

/** No job accepted, skipped or opened yet: the title screen offers Start. */
export const isFresh = () => save.ui.reached < 0 && !Object.values(save.jobs).some((r) => r.solved || r.skipped);

// ------------------------------------------------------------------ jobs
/** Per-job record, created on demand. */
export function jobRec(id) {
  return save.jobs[id] || (save.jobs[id] = blankJob());
}
export function hasRec(id) { return !!save.jobs[id]; }

/** Sources of a slot (falls back to the routines' starters). */
export function slotSources(job, slot) {
  const rec = jobRec(job.id);
  const s = rec.slots[slot].sources;
  const out = {};
  for (const r of job.routines) out[r.name] = s && typeof s[r.name] === 'string' ? s[r.name] : (r.starter ?? '');
  return out;
}
export function setSlotSource(jobId, slot, routine, text) {
  const rec = jobRec(jobId);
  const sl = rec.slots[slot];
  if (!sl.sources) sl.sources = {};
  sl.sources[routine] = text;
  persist();
}
export function setActiveSlot(jobId, slot) { jobRec(jobId).slot = slot; changed(); }
export function copySlot(jobId, from, to) {
  const rec = jobRec(jobId);
  rec.slots[to] = JSON.parse(JSON.stringify(rec.slots[from]));
  changed();
}
export function clearSlot(jobId, slot) { jobRec(jobId).slots[slot] = { sources: null, result: null }; changed(); }
export function setSlotResult(jobId, slot, result) { jobRec(jobId).slots[slot].result = result; changed(); }

export function markSolved(jobId) { const r = jobRec(jobId); r.solved = true; changed(); }
export function markSkipped(jobId) { const r = jobRec(jobId); r.skipped = true; changed(); }
/** The player has run this job's program at least once (the card then folds). */
export function markRan(jobId) { const r = jobRec(jobId); if (!r.ran) { r.ran = true; persist(); } }
/** Merge into save.jobs[id].notes = { step, tips, hints } (INTERFACES §2.5). */
export function setNotes(jobId, patch) { Object.assign(jobRec(jobId).notes, patch); persist(); }
export function setView(jobId, patch) { const r = jobRec(jobId); r.view = { deck: 0, checked: '', ...r.view, ...patch }; persist(); }

// --------------------------------------------------------------- library
// library[jobId] = { sources: {routine: text}, slot, version, from: 'player'|'bureau', at, figures }
export const libEntry = (jobId) => save.library[jobId] || null;
export function pin(jobId, entry) {
  const prev = save.library[jobId];
  const archived = save.archivedLibrary[jobId];
  save.library[jobId] = { ...entry, version: Math.max(prev ? prev.version : 0, archived ? archived.version : 0) + 1, at: Date.now() };
  changed();
}

// --------------------------------------------------- what the player has seen
export const ui = () => save.ui;
const addAll = (list, ids) => { const fresh = ids.filter((id) => !list.includes(id)); list.push(...fresh); if (fresh.length) persist(); return fresh; };
/** Add unlock ids; returns the ones that were new. */
export const unlock = (ids) => addAll(save.ui.unlocked, ids);
/** These unlock notes have been shown. */
export const introduce = (ids) => addAll(save.ui.introduced, ids);
/** These syntax items have been shown in a "New in this job" box. */
export const seeSyntax = (ids) => addAll(save.ui.syntaxSeen, ids);
export function setReached(i) { if (i > save.ui.reached) { save.ui.reached = i; persist(); } }

export function markChapterSeen(n) { if (!save.seen.chapters.includes(n)) { save.seen.chapters.push(n); persist(); } }
export const chapterSeen = (n) => save.seen.chapters.includes(n);
export function setLast(jobId) { save.last = jobId; persist(); }
export const last = () => save.last;

// ------------------------------------------------------------ export/import
export function exportJSON() { flush(); return JSON.stringify(save, null, 1); }
/** Replace the save with a file's contents (version 1 and 2 files are migrated). Throws if unusable. */
export function importJSON(text) {
  const next = normalize(JSON.parse(text), info);       // throws before anything is replaced
  generation++;
  save = next;
  dirty = true;
  flush();
  changed();
}
export function resetAll() { generation++; save = blank(); dirty = true; flush(); changed(); }

/** Short stable hash of a sources object (to tell whether a slot changed since its last check). */
export function hashSources(src) {
  const t = Object.keys(src).sort().map((k) => k + '\u0000' + src[k]).join('\u0001');
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export { SLOTS };
