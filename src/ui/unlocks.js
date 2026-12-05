// unlocks.js — which console controls a player has earned (ONBOARDING.md §2, §3.5).
// Data plus pure functions; no DOM, no save access. Contract: docs/rework/INTERFACES.md §3.
//
// Every gated element carries data-ui="<id>" (the coach-mark anchor; one per id) or
// data-ui-gate="<id>" (further elements hidden by the same id, never anchors).
// Note texts are the ONBOARDING §2.2 drafts; the UI agent owns their final wording (STYLE.md).

/**
 * data-ui ids that are always visible (present from 0.0). They are valid `point` targets
 * and valid arguments to uiVisible(), which returns true for them.
 */
export const ALWAYS_VISIBLE = Object.freeze([
  'card',     // job card: number, title, task, given, accepted when, client line
  'editor',   // editor, line numbers, routine heading, inline compile errors
  'memory',   // MEMORY panel: arrays and variables as cells, read/write flashes
  'digits',   // the "3 significant digits" label under memory
  'run',      // RUN (STOP while running)
  'result',   // result line and result panel
  'menu',     // Menu (settings, save, sound; Manual entry is gated by 'manual')
  'notes',    // notes column
]);

/**
 * @typedef {Object} Unlock
 * @property {string} id         data-ui id of the gated control(s)
 * @property {string} [at]       job id: visible once the player has opened this job or any later one
 * @property {string} [on]       trigger name (UNLOCK_TRIGGERS) for event-driven unlocks; exactly one of at/on
 * @property {?string} note      one-sentence HTML note for "New in this job" and the tooltip; null = none
 * @property {string} [noteIfSkipped]  replaces `note` when the job that issues the routine in {routine} was skipped
 * @property {string} [anchor]   data-ui id that receives the coach mark, when it is not `id` itself
 * @property {boolean} [quiet]    the note is a tooltip and a dialog text only: no "New in this job" entry, no coach mark
 * @property {boolean} [reserved] placeholder for a feature not built yet: never visible, never unlocked
 */

/** Event unlocks that existed when version-1 saves were migrated; later ones are introduced to everyone. */
export const LEGACY_EVENT_UNLOCKS = Object.freeze(['zoom', 'pin', 'natives']);

