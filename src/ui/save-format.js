// save-format.js — the shape of the save and its validation. No DOM and no storage: store.js
// calls this for the local save and for imported files, and node tests import it directly.
// A version-3 save goes through migrateV3toV4 (save-migrate-v4.js) first; older versions are refused.
// Version 5 = version 4, whose `jobs` and `library` hold the typed programs and stay as they were,
// plus `frames`, which holds everything about the Frames jobs (docs/frames/SAVES.md).
import { migrateV3toV4 } from './save-migrate-v4.js';
import { hashSources } from './sheet-hash.js';

export const VERSION = 5;
export const SLOTS = 3;

export function blank() {
  return {
    version: VERSION,
    settings: { sound: false, view: 'value', indices: false, theme: 'auto' },
    // reached: index of the furthest job opened (-1: none); chapter: the chapter shown on the board
    ui: { reached: -1, chapter: null },
    jobs: {}, library: {}, last: null,
    frames: { jobs: {}, library: {} },
  };
}

export function blankJob() {
  return {
    slot: 0, slots: Array.from({ length: SLOTS }, () => ({ sources: null, result: null })),
    solved: false, skipped: false,
    hints: 0,            // hints opened
  };
}

export function blankFramesJob() {
  return {
    slot: 0,
    // copies: other versions of the program, from a tab that edited it at the same time
    slots: Array.from({ length: SLOTS }, () => ({ program: null, result: null, copies: [] })),
    accepted: null,      // the last accepted run
    hints: 0,
  };
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const strMap = (x) => isObj(x) && Object.values(x).every((t) => typeof t === 'string');

/** A Frames program: { routine: sheet }, a sheet being a list of blocks. What is in a block is not checked. */
export const isProgram = (x) => isObj(x) && Object.values(x).every((sheet) => Array.isArray(sheet) && sheet.every(isObj));
/** A judged run: which program, under which definition of the job, with which tiles. */
const isRun = (x) => isObj(x) && typeof x.hash === 'string' && Number.isInteger(x.version) && strMap(x.tiles);
const isSlot = (k) => Number.isInteger(k) && k >= 0 && k < SLOTS;

const bad = (why) => { throw new Error(`not a usable MACHINE EPSILON save: ${why}`); };

/** Throw unless `s` has the structure every version shares (job records with three slots, a library). */
function checkShape(s) {
  if (!isObj(s) || !Number.isInteger(s.version)) bad('the file is something else');
  if (s.version > VERSION) bad('it comes from a newer version of the game');
  if (s.version < 3) bad('it comes from a version of the game that is too old to read');
  if (!isObj(s.jobs)) bad('no job records');
  for (const [id, r] of Object.entries(s.jobs)) {
    if (!isObj(r) || !Array.isArray(r.slots) || r.slots.length !== SLOTS) bad(`job ${id}`);
    r.slots.forEach((sl, k) => {
      if (!isObj(sl)) bad(`job ${id} slot ${k}`);
      if (sl.sources != null && !strMap(sl.sources)) bad(`job ${id} slot ${k} sources`);
    });
  }
  // A v3 library is discarded in the migration, including broken pins from an old save.
  if (s.version === 3) return;
  if (s.library !== undefined && !isObj(s.library)) bad('library');
  for (const [id, e] of Object.entries(s.library || {})) {
    if (!isObj(e) || !strMap(e.sources) || !Number.isInteger(e.version)) bad(`library entry ${id}`);
  }
}

/** The Frames half of a version-5 save, checked. Its parts are taken over, not copied. */
function normalizeFrames(f) {
  if (!isObj(f) || !isObj(f.jobs) || !isObj(f.library)) bad('no records of the Frames jobs');
  const out = { jobs: {}, library: {} };
  for (const [id, r] of Object.entries(f.jobs)) {
    if (!isObj(r) || !Array.isArray(r.slots) || r.slots.length !== SLOTS) bad(`Frames job ${id}`);
    if (r.accepted != null && !isRun(r.accepted)) bad(`Frames job ${id}, its accepted run`);
    out.jobs[id] = {
      slot: isSlot(r.slot) ? r.slot : 0,
      slots: r.slots.map((sl, k) => {
        const copies = sl?.copies ?? [];
        if (!isObj(sl) || (sl.program != null && !isProgram(sl.program))
          || !Array.isArray(copies) || !copies.every((c) => isObj(c) && isProgram(c.program))) bad(`Frames job ${id} slot ${k}`);
        return {
          program: sl.program ?? null, result: isRun(sl.result) ? sl.result : null,
          copies: copies.map((c) => ({ ...c, id: hashSources(c.program) })),
        };
      }),
      accepted: r.accepted ?? null,
      hints: Number.isInteger(r.hints) ? Math.max(0, r.hints) : 0,
    };
  }
  for (const [id, pin] of Object.entries(f.library)) {
    if (!isRun(pin) || !isProgram(pin.program) || !isSlot(pin.slot)) bad(`Frames library entry ${id}`);
    const hash = hashSources(pin.program);
    // Not the program that was accepted (the file was edited): version 0 asks for a re-check.
    out.library[id] = hash === pin.hash ? pin : { ...pin, hash, version: 0 };
  }
  return out;
}

/**
 * Check a parsed save (version 3, 4 or 5) and return a normalised version-5 copy. Throws when the
 * object is not a usable save. The input is not modified.
 * @param {*} s     the parsed JSON
 * @param {*} info  { prefixes, removed } for migrateV3toV4 (progress.js saveInfo())
 */
export function normalize(s, info = null) {
  checkShape(s);
  let v = structuredClone(s);
  if (v.version === 3) {
    // the fields a normalised version-3 save always had (INTERFACES §5 takes one)
    v.library ||= {}; v.archivedLibrary = isObj(v.archivedLibrary) ? v.archivedLibrary : {};
    for (const r of Object.values(v.jobs)) {
      r.notes = isObj(r.notes) ? r.notes : { hints: 0 };
      r.view = isObj(r.view) ? r.view : { deck: 0, checked: '' };
      for (const sl of r.slots) if (!isObj(sl.result)) sl.result = null;
      if (!isObj(r.accepted)) delete r.accepted;
    }
    v = migrateV3toV4(v, info || { prefixes: {}, removed: [] });
    checkShape(v);
  }
  const out = blank();
  const st = isObj(v.settings) ? v.settings : {};
  out.settings = {
    sound: !!st.sound,
    view: ['value', 'drift', 'log'].includes(st.view) ? st.view : 'value',
    indices: !!st.indices,
    theme: ['auto', 'light', 'dark'].includes(st.theme) ? st.theme : 'auto',
  };
  const ui = isObj(v.ui) ? v.ui : {};
  out.ui = { reached: Number.isInteger(ui.reached) ? ui.reached : -1, chapter: Number.isInteger(ui.chapter) ? ui.chapter : null };
  for (const [id, r] of Object.entries(v.jobs)) {
    const hints = Number.isInteger(r.hints) ? r.hints : isObj(r.notes) && Number.isInteger(r.notes.hints) ? r.notes.hints : 0;     // version 3 kept it in notes
    out.jobs[id] = {
      slot: Number.isInteger(r.slot) && r.slot >= 0 && r.slot < SLOTS ? r.slot : 0,
      slots: r.slots.map((sl) => ({ sources: sl.sources ? { ...sl.sources } : null, result: isObj(sl.result) ? { ...sl.result } : null })),
      solved: !!r.solved, skipped: !!r.skipped,
      hints: Math.max(0, hints),
      ...(isObj(r.accepted) ? { accepted: { ...r.accepted } } : {}),
    };
  }
  for (const [id, e] of Object.entries(v.library || {})) out.library[id] = { ...e, sources: { ...e.sources } };
  out.last = typeof v.last === 'string' ? v.last : null;
  if (s.version === VERSION) out.frames = normalizeFrames(v.frames);
  return out;
}
