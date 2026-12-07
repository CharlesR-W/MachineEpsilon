// store.js — the save: slots, results, hints opened, the library, settings.
// Everything lives in one JSON object in localStorage; export/import moves it whole.
// The shape, validation and migration are in save-format.js.
import { blank, blankJob, normalize, SLOTS, VERSION } from './save-format.js';

let KEY = `machine-epsilon.save.v${VERSION}`;
let keyBase = 'machine-epsilon.save';
let generation = 0;     // goes up when the whole save is replaced (load from file, reset)
/** Screens remember this and stop writing once the save they were built on has been replaced. */
export const saveGeneration = () => generation;
export const SLOT_NAMES = ['A', 'B', 'C'];

let info = null;        // the campaign, as the version-3 migration needs it
let save = blank();
let saveTimer = null;
let dirty = false;      // only a tab that changed something writes (another tab may hold newer records)
const listeners = new Set();
const noticeListeners = new Set();
let notice = '';
let writesBlocked = false; // reading failed: a fresh in-memory game must not shadow the original
let migrating = null;      // original v3 text to restore if the migrated save does not fit

function setNotice(message) {
  if (message === notice) return;
  notice = message;
  for (const fn of noticeListeners) fn(notice);
}
export function onSaveNotice(fn) {
  noticeListeners.add(fn);
  fn(notice);  // boot may have failed before the screen mounted
  return () => noticeListeners.delete(fn);
}
export function dismissSaveNotice() { setNotice(''); }

function load() {
  try {
    const cur = localStorage.getItem(KEY);
    const raw = cur ?? localStorage.getItem(keyBase + '.v3');
    if (raw === null) return blank();
    const out = normalize(JSON.parse(raw), info);
    if (cur === null) { migrating = raw; dirty = true; }
    return out;
  } catch (e) {
    console.warn('Could not read the save', e);
    writesBlocked = true;
    setNotice('Could not load your save. Export any new work before leaving.');
    return blank();
  }
}

/** Load the save. Called once at boot, after the campaign is known. */
export function init(campaignInfo, { fixture = false, demo = false } = {}) {
  info = campaignInfo;
  // the test jobs reuse campaign job ids: they keep their own save and never read the real one.
  // The demonstration tracks (?demo) keep theirs too, so no toy job is ever written into a player's save.
  const own = fixture ? 'fixture-save' : demo ? 'demo-save' : 'save';
  keyBase = `machine-epsilon.${own}`;
  KEY = `${keyBase}.v${VERSION}`;
  dirty = false;
  writesBlocked = false;
  migrating = null;
  setNotice('');
  save = load();
  flush();
}

/** Write soon (coalesced) — keystrokes call this. */
export function persist() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}
const oldKeys = () => [1, 2, 3].map((version) => `${keyBase}.v${version}`);

/** Earlier v4 releases left their old saves on disk. Reclaim them if an edit needs the space. */
function writeCurrent(text) {
  try { localStorage.setItem(KEY, text); }
  catch (e) {
    if (e.name !== 'QuotaExceededError' || migrating !== null) throw e;
    const keys = oldKeys();
    if (!keys.some((key) => localStorage.getItem(key) !== null)) throw e;
    const current = JSON.parse(localStorage.getItem(KEY));
    if (current?.version !== VERSION) throw e;
    normalize(current, info); // the saved v4 must itself be readable before discarding older copies
    for (const key of keys) localStorage.removeItem(key);
    localStorage.setItem(KEY, text);
  }
}

export function flush() {
  clearTimeout(saveTimer);
  if (!dirty || writesBlocked) return;
  let removedOriginal = false;
  try {
    const text = JSON.stringify(save);
    if (migrating !== null) {
      for (const key of oldKeys()) localStorage.removeItem(key);
      removedOriginal = true;
    }
    writeCurrent(text);
    migrating = null;
    dirty = false;
    setNotice('');
  } catch (e) {
    if (removedOriginal) {
      try { localStorage.setItem(keyBase + '.v3', migrating); }
      catch (restoreError) { console.warn('Could not restore the previous save', restoreError); }
    }
    console.warn('Could not write the save', e);
    setNotice('Could not save in this browser. Export your work before leaving.');
  }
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
  const sl = jobRec(jobId).slots[slot];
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

export function markSolved(jobId) { jobRec(jobId).solved = true; changed(); }
/** How many of the job's hints the player has opened. */
export function setHints(jobId, n) { const r = jobRec(jobId); if (n > r.hints) { r.hints = n; persist(); } }

// --------------------------------------------------------------- library
// library[jobId] = { sources: {routine: text}, slot, version, from: 'player', at, figures }
export const libEntry = (jobId) => save.library[jobId] || null;
export function pin(jobId, entry) {
  const prev = save.library[jobId];
  save.library[jobId] = { ...entry, version: (prev ? prev.version : 0) + 1, at: Date.now() };
  changed();
}

// --------------------------------------------------- where the player is
export function setReached(i) { if (i > save.ui.reached) { save.ui.reached = i; persist(); } }
/** The chapter the board shows (remembered between visits). */
export const boardChapter = () => save.ui.chapter;
export function setBoardChapter(n) { if (save.ui.chapter !== n) { save.ui.chapter = n; persist(); } }
export function setLast(jobId) { save.last = jobId; persist(); }
export const last = () => save.last;

// ------------------------------------------------------------ export/import
export function exportJSON() { return JSON.stringify(save, null, 1); }
/** Replace the save with a file's contents (a version-3 file is migrated). Throws if unusable. */
export function importJSON(text) {
  const next = normalize(JSON.parse(text), info);       // throws before anything is replaced
  generation++;
  save = next;
  writesBlocked = false; // an explicit replacement can supersede a save we could not read
  dirty = true;
  flush();
  changed();
}
export function resetAll() { generation++; save = blank(); writesBlocked = false; dirty = true; flush(); changed(); }

/** Short stable hash of a sources object (to tell whether a slot changed since its last check). */
export function hashSources(src) {
  const t = Object.keys(src).sort().map((k) => k + '\u0000' + src[k]).join('\u0001');
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export { SLOTS };
