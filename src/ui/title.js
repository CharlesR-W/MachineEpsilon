// title.js — the title screen: the game's name (on the picture), two sentences, Start or Continue.
// Shown once a session; ‹ Jobs goes to the board, never back here.
import * as store from './store.js';
import * as P from './progress.js';
import { h } from './format.js';

export class TitleScreen {
  constructor(app) {
    const first = P.campaign.jobs[0];
    const digits = first ? first.precision : 3;
    const job = store.isFresh() ? (P.currentJob() || first) : P.continueTarget();
    const card = h('div', { class: 'card title-card' },
      h('h1', { class: 'sr' }, 'MACHINE EPSILON'),       // the picture carries the title
      h('p', {}, `It is 1958. The Bureau's new computer keeps every number to ${digits} significant digits, and you write its programs in Python.`),
      store.isFresh()
        ? h('button', { class: 'btn primary big', 'data-title': 'start', onclick: () => app.openJob(job.id) }, 'Start')
        : h('button', { class: 'btn primary big', 'data-title': 'continue', onclick: () => (job ? app.openJob(job.id) : app.openBoard()) }, job ? `Continue: ${P.jobNo(job)} ${job.title}` : 'Continue'));
    this.root = h('div', { class: 'title-screen' }, card);
    app.mount(this.root);
    card.querySelector('.btn').focus();
  }
  destroy() {}
}
