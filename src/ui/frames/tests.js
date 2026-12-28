// tests.js — the tests bar: the tests (a dot each for a few, a meter and a picker for many), the shown test's
// outcome, its limits and (a table job) its values, "Run all tests" (a run that never holds the page: judgeAll
// works in slices and can be stopped), the slot's figures beside the job's par and, once accepted, what is next.
// The controls are built once per screen; a run repaints them at most every PAINT_MS, in place, so the Run/Stop
// button keeps its focus and stays under the pointer.
import { h, fmtCount as fmtInt, fmtQty as fmtNum, fmtTimes } from '../format.js';
import * as store from '../store.js';
import * as game from '../frames-game.js';
import { judgeAll, testsFor, targetsOf, sizeOf, savedFrom, textOf, programOf, limitsOf, brokenText, tableOf, routinesOf, sentence, faultOf, draftNeed, resultNeed, unsetCount, resultText, failReason, reasonKey, partsSentence } from '../frames-adapter.js';

import { sound } from '../audio.js';

/** No step anywhere: blocks without steps do nothing yet, so there is nothing to run. */
const stepsIn = (orders) => orders.some((t) => (typeof t === 'string' ? true : stepsIn(t.orders || [])));
const isEmpty = (program) => !Object.values(program).some((sheet) => stepsIn(sheet));

const STATE_WORD = { 'not-run': 'not run yet', passed: 'passed', failed: 'failed', running: 'running' };
const DOTS_MAX = 24;     // more tests than this: a meter and a picker instead of a dot each
const LIST_MAX = 40;     // rows in the list of a large set
const PAINT_MS = 50;     // a run repaints at most this often
const TABLE_ROWS = 8;    // rows of a table job's values, worst first
const GROUPS_MAX = 4;    // other ways tests failed, said once each under the shown test's line

const setAttr = (el, k, v) => {
  if (v === null || v === undefined || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); }
  else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v);
};
const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const blank = () => ({ state: 'not-run', message: '', verdict: null });
const has = (x) => x !== null && x !== undefined;
/**
 * A judged test in one line, the same in the shown test's line and the list (adapter resultText): "Passed in 36
 * cycles; the error is 0.079× the allowance." or "Failed: " and why (a limit, a fault, the requirement a check
 * names, else the error ÷ the allowance). Never empty or "undefined".
 */
export const failText = (v) => resultText(v) || 'Failed: this test failed.';
/** A percentage for the player: "0.47 %". */
const pct = (x) => `${fmtNum(100 * x, 2)} %`;

/**
 * The job's words for its error (job.words { off, of }) made into a sentence for one verdict:
 * "s is off by 0.47 % of the sizes of the products; at most 3 % passes." null when the verdict has no value.
 * Words "of its allowance" / "of what is allowed" take the error as a share of the tolerance; "units of …"
 * and an empty `of` take the value as a plain number; any other `of` is a percentage.
 */
export function wordsSentence(words, tol, v) {
  if (!words?.off || !v || v.fault || !Number.isFinite(v.value) || !Number.isFinite(tol) || !Number.isFinite(v.error)) return null;
  const of = words.of || '';
  // the error as a share of the allowance: the test's own line already says it (error ÷ allowance), so no second figure
  if (/allowance|what is allowed/.test(of)) return null;
  if (!of) return `${words.off} ${fmtNum(v.value, 2)}; at most ${fmtNum(tol, 2)} passes.`;
  if (/^units\b/.test(of)) return `${words.off} ${fmtNum(v.value, 2)} ${of}; at most ${fmtNum(tol, 2)} passes.`;
  return `${words.off} ${pct(v.value)} ${of}; at most ${pct(tol)} passes.`;
}
/** The key of each line limitsOf() gives, in its order (lines and keys go together). */
function limitKeys(l) {
  const keys = [];
  if (l.perValue) keys.push('per-value');
  else { if (has(l.cycles)) keys.push('cycles'); if (has(l.steps)) keys.push('steps'); }
  if (has(l.allowance)) keys.push('allowance');
  for (const name of Object.keys(l.calls || {})) keys.push(`calls:${name}`);
  if (has(l.registers)) keys.push('registers');
  if (has(l.size)) keys.push('size');
  if (has(l.time)) keys.push('time');
  return keys.length === l.lines.length ? keys : l.lines.map(() => '');
}
/** Does a line (by its key) say the limit brokenText() named? */
const isBroken = (key, limit) => !!limit && (key === limit || (key === 'per-value' && ['cycles', 'steps', 'value'].includes(limit)) || (limit === 'calls' && key.startsWith('calls:')));

