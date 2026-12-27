// store.js — the save: slots, results, hints opened, the library, settings.
// Everything lives in one JSON object in localStorage; export/import moves it whole.
// The shape, validation and migration are in save-format.js.
import { blank, blankFramesJob, blankJob, isProgram, normalize, SLOTS, VERSION } from './save-format.js';
import { copyEdits, keepCopy, mergeFrames } from './frames-merge.js';
import { hashSources } from './sheet-hash.js';
import { acceptance as acceptanceIn, acceptedIds as acceptedIn } from './navigation.js';
import * as T from './tiles.js';

let KEY = `machine-epsilon.save.v${VERSION}`;
let keyBase = 'machine-epsilon.save';
let generation = 0;     // goes up when the whole save is replaced (load from file, reset)
/** Screens remember this and stop writing once the save they were built on has been replaced. */
export const saveGeneration = () => generation;
export const SLOT_NAMES = ['A', 'B', 'C'];

let info = null;        // migration rules, routine starter text, and the tile graph (tiles.js)
let save = blank();
let saveTimer = null;
let dirty = false;      // only a tab that changed something writes (another tab may hold newer records)
let storedText = null;  // the text this tab last read or wrote
const listeners = new Set();
const noticeListeners = new Set();
let notice = '';
let writesBlocked = false; // reading failed: a fresh in-memory game must not shadow the original
let migrating = null;      // the older version's text until a save of this version commits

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
    const raw = cur ?? localStorage.getItem(keyBase + '.v4') ?? localStorage.getItem(keyBase + '.v3');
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
    try { receiptPort = new window.SharedWorker(import.meta.url, { type: 'module', name: KEY }).port; }
    catch (error) { receiptPort = null; console.warn('Shared save worker unavailable', error); }
  }
  dirty = false;
  writesBlocked = false;
  migrating = null;
  storedText = null;
  setNotice('');
  save = load();
  return flush();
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

/** Keep local edits when another tab wrote before our debounced save. Returns the Frames slots given a copy. */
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
    const { slots, hints, ...fields } = job, { slots: oldSlots, hints: oldHints, ...oldFields } = before;
    copyEdits(oldFields, fields, target);
    if (hints !== oldHints) target.hints = Math.max(target.hints, hints);
    slots.forEach((slot, i) => {
      const old = oldSlots[i], dest = target.slots[i];
      if (JSON.stringify(slot.result) !== JSON.stringify(old.result)) dest.result = slot.result;
      if (JSON.stringify(slot.sources) === JSON.stringify(old.sources)) return;
      dest.sources = mergeSources(id, i, old.sources, slot.sources, dest.sources, conflicts);
    });
  }
  return mergeFrames(base.frames, local.frames, next.frames);
}

/** Read the latest committed pins and progress, retaining edits still waiting for flush(). */
export function syncFromStorage() {
  if (writesBlocked) return true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === storedText) return true;
    const next = raw === null ? blank() : normalize(JSON.parse(raw), info);
    const conflicts = [];
    let copies = [];
    if (dirty) {
      // A failed migration started from an older version. Only changes since that baseline belong to us.
      const baseline = storedText ?? migrating;
      const base = baseline === null ? blank() : normalize(JSON.parse(baseline), info);
      copies = mergePending(base, save, next, conflicts);
    }
    save = next;
    storedText = raw;
    migrating = null;
    for (const fn of listeners) fn({ conflicts, ...(copies.length && { copies }) });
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

const oldKeys = () => [1, 2, 3, 4].map((version) => `${keyBase}.v${version}`);

// setItem replaces the save atomically. Keep exact copies of any older keys we remove for space.
function writeSave(next, reclaim) {
  const text = JSON.stringify(next);
  if (!reclaim) {
    try { localStorage.setItem(KEY, text); return text; }
    catch (error) {
      if (error.name !== 'QuotaExceededError' || (migrating === null && storedText === null)) throw error;
    }
  }
  const old = oldKeys().map(key => [key, localStorage.getItem(key)]).filter(([, value]) => value !== null);
  try {
    for (const [key] of old) localStorage.removeItem(key);
    localStorage.setItem(KEY, text);
  } catch (error) {
    for (const [key, value] of old) localStorage.setItem(key, value);
    throw error;
  }
  return text;
}

function finishWrite(next, reclaim) {
  storedText = writeSave(next, reclaim);
  save = next;
  migrating = null;
  dirty = false;
  writesBlocked = false;
  setNotice('');
  return storedText;
}

function commit() {
  if (!dirty) return null;
  if (writesBlocked || !syncFromStorage()) return false;
  // Version 3 is cleared away at once; version 4 stays as a backup until its space is needed.
  return finishWrite(save, migrating !== null && JSON.parse(migrating).version === 3);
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
    port.onmessage = ({ data, ports: [reply] }) => {
      if (data !== null) lastWrite = data;
      reply.postMessage(data === null ? lastWrite : true);
      reply.close();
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
    // A tab still running the previous release writes where this one no longer reads.
    else if (e.key === `${keyBase}.v4` && e.newValue) setNotice('An older version of the game is open in another tab. Reload that tab: work done there is not kept in this save.');
  });
}

