// manual-sections.js — link targets in the manual. Kept apart from manual.js so node tests can
// import it (manual.js needs the browser).
// The manual has three parts (manual-text.js): 'machine', 'python', 'rules'. The older section
// ids are still accepted by showManual(app, id), and by the `manual` field of the version-1
// curriculum's syntax items, and lead to the part that now covers them. Step F removes them.

/** The parts of the manual, in order. */
export const MANUAL_PARTS = Object.freeze(['machine', 'python', 'rules']);

/** Older section id → the part that covers it. */
export const LEGACY_PART = Object.freeze({
  bureau: 'machine', intro: 'machine', numbers: 'machine', shadow: 'machine', timing: 'machine', acc: 'machine',
  sheet: 'python', names: 'python', arith: 'python', arrays: 'python', control: 'python', builtins: 'python',
  calls: 'python', vector: 'python', faults: 'python',
  console: 'rules', scoring: 'rules', bulletins: 'rules',
});

/** Every id showManual accepts: the parts, then the older ids. */
export const MANUAL_SECTION_IDS = Object.freeze([...MANUAL_PARTS, ...Object.keys(LEGACY_PART)]);

/** The part an id leads to, or null. */
export const partOf = (id) => (MANUAL_PARTS.includes(id) ? id : LEGACY_PART[id] || null);