/** @type {ReadonlyArray<Unlock>} in campaign order of first appearance */
export const UNLOCKS = Object.freeze([
  // ---- 0.1 TOTAL
  { id: 'decks', at: 'total', note: 'Each job is checked on several decks: sets of test inputs. RUN runs the deck in memory first, then the others. If one fails, it is loaded so you can look at it.' },
  { id: 'hints', at: 'total', note: 'Hints get more specific one at a time; opening one costs nothing.' },
  { id: 'jobs', at: 'total', note: '◂ Jobs lists every job. All of them are open; the next one in order is outlined.' },
  { id: 'manual', at: 'total', note: null }, // introduced by the 0.1 syntax box ("The manual (F1) lists the whole order code.")
  { id: 'skip', at: 'total', note: null }, // kept for old saves and checks: every job is open, so nothing is drawn for it
  // ---- 0.2 PRODUCT
  { id: 'step', at: 'product', note: 'STEP runs one statement and stops; the highlighted line is the next to run.' },
  { id: 'tape', at: 'product', note: 'The tape lists each arithmetic operation: the exact result, the 3-digit number stored, and the cost, as in 2.50 × 1.11 = 2.775 → 2.78.' },
  // ---- 0.3 TABLE
  { id: 'deck-load', at: 'table', anchor: 'decks', note: 'Click a deck to load its inputs into memory without running anything.' },
  // ---- 0.4 SMALL DIFFERENCE
  { id: 'drift', at: 'small-difference', note: 'DRIFT colours each number by how far rounding has moved it from the same program run without rounding: pale means close, red means no digit is right.' },
  { id: 'error', at: 'small-difference', note: 'ERROR is the worst deck\'s error divided by the error the card allows; 1 or less passes.' },
  // ---- 0.5 LEDGER (★; a player who skips it gets these on the next job opened, by the index rule)
  { id: 'cycles', at: 'ledger', note: 'Each operation costs cycles (+ − × 1, ÷ 4, sqrt 8). The top bar counts them for the deck in memory; the card says when a job limits them.' },
  // ---- 1.1 TRIANGLE
  { id: 'library', at: 'triangle', note: 'Accepted routines go into your library; later jobs call them and pay their TIME and ERROR.' },
  { id: 'mask', at: 'triangle', anchor: 'memory', note: 'Only part of {maskArrays} is stored. The cells left out are not drawn, and reading one stops the machine.' },
  // ---- 1.2 LOWER
  { id: 'figures', at: 'lower', note: 'TIME is the number of cycles over all decks. SIZE is the number of statements. Neither has a limit here; the Bureau\'s figures are there to beat if you want to.' },
  { id: 'fast', at: 'lower', note: 'FAST checks every deck without animation; the slider sets RUN\'s speed.' },
  // ---- 1.3 ELIMINATE
  { id: 'callable', at: 'eliminate', note: 'You may call {routine}, your routine from {owner}. Click its name to read it.',
    noteIfSkipped: 'You may call {routine}. You have not solved {owner} yet, so the Bureau\'s sealed routine stands in; solve {owner} to use your own.' },
  { id: 'call-line', at: 'eliminate', note: 'While a routine you called is running, the line above memory shows where it was called from. Click that line to see the caller\'s variables.' },
  { id: 'board-lines', at: 'eliminate', note: 'Lines show routines used by later jobs.' }, // shown on the board, not the job screen
  // ---- 1.4 ZERO
  { id: 'slots', at: 'zero', note: 'Slots A, B and C hold three versions of this program. Your first accepted version goes into the library; to use a later one instead, press Pin this version on the result panel.' },
  { id: 'breakpoints', at: 'zero', anchor: 'editor', note: 'Click a line number to set a breakpoint; RUN stops there. FAST does not.' },
  // ---- 1.5 SMALL PIVOT
  { id: 'immediate', at: 'small-pivot', note: 'Type an expression on the immediate line and press Enter to work it out on the machine; try 1.0 + 10000.0.' },
  { id: 'log', at: 'small-pivot', note: 'LOG colours each number by its order of magnitude, so 0.0001 among numbers near 1 stands out.' },
  // ---- 1.6 STANDING ORDER
  { id: 'tabs', at: 'standing-order', note: 'This job has {routineCount} routines, {routines}; each has a tab.' },
  { id: 'int-arrays', at: 'standing-order', anchor: 'memory', note: '{intArrays} holds whole numbers only; {scratchArrays} is scratch space, set to zero at the start of each deck.' },
  // ---- 5.1 DOMINANT
  { id: 'live-check', at: 'dominant', anchor: 'result', note: 'While paused, the check shows what ERROR would be if the routine stopped now.' },
  // ---- 6.1 RELAX
  { id: 'fields', at: 'relax', anchor: 'memory', note: '{fieldArray} is drawn as a {fieldShape} plate, one cell per entry, coloured by value.' },
  // ---- event-driven
  { id: 'zoom', on: 'array-too-large', note: 'Large arrays are drawn small; − and + change the size, and hovering a cell shows its number.' },
  { id: 'pin', on: 'pin-offered', anchor: 'result', note: 'This accepted version of {routine} differs from the one in your library; the table shows how their TIME, SIZE and ERROR compare. Pin it to put it in the library. Jobs that call {routine} are then marked for re-checking.' },
  { id: 'natives', on: 'natives-job', anchor: 'card', note: '{native} is a Bureau routine you cannot read. The card gives its cost in cycles.' },
  { id: 'views', on: 'views-job', note: 'This job draws pictures from memory: {viewTitles}. A picture is redrawn each time the machine stops. It has no part in the check.' },
  // ---- the drum (Track 10): the fast store's lines, and their marks on the memory grid
  { id: 'memory-hierarchy', on: 'store-job', anchor: 'views', note: 'Memory is on a drum. The machine keeps {storeLines} lines of {storeWords} cells in its fast store; touching a cell whose line is not there costs {storeMiss} cycles. The Store picture lists the lines held now.' },
].map((u) => Object.freeze(u)));

