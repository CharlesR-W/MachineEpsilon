// title.js — the title screen (ONBOARDING §1.1, §1.2): Start for a new player, Continue for a
// returning one. Shown once a session; ◂ Jobs goes to the board, never back here.
import * as store from './store.js';
import * as P from './progress.js';
import { h } from './format.js';
import { showManual } from './manual.js';

export class TitleScreen {
  constructor(app) {
    this.app = app;
    const fresh = store.isFresh();
    const first = P.campaign.jobs[0];
    const digits = first ? first.precision : 3;
    const link = (label, fn, attrs = {}) => h('button', { class: 'textlink', onclick: fn, ...attrs }, label);
    const card = h('div', { class: 'card title-card' },
      h('h1', { class: 'sr' }, 'MACHINE EPSILON. Bureau of Computation, 1958'),       // the picture carries the title
      h('p', {}, `You write programs for EPSILON, a computer that keeps every number to ${digits} significant digits. Clients send jobs such as “add up this column” or “solve these equations”, and each job checks your program on a set of test inputs.`));
    if (fresh) {
      card.append(
        h('button', { class: 'btn primary big', 'data-title': 'start', onclick: () => app.openJob((P.currentJob() || first).id) }, 'Start'),
        h('div', { class: 'links' },
          link('Skip the introduction (all controls shown from the start)', () => app.openJob(P.skipIntroduction().id), { 'data-title': 'skip' }),
          link('Choose a job (every job is open)', () => app.openBoard(), { 'data-title': 'board' }),
          link('Load a saved game…', () => app.importSave(), { 'data-title': 'load' }),
          link('The Bureau, 1958', () => showManual(app, 'bureau'), { 'data-title': 'story' })));
    } else {
      const job = P.continueTarget();
      card.append(
        h('button', { class: 'btn primary big', 'data-title': 'continue', onclick: () => (job ? app.openJob(job.id) : app.openBoard()) }, job ? `Continue: ${P.jobNo(job)} ${job.title}` : 'Continue'),
        h('div', { class: 'links' },
          link('Job board', () => app.openBoard(), { 'data-title': 'board' }),
          link('Settings', () => app.showSettings(), { 'data-title': 'settings' }),
          link('Load a saved game…', () => app.importSave(), { 'data-title': 'load' }),
          link('The Bureau, 1958', () => showManual(app, 'bureau'), { 'data-title': 'story' })));
    }
    this.root = h('div', { class: 'title-screen' }, card);
    app.mount(this.root);
    card.querySelector('.btn').focus();
  }
  destroy() {}
}
