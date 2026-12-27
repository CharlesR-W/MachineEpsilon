// tests.js — the tests bar: a dot per test, the shown test's outcome, "Run all tests" (a run that never holds
// the page: judgeAll works in slices and can be stopped), the slot's figures and, once accepted, what is next.
import { h, fmtInt, fmtErr } from '../format.js';
import * as store from '../store.js';
import * as game from '../frames-game.js';
import { judgeAll, testsFor, targetsOf, sizeOf, savedFrom, textOf } from '../frames-adapter.js';

import { sound } from '../audio.js';

/** No step anywhere: blocks without steps do nothing yet, so there is nothing to run. */
const stepsIn = (orders) => orders.some((t) => (typeof t === 'string' ? true : stepsIn(t.orders || [])));
const isEmpty = (program) => !Object.values(program).some((sheet) => stepsIn(sheet));

const STATE_WORD = { 'not-run': 'not run yet', passed: 'passed', failed: 'failed', running: 'running' };

export class TestsBar {
  constructor(screen) {
    this.s = screen;
    this.job = screen.job;
    this.tests = testsFor(this.job);
    this.targets = targetsOf(this.job);
    this.text = textOf(this.job);
    this.listOpen = false;
    this.run = null;         // { signal, done } while every test runs
    this.after = null;       // what the last run of this visit returned (pins, rechecks)
    this.el = h('section', { class: 'card fr-tests', 'aria-label': 'Tests' });
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.programChanged();
  }
  /** The program changed: every test is unknown again. */
  programChanged() {
    this.states = this.tests.map(() => ({ state: 'not-run', message: '' }));
    this.live = null;
    this.after = null;
    if (this.run) { this.stop(); this.run = null; }   // a run of the old program records nothing
    this.render();
  }
  /**
   * The shown test's own run (the TestView) is over. While the player is still building this is only
   * "so far", drawn in muted ink: red is kept for the results of Run all tests.
   */
  setLive(view) {
    if (view.cancelled) return;
    this.live = isEmpty(view.program) ? null   // an empty program has nothing to say yet
      : view.fault ? { index: view.index, ok: false, message: view.fault.message }
      : view.verdict ? { index: view.index, ok: view.verdict.ok, message: view.verdict.message }
      : view.error ? { index: view.index, ok: false, message: 'This test could not be run.' } : null;
    if (!this.run) this.render();
  }

  onClick(e) {
    const t = e.target;
    const dot = t.closest('[data-test]');
    if (dot) { this.s.setTest(+dot.dataset.test); return; }
    if (t.closest('[data-test-list]')) { this.listOpen = !this.listOpen; this.render(); return; }
    if (t.closest('[data-run]')) { if (this.run) this.stop(); else this.runAll(); return; }
    if (t.closest('[data-next]')) { const n = game.next(this.job.id); if (n) this.s.app.openJob(n.id); else this.s.app.openBoard(); return; }
    if (t.closest('[data-pin]')) { this.after = { ...this.after, recheck: store.pinTile(this.job.id, this.s.slot).recheck }; this.render(); return; }
    if (t.closest('[data-unpin]')) { this.after = { ...this.after, recheck: store.unpinTile(this.job.id).recheck }; this.render(); }
  }

  stop() { if (this.run) this.run.signal.aborted = true; }
  async runAll() {
    const id = this.job.id, slot = this.s.slot, program = this.s.program;
    if (isEmpty(program)) return;
    store.syncFromStorage();
    const t = store.tilesFor(id);
    const signal = { aborted: false }, run = { signal, done: 0 };
    this.run = run;
    this.after = null;
    this.states = this.tests.map(() => ({ state: 'running', message: '' }));
    this.render();
    let v;
    try {
      v = await judgeAll(this.job, program, {
        saved: savedFrom(t.programs), signal,
        onTest: (tv, i) => {
          if (this.run !== run) return;
          run.done++;
          this.states[i] = { state: tv.ok ? 'passed' : 'failed', message: tv.message || '' };
          this.render();
        },
      });
    } catch (e) {
      console.error('Frames: the run failed', e);
      v = null;
    }
    if (this.run !== run) return;   // the program changed under the run: its result is not this program's
    this.run = null;
    for (const st of this.states) if (st.state === 'running') st.state = 'not-run';
    if (!v) { this.render(); return; }
    const complete = !v.cancelled && !signal.aborted;
    const result = { passed: !!v.ok, complete, time: v.time, size: sizeOf(program), error: v.error };
    this.after = store.recordFramesCheck(id, { slot, program, tiles: t.stamp, result, earnsTile: !!this.text.tile });
    if (complete && v.ok) sound('accept');
    else if (complete) {
      sound('reject');
      const bad = this.states.findIndex((s) => s.state === 'failed');
      this.listOpen = true;
      if (bad >= 0 && bad !== this.s.testIndex) this.s.setTest(bad);
    }
    this.s.app.renderTop();
    this.render();
  }

