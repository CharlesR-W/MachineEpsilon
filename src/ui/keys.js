// keys.js — the keyboard shortcuts (ONBOARDING §6.6). This table is the only definition:
// the key handler, the button labels, Menu → Keyboard and the manual's table all read it.
// Every shortcut is an F-key or a chord with Ctrl or Alt, so all of them work while the
// editor has focus and none can type into it. No DOM here; node tests import this file.

/**
 * @typedef {Object} KeyAction
 * @property {string} id      action name the job screen understands
 * @property {string} label   what it does, as shown in Menu → Keyboard
 * @property {string[]} keys  chords; the first F-key is the one printed on the button
 * @property {?string} ui     unlock id (src/ui/unlocks.js) of the control; the shortcut does nothing while it is hidden
 */
/** @type {ReadonlyArray<KeyAction>} */
export const KEYS = Object.freeze([
  { id: 'run', label: 'RUN (STOP while running)', keys: ['Ctrl+Enter', 'F5'], ui: 'run' },
  { id: 'step', label: 'STEP: run one statement', keys: ['Ctrl+Shift+Enter', 'F10'], ui: 'step' },
  { id: 'fast', label: 'FAST: check every deck without animation', keys: ['F6', 'F9'], ui: 'fast' },
  { id: 'stop', label: 'STOP', keys: ['Esc'], ui: null },
  { id: 'deck-prev', label: 'Load the previous deck', keys: ['Alt+ArrowUp'], ui: 'deck-load' },
  { id: 'deck-next', label: 'Load the next deck', keys: ['Alt+ArrowDown'], ui: 'deck-load' },
  { id: 'view-value', label: 'Memory view: VALUE', keys: ['Alt+V'], ui: 'drift' },
  { id: 'view-drift', label: 'Memory view: DRIFT', keys: ['Alt+D'], ui: 'drift' },
  { id: 'view-log', label: 'Memory view: LOG', keys: ['Alt+L'], ui: 'log' },
  { id: 'pane-view', label: 'Pictures: show them, then the next one', keys: ['Alt+P'], ui: 'views' },
  { id: 'pane-mem', label: 'Back to memory (low windows)', keys: ['Alt+M'], ui: 'views' },
  { id: 'manual', label: 'Open the manual', keys: ['F1'], ui: 'manual' },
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

/** The short key printed on a button: the action's first F-key, else its first chord. */
export function keyHint(id) {
  const k = BY_ID[id];
  if (!k) return '';
  return pretty(k.keys.find((c) => /^F\d+$/.test(c)) || k.keys[0]);
}

/** Every chord of an action, for tooltips: "Ctrl+Enter or F5". */
export function keyList(id) {
  const k = BY_ID[id];
  return k ? k.keys.map(pretty).join(' or ') : '';
}

/** Rows for Menu → Keyboard and the manual: [[label, 'Ctrl+Enter, F5'], …], limited to visible controls. */
export function keyRows(visible = () => true) {
  return KEYS.filter((k) => !k.ui || visible(k.ui)).map((k) => [k.label, k.keys.map(pretty).join(', ')]);
}

/** The same table as HTML (for the manual's console section). */
export function keysTableHtml(visible) {
  return `<table class="keys"><tbody>${keyRows(visible).map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('')}</tbody></table>`;
}
