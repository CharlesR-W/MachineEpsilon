// tests.js — the tests bar: the tests (a dot each for a few, a meter and a picker for many), the shown test's
// outcome, "Run all tests" (a run that never holds the page: judgeAll works in slices and can be stopped), the
// slot's figures and, once accepted, what is next.
// The controls are built once per screen; a run repaints them at most every PAINT_MS, in place, so the Run/Stop
// button keeps its focus and stays under the pointer.
import { h, fmtInt, fmtErr } from '../format.js';
import * as store from '../store.js';
import * as game from '../frames-game.js';
import { judgeAll, testsFor, targetsOf, sizeOf, savedFrom, textOf, programOf } from '../frames-adapter.js';

import { sound } from '../audio.js';

/** No step anywhere: blocks without steps do nothing yet, so there is nothing to run. */
const stepsIn = (orders) => orders.some((t) => (typeof t === 'string' ? true : stepsIn(t.orders || [])));
const isEmpty = (program) => !Object.values(program).some((sheet) => stepsIn(sheet));

const STATE_WORD = { 'not-run': 'not run yet', passed: 'passed', failed: 'failed', running: 'running' };
const DOTS_MAX = 24;     // more tests than this: a meter and a picker instead of a dot each
const LIST_MAX = 40;     // rows in the list of a large set
const PAINT_MS = 50;     // a run repaints at most this often

const setAttr = (el, k, v) => {
  if (v === null || v === undefined || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); }
  else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v);
};
const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };

export class TestsBar {
  constructor(screen) {
    this.s = screen;
    this.job = screen.job;
    this.tests = testsFor(this.job);
    this.n = this.tests.length;
    this.big = this.n > DOTS_MAX;
    this.targets = targetsOf(this.job);
    this.text = textOf(this.job);
    this.listOpen = false;
    this.run = null;         // { signal, done } while every test runs; null again invalidates it
    this.after = null;       // what the last run of this visit returned (pins, rechecks)
    this.dead = false;       // the screen is gone: nothing more is drawn or recorded
    this.rove = null;        // the dot that holds the one tab stop while the focus is among the dots
    this.listKey = null;
    this.build();
    this.programChanged();
  }

  // ---------------------------------------------------------------- built once
  build() {
    this.el = h('section', { class: `card fr-tests${this.big ? ' big' : ''}`, 'aria-label': 'Tests', 'data-tests-total': this.n });
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.runBtn = h('button', { class: 'btn primary', 'data-run': 'all' }, 'Run all tests');
    const row = h('div', { class: 'fr-trow' }, h('span', { class: 'fr-lab' }, 'Tests'));
    if (this.big) {
      // Run first in the tab order: nothing before it can take the focus.
      this.meterPass = h('i', { class: 'pass' });
      this.meterFail = h('i', { class: 'fail' });
      this.count = h('span', { class: 'fr-count' });
      row.append(h('span', { class: 'fr-meter', 'aria-hidden': 'true' }, this.meterPass, this.meterFail), this.count, h('span', { class: 'sp' }), this.runBtn);
    } else {
      this.dots = this.tests.map((t, i) => h('button', { class: 'fr-dot', 'data-test': i, tabindex: '-1' }));
      this.dotsEl = h('div', { class: 'fr-dots', role: 'group', 'aria-label': 'Tests (arrow keys move, Enter shows)' }, this.dots);
      this.dotsEl.addEventListener('keydown', (e) => this.onDotKey(e));
      this.dotsEl.addEventListener('focusin', (e) => { const d = e.target.closest('[data-test]'); if (d) this.rove = +d.dataset.test; });
      this.dotsEl.addEventListener('focusout', (e) => { if (!this.dotsEl.contains(e.relatedTarget)) { this.rove = null; this.paintDots(); } });
      row.append(this.dotsEl, h('span', { class: 'sp' }), this.runBtn);
    }
    this.name = h('b');
    this.outcome = h('span');
    this.listBtn = h('button', { class: 'btn sm quiet', 'data-test-list': '' });
    this.line = h('div', { class: 'fr-shownline' });
    if (this.big) {
      this.prevBtn = h('button', { class: 'btn sm quiet', 'data-test-prev': '', title: 'The previous test', 'aria-label': 'The previous test' }, '‹');
      this.nextBtn = h('button', { class: 'btn sm quiet', 'data-test-next': '', title: 'The next test', 'aria-label': 'The next test' }, '›');
      this.pickText = h('span', { class: 'fr-picktext' });
      this.failBtn = h('button', { class: 'btn sm quiet', 'data-test-nextfail': '', hidden: true }, 'next failed');
      this.line.append(h('div', { class: 'fr-pick' }, this.prevBtn, this.pickText, this.nextBtn, this.failBtn));
    }
    this.line.append(this.name, this.outcome, this.listBtn);
    this.list = h('ol', { class: 'fr-tlist', hidden: true });
    this.tail = h('div', { class: 'fr-tail' });
    this.el.append(row, this.line, this.list, this.tail);
  }

