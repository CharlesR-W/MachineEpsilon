// title.js — the title screen: the game's name (on the picture), one or two sentences, Start or Continue.
// Shown once a session; ‹ Jobs goes to the board, never back here. The typed game (?typed) keeps its
// own sentence and its own Continue rule.
import * as store from './store.js';
import * as P from './progress.js';
import * as game from './frames-game.js';
import { mainLine, textOf, frameJob, publishedList } from './frames-adapter.js';
import { h } from './format.js';

export class TitleScreen {
  constructor(app) {
    const { sentence, start, cont } = game.typed ? typedTitle() : framesTitle();
    const fresh = store.isFresh();
    // the picture carries the title; where a narrow window crops it, the picture is cut below it and this
    // plate shows it instead (main.css, max-aspect-ratio). Elsewhere it is read only by a screen reader.
    const head = h('header', { class: 'card title-head' },
      h('h1', {}, h('span', {}, 'MACHINE'), ' ', h('span', {}, 'EPSILON')),
      h('p', { class: 'title-sub' }, 'BUREAU OF COMPUTATION · 1958'));
    const card = h('div', { class: 'card title-card' },
      h('p', {}, sentence),
      fresh
        ? h('button', { class: 'btn primary big', 'data-title': 'start', onclick: () => (start ? app.openJob(start) : app.openBoard()) }, 'Start')
        : h('button', { class: 'btn primary big', 'data-title': 'continue', onclick: () => (cont ? app.openJob(cont.id) : app.openBoard()) }, cont ? `Continue: ${cont.label}` : 'Continue'));
    this.root = h('div', { class: 'title-screen' }, head, card);
    app.mount(this.root);
    card.querySelector('.btn').focus();
  }
  destroy() {}
}

/** The old game: Python, its first job's digits, its own Continue. */
function typedTitle() {
  const first = P.campaign.jobs[0];
  const digits = digitRange(P.campaign.jobs.map((j) => j.precision));
  const job = store.isFresh() ? (P.currentJob() || first) : P.continueTarget();
  return {
    sentence: `It is 1958. You write programs in Python for the Bureau's new computer, which keeps only ${digits} significant digits of each number, set by the job.`,
    start: job?.id, cont: job ? { id: job.id, label: `${P.jobNo(job)} ${job.title}` } : null,
  };
}

/** The Frames game: the first main-line job starts it; Continue is game.resume(), or the board when every job is accepted. */
function framesTitle() {
  const first = mainLine()[0];
  const digits = digitRange(publishedList().filter((e) => !e.hidden && e.frames !== false).map((e) => textOf(frameJob(e.id)).digits));
  const next = store.isFresh() ? null : game.resume();
  return {
    sentence: `It is 1958. You build programs for the Bureau's new computer, which keeps only ${digits} significant digits of each number: each job's top bar says how many.`,
    start: first?.id, cont: next ? { id: next.id, label: game.label(next.id) } : null,
  };
}

/** "3 to 7" (the fewest and the most digits a job keeps), or "3" when every job keeps the same. */
function digitRange(ds) {
  const d = ds.filter(Number.isFinite);
  if (!d.length) return '3';
  const lo = Math.min(...d), hi = Math.max(...d);
  return lo === hi ? `${lo}` : `${lo} to ${hi}`;
}
