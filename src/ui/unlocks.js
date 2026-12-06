// unlocks.js — LEGACY, kept only for test/curriculum-ch00-ch01.test.js, which checks the
// `point` of the old guided steps in the job files. The game no longer unlocks controls or
// points at them (docs/redesign/PLAN.md §2.3). Step F deletes this file together with the
// `notes` fields of the jobs.

const LEGACY_POINTS = Object.freeze(['card', 'editor', 'memory', 'run', 'result', 'decks', 'hints', 'jobs', 'manual', 'skip',
  'step', 'tape', 'deck-load', 'drift', 'error', 'cycles', 'library', 'mask', 'figures', 'fast', 'callable', 'call-line',
  'slots', 'breakpoints', 'immediate', 'log', 'tabs', 'int-arrays', 'live-check', 'fields', 'zoom', 'pin', 'natives', 'views',
  'memory-hierarchy']);

/** Was `point` a valid target of an old guided step? */
export function isPointTarget(point, deckNames) {
  if (typeof point !== 'string') return false;
  if (point.startsWith('deck:')) {
    const name = point.slice(5);
    return deckNames ? deckNames.includes(name) : name.length > 0;
  }
  return LEGACY_POINTS.includes(point);
}
