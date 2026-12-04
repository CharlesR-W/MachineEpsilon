// manual-sections.js — the manual's section ids, as link targets (docs/rework/INTERFACES.md §4).
// Kept apart from manual.js so node tests can import it (manual.js needs the browser save).
// These ids are frozen: manual text may change, ids may not. test/interfaces.test.js checks
// that this list matches the SECTIONS in manual.js.

/** Ids accepted by showManual(app, id) and by a syntax item's `manual` field. */
export const MANUAL_SECTION_IDS = Object.freeze([
  'bureau', 'intro', 'numbers', 'shadow',
  'sheet', 'names', 'arith', 'arrays', 'control', 'builtins', 'calls', 'vector', 'acc', 'timing', 'faults',
  'console', 'scoring',
  'bulletins',
]);