export class TestsBar {
  constructor(screen) {
    this.s = screen;
    this.job = screen.job;
    this.tests = testsFor(this.job);
    this.n = this.tests.length;
    this.big = this.n > DOTS_MAX;
    this.targets = targetsOf(this.job);
    this.text = textOf(this.job);
    const io = routinesOf(this.job)[0]?.params || [];
    this.io = { at: io.find((p) => p.kind === 'num' && p.role === 'in')?.name || 'at', out: io.find((p) => p.kind === 'num' && p.role === 'out')?.name || 'answer' };
    this.listOpen = false;
    this.run = null;         // { signal, done } while every test runs; null again invalidates it
    this.quiet = null;       // { signal } while a stored failed result is run again to draw its dots
    this.after = null;       // what the last run of this visit returned (pins, rechecks)
    this.dead = false;       // the screen is gone: nothing more is drawn or recorded
    this.rove = null;        // the dot that holds the one tab stop while the focus is among the dots
    this.listKey = null;
    this.detailKey = null;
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
    this.outcome = h('span', { class: 'fr-outcome' });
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
    this.detail = h('div', { class: 'fr-tdetail' });   // the shown test's words, values and limits
    this.list = h('ol', { class: 'fr-tlist', hidden: true });
    this.tail = h('div', { class: 'fr-tail' });
    this.groups = h('ol', { class: 'fr-tlist fr-tgroups', 'data-fail-groups': '', hidden: true });   // other ways tests failed, once each
    this.el.append(row, this.line, this.groups, this.detail, this.list, this.tail);
  }

