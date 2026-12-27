// title.js — the title screen: the game's name (on the picture), one or two sentences, Start or Continue.
// Shown once a session; ‹ Jobs goes to the board, never back here. The typed game (?typed) keeps its
// own sentence and its own Continue rule.
import * as store from './store.js';
import * as P from './progress.js';
import * as game from './frames-game.js';
import { mainLine, textOf } from './frames-adapter.js';
import { h } from './format.js';

export class TitleScreen {
  constructor(app) {
    const { sentence, start, cont } = game.typed ? typedTitle() : framesTitle();
    const fresh = store.isFresh();
    const card = h('div', { class: 'card title-card' },
      h('h1', { class: 'sr' }, 'MACHINE EPSILON'),       // the picture carries the title
      h('p', {}, sentence),
      fresh
        ? h('button', { class: 'btn primary big', 'data-title': 'start', onclick: () => (start ? app.openJob(start) : app.openBoard()) }, 'Start')
        : h('button', { class: 'btn primary big', 'data-title': 'continue', onclick: () => (cont ? app.openJob(cont.id) : app.openBoard()) }, cont ? `Continue: ${cont.label}` : 'Continue'));
    this.root = h('div', { class: 'title-screen' }, card);
    app.mount(this.root);
    card.querySelector('.btn').focus();
  }
  destroy() {}
}

/** The old game: Python, its first job's digits, its own Continue. */
function typedTitle() {
  const first = P.campaign.jobs[0];
  const digits = first ? first.precision : 3;
  const job = store.isFresh() ? (P.currentJob() || first) : P.continueTarget();
  return {
    sentence: `It is 1958. The Bureau's new computer keeps every number to ${digits} significant digits, and you write its programs in Python.`,
    start: job?.id, cont: job ? { id: job.id, label: `${P.jobNo(job)} ${job.title}` } : null,
  };
}

/** The Frames game: the first main-line job starts it; Continue is game.resume(), or the board when every job is accepted. */
function framesTitle() {
  const first = mainLine()[0];
  const digits = (first && textOf(first).digits) || 3;
  const next = store.isFresh() ? null : game.resume();
  return {
    sentence: `It is 1958. The Bureau's new computer keeps every number to ${digits} significant digits, and you build its programs.`,
    start: first?.id, cont: next ? { id: next.id, label: game.label(next.id) } : null,
  };
}
