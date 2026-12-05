// save-format.js — the shape of the save, its validation, and migrations from older versions
// (ONBOARDING §3.5, PLAN "Save migration"). No DOM and no storage: store.js calls this for the
// local save and for imported files, and node tests import it directly.
import { LEGACY_EVENT_UNLOCKS, unlocksThrough } from './unlocks.js';

export const VERSION = 3;
export const SLOTS = 3;
export const DEFAULT_SPEED = 2;       // index into the job screen's SPEEDS (5 statements a second)

export function blank() {
  return {
    version: VERSION,
    settings: { sound: false, speed: DEFAULT_SPEED, view: 'value', showAllControls: false, guidedSteps: true, theme: 'auto' },
    // unlocked: ui ids earned; introduced: ids whose note has been shown; syntaxSeen: syntax item
    // ids shown in a "New in this job" box; reached: index of the furthest job opened (-1: none)
    ui: { unlocked: [], introduced: [], syntaxSeen: [], reached: -1 },
    jobs: {}, library: {}, archivedLibrary: {}, seen: { chapters: [] }, last: null,
  };
}

export function blankJob() {
  return {
    slot: 0, slots: Array.from({ length: SLOTS }, () => ({ sources: null, result: null })),
    solved: false, skipped: false, ran: false,
    // step: guided steps completed; texts: their wording as it stood when each was completed;
    // tips: tips shown; hints: hints opened; fresh: unlock notes first shown on this job and still unread
    notes: { step: 0, tips: [], hints: 0, texts: [], fresh: [] },
    // what was on screen: the deck loaded, and the hash of the program whose finished check was showing ('' = none)
    view: { deck: 0, checked: '' },
  };
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const strings = (a) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string'))] : []);
const resultCopy = (r) => ({ ...r, ...(r.oldCode !== undefined ? { oldCode: r.oldCode === true } : {}) });

/**
 * Check a parsed save (version 1, 2 or 3) and return a normalised version-3 copy. Throws when the
 * object is not a usable save.
 * @param {*} s        the parsed JSON
 * @param {?{order: string[], syntax: Object<string, string[]>}} info  the campaign: job ids in
 *        campaign order, and each job's syntax item ids. Needed to migrate a version-1 save.
 */
export function normalize(s, info = null) {
  const bad = (why) => { throw new Error(`not a usable MACHINE EPSILON save: ${why}`); };
  if (!isObj(s) || ![1, 2, 3].includes(s.version)) bad('version 1, 2 or 3 expected');
  if (!isObj(s.jobs)) bad('no job records');
  const v1 = s.version === 1;
  const out = blank();
  const st = isObj(s.settings) ? s.settings : {};
  out.settings = {
    sound: !!st.sound,
    speed: !v1 && Number.isInteger(st.speed) && st.speed >= 0 ? st.speed : DEFAULT_SPEED,   // the speed scale changed in version 2
    view: ['value', 'drift', 'log'].includes(st.view) ? st.view : 'value',
    showAllControls: !!st.showAllControls,
    guidedSteps: st.guidedSteps !== false,
    theme: ['auto', 'light', 'dark'].includes(st.theme) ? st.theme : 'auto',
  };
  for (const [id, r] of Object.entries(s.jobs)) {
    if (!isObj(r) || !Array.isArray(r.slots) || r.slots.length !== SLOTS) bad(`job ${id}`);
    const slots = r.slots.map((sl, k) => {
      if (!isObj(sl)) bad(`job ${id} slot ${k}`);
      const src = sl.sources;
      if (src !== null && src !== undefined && (!isObj(src) || Object.values(src).some((t) => typeof t !== 'string'))) bad(`job ${id} slot ${k} sources`);
      return { sources: src ? { ...src } : null, result: isObj(sl.result) ? resultCopy(sl.result) : null };
    });
    const n = isObj(r.notes) ? r.notes : {};
    const memos = Array.isArray(r.memos) ? r.memos.filter(Number.isInteger).length : 0;    // version 1: opened memos
    out.jobs[id] = {
      slot: Number.isInteger(r.slot) && r.slot >= 0 && r.slot < SLOTS ? r.slot : 0, slots,
      solved: !!r.solved, skipped: !!r.skipped,
      ran: v1 ? slots.some((sl) => sl.result) : !!r.ran,
      notes: {
        step: Number.isInteger(n.step) && n.step >= 0 ? n.step : 0,
        tips: strings(n.tips),
        hints: Number.isInteger(n.hints) && n.hints >= 0 ? n.hints : memos,
        texts: Array.isArray(n.texts) ? n.texts.map((t) => (typeof t === 'string' ? t : '')) : [],
        fresh: strings(n.fresh),
      },
      view: { deck: isObj(r.view) && Number.isInteger(r.view.deck) && r.view.deck >= 0 ? r.view.deck : 0, checked: isObj(r.view) && typeof r.view.checked === 'string' ? r.view.checked : '' },
      ...(isObj(r.accepted) ? { accepted: resultCopy(r.accepted) } : {}),
    };
  }
  for (const key of ['library', 'archivedLibrary']) {
    if (s[key] !== undefined && !isObj(s[key])) bad(key);
    for (const [id, e] of Object.entries(s[key] || {})) {
      if (!isObj(e) || !isObj(e.sources) || Object.values(e.sources).some((t) => typeof t !== 'string') || !Number.isInteger(e.version)) bad(`${key} entry ${id}`);
      out[key][id] = { ...e, sources: { ...e.sources } };
    }
  }
  out.seen = { chapters: isObj(s.seen) && Array.isArray(s.seen.chapters) ? s.seen.chapters.filter(Number.isInteger) : [] };
  out.last = typeof s.last === 'string' ? s.last : null;
  if (v1) migrateV1(out, info);
  else {
    const ui = isObj(s.ui) ? s.ui : {};
    out.ui = { unlocked: strings(ui.unlocked), introduced: strings(ui.introduced), syntaxSeen: strings(ui.syntaxSeen), reached: Number.isInteger(ui.reached) ? ui.reached : -1 };
  }
  if (s.version < 3) migrateV2(out);
  return out;
}

/** Version 2 → 3: preserve the old order code as comments, never as executable routines. */
function migrateV2(save) {
  const notice = '# Written in the old order code, which counted from 1. Kept as comments; write the routine below.';
  for (const r of Object.values(save.jobs)) {
    for (const sl of r.slots) {
      if (sl.sources) for (const [name, text] of Object.entries(sl.sources)) {
        if (text.trim()) sl.sources[name] = notice + '\n' + text.split(/\r\n|\r|\n/).map((line) => line ? '# ' + line : '#').join('\n') + '\n\n';
      }
      if (sl.result) sl.result.oldCode = true;
    }
    if (r.accepted) r.accepted.oldCode = true;
    r.view.checked = '';
  }
  save.archivedLibrary = { ...save.archivedLibrary, ...save.library };
  save.library = {};
}

/** Has the player done anything in this job: accepted it, skipped it, or typed a program? */
const touched = (r) => r.solved || r.skipped || r.notes.hints > 0
  || r.slots.some((sl) => sl.result || (sl.sources && Object.values(sl.sources).some((t) => t.replace(/#[^\r\n]*/g, '').trim() !== '')));

/**
 * Version 1 → 2, in place. The campaign gained job 0.0 ADD and PRODUCT's decks changed.
 * - A profile with any work in it counts 0.0 ADD as done, so the new job never locks a chapter.
 * - ui.reached is the furthest job accepted or skipped plus the one after it, or the furthest job
 *   with a typed program; never the mere existence of a record (the board creates records).
 * - Unlocks, introduced notes and seen syntax are filled up to ui.reached: a returning player
 *   gets no flood of "new" notes. The event-driven unlocks count as seen too.
 * - PRODUCT's saved results are marked stale. Drafts are kept as they are.
 * - Every job is open whatever the save says, so the chapters inserted since version 1 (5 and 6)
 *   lock nothing: a player who was in the old last chapter finds it open, and nothing new is marked done.
 */
function migrateV1(save, info) {
  const order = (info && info.order) || [];
  const recs = Object.entries(save.jobs);
  if (!recs.some(([, r]) => touched(r))) return;
  if (!(save.jobs.add && save.jobs.add.solved)) {       // also when this build has no job 'add'
    save.jobs.add = { ...(save.jobs.add || blankJob()), solved: true };
  }
  let reached = -1;
  for (const [id, r] of recs) {
    const i = order.indexOf(id);
    if (i < 0) continue;
    if (r.solved || r.skipped) reached = Math.max(reached, Math.min(i + 1, order.length - 1));
    else if (touched(r)) reached = Math.max(reached, i);
  }
  if (order.length) reached = Math.max(reached, Math.min(order.indexOf('add') + 1, order.length - 1), 0);
  const through = reached >= 0 ? unlocksThrough(order[reached], order) : [];
  const events = [...LEGACY_EVENT_UNLOCKS];      // not the event unlocks added since: those are new to every player
  save.ui = {
    unlocked: [...through, ...events], introduced: [...through, ...events],
    syntaxSeen: [...new Set(order.slice(0, reached + 1).flatMap((id) => (info.syntax && info.syntax[id]) || []))],
    reached,
  };
  const p = save.jobs.product;
  if (p) {
    for (const sl of p.slots) if (sl.result) sl.result.stale = true;
    if (p.accepted) p.accepted.stale = true;
    if (save.library.product) save.library.product = { ...save.library.product, figures: null };     // measured on the old decks
  }
}
