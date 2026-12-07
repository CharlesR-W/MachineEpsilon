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
let storedText = null;  // the v4 revision this tab last read or wrote
let replacing = false;  // an explicit import/reset supersedes the whole stored save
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
    storedText = cur;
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
  if (window.SharedWorker && window.navigator?.locks) {
    receiptPort?.close();
    try { receiptPort = new SharedWorker(import.meta.url, { type: 'module', name: KEY }).port; }
    catch (error) { receiptPort = null; console.warn('Shared save worker unavailable', error); }
  }
  dirty = false;
  writesBlocked = false;
  migrating = null;
  replacing = false;
  storedText = null;
  setNotice('');
  save = load();
  return flush();
}

/** Keep locally edited fields when another tab wrote before our debounced save. */
function copyEdits(base, local, target) {
  for (const [key, value] of Object.entries(local)) {
    if (JSON.stringify(value) !== JSON.stringify(base[key])) target[key] = value;
  }
}

function mergeSources(id, index, before, local, remote, conflicts) {
  const merged = { ...remote };
  for (const name of new Set([...Object.keys(before || {}), ...Object.keys(local || {})])) {
    const old = before?.[name], mine = local?.[name], theirs = remote?.[name];
    if (old === mine) continue;
    if (theirs !== old && theirs !== mine) {
      const starter = info?.starter?.(id, name) ?? '';
      merged[name] = (mine ?? starter) + '\n\n# Version from the other tab\n' + (theirs ?? starter).replace(/^/gm, '# ');
      conflicts.push(`${id.toUpperCase()} slot ${SLOT_NAMES[index]} (${name})`);
    } else if (mine === undefined) delete merged[name];
    else merged[name] = mine;
  }
  return Object.keys(merged).length ? merged : null;
}

function mergePending(base, local, next, conflicts) {
  if (local.last !== base.last) next.last = local.last;
  copyEdits(base.settings, local.settings, next.settings);
  if (local.ui.reached !== base.ui.reached) next.ui.reached = Math.max(next.ui.reached, local.ui.reached);
  if (local.ui.chapter !== base.ui.chapter) next.ui.chapter = local.ui.chapter;
  copyEdits(base.library, local.library, next.library); // keep a pin and its version together
  for (const [id, job] of Object.entries(local.jobs)) {
    const before = base.jobs[id] || blankJob();
    if (JSON.stringify(before) === JSON.stringify(job)) continue;
    const target = next.jobs[id] ||= blankJob();
    const { slots, hints, ...fields } = job;
    copyEdits(before, fields, target);
    if (hints !== before.hints) target.hints = Math.max(target.hints, hints);
    slots.forEach((slot, i) => {
      const old = before.slots[i], dest = target.slots[i];
      if (JSON.stringify(slot.result) !== JSON.stringify(old.result)) dest.result = slot.result;
      if (JSON.stringify(slot.sources) === JSON.stringify(old.sources)) return;
      dest.sources = mergeSources(id, i, old.sources, slot.sources, dest.sources, conflicts);
    });
  }
}

/** Read the latest committed pins and progress, retaining edits still waiting for flush(). */
export function syncFromStorage() {
  if (writesBlocked || replacing) return true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === storedText) return true;
    const next = raw === null ? blank() : normalize(JSON.parse(raw), info);
    const conflicts = [];
    if (dirty) {
      // A failed migration started from v3. Only changes since that baseline belong to us.
      const baseline = storedText ?? migrating;
      const base = baseline === null ? blank() : normalize(JSON.parse(baseline), info);
      mergePending(base, save, next, conflicts);
    }
    save = next;
    storedText = raw;
    migrating = null;
    for (const fn of listeners) fn({ conflicts });
    return true;
  } catch (e) {
    console.warn('Could not read the latest save', e);
    setNotice('Could not load your save. Export any new work before leaving.');
    return false;
  }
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

function commit() {
  if (!dirty) return true;
  if (writesBlocked || !syncFromStorage()) return false;
  let removedOriginal = false;
  try {
    const text = JSON.stringify(save);
    if (migrating !== null) {
      for (const key of oldKeys()) localStorage.removeItem(key);
      removedOriginal = true;
    }
    writeCurrent(text);
    storedText = text;
    replacing = false;
    migrating = null;
    dirty = false;
    setNotice('');
    return true;
  } catch (e) {
    if (removedOriginal) {
      try { localStorage.setItem(keyBase + '.v3', migrating); }
      catch (restoreError) { console.warn('Could not restore the previous save', restoreError); }
    }
    return writeFailed(e);
  }
}
function writeFailed(error) {
  console.warn('Could not write the save', error);
  setNotice('Could not save in this browser. Export your work before leaving.');
  return false;
}

// Chromium can grant the next lock before its renderer sees the preceding localStorage write.
// A shared worker remembers that write while tabs are open. The next writer waits until it
// can read the same text. localStorage remains the only durable copy.
let receiptPort;
if (typeof SharedWorkerGlobalScope !== 'undefined' && globalThis instanceof SharedWorkerGlobalScope) {
  let lastWrite = null;
  globalThis.onconnect = ({ ports: [port] }) => {
    port.onmessage = ({ data }) => {
      if (data !== null) lastWrite = data;
      port.postMessage(data === null ? lastWrite : true);
    };
  };
} else {
  window.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('beforeunload', (event) => {
    flush();
    if (dirty) { event.preventDefault(); event.returnValue = true; }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) syncFromStorage();
  });
}

function receipt(text) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Save worker did not respond')), 3000);
    receiptPort.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
    receiptPort.postMessage(text);
  });
}

function waitForWrite(expected) {
  if (expected === null || localStorage.getItem(KEY) === expected) return;
  return new Promise((resolve, reject) => {
    function finish() {
      window.removeEventListener('storage', check);
      clearTimeout(timer);
    }
    function check() {
      if (localStorage.getItem(KEY) === expected) { finish(); resolve(); }
    }
    const timer = setTimeout(() => {
      finish();
      reject(new Error('The previous save is unavailable'));
    }, 3000);
    window.addEventListener('storage', check);
    check();
  });
}

function withSaveLock(action) {
  const locks = window.navigator?.locks;
  if (!locks) return action();
  return locks.request(KEY, async () => {
    if (!receiptPort) return action();
    await waitForWrite(await receipt(null));
    const ok = action();
    if (ok && storedText !== null) await receipt(storedText);
    return ok;
  }).catch(writeFailed);
}

export function flush() {
  clearTimeout(saveTimer);
  if (!dirty || writesBlocked) return !dirty;
  return withSaveLock(commit);
}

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
  replaceSave(normalize(JSON.parse(text), info)); // throws before anything is replaced
}
export function resetAll() { replaceSave(blank()); }

function replaceSave(next) {
  generation++;
  save = next;
  writesBlocked = false; // an explicit replacement can supersede a save we could not read
  replacing = true;
  dirty = true;
  flush();
  for (const fn of listeners) fn();
}

/** Short stable hash of a sources object (to tell whether a slot changed since its last check). */
export function hashSources(src) {
  const t = Object.keys(src).sort().map((k) => k + '\u0000' + src[k]).join('\u0001');
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export { SLOTS };