/**
 * Triggers for event-driven unlocks (`on`). The UI calls unlocksForTrigger(name) when the
 * condition first holds and adds the returned ids to save.ui.unlocked.
 */
export const UNLOCK_TRIGGERS = Object.freeze({
  'array-too-large': 'an array in memory cannot be drawn at full size in its panel',
  'pin-offered': 'a version of a library routine is accepted that differs from the pinned one',
  'natives-job': 'a job that declares `natives` is opened',
  'views-job': 'a job that declares `views` is opened',
  'store-job': 'a job with a `store` cost model is opened',
});

export const UNLOCK_BY_ID = Object.freeze(Object.fromEntries(UNLOCKS.map((u) => [u.id, u])));

/** Does this unlock get a "New in this job" entry and a coach mark? */
export const hasNote = (id) => !!(UNLOCK_BY_ID[id] && UNLOCK_BY_ID[id].note && !UNLOCK_BY_ID[id].quiet);

/** Every valid data-ui id: always-visible ones plus gated ones (reserved excluded). */
export const UI_IDS = Object.freeze([...ALWAYS_VISIBLE, ...UNLOCKS.filter((u) => !u.reserved).map((u) => u.id)]);

const ALWAYS = new Set(ALWAYS_VISIBLE);

/**
 * Is the control with this data-ui id shown?
 * @param {string} id
 * @param {{unlocked?: string[]}} progress  save.ui (only `unlocked` is read)
 * @param {{showAllControls?: boolean}} settings  save.settings
 * @returns {boolean}
 * @throws on an unknown id (a typo in a data-ui attribute or a `point`)
 */
export function uiVisible(id, progress, settings) {
  if (ALWAYS.has(id)) return true;
  const u = UNLOCK_BY_ID[id];
  if (!u) throw new Error(`uiVisible: unknown ui id '${id}'`);
  if (u.reserved) return false;
  if (settings && settings.showAllControls) return true;
  return !!(progress && Array.isArray(progress.unlocked) && progress.unlocked.includes(id));
}

/**
 * Ids earned by having opened `jobId`: every scheduled unlock whose `at` job comes at or before
 * `jobId` in `order` (job ids in campaign order, optional jobs included). An `at` job missing
 * from `order` (e.g. the dev fixture) never unlocks by schedule. Unknown jobId gives [].
 * @param {string} jobId
 * @param {string[]} order
 * @returns {string[]} in UNLOCKS order
 */
export function unlocksThrough(jobId, order) {
  const idx = order.indexOf(jobId);
  if (idx < 0) return [];
  return UNLOCKS.filter((u) => u.at && !u.reserved && order.indexOf(u.at) >= 0 && order.indexOf(u.at) <= idx).map((u) => u.id);
}

/** Ids unlocked by an event trigger (UNLOCK_TRIGGERS). @throws on an unknown trigger. */
export function unlocksForTrigger(trigger) {
  if (!Object.hasOwn(UNLOCK_TRIGGERS, trigger)) throw new Error(`unknown unlock trigger '${trigger}'`);
  return UNLOCKS.filter((u) => u.on === trigger).map((u) => u.id);
}

/** The data-ui id that gets the coach mark for an unlock id. */
export const anchorOf = (id) => (UNLOCK_BY_ID[id] && UNLOCK_BY_ID[id].anchor) || id;

/**
 * Is `point` a valid coach-mark target? A data-ui id from UI_IDS, or `deck:<name>` for one of
 * the job's deck names (pass them when known; without them any non-empty name is accepted).
 */
export function isPointTarget(point, deckNames) {
  if (typeof point !== 'string') return false;
  if (point.startsWith('deck:')) {
    const name = point.slice(5);
    return deckNames ? deckNames.includes(name) : name.length > 0;
  }
  return UI_IDS.includes(point);
}

/** Replace {name} placeholders in a note from `vars`; unknown placeholders are left as written. */
export function fillNote(text, vars) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
}
