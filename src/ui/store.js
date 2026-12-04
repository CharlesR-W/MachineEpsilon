// store.js — the save: slots, memos, solved/skipped, the library, settings.
// Everything lives in one JSON object in localStorage; export/import moves it whole.

const KEY = 'machine-epsilon.save.v1';
const SLOTS = 3;
export const SLOT_NAMES = ['A', 'B', 'C'];

function blank() {
  return { version: 1, settings: { sound: false, speed: 4, view: 'value' }, jobs: {}, library: {}, seen: { chapters: [] }, last: null };
}

let save = load();
let saveTimer = null;
let dirty = false;      // only a tab that changed something writes (another tab may hold newer records)
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const s = JSON.parse(raw);
    if (!s || s.version !== 1) return blank();
    return { ...blank(), ...s, settings: { ...blank().settings, ...(s.settings || {}) }, seen: { chapters: [], ...(s.seen || {}) } };
  } catch { return blank(); }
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

/** Per-job record, created on demand. */
export function jobRec(id) {
  let r = save.jobs[id];
  if (!r) {
    r = save.jobs[id] = { slot: 0, slots: Array.from({ length: SLOTS }, () => ({ sources: null, result: null })), memos: [], solved: false, skipped: false };
  }
  return r;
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

export function openMemo(jobId, k) {
  const rec = jobRec(jobId);
  if (!rec.memos.includes(k)) { rec.memos.push(k); changed(); }
}

export function markSolved(jobId) { const r = jobRec(jobId); r.solved = true; changed(); }
export function markSkipped(jobId) { const r = jobRec(jobId); r.skipped = true; changed(); }

// --------------------------------------------------------------- library
// library[jobId] = { sources: {routine: text}, slot, version, from: 'player'|'bureau', at, figures }
export const libEntry = (jobId) => save.library[jobId] || null;
export function pin(jobId, entry) {
  const prev = save.library[jobId];
  save.library[jobId] = { ...entry, version: (prev ? prev.version : 0) + 1, at: Date.now() };
  changed();
}

export function markChapterSeen(n) { if (!save.seen.chapters.includes(n)) { save.seen.chapters.push(n); persist(); } }
export const chapterSeen = (n) => save.seen.chapters.includes(n);
export function setLast(jobId) { save.last = jobId; persist(); }
export const last = () => save.last;

// ------------------------------------------------------------ export/import
export function exportJSON() { flush(); return JSON.stringify(save, null, 1); }
export function importJSON(text) {
  const s = validate(JSON.parse(text));
  save = s;
  dirty = true;
  flush();
  changed();
}
export function resetAll() { save = blank(); dirty = true; flush(); changed(); }

/** Check a whole save before it replaces the current one; returns a normalised copy or throws. */
function validate(s) {
  const bad = (why) => { throw new Error(`not a usable MACHINE EPSILON save: ${why}`); };
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!isObj(s) || s.version !== 1) bad('version 1 expected');
  if (!isObj(s.jobs)) bad('no job records');
  const out = blank();
  out.settings = { ...out.settings, ...(isObj(s.settings) ? s.settings : {}) };
  for (const [id, r] of Object.entries(s.jobs)) {
    if (!isObj(r) || !Array.isArray(r.slots) || r.slots.length !== SLOTS) bad(`job ${id}`);
    const slots = r.slots.map((sl, k) => {
      if (!isObj(sl)) bad(`job ${id} slot ${k}`);
      const src = sl.sources;
      if (src !== null && src !== undefined && (!isObj(src) || Object.values(src).some((t) => typeof t !== 'string'))) bad(`job ${id} slot ${k} sources`);
      return { sources: src ?? null, result: isObj(sl.result) ? sl.result : null };
    });
    out.jobs[id] = { slot: Number.isInteger(r.slot) && r.slot >= 0 && r.slot < SLOTS ? r.slot : 0, slots,
      memos: Array.isArray(r.memos) ? r.memos.filter(Number.isInteger) : [], solved: !!r.solved, skipped: !!r.skipped,
      ...(isObj(r.accepted) ? { accepted: r.accepted } : {}) };
  }
  if (s.library !== undefined && !isObj(s.library)) bad('library');
  for (const [id, e] of Object.entries(s.library || {})) {
    if (!isObj(e) || !isObj(e.sources) || Object.values(e.sources).some((t) => typeof t !== 'string') || !Number.isInteger(e.version)) bad(`library entry ${id}`);
    out.library[id] = e;
  }
  out.seen = { chapters: isObj(s.seen) && Array.isArray(s.seen.chapters) ? s.seen.chapters.filter(Number.isInteger) : [] };
  out.last = typeof s.last === 'string' ? s.last : null;
  return out;
}

/** Short stable hash of a sources object (to tell whether a slot changed since its verify). */
export function hashSources(src) {
  const t = Object.keys(src).sort().map((k) => k + '\u0000' + src[k]).join('\u0001');
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