  // ---------------------------------------------------------------- drawing
  figures(res) {
    const tg = this.targets;
    const fig = (key, label, value, target, title) => {
      const over = target !== null && target !== undefined && value !== null && value > target;
      const ok = target !== null && target !== undefined && value !== null && value <= target;
      return h('span', { class: 'fr-fig', 'data-result': key, title },
        h('small', {}, label), h('b', { class: over ? 'over' : ok ? 'ok' : '' }, value === null || value === undefined ? '–' : key === 'error' ? fmtErr(value) : fmtInt(value)),
        target !== null && target !== undefined ? h('small', { class: 'tgt' }, `target ${key === 'error' ? fmtErr(target) : fmtInt(target)}`) : null);
    };
    return h('div', { class: 'fr-figs' },
      fig('time', 'TIME', res.time, tg.time, 'Cycles over every test'),
      fig('size', 'SIZE', res.size, tg.size, 'Steps in the program'),
      fig('error', 'ERROR', res.error, null, 'The largest error on any test'));
  }
  render() {
    const id = this.job.id, rec = store.framesJob(id), slotRec = rec.slots[this.s.slot];
    const shown = this.s.testIndex, st = this.states[shown], running = !!this.run;
    const live = st.state === 'not-run' && this.live?.index === shown ? this.live : null;
    const liveOf = (i) => (i === shown && live ? (live.ok ? 'pass' : 'off') : null);
    const dots = h('div', { class: 'fr-dots', role: 'group', 'aria-label': 'Tests' }, this.tests.map((t, i) => h('button', {
      class: `fr-dot${i === shown ? ' shown' : ''}`, 'data-test': i, 'data-state': this.states[i].state, 'data-live': liveOf(i),
      title: `${t.name}: ${STATE_WORD[this.states[i].state]}`, 'aria-label': `Test ${i + 1}, ${t.name}: ${STATE_WORD[this.states[i].state]}`, 'aria-pressed': i === shown ? 'true' : 'false',
    })));
    const runBtn = h('button', { class: `btn ${running ? '' : 'primary'}`, 'data-run': 'all', title: running ? 'Stop the run' : 'Run the program on every test (Ctrl+Enter)', disabled: !running && isEmpty(this.s.program) },
      running ? `Stop · ${this.run.done} of ${this.tests.length}` : 'Run all tests');
    const lc = (m) => (m ? m[0].toLowerCase() + m.slice(1) : m);
    const outcome = st.state === 'passed' ? (st.message || 'passed') : st.state === 'failed' ? st.message : st.state === 'running' ? 'running…'
      : live ? `so far: ${live.ok ? 'passes' : lc(live.message || 'not yet')}` : '';
    const line = h('div', { class: 'fr-shownline', 'data-state': st.state, 'data-live': liveOf(shown) },
      h('b', {}, this.tests[shown]?.name || `Test ${shown + 1}`), h('span', {}, outcome),
      h('button', { class: 'btn sm quiet', 'data-test-list': '', 'aria-expanded': String(this.listOpen) }, this.listOpen ? 'Hide the list' : 'All tests'));
    const kids = [h('div', { class: 'fr-trow' }, h('span', { class: 'fr-lab' }, 'Tests'), dots, h('span', { class: 'sp' }), runBtn), line];
    if (this.listOpen) {
      kids.push(h('ol', { class: 'fr-tlist' }, this.tests.map((t, i) => h('li', { class: i === shown ? 'shown' : '' },
        h('button', { class: 'fr-titem', 'data-test': i, 'data-state': this.states[i].state },
          h('i', { class: 'fr-dot', 'data-state': this.states[i].state }), h('b', {}, t.name), h('span', {}, this.states[i].message || STATE_WORD[this.states[i].state]))))));
    }
    if (slotRec.result && !running) {
      const res = slotRec.result;
      kids.push(h('div', { class: `fr-resline${slotRec.current ? '' : ' stale'}` }, this.figures(res),
        h('span', { class: 'fr-resnote' }, !slotRec.current ? 'from an earlier version' : res.complete === false ? 'stopped before the end' : res.passed ? '' : 'not every test passed')));
    }
    if (slotRec.current && slotRec.result?.passed && !running) kids.push(this.banner());
    else {
      const acc = game.entry(id) ? store.acceptance(game.entry(id)) : null;
      if (acc?.accepted && acc.recheck) kids.push(h('p', { class: 'fr-recheck', 'data-recheck': '' }, 'Run again: a tile this job uses has changed.'));
    }
    this.el.replaceChildren(...kids);
  }
  banner() {
    const id = this.job.id, next = game.next(id), tile = this.text.tile;
    const box = h('div', { class: 'fr-accept', 'data-accepted': '' }, h('p', { class: 'fr-acc-head' }, h('b', {}, 'Accepted.'), this.text.earns && !tile ? h('span', {}, ' ' + this.text.earns) : null));
    if (tile) {
      const ts = store.tileState(id);
      const who = ts.from === 'player' ? (ts.pin && ts.pin.slot === this.s.slot ? 'The tile uses this program.' : `The tile uses your program from slot ${store.SLOT_NAMES[ts.pin?.slot ?? 0]}.`) : 'The tile uses the Bureau’s stand-in.';
      box.append(h('p', {}, `You earned the tile ${tile}. ${who}`));
      const acts = h('div', { class: 'fr-acts' });
      if (!(ts.from === 'player' && ts.pin?.slot === this.s.slot && !ts.edited)) acts.append(h('button', { class: 'btn sm', 'data-pin': '' }, 'Use this program for the tile'));
      if (ts.from === 'player') acts.append(h('button', { class: 'btn sm quiet', 'data-unpin': '' }, 'Use the Bureau’s stand-in'));
      if (acts.childNodes.length) box.append(acts);
    }
    const re = this.after?.recheck || [];
    if (re.length) {
      box.append(h('p', { class: 'fr-recheck' }, 'Run again: ', re.map((r, i) => [i ? ', ' : '', h('a', { href: `#job/${encodeURIComponent(r)}` }, game.label(r))])));
    }
    box.append(next
      ? h('button', { class: 'btn primary', 'data-next': '' }, `Next: ${game.label(next.id)} →`)
      : h('p', {}, 'All jobs accepted. ', h('a', { href: '#board' }, 'Back to the board')));
    return box;
  }
}