function receipt(text) {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => { port1.close(); reject(new Error('Save worker did not respond')); }, 3000);
    port1.onmessage = ({ data }) => { clearTimeout(timer); port1.close(); resolve(data); };
    receiptPort.postMessage(text, [port2]);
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
      resolve();      // never block saving on another tab's write: merge with what is on disk now
    }, 3000);
    window.addEventListener('storage', check);
    check();
  });
}

function withSaveLock(action) {
  const locks = window.navigator?.locks;
  if (!locks) {
    try { return action() !== false; } catch (error) { return writeFailed(error); }
  }
  return locks.request(KEY, async () => {
    if (!receiptPort) return action() !== false;
    const expected = await receipt(null).catch(() => null);      // no answer from the worker: write anyway
    // An explicit replacement can recover an unreadable save even if storage was damaged
    // outside the game. A valid replacement always differs from that unreadable text.
    if (!writesBlocked || localStorage.getItem(KEY) !== storedText) await waitForWrite(expected);
    const text = action();
    if (typeof text === 'string') {
      try { await receipt(text); }
      catch (error) {
        console.warn('Could not notify the other tabs', error);
      }
    }
    return text !== false;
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
export const isFresh = () => save.ui.reached < 0 && !Object.values(save.jobs).some((r) => r.solved || r.skipped)
  && !Object.values(save.frames.jobs).some((r) => r.accepted || r.slots.some((s) => s.program));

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

// ---------------------------------------------------------------- Frames
// A program is { routine: sheet }, kept as plain JSON. Programs are copied on the way in and out, so
// a screen may change its own copy freely. The marks "re-check needed" come from tiles.js.
const graph = {
  dependsOn: (id) => info?.dependsOn?.(id) ?? [],
  versionOf: (id) => info?.versionOf?.(id) ?? 1,
};
const framesRec = (id) => save.frames.jobs[id] ||= blankFramesJob();
const copyOf = (program) => JSON.parse(JSON.stringify(program));
const finite = (x) => (Number.isFinite(x) ? x : null);

/**
 * A copy of a job's record: { slot, hints, accepted, slots: [{ program, result, current, copies }] }.
 * `program` is null until edited; `current`: the result is that of the program, job and tiles as they are.
 */
export function framesJob(jobId) {
  const rec = structuredClone(save.frames.jobs[jobId] || blankFramesJob());
  for (const s of rec.slots) {
    s.current = !!(s.program && s.result) && s.result.hash === hashSources(s.program) && !T.recheck(save.frames, jobId, s.result, graph);
  }
  return rec;
}
/** Store a slot's program (every routine of it). Null empties the slot. */
export function setProgram(jobId, slot, program) {
  if (program !== null && !isProgram(program)) throw new TypeError(`${jobId}: not a program { routine: [blocks] }`);
  const s = framesRec(jobId).slots[slot];
  s.program = program && copyOf(program);
  if (!program) s.result = null;
  persist();
}
export function setFramesSlot(jobId, slot) { framesRec(jobId).slot = slot; changed(); }
export function copyFramesSlot(jobId, from, to) {
  const { slots } = framesRec(jobId);
  Object.assign(slots[to], structuredClone({ program: slots[from].program, result: slots[from].result }));
  changed();
}
export function setFramesHints(jobId, n) { const r = framesRec(jobId); if (n > r.hints) { r.hints = n; persist(); } }

/** Exchange a slot's program with one of its copies: the program it held becomes a copy. */
export function takeCopy(jobId, slot, copyId) {
  const s = framesRec(jobId).slots[slot], copy = s.copies.find((c) => c.id === copyId);
  if (!copy) return false;
  const was = s.program;
  s.copies = s.copies.filter((c) => c !== copy);
  s.program = copy.program;
  keepCopy(s, was);
  changed();
  return true;
}
/** The player has no use for this copy. The only way one is ever removed. */
export function dropCopy(jobId, slot, copyId) {
  const s = framesRec(jobId).slots[slot];
  s.copies = s.copies.filter((c) => c.id !== copyId);
  changed();
}

/**
 * The tiles for a run: { programs: { jobId: program }, stamp }. A job in `stamp` without a program
 * uses the Bureau's stand-in. Take it when the run starts and give the stamp to recordFramesCheck.
 */
export const tilesFor = (jobId, uses) => T.tilesFor(save.frames, jobId, graph, uses);
/** Accepted jobs whose acceptance no longer stands until they are run again. */
export const recheckList = () => T.recheckList(save.frames, graph);

/** Run `change`; return the jobs it left in need of a re-check. */
function marking(change) {
  const before = new Set(recheckList());
  change();
  changed();
  return recheckList().filter((id) => !before.has(id));
}
const pinned = (program, slot, { passed, complete, ...run }) => ({ program: copyOf(program), slot, ...run });

/**
 * Record a run on every test. `slot` is null for a program run from the library.
 * @param result  { passed, complete?, time, size, error }
 * @param tiles   the stamp from tilesFor() at the start of the run
 * @param earnsTile  whether the job earns one: its first accepted program is pinned
 * Returns { firstAccept, pinned, canPin, recheck: [ids of other jobs that must now be run again] }.
 */
export function recordFramesCheck(jobId, { slot = null, program, tiles, result, earnsTile = true }) {
  const rec = framesRec(jobId), library = save.frames.library, pin = library[jobId];
  const complete = result.complete !== false, passed = complete && !!result.passed;
  const run = {
    passed, complete, time: finite(result.time), size: finite(result.size), error: finite(result.error),
    hash: hashSources(program), version: graph.versionOf(jobId), tiles: { ...tiles }, at: Date.now(),
  };
  const out = { firstAccept: passed && !rec.accepted, pinned: false, canPin: false };
  out.recheck = marking(() => {
    if (slot !== null) rec.slots[slot].result = run;
    if (passed) {
      const { passed: _p, complete: _c, ...accepted } = run;
      rec.accepted = { slot, ...accepted };
      if (!earnsTile) return;
      out.pinned = pin ? pin.hash === run.hash : out.firstAccept;
      out.canPin = !out.pinned;
      if (out.pinned) library[jobId] = pinned(program, slot ?? pin?.slot ?? 0, run);
    } else if (complete && !T.recheck(save.frames, jobId, run, graph)) {
      // The accepted program fails the job as it is now: it is no longer good enough for a tile.
      for (const old of [rec.accepted, pin]) if (old?.hash === run.hash) old.failed = true;
    }
  }).filter((id) => id !== jobId);
  return out;
}

/** Make a slot's program the job's tile. It must have a current, passing result. */
export function pinTile(jobId, slot) {
  const s = framesJob(jobId).slots[slot];
  if (!s.current || !s.result.passed) return { pinned: false, recheck: [] };
  return { pinned: true, recheck: marking(() => { save.frames.library[jobId] = pinned(s.program, slot, s.result); }) };
}
/** Go back to the Bureau's stand-in. */
export const unpinTile = (jobId) => ({ recheck: marking(() => { delete save.frames.library[jobId]; }) });
/**
 * What stands behind a job's tile: { from: 'player' | 'bureau', pin, recheck, edited }.
 * recheck: null, or why the pin must be run again (tiles.js); edited: its slot now holds something else.
 */
export function tileState(jobId) {
  const pin = structuredClone(save.frames.library[jobId] ?? null);
  if (!pin) return { from: 'bureau', pin, recheck: null, edited: false };
  const now = save.frames.jobs[jobId]?.slots[pin.slot].program;
  return {
    from: T.inUse(save.frames, jobId, graph) ? 'player' : 'bureau', pin,
    recheck: T.recheck(save.frames, jobId, pin, graph), edited: !now || hashSources(now) !== pin.hash,
  };
}

/** { accepted, old, recheck } for an entry of the published list (navigation.js); recheck as in tiles.js. */
export function acceptance(entry) {
  const run = entry.frames ? save.frames.jobs[entry.id]?.accepted : null;
  return { ...acceptanceIn(save, entry), recheck: run ? T.recheck(save.frames, entry.id, run, graph) : null };
}
/** The Set of accepted ids that navigation.js works with. */
export const acceptedIds = (jobs) => acceptedIn(save, jobs);

// --------------------------------------------------- where the player is
export function setReached(i) { if (i > save.ui.reached) { save.ui.reached = i; persist(); } }
/** The chapter the board shows (remembered between visits). */
export const boardChapter = () => save.ui.chapter;
export function setBoardChapter(n) { if (save.ui.chapter !== n) { save.ui.chapter = n; persist(); } }
export function setLast(jobId) { save.last = jobId; persist(); }
export const last = () => save.last;

// ------------------------------------------------------------ export/import
export function exportJSON() { return JSON.stringify(save, null, 1); }
/** Replace the save with a file's contents (version 3 and 4 files are migrated). Throws if unusable. */
export function importJSON(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('not a usable MACHINE EPSILON save: the file is damaged or something else'); }
  return replaceSave(normalize(file, info)); // validate before reclaiming anything
}
export function resetAll() { return replaceSave(blank()); }

function replaceSave(next) {
  return withSaveLock(() => {
    const text = finishWrite(next, true);
    generation++;
    for (const fn of listeners) fn();
    return text;
  });
}

export { hashSources, SLOTS };
