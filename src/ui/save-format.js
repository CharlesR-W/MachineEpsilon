// save-format.js — the shape of the save and its validation. No DOM and no storage: store.js
// calls this for the local save and for imported files, and node tests import it directly.
// A version-3 save goes through migrateV3toV4 (save-migrate-v4.js) first; older versions are refused.
import { migrateV3toV4 } from './save-migrate-v4.js';

export const VERSION = 4;
export const SLOTS = 3;

export function blank() {
  return {
    version: VERSION,
    settings: { sound: false, view: 'value', indices: false, theme: 'auto' },
    // reached: index of the furthest job opened (-1: none); chapter: the chapter shown on the board
    ui: { reached: -1, chapter: null },
    jobs: {}, library: {}, last: null,
  };
}

export function blankJob() {
  return {
    slot: 0, slots: Array.from({ length: SLOTS }, () => ({ sources: null, result: null })),
    solved: false, skipped: false,
    hints: 0,            // hints opened
  };
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const strMap = (x) => isObj(x) && Object.values(x).every((t) => typeof t === 'string');

/** Throw unless `s` has the structure every version shares (job records with three slots, a library). */
function checkShape(s) {
  const bad = (why) => { throw new Error(`not a usable MACHINE EPSILON save: ${why}`); };
  if (!isObj(s) || ![3, VERSION].includes(s.version)) bad(`version 3 or ${VERSION} expected`);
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

/**
 * Check a parsed save (version 3 or 4) and return a normalised version-4 copy. Throws when the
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
    checkShape({ ...v, version: VERSION });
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
  return out;
}