  /** The program changed (an edit, another slot, another tab): every test is unknown again. */
  programChanged() {
    this.cancelRun();   // a run of the old program records nothing
    this.states = this.tests.map(blank);
    this.live = null;
    this.after = null;
    this.restore();
    this.render();
  }
  /**
   * The slot's stored result is of this program: draw it. The save keeps no outcome per test, so a passing
   * result fills every dot, and a failing one has its tests run again quietly (nothing is recorded) to show
   * which failed.
   */
  restore() {
    const rec = store.framesJob(this.job.id).slots[this.s.slot];
    if (!rec?.current || !rec.result || rec.result.complete === false || isEmpty(this.s.program)) return;
    if (rec.result.passed) { this.states = this.tests.map(() => ({ ...blank(), state: 'passed' })); return; }
    const signal = { aborted: false }, quiet = { signal }, program = JSON.parse(JSON.stringify(this.s.program));
    this.quiet = quiet;
    Promise.resolve().then(() => (quiet.signal.aborted ? null : judgeAll(this.job, program, {
      saved: savedFrom(store.tilesFor(this.job.id).programs), signal,
      onTest: (tv, i) => {
        if (this.quiet !== quiet || this.dead) return;
        this.states[i] = { state: tv.ok ? 'passed' : 'failed', message: failText(tv), verdict: tv };
        this.schedulePaint();
      },
    }))).catch((e) => console.warn('Frames: the quiet run failed', e)).finally(() => {
      if (this.quiet !== quiet) return;
      this.quiet = null;
      if (!this.dead) this.render();
    });
  }
  /**
   * The shown test's own run (the TestView) is over. While the player is still building this is only
   * "so far", drawn in muted ink: red is kept for the results of Run all tests. While a block still needs
   * something (the run is of the draft, draftOf), the card says what, as the block's own note does.
   */
  setLive(view) {
    if (view.cancelled || this.dead) return;
    const need = isEmpty(view.program) ? null : draftNeed(this.s.program) || resultNeed(this.job, this.s.program);
    this.live = isEmpty(view.program) ? null   // an empty program has nothing to say yet
      : need ? { index: view.index, ok: false, need: true, message: need.note, verdict: null }
      : view.fault ? { index: view.index, ok: false, message: view.verdict && !view.verdict.ok ? failReason(view.verdict) : sentence(faultOf(view.fault)?.message || view.fault.message), verdict: view.verdict }
      : view.verdict ? { index: view.index, ok: view.verdict.ok, message: view.verdict.ok ? resultText(view.verdict) : failReason(view.verdict), verdict: view.verdict }
      : view.error ? { index: view.index, ok: false, message: 'This test could not be run.', verdict: null } : null;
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
  /** Forget the run (and a quiet one): it is aborted, and nothing it returns is recorded or drawn. */
  cancelRun() {
    if (this.quiet) { this.quiet.signal.aborted = true; this.quiet = null; }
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
    const unset = unsetCount(program);   // a repeat with no count yet runs nothing to judge: say where the count goes
    if (unset) { this.s.prog.askCount(unset); return; }
    this.cancelRun();                  // a quiet run of the stored result gives way
    const signal = { aborted: false }, run = { signal, done: 0 };
    this.run = run;                    // from here on a reload or a destroy invalidates this run
    const t = store.tilesFor(id);
    this.after = null;
    this.states = this.tests.map(() => ({ ...blank(), state: 'running' }));
    this.render();
    let v;
    try {
      v = await judgeAll(this.job, program, {
        saved: savedFrom(t.programs), signal,
        onTest: (tv, i) => {
          if (this.run !== run) return;
          run.done++;
          this.states[i] = { state: tv.ok ? 'passed' : 'failed', message: failText(tv), verdict: tv };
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
      this.states = this.tests.map(blank);   // show nothing stale
      if (!this.dead) this.render();
      return;
    }
    this.run = null;
    clearTimeout(this.paintTimer); this.paintTimer = null;
    const result = { passed: !!v.ok, complete: true, time: v.time, size: sizeOf(program), error: v.error };
    this.after = store.recordFramesCheck(id, { slot, program, tiles: t.stamp, result, earnsTile: this.text.tiles.length > 0 });
    if (this.dead) return;
    if (v.ok) sound('accept');
    else {
      sound('reject');
      // the list stays as the player left it: the shown test's line and the groups under it say each failure once
      const bad = this.states.findIndex((s) => s.state === 'failed');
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
  /** The verdict to describe test i with: its run in Run all tests, else the shown test's own run. */
  verdictAt(i) {
    const st = this.states[i];
    if (st?.verdict) return { v: st.verdict, live: false };
    if (this.live?.index === i && this.live.verdict && (st?.state === 'not-run' || st?.state === 'passed')) return { v: this.live.verdict, live: st?.state !== 'passed' };
    return null;
  }
  /** The controls, updated in place (cheap: a run calls this every PAINT_MS). */
  paint() {
    const shown = this.s.testIndex, st = this.states[shown] || blank(), running = !!this.run;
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
    const lc = (m) => (m ? m.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()) : m);   // "A is…" keeps its name
    setAttr(this.line, 'data-state', st.state);
    setAttr(this.line, 'data-live', this.liveAt(shown));
    setText(this.name, this.tests[shown]?.name || `Test ${shown + 1}`);
    // tests that failed alike are said once: the shown test's line counts them, the others are listed once each
    const groups = running ? [] : this.failGroups(), mine = st.state === 'failed' ? groups.find((g) => g.tests.includes(shown)) : null;
    const same = mine && mine.tests.length > 1 ? ` The same ${this.inCount(mine.tests.length)}${mine.reasons.size > 1 ? ', with their own numbers' : ''}.` : '';
    setText(this.outcome, st.state === 'passed' ? (st.message || 'passed') : st.state === 'failed' ? (st.message || 'failed') + same : st.state === 'running' ? 'running…'
      : live ? (live.need ? live.message : `so far: ${live.ok ? 'passes' : lc(live.message || 'not yet')}`) : '');
    setText(this.listBtn, this.listOpen ? 'Hide the list' : 'All tests');
    setAttr(this.listBtn, 'aria-expanded', String(this.listOpen));
    this.paintDetail(shown);
    this.paintList(shown);
    this.paintGroups(groups.filter((g) => g !== mine));
  }
  /**
   * The failed tests of Run all tests grouped by why they failed (the reason with its numbers left out, adapter
   * reasonKey): [{ tests: [i, …], reasons: Set of the reasons word for word }], the largest group first.
   */
  failGroups() {
    const m = new Map();
    this.states.forEach((st, i) => {
      if (st.state !== 'failed' || !st.verdict) return;
      st.reason ??= failReason(st.verdict);
      const k = reasonKey(st.reason), g = m.get(k) || { tests: [], reasons: new Set() };
      g.tests.push(i); g.reasons.add(st.reason); m.set(k, g);
    });
    return [...m.values()].sort((a, b) => b.tests.length - a.tests.length);
  }
  /** "in all 8 tests", "in 5 of 8 tests". */
  inCount(n) { return n === this.n ? `in all ${fmtInt(n)} tests` : `in ${fmtInt(n)} of ${fmtInt(this.n)} tests`; }
  /** Under the shown test's line: each other way tests failed, once, with how many (a click shows the first of them). */
  paintGroups(others) {
    const rows = others.slice(0, GROUPS_MAX), rest = others.slice(GROUPS_MAX).reduce((s, g) => s + g.tests.length, 0);
    const key = JSON.stringify([rows.map((g) => [g.tests, [...g.reasons]]), rest, this.s.testIndex]);
    if (key === this.groupsKey) return;
    this.groupsKey = key;
    this.groups.hidden = !rows.length;
    this.groups.replaceChildren(...rows.map((g) => {
      const i = g.tests[0], count = this.inCount(g.tests.length);
      return h('li', {}, h('button', { class: 'fr-titem', 'data-test': i, 'data-state': 'failed', 'data-group': g.tests.length, title: `Show the test “${this.tests[i].name}”` },
        h('i', { class: 'fr-dot', 'data-state': 'failed' }), h('b', {}, count[0].toUpperCase() + count.slice(1)),
        h('span', {}, `${this.states[i].reason}${g.reasons.size > 1 ? ' The numbers differ from test to test.' : ''}`)));
    }), ...(rest ? [h('li', { class: 'fr-tmore' }, `and ${fmtInt(rest)} more failed tests: see All tests`)] : []));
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

  /**
   * Under the shown test's line: its error in the job's own words, a table job's values (worst first) and
   * the limits of this test, the broken one marked. Rebuilt only when what it shows changes.
   */
  paintDetail(shown) {
    const at = this.verdictAt(shown), v = at?.v || null, running = this.states[shown]?.state === 'running';
    const key = JSON.stringify([shown, running, at ? [at.live, v.ok, v.error, v.value, v.time, v.message, v.table?.total] : null]);
    if (key === this.detailKey) return;
    this.detailKey = key;
    const kids = [];
    // Secondary to the test's line: what was measured, against what passes, in the job's own terms. Not beside a
    // failed check that named its part (that line says it all). sentence() keeps a name's case ("s is off by…").
    const said = !running && v && !partsSentence(v) ? wordsSentence(this.text.words, this.text.tol, v) : null;
    if (said) kids.push(h('p', { class: `fr-words${at.live ? ' live' : ''}`, 'data-words': '' }, sentence(said)));
    const table = !running && v ? tableOf(v) : null;
    if (table && table.total > 1 && table.rows.length) kids.push(this.tableEl(table, at.live));
    const lim = limitsOf(this.job, this.tests[shown]), keys = limitKeys(lim);
    const broke = !running && v && !v.ok ? brokenText(v).limit : null;
    if (lim.lines.length) {
      kids.push(h('p', { class: 'fr-limits', 'data-limits': '' }, h('span', { class: 'fr-lab' }, 'Limits'), ' ',
        lim.lines.flatMap((s, i) => [i ? ' ' : '', h('span', { class: isBroken(keys[i], broke) ? 'broken' : '', 'data-limit': keys[i] || null }, s)])));
    }
    this.detail.replaceChildren(...kids);
    this.detail.hidden = !kids.length;
  }
  /**
   * A table job's values: how many, then the worst few, each against the tolerance. The count over the
   * tolerance is the engine's, of every value (tableOf over); without it only the kept rows can be counted,
   * and the sentence says so rather than pass a count of a sample off as the count of all.
   */
  tableEl(t, live) {
    const tol = this.text.tol, isOver = (r) => !(Math.abs(r.error) <= tol);
    const rows = t.worstRows.slice(0, TABLE_ROWS);
    const of = this.text.words?.of ? ` ${this.text.words.of}` : '';
    const all = t.over !== null || t.shown >= t.total, over = t.over ?? t.rows.filter(isOver).length;
    const n = (x) => x.toLocaleString('en-GB');   // as the total beside it (and every sentence: adapter sentence)
    const overText = all ? (!over ? 'every one within the allowance' : `${n(over)} over the allowance`)
      : `${n(over)} of the ${n(t.shown)} values kept over the allowance`;
    const head = h('p', { class: 'fr-tabhead' }, h('b', {}, `${t.total.toLocaleString('en-GB')} values`), `: ${overText}. The worst ${rows.length}:`);
    const tr = (cells, tag = 'td') => h('tr', {}, cells.map((c) => h(tag, {}, c)));
    // The bars run from 0 to `top` tolerances (the worst row's, kept between 1.5 and 5); 1× is marked on every bar and above them.
    const top = Math.min(5, Math.max(1.5, ...rows.map((r) => Math.abs(r.error) / tol).filter(Number.isFinite)));
    const x = (m) => (Number.isFinite(m) ? `${(100 * Math.min(m, top) / top).toFixed(1)}%` : '100%');
    const body = rows.map((r) => {
      const m = Math.abs(r.error) / tol;
      return h('tr', { class: m > 1 ? 'over' : '' },
        h('td', {}, fmtNum(r.at, 4)), h('td', {}, fmtNum(r.value, 4)), h('td', {}, pct(r.error)),
        h('td', { class: 'fr-tolcell' }, h('div', { class: 'fr-tolrow' },
          h('span', { class: `fr-tolbar${m <= top ? '' : ' past'}`, 'aria-hidden': 'true' }, h('i', { style: `width:${x(m)}` }), h('b', { style: `left:${x(1)}` })),
          h('span', { class: 'fr-tolx' }, fmtTimes(m)))));
    });
    const heads = tr([this.io.at, this.io.out, `error, %${of}`, '× the allowance'], 'th');
    heads.lastChild.className = 'fr-tolhead';
    heads.lastChild.append(h('span', { class: 'fr-tolaxis', 'aria-hidden': 'true' }, h('em', { style: `left:${x(1)}` }, '1×')));
    return h('div', { class: `fr-table${live ? ' live' : ''}`, 'data-table': t.total },
      head,
      h('table', {}, h('thead', {}, heads), h('tbody', {}, body)));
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

  /**
   * TIME, SIZE and ERROR of a run, each with the job's par beneath (the Bureau's own figure, marked ✓ when
   * met, and only on an accepted run: every test passed, to the end) and, only when a figure went over it, the
   * job's hard limit. A failed run's TIME of 0 (it faulted at once) means nothing: a dash.
   */
  figures(res) {
    const tg = this.targets, par = this.text.par || {}, accepted = !!res.passed && res.complete !== false;
    const fig = (key, label, value, parV, limit, title) => {
      const fmt = (x) => (key === 'error' ? fmtTimes(x) : fmtInt(x));   // ERROR: the worst test's error ÷ its allowance, "110×"
      if (key === 'time' && !accepted && value === 0) value = null;
      const over = has(limit) && has(value) && value > limit;
      const met = accepted && has(parV) && has(value) && value <= parV;
      return h('span', { class: 'fr-fig', 'data-result': key, title },
        h('small', {}, label), h('b', { class: over ? 'over' : '' }, has(value) ? fmt(value) : '–'),
        has(parV) ? h('small', { class: `par${met ? ' met' : ''}`, 'data-par': key, 'data-met': met ? '' : null,
          title: `The Bureau’s own program: ${fmt(parV)}. A figure over par still passes.` }, `${met ? '✓ ' : ''}par ${fmt(parV)}`) : null,
        over ? h('small', { class: 'lim', 'data-over-limit': key }, `over the limit of ${fmt(limit)}`) : null);
    };
    return h('div', { class: 'fr-figs' },
      fig('time', 'TIME', res.time, par.cycles, tg.time, 'Cycles over every test'),
      fig('size', 'SIZE', res.size, par.size, tg.size, 'Steps in the program, plus one for each loop or repeat'),
      fig('error', 'ERROR', res.error, par.error, null, 'The largest error on any test ÷ its allowance; 1× or less passes'));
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
  /** "Accepted.", what the job earns (always its sentence; every tile it earns by name), the pin, what is next. */
  banner() {
    const id = this.job.id, next = game.next(id), { tiles } = this.text, earned = this.text.earned || { sentence: this.text.earns };
    // compact, so that the arrays below stay on a 768 px screen: "Accepted." and the earns sentence share a line,
    // and the pin buttons and Next share one row
    const head = h('p', { class: 'fr-acc-head' }, h('b', {}, 'Accepted.'));
    if (earned.sentence) head.append(' ', h('span', { class: 'fr-earns', 'data-earns': '' }, earned.sentence));
    const box = h('div', { class: 'fr-accept', 'data-accepted': '' }, head), acts = h('div', { class: 'fr-acts' });
    if (tiles.length) {
      const ts = store.tileState(id), names = tiles.map((t) => h('code', { 'data-earned-tile': t }, t));
      const list = names.length === 1 ? names : [...names.slice(0, -1).flatMap((n, i) => (i ? [', ', n] : [n])), ' and ', names[names.length - 1]];
      const use = tiles.length > 1 ? 'use' : 'uses';
      // which version the tile uses, plainly: this very program, an accepted one kept from before (in this slot,
      // since changed, or in another), or the Bureau's; the buttons below offer only what would change that
      const thisOne = ts.from === 'player' && ts.pin?.slot === this.s.slot && !ts.edited;
      const slotName = `slot ${store.SLOT_NAMES[ts.pin?.slot ?? 0]}`, cyc = Number.isFinite(ts.pin?.time) ? `${fmtInt(ts.pin.time)} cycles` : '';
      const who = thisOne ? 'this program' : ts.from !== 'player' ? 'the Bureau’s stand-in, a program the Bureau lends for this job'
        : ts.pin.slot === this.s.slot ? `your earlier accepted program (${slotName}${cyc ? `, ${cyc}` : ''})`
          : `your accepted program in ${slotName}${cyc ? ` (${cyc})` : ''}`;
      box.append(h('p', { 'data-tiles': tiles.join(' ') }, `The tile${tiles.length > 1 ? 's' : ''} `, ...list, ` ${use} ${who}.`));
      const it = tiles.length > 1 ? 'the tiles' : 'the tile';
      if (!thisOne) acts.append(h('button', { class: 'btn sm', 'data-pin': '' }, `Use this program for ${it}`));
      if (ts.from === 'player') acts.append(h('button', { class: 'btn sm quiet line', 'data-unpin': '', title: `Let ${it} run the program the Bureau lends for this job instead of yours` }, 'Use the Bureau’s stand-in'));
    }
    const re = this.after?.recheck || [];
    if (re.length) {
      box.append(h('p', { class: 'fr-recheck' }, 'Run again: ', re.flatMap((r, i) => [i ? ', ' : '', h('a', { href: `#job/${encodeURIComponent(r)}` }, game.label(r))])));
    }
    acts.append(next
      ? h('button', { class: 'btn primary fr-next', 'data-next': '' }, `Next: ${game.label(next.id)} →`)
      : h('p', { class: 'fr-next' }, 'All jobs accepted. ', h('a', { href: '#board' }, 'Back to the board')));
    box.append(acts);
    return box;
  }
}
