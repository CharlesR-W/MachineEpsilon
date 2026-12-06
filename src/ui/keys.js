// keys.js — the keyboard shortcuts. This table is the only definition: the key handler, the
// buttons' tooltips and the manual's table all read it. Every shortcut is an F-key or a chord
// with Ctrl or Alt, so all of them work while the editor has focus and none can type into it.
// No DOM here; node tests import this file.

/**
 * @typedef {Object} KeyAction
 * @property {string} id      action name the job screen understands
 * @property {string} label   what it does, as the manual lists it
 * @property {string[]} keys  chords
 */
/** @type {ReadonlyArray<KeyAction>} */
export const KEYS = Object.freeze([
  { id: 'run', label: 'Run (Continue when paused, Stop while running)', keys: ['Ctrl+Enter', 'F5'] },
  { id: 'step', label: 'Step: run one statement', keys: ['Ctrl+Shift+Enter', 'F10'] },
  { id: 'reset', label: 'Reset', keys: ['Ctrl+Shift+Backspace'] },
  { id: 'stop', label: 'Stop', keys: ['Esc'] },
  { id: 'test-prev', label: 'Select the previous test', keys: ['Alt+ArrowUp'] },
  { id: 'test-next', label: 'Select the next test', keys: ['Alt+ArrowDown'] },
  { id: 'view-value', label: 'Memory: values', keys: ['Alt+V'] },
  { id: 'view-drift', label: 'Memory: drift', keys: ['Alt+D'] },
  { id: 'manual', label: 'Open the manual', keys: ['F1'] },
].map((k) => Object.freeze(k)));

const BY_ID = Object.fromEntries(KEYS.map((k) => [k.id, k]));

function parse(chord) {
  const parts = chord.split('+');
  const key = parts.pop();
  return { key, ctrl: parts.includes('Ctrl'), alt: parts.includes('Alt'), shift: parts.includes('Shift') };
}
const CHORDS = KEYS.flatMap((k) => k.keys.map((c) => ({ id: k.id, ...parse(c) })));

/** The key a KeyboardEvent stands for, in the table's spelling. Letters come from `code`, so Alt+V works on any layout. */
function eventKey(e) {
  if (e.key === 'Escape') return 'Esc';
  if (/^Key[A-Z]$/.test(e.code || '')) return e.code.slice(3);
  return e.key;
}

/**
 * The action a keydown event asks for, or null.
 * @param {{key: string, code?: string, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean, metaKey?: boolean}} e
 * @returns {?string} a KEYS id
 */
export function matchKey(e) {
  if (e.metaKey) return null;
  const key = eventKey(e);
  for (const c of CHORDS) {
    if (c.key === key && c.ctrl === !!e.ctrlKey && c.alt === !!e.altKey && c.shift === !!e.shiftKey) return c.id;
  }
  return null;
}

/** F-keys the browser would act on itself (reload, caret browsing…): always swallowed on the job screen. */
export const SWALLOW = Object.freeze(['F1', 'F5', 'F6', 'F9', 'F10']);

const pretty = (chord) => chord.replace('ArrowUp', '↑').replace('ArrowDown', '↓');

/** Every chord of an action, for tooltips: "Ctrl+Enter or F5". */
export function keyList(id) {
  const k = BY_ID[id];
  return k ? k.keys.map(pretty).join(' or ') : '';
}

/** Rows for the manual: [[label, 'Ctrl+Enter, F5'], …]. */
export function keyRows() {
  return KEYS.map((k) => [k.label, k.keys.map(pretty).join(', ')]);
}

/** The same table as HTML. */
export function keysTableHtml() {
  return `<table class="keys"><tbody>${keyRows().map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('')}</tbody></table>`;
}