  /** The program changed (an edit, another slot, another tab): every test is unknown again. */
  programChanged() {
    this.cancelRun();   // a run of the old program records nothing
    this.states = this.tests.map(() => ({ state: 'not-run', message: '' }));
    this.live = null;
    this.after = null;
    this.render();
  }
  /**
   * The shown test's own run (the TestView) is over. While the player is still building this is only
   * "so far", drawn in muted ink: red is kept for the results of Run all tests.
   */
  setLive(view) {
    if (view.cancelled || this.dead) return;
    this.live = isEmpty(view.program) ? null   // an empty program has nothing to say yet
      : view.fault ? { index: view.index, ok: false, message: view.fault.message }
      : view.verdict ? { index: view.index, ok: view.verdict.ok, message: view.verdict.message }
      : view.error ? { index: view.index, ok: false, message: 'This test could not be run.' } : null;
    this.paint();
  }

  onClick(e) {
    const t = e.target;
    const dot = t.closest('[data-test]');
    if (dot) { this.s.setTest(+dot.dataset.test); return; }
    if (t.closest('[data-test-prev]')) { this.s.setTest(this.s.testIndex - 1); return; }
    if (t.closest('[data-test-next]')) { this.s.setTest(this.s.testIndex + 1); return; }
    if (t.closest('[data-test-nextfail]')) { this.nextFailed(); return; }
    if (t.closest('[data-test-list]')) { this.listOpen = !this.listOpen; this.paint(); return; }
    if (t.closest('[data-run]')) { if (this.run) this.stop(); else this.runAll(); return; }
    if (t.closest('[data-next]')) { const n = game.next(this.job.id); if (n) this.s.app.openJob(n.id); else this.s.app.openBoard(); return; }
    if (t.closest('[data-pin]')) { this.after = { ...this.after, recheck: store.pinTile(this.job.id, this.s.slot).recheck }; this.render(); return; }
    if (t.closest('[data-unpin]')) { this.after = { ...this.after, recheck: store.unpinTile(this.job.id).recheck }; this.render(); }
  }
  /** Arrows, Home and End move among the dots (one tab stop); Enter and Space show the test (the button's click). */
  onDotKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const at = this.rove ?? this.s.testIndex;
    const go = { ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: this.n - 1 }[e.key];
    if (go === undefined) return;
    e.preventDefault(); e.stopPropagation();
    this.rove = Math.max(0, Math.min(this.n - 1, go));
    this.paintDots();
    this.dots[this.rove].focus();
  }
  nextFailed() {
    const from = this.s.testIndex;
    for (let k = 1; k <= this.n; k++) {
      const i = (from + k) % this.n;
      if (this.states[i].state === 'failed') { this.s.setTest(i); return; }
    }
  }

  // ---------------------------------------------------------------- the run
  /** Forget the run: it is aborted, and nothing it returns is recorded or drawn. */
  cancelRun() {
    if (!this.run) return;
    this.run.signal.aborted = true;
    this.run = null;
    clearTimeout(this.paintTimer); this.paintTimer = null;
  }
  /**
   * The player's Stop. A stopped run is not recorded (it says nothing about the program): the slot keeps its
   * earlier result, and the tests judged before the stop keep their dots.
   */
  stop() {
    if (!this.run) return;
    this.cancelRun();
    for (const st of this.states) if (st.state === 'running') st.state = 'not-run';
    this.render();
  }
  /** The screen is going away (the board, another job): the run is dropped, nothing is recorded. */
  destroy() {
    this.dead = true;
    this.cancelRun();
    clearTimeout(this.paintTimer); this.paintTimer = null;
  }
  /** Is what was judged still what the screen shows and the save holds, in the same slot? */
  stillCurrent(slot, key) {
    if (this.dead || this.s.slot !== slot) return false;
    const rec = store.framesJob(this.job.id);
    if ((rec.slot ?? 0) !== slot) return false;
    return JSON.stringify(this.s.program) === key && JSON.stringify(programOf(this.job, rec.slots[slot].program)) === key;
  }
  async runAll() {
    if (this.run || this.dead) return;
    // Take in another tab's changes first: they may reload this screen (another slot, another program).
    if (!store.syncFromStorage() || this.dead || this.run) return;
    const id = this.job.id, slot = this.s.slot, key = JSON.stringify(this.s.program);
    const program = JSON.parse(key);   // judged and recorded as it is now, whatever happens to the screen's copy
    if (isEmpty(program)) return;
    const signal = { aborted: false }, run = { signal, done: 0 };
    this.run = run;                    // from here on a reload or a destroy invalidates this run
    const t = store.tilesFor(id);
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
          this.schedulePaint();
        },
      });
    } catch (e) {
      console.error('Frames: the run failed', e);
      v = null;
    }
    if (this.run !== run) return;   // stopped, or the program, slot or screen changed under it: nothing to say
    const drop = () => {
      if (this.run === run) this.run = null;
      if (this.dead) return;
      for (const st of this.states) if (st.state === 'running') st.state = 'not-run';
      this.render();
    };
    if (!v || v.cancelled || signal.aborted) { drop(); return; }
    // Another tab may have changed the save while the run went on: take that in, then make sure this is
    // still the program in the slot before writing its result.
    const synced = store.syncFromStorage();
    if (this.run !== run) return;   // the sync reloaded the screen
    if (!synced || !this.stillCurrent(slot, key)) {
      this.cancelRun();
      this.states = this.tests.map(() => ({ state: 'not-run', message: '' }));   // show nothing stale
      if (!this.dead) this.render();
      return;
    }
    this.run = null;
    clearTimeout(this.paintTimer); this.paintTimer = null;
    const result = { passed: !!v.ok, complete: true, time: v.time, size: sizeOf(program), error: v.error };
    this.after = store.recordFramesCheck(id, { slot, program, tiles: t.stamp, result, earnsTile: !!this.text.tile });
    if (this.dead) return;
    if (v.ok) sound('accept');
    else {
      sound('reject');
      const bad = this.states.findIndex((s) => s.state === 'failed');
      this.listOpen = true;
      if (bad >= 0 && bad !== this.s.testIndex) this.s.setTest(bad);
    }
    this.s.app.renderTop();
    this.render();
  }

  // ---------------------------------------------------------------- drawing
  schedulePaint() {
    if (this.paintTimer) return;
    this.paintTimer = setTimeout(() => { this.paintTimer = null; if (!this.dead) this.paint(); }, PAINT_MS);
  }
  /** Everything: the controls in place, and the result, banner and re-check line below them. */
  render() {
    if (this.dead) return;
    clearTimeout(this.paintTimer); this.paintTimer = null;
    this.paint();
    this.renderTail();
  }
  tally() {
    let passed = 0, failed = 0;
    for (const st of this.states) { if (st.state === 'passed') passed++; else if (st.state === 'failed') failed++; }
    return { passed, failed };
  }
  liveAt(i) {
    const live = this.states[i]?.state === 'not-run' && this.live?.index === i ? this.live : null;
    return live ? (live.ok ? 'pass' : 'off') : null;
  }
  /** The controls, updated in place (cheap: a run calls this every PAINT_MS). */
  paint() {
    const shown = this.s.testIndex, st = this.states[shown] || { state: 'not-run', message: '' }, running = !!this.run;
    const { passed, failed } = this.tally(), N = fmtInt(this.n);
    setAttr(this.el, 'data-tests-passed', passed);
    setAttr(this.el, 'data-tests-failed', failed);
    setAttr(this.el, 'data-running', running ? '' : null);

    const b = this.runBtn;
    b.classList.toggle('primary', !running);
    setText(b, running ? `Stop · ${fmtInt(this.run.done)} of ${N}` : 'Run all tests');
    setAttr(b, 'title', running ? 'Stop the run' : 'Run the program on every test (Ctrl+Enter)');
    b.disabled = !running && isEmpty(this.s.program);

    if (this.big) {
      const done = passed + failed;
      this.meterPass.style.width = `${(100 * passed) / this.n}%`;
      this.meterFail.style.width = `${(100 * failed) / this.n}%`;
      const fails = failed ? ` · ${fmtInt(failed)} failed` : '';
      setText(this.count, running || (done && done < this.n) ? `${fmtInt(done)} of ${N}${fails}`
        : done === this.n ? `${fmtInt(passed)} passed${fails}` : `${N} tests`);
      setText(this.pickText, `test ${fmtInt(shown + 1)} of ${N}`);
      this.prevBtn.disabled = shown <= 0;
      this.nextBtn.disabled = shown >= this.n - 1;
      this.failBtn.hidden = running || !failed;
    } else this.paintDots();

    const live = this.liveAt(shown) ? this.live : null;
    const lc = (m) => (m ? m[0].toLowerCase() + m.slice(1) : m);
    setAttr(this.line, 'data-state', st.state);
    setAttr(this.line, 'data-live', this.liveAt(shown));
    setText(this.name, this.tests[shown]?.name || `Test ${shown + 1}`);
    setText(this.outcome, st.state === 'passed' ? (st.message || 'passed') : st.state === 'failed' ? st.message : st.state === 'running' ? 'running…'
      : live ? `so far: ${live.ok ? 'passes' : lc(live.message || 'not yet')}` : '');
    setText(this.listBtn, this.listOpen ? 'Hide the list' : 'All tests');
    setAttr(this.listBtn, 'aria-expanded', String(this.listOpen));
    this.paintList(shown);
  }
  paintDots() {
    const shown = this.s.testIndex, stop = this.rove ?? shown;
    this.tests.forEach((t, i) => {
      const d = this.dots[i], state = this.states[i].state, word = STATE_WORD[state];
      d.classList.toggle('shown', i === shown);
      setAttr(d, 'data-state', state);
      setAttr(d, 'data-live', this.liveAt(i));
      setAttr(d, 'tabindex', i === stop ? '0' : '-1');
      setAttr(d, 'aria-pressed', i === shown ? 'true' : 'false');
      setAttr(d, 'title', `${t.name}: ${word}`);
      setAttr(d, 'aria-label', `Test ${i + 1}, ${t.name}: ${word}`);
    });
  }
  /** The list: every test for a few; for many, the failed ones first, then the rest, LIST_MAX rows in all. */
  paintList(shown) {
    this.list.hidden = !this.listOpen;
    if (!this.listOpen) { this.listKey = null; return; }
    let rows = this.tests.map((_, i) => i), rest = null;
    if (this.big) {
      const failed = rows.filter((i) => this.states[i].state === 'failed');
      const others = rows.filter((i) => this.states[i].state !== 'failed');
      rows = failed.concat(others).slice(0, LIST_MAX);
      const left = others.slice(Math.max(0, LIST_MAX - failed.length));
      if (left.length) rest = `and ${fmtInt(left.length)} more${left.every((i) => this.states[i].state === 'passed') ? ' passed' : ''}`;
    }
    const key = JSON.stringify([shown, rest, rows.map((i) => [i, this.states[i].state, this.states[i].message])]);
    if (key === this.listKey) return;
    this.listKey = key;
    const had = this.list.contains(document.activeElement) ? document.activeElement.dataset.test : null;
    this.list.replaceChildren(...rows.map((i) => h('li', { class: i === shown ? 'shown' : '' },
      h('button', { class: 'fr-titem', 'data-test': i, 'data-state': this.states[i].state },
        h('i', { class: 'fr-dot', 'data-state': this.states[i].state }), h('b', {}, this.tests[i].name), h('span', {}, this.states[i].message || STATE_WORD[this.states[i].state])))),
      ...(rest ? [h('li', { class: 'fr-tmore' }, rest)] : []));
    if (had !== null && had !== undefined) this.list.querySelector(`[data-test="${had}"]`)?.focus();
  }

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
  /** Below the controls: the slot's figures, then the banner or the re-check line. Not while a run goes on. */
  renderTail() {
    const id = this.job.id, slotRec = store.framesJob(id).slots[this.s.slot], kids = [];
    if (!this.run) {
      if (slotRec.result) {
        const res = slotRec.result;
        kids.push(h('div', { class: `fr-resline${slotRec.current ? '' : ' stale'}` }, this.figures(res),
          h('span', { class: 'fr-resnote' }, !slotRec.current ? 'from an earlier version' : res.complete === false ? 'stopped before the end' : res.passed ? '' : 'not every test passed')));
      }
      if (slotRec.current && slotRec.result?.passed) kids.push(this.banner());
      else {
        const acc = game.entry(id) ? store.acceptance(game.entry(id)) : null;
        if (acc?.accepted && acc.recheck) kids.push(h('p', { class: 'fr-recheck', 'data-recheck': '' }, 'Run again: a tile this job uses has changed.'));
      }
    }
    const had = this.tail.contains(document.activeElement) ? document.activeElement : null;
    const hook = had && ['data-next', 'data-pin', 'data-unpin'].find((a) => had.hasAttribute(a));
    this.tail.replaceChildren(...kids);
    if (hook) this.tail.querySelector(`[${hook}]`)?.focus();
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
