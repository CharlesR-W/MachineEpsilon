// jobscreen.js — the console for one job (PLAN §2.3): the brief and the tests on the left, the
// program in the middle with Run / Step / Reset under it, memory on the right with the tape, the
// library, the immediate line (Try) and any picture as tabs under it.
//
// Run runs every test at full speed and stops at a breakpoint or at the first test that fails,
// paused there (INTERFACES §1). Step runs one statement of the selected test and is never graded.
// While paused, Run reads Continue. Reset clears the run. There is no status sentence: the line
// beside the buttons says only what the last run ended in.
import { JobSession, signature } from '../engine/index.js';
import * as store from './store.js';
import * as P from './progress.js';
import { methodsOf } from '../jobs/methods.js';
import { h, esc, fmtErr, fmtInt, fmtNum, toast, finiteOrNull } from './format.js';
import { CodeEditor, stripComment } from './editor.js';
import { MemoryPanel, driftLevel, scalarDrift, cellRows, placeTooltip } from './memory.js';
import { sound } from './audio.js';
import { keyList } from './keys.js';
import { ViewPanel } from './views.js';
import { briefOf, introOf } from './brief.js';
import { limitRows, cycleCapOf, rowText, usedBy, limitReason, runCalls, runStore, identity, startRun, accessesOf, listing } from './engine-adapter.js';

const TAPE_MAX = 400;
const FRAME_MS = 8;

export class JobScreen {
  constructor(app, job) {
    this.app = app;
    this.job = job;
    this.chapter = P.chapterOf(job);
    this.slot = this.rec.slot;
    this.sources = store.slotSources(job, this.slot);
    this.session = null;
    this.ctl = null;               // the Run controller (INTERFACES §1), kept after it ends: its tests' marks and outcome
    this.ctlShown = false;         // memory shows the controller's test (else the stepped or fresh test)
    this.stepRun = null;           // a test run by Step: never graded
    this.fresh = null;             // the selected test's inputs, not started (or the inputs only, when nothing compiles)
    this.display = false;          // `fresh` only shows inputs: the program does not compile
    this.sel = 0;                  // the selected test
    this.mode = 'idle';            // idle | running (Run) | continuing (a stepped test run on)
    this.marks = [];               // per test: { state: 'pass' | 'fail' | 'running', r }
    this.outcome = null;           // { kind: 'paused' | 'fail' | 'ok' | 'over' | 'note', html, acts }
    this.last = null;              // { result, outcome } of the last graded run of these sources
    this.bps = new Set();          // 'routine:line', shared with the Run controller
    this.indices = !!store.settings().indices;
    this.frameDepth = null;        // selected call-stack frame (null = innermost)
    this.history = []; this.histPos = 0;
    this.lower = 'tape';
    this.picShown = false;         // the picture tab has been switched to once this visit
    this.raf = 0; this.compileTimer = 0;
    this.saveGen = store.saveGeneration();
    store.setReached(P.indexOf(job));
    this.build();
    this.compile();
  }

  get rec() { return store.jobRec(this.job.id); }   // never cache: another tab may replace the save
  /** The test memory shows. */
  get run() { return this.stepRun || (this.ctlShown && this.ctl && this.ctl.current) || this.fresh; }
  /** The index of the test memory shows (ViewPanel reads it as `deck`). */
  get deck() { const r = this.run; return r && Number.isInteger(r.index) ? r.index : this.sel; }
  get source() { return this.job.routines.map((r) => this.sources[r.name]).join('\n'); }
  /** No routine has any code (only blank or comment lines). */
  get blank() { return !/\S/.test(this.source.split('\n').map(stripComment).join('\n')); }
  /** A compiled test is at a statement, including its first one before Step. */
  get paused() { const r = this.run; return this.mode === 'idle' && !this.compileTimer && !!r && !this.display && !r.finished && !!r.vm.active; }

  // ================================================================= DOM
  build() {
    const job = this.job;
    const root = this.root = h('div', { class: 'jobscreen' });

    // ---- left: the brief, then the tests
    this.briefEl = h('div', { class: 'brief' });
    this.testsEl = h('section', { class: 'tests' });
    root.append(h('aside', { class: 'col-brief' }, this.briefEl, this.testsEl));

    // ---- centre: the program, and the buttons under it
    this.tabsEl = h('div', { class: 'rtabs' });
    this.sigEl = h('div', { class: 'sigline' });
    const cmHost = h('div', { class: 'cm-host' });
    this.sealedEl = h('div', { class: 'sealed-note', hidden: true });
    cmHost.append(this.sealedEl);
    this.btnRun = h('button', { class: 'btn primary run', 'data-act': 'run', onclick: () => this.runKey() }, 'Run');
    this.btnStep = h('button', { class: 'btn', 'data-act': 'step', title: `One statement of the selected test (${keyList('step')})`, onclick: () => this.stepKey() }, 'Step');
    this.btnReset = h('button', { class: 'btn', 'data-act': 'reset', title: `Back to the selected test's inputs (${keyList('reset')})`, onclick: () => this.reset() }, 'Reset');
    this.outcomeEl = h('div', { class: 'outcome', role: 'status' });
    root.append(h('div', { class: 'col-code' },
      h('section', { class: 'panel editor-panel' }, this.tabsEl, this.sigEl, cmHost),
      h('div', { class: 'transport' }, this.btnRun, this.btnStep, this.btnReset, this.outcomeEl)));

    // ---- right: memory, and the tabs under it
    this.viewBtns = {};
    const vb = (v, label, title) => (this.viewBtns[v] = h('button', { title, onclick: () => this.setView(v) }, label));
    this.indicesBtn = h('button', { class: 'toggle', 'data-indices': '', title: 'Also mark the variables used only as indices', onclick: () => this.setIndices(!this.indices) }, 'indices');
    this.legendEl = h('span', { class: 'acc-legend', hidden: true }, h('i', { class: 'rd' }), 'read', h('i', { class: 'wr' }), 'written');
    this.callEl = h('div', { class: 'callline', hidden: true });
    this.memWrap = h('div', { class: 'mem-wrap' });
    this.varsEl = h('div', { class: 'vars' });
    const memPanel = h('section', { class: 'panel mem-panel' },
      h('header', {}, h('h3', {}, 'Memory'), h('span', { class: 'meta', title: 'Every result is rounded to this many significant digits.' },
        `${job.precision} digits${(job.features || []).includes('acc') ? ` · acc ${2 * job.precision}` : ''}`),
      h('span', { class: 'sp' }), this.indicesBtn,
      h('div', { class: 'seg' }, vb('value', 'Value', `The numbers as stored (${keyList('view-value')})`), vb('drift', 'Drift', `How far rounding has moved each number (${keyList('view-drift')})`))),
      this.callEl, this.varsEl, this.memWrap);
    // the tabs under memory: Tape, Library, Try, and the job's pictures
    this.views = Array.isArray(job.views) && job.views.length ? new ViewPanel(this, document.getElementById('tooltip')) : null;
    if (this.views && !this.views.count) this.views = null;
    if (this.views && this.views.count === 1) this.views.el.classList.add('single');
    this.tapeBody = h('tbody');
    this.tapeEl = h('div', { class: 'tape-scroll', 'data-empty': 'Step lists each real operation here: the exact result, the number stored, and its cycles.' }, h('table', { class: 'tape' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Line'), h('th', { class: 'l' }, 'Operation'), h('th', {}, 'Exact'), h('th', {}, 'Stored'), h('th', {}, 'Cycles'))), this.tapeBody));
    this.libEl = h('div', { class: 'lib-list' });
    this.tryLog = h('div', { class: 'try-log', 'data-empty': 'Type a statement or expression below. It runs in the test on screen, at no cost; Run grades from fresh inputs.' });
    this.immInput = h('input', { type: 'text', spellcheck: 'false', 'aria-label': 'A statement or expression', placeholder: immExample(job), onkeydown: (e) => this.onImmKey(e) });
    this.tryEl = h('div', { class: 'try' }, this.tryLog, h('div', { class: 'immediate' }, h('span', { class: 'prompt' }, '›'), this.immInput));
    this.lowerBtns = {};
    const lb = (k, label) => (this.lowerBtns[k] = h('button', { role: 'tab', 'data-lower': k, onclick: () => this.setLower(k) }, label));
    this.lowerBodies = { tape: this.tapeEl, lib: this.libEl, try: this.tryEl, ...(this.views ? { pic: this.views.el } : {}) };
    const lower = h('section', { class: 'panel lower' },
      h('header', { role: 'tablist' }, lb('tape', 'Tape'), lb('lib', 'Library'), lb('try', 'Try'), this.views ? lb('pic', this.views.count > 1 ? 'Pictures' : 'Picture') : null),
      ...Object.values(this.lowerBodies));
    root.append(h('div', { class: 'col-mem' }, memPanel, lower));

    // ---- top-bar figures (main.js places this node in the top bar)
    const fig = (id, label, title) => { const b = h('b', {}, '—'), s = h('small', {}); return { el: h('span', { class: 'tfig', 'data-fig': id, title }, label, b, s), b, s }; };
    this.fTime = fig('time', 'time', 'Cycles over all tests at the last Run');
    this.fSize = fig('size', 'size', 'Statements in your program');
    this.fErr = fig('error', 'error', 'The worst test\'s error ÷ the error allowed; 1 or less passes');
    this.figsEl = h('div', { class: 'tfigs' }, this.fTime.el, this.fSize.el, this.fErr.el);

    this.app.mount(root);
    this.editor = new CodeEditor(cmHost, { onChange: (routine, text) => this.onEdit(routine, text), onBreakpoints: () => this.syncBps() });
    this.editor.setRoutines(job.routines.map((r) => ({ name: r.name, text: this.sources[r.name] })));
    this.mem = new MemoryPanel(this.memWrap, document.getElementById('tooltip'), { labels: () => ({ types: true, fields: true }) });
    this.view = store.settings().view === 'drift' ? 'drift' : 'value';
    this.setView(this.view, true);
    this.setIndices(this.indices, true);
    this.renderTabs();
    this.renderBrief();
    this.setLower('tape');
    this.editor.refresh();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this.mem) { this.mem.retheme(); if (this.views) this.views.retheme(); this.editor.refresh(); } });
  }

  destroy() {
    this.abort();
    document.getElementById('tooltip').hidden = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.compileTimer);
    if (this.views) this.views.destroy();
    this.mem.destroy(); this.mem = null;
    store.flush();
  }

  // ================================================================= the brief
  renderBrief() {
    const job = this.job, b = briefOf(job), el = this.briefEl;
    el.innerHTML = '';
    el.append(h('div', { class: 'task', html: b.task }));
    const dl = h('dl', {});
    for (const [label, html] of [['Accept', b.accept], ['Limit', b.limit], ['Inputs', b.inputs]]) if (html) dl.append(h('dt', {}, label), h('dd', { html }));
    if (dl.children.length) el.append(dl);
    if (b.detail) el.append(h('details', { class: 'detail' }, h('summary', {}, 'Details'), h('div', { html: b.detail })));
    const intro = introOf(job);
    if (intro.length) {
      const box = h('section', { class: 'intro' }, h('h3', {}, 'New'));
      for (const it of intro) box.append(h('div', { class: 'item' }, h('div', {}, h(isCodeName(it.name) ? 'code' : 'b', { class: 'nm' }, it.name), ' ', h('span', { html: it.text })), it.code ? h('pre', {}, it.code) : null));
      el.append(box);
    }
    this.renderHints();
  }

  renderHints() {
    const hints = this.job.hints || [];
    if (this.hintsEl) this.hintsEl.remove();
    if (!hints.length) return;
    const shown = Math.min(this.rec.hints, hints.length);
    const box = this.hintsEl = h('section', { class: 'hints' });
    const open = shown < hints.length ? h('button', { class: 'textlink', 'data-hint': String(shown + 1), onclick: () => { store.setHints(this.job.id, shown + 1); this.renderHints(); } }, shown ? `Hint ${shown + 1}` : `Hint${hints.length > 1 ? ` 1 of ${hints.length}` : ''}`) : null;
    box.append(h('h3', {}, 'Hints', open));
    for (let k = 0; k < shown; k++) box.append(h('div', { class: 'hint', html: hints[k] }));
    this.briefEl.append(box);
  }

  // ================================================================= routine tabs and the def line
  renderTabs() {
    const el = this.tabsEl, job = this.job;
    el.innerHTML = '';
    const errs = this.errorsShown && this.session ? this.session.errors : [];
    const libs = [...this.editor.docs.keys()].filter((n) => !job.routines.some((r) => r.name === n));
    el.hidden = job.routines.length < 2 && !libs.length;
    const tab = (name, extra, cls = '') => h('button', { class: `tab${cls}${this.editor.current === name ? ' on' : ''}`, onclick: () => { this.editor.show(name); this.renderTabs(); this.paintExec(false); } }, name, extra);
    for (const r of job.routines) {
      const n = errs.filter((e) => e.routine === r.name).length;
      el.append(tab(r.name, n ? h('span', { class: 'err' }, `✕ ${n}`) : null));
    }
    for (const name of libs) el.append(tab(name, h('small', {}, 'read only'), ' lib'));
    const name = this.editor.current, own = job.routines.some((r) => r.name === name);
    const owner = own ? job : this.lib?.map[name]?.job;
    this.sigEl.innerHTML = sigHTML(owner, name) + (own ? '' : `<span class="sig-lib">${owner ? `from ${esc(P.jobNo(owner))} ${esc(owner.title)}` : ''}</span>`);
  }

  /** Show a library routine's source, read only, in a tab of its own. */
  openLib(name, source) {
    if (!this.editor.has(name)) this.editor.addDoc(name, source, true);
    this.editor.show(name); this.renderTabs(); this.paintExec(false);
  }

  setSlot(k) {
    if (k === this.slot) return;
    store.setActiveSlot(this.job.id, k);
    this.slot = k;
    this.refreshSources(true);
    this.app.renderTop();
  }

  refreshSources(slotChanged = false) {
    const sources = store.slotSources(this.job, this.slot);
    if (!slotChanged && this.job.routines.every(r => this.sources[r.name] === sources[r.name])) return;
    this.abort();
    this.sources = sources;
    for (const r of this.job.routines) this.editor.setText(r.name, sources[r.name]);
    this.clearRun();
    this.editor.clearErrors(); this.errorsShown = false;
    if (this.views) this.views.forget();
    this.compile();
  }

  // ================================================================= compile
  onEdit(routine, text) {
    this.sources[routine] = text;
    store.setSlotSource(this.job.id, this.slot, routine, text);
    this.abort();
    this.clearRun();
    this.editor.clearLines();
    this.editor.clearErrors(); this.errorsShown = false;
    clearTimeout(this.compileTimer); this.compileTimer = setTimeout(() => this.compile(), 250);
    this.render();
  }

  /** an edit is waiting for its debounced compile: compile now, so we run what is on screen */
  flushCompile() { if (this.compileTimer) this.compile(); }

  compile() {
    clearTimeout(this.compileTimer); this.compileTimer = 0;
    const lib = P.libraryFor(this.job);
    this.lib = lib;
    for (const name of this.editor.readonly) {
      const entry = lib.map[name];
      if (entry && (entry.from === 'player' || P.isDone(entry.job))) this.editor.setText(name, entry.source);
      else this.editor.removeDoc(name);
    }
    try {
      this.session = new JobSession(this.job, { ...this.sources }, { library: lib.map, unavailable: lib.unavailable });
    } catch (e) {
      console.error(e);
      this.session = null; this.fresh = null;
      this.setOutcome('fail', `This job's definition is faulty (not your program): ${esc(e.message)}`);
      this.render();
      return;
    }
    this.renderTabs();
    this.progId = identity(store.hashSources(this.sources), P.compiledPins(this.session));
    if (this.sel >= this.session.decks.length) this.sel = 0;
    this.loadFresh();
    this.renderLib();
    this.render();
  }

  /** Show the compile errors of what is in the editor. Returns true when there are some. */
  showErrors() {
    this.flushCompile();
    if (!this.session || this.session.ok) return false;
    this.errorsShown = true;
    this.editor.showErrors(this.session.errors);
    this.renderTabs();
    const e = this.session.errors[0], n = this.session.errors.length;
    const where = `line ${e.line}${this.job.routines.length > 1 ? ` of ${esc(e.routine)}` : ''}`;
    this.setOutcome('fail', `${where} · ${esc(e.message)}${n > 1 ? ` (and ${n - 1} more)` : ''}`,
      [['Go to it', () => { this.editor.show(e.routine); this.renderTabs(); this.editor.cm.setCursor({ line: e.line - 1, ch: e.col - 1 }); this.editor.focus(); }]]);
    sound('reject');
    return true;
  }

  /** The selected test's inputs, not started: what memory shows when nothing has run. */
  loadFresh() {
    this.fresh = null; this.display = false;
    if (this.session) {
      try {
        if (this.session.ok) this.fresh = this.session.startDeck(this.sel, { tracing: true });
        else {                 // the program does not compile: still show the test's inputs
          const blank = Object.fromEntries(this.job.routines.map((r) => [r.name, blankBody(this.job, r.name)]));
          this.fresh = new JobSession(this.job, blank, { library: this.lib ? this.lib.map : {} }).startDeck(this.sel, { tracing: false });
          this.display = true;
        }
      } catch (e) {
        if (this.session.ok) { console.error(e); this.setOutcome('fail', `This test could not be loaded: ${esc(e.message)}`); }
        this.fresh = null; this.display = false;
      }
    }
    this.mem.clearAccess();
    this.clearTape();
  }

  // ================================================================= runs
  /** Throw away every run: the controller, a stepped test, the marks and the outcome. */
  clearRun() {
    this.abort();
    if (this.ctl) this.ctl.stop();
    this.ctl = null; this.ctlShown = false; this.stepRun = null;
    this.marks = []; this.outcome = null; this.last = null; this.frameDepth = null;
    this.renderOutcome();
  }
  /** Stop whatever is moving (an edit, a slot change, leaving). A paused run stays. */
  abort() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.mode === 'running' && this.ctl) this.ctl.stop();
    this.mode = 'idle';
  }

  /** Can the program run? Shows the compile errors when it cannot. */
  runnable() {
    this.flushCompile();
    if (!this.session || !this.session.decks.length) return false;
    if (!this.session.ok) { this.showErrors(); return false; }
    return true;
  }

  syncBps() {
    const now = this.editor.breakpoints();
    this.bps.clear();
    for (const k of now) this.bps.add(k);
  }

  /** Run's button and keys: Run, Continue while paused, Stop while running. */
  runKey() {
    if (this.mode !== 'idle') { this.stop(); return; }
    if (this.ctl && this.ctl.status === 'breakpoint' && this.ctlShown && !this.stepRun) { this.continueRun(); return; }
    if (this.paused && this.run === this.stepRun) { this.continueStep(); return; }
    this.startRun();
  }

  startRun() {
    if (this.job.library?.length) {
      store.syncFromStorage();
      const current = P.libraryFor(this.job).map;
      // A paused run keeps its compiled library. Only a new Run picks up another tab's pins.
      if (!this.session?.ok || this.session.libraryUsed.some((name) => {
        const entry = this.session.library[name];
        return current[name]?.version !== entry.version || current[name]?.hash !== entry.hash;
      })) this.compile();
    }
    if (!this.runnable()) return;
    this.clearRun();
    this.editor.clearErrors(); this.errorsShown = false; this.renderTabs();
    this.syncBps();
    this.ctl = startRun(this.session, this.bps);
    this.ctlShown = true;
    this.marks = [];
    this.mode = 'running';
    this.clearTape();
    this.loop();
    this.render();
  }

  continueRun() {
    const was = this.ctl.current;
    this.ctl.continue();
    if (was && was.tampered) this.marks = [];
    this.mode = 'running';
    this.outcome = null;
    this.loop();
    this.render();
  }

  stop() {
    const was = this.mode;
    this.abort();
    if (was === 'running') { this.ctlShown = false; this.loadFresh(); this.setOutcome('note', 'Stopped. Nothing was graded.'); }
    else { if (was === 'continuing') this.showTape(this.run); this.setOutcome('paused', this.pausedText()); }
    this.render();
  }

  loop() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.tick()); }

  tick() {
    this.raf = 0;
    if (this.mode === 'running') {
      const ctl = this.ctl, st = ctl.advance(FRAME_MS);
      this.markFromCtl();
      if (st === 'running') { this.render(); this.loop(); return; }
      this.mode = 'idle';
      this.ended(st);
      return;
    }
    if (this.mode === 'continuing') {
      const run = this.stepRun;
      run.run({ ms: FRAME_MS, breakpoints: this.bps.size ? this.bps : null });
      if (run.finished) { this.mode = 'idle'; this.testDone(run, false); return; }
      if (run.breakpointHit) { this.mode = 'idle'; this.showTape(run); this.setOutcome('paused', this.pausedText()); this.afterPause(); return; }
      this.render(); this.loop();
    }
  }

  /** Marks from the controller: its finished tests, and the one running. */
  markFromCtl() {
    const ctl = this.ctl;
    this.marks = [];
    for (const r of ctl.decks) this.marks[r.index] = { state: r.ok ? 'pass' : 'fail', r };
    const cur = ctl.current;
    if (cur && !cur.finished && ctl.status === 'running') this.marks[cur.index] = { state: 'running' };
  }

  /** The controller reached a final status, or a breakpoint. */
  ended(st) {
    const ctl = this.ctl, cur = ctl.current;
    if (cur && Number.isInteger(cur.index)) this.sel = cur.index;
    this.frameDepth = null;
    if (st === 'stopped') { this.render(); return; }
    if (st === 'breakpoint') {
      this.showTape(cur);
      this.setOutcome('paused', this.pausedText());
      this.afterPause();
      return;
    }
    if (cur && this.views) this.views.record(cur);
    const result = ctl.result;
    const outcome = result ? P.recordCheck(this.job, this.slot, ctl.session, { ...result, error: finiteOrNull(result.error) }) : null;
    this.last = { result, outcome };
    if (st === 'fault' || st === 'rejected') {
      sound(st === 'fault' ? 'fault' : 'reject');
      const r = cur.result;
      this.setOutcome('fail', this.failText(r));
      if (r.fault) this.mem.setMarks(cur.tracing ? [...cur.vm.lastAccess().reads, ...cur.vm.lastAccess().writes] : []);
    } else if (st === 'over-limit') {
      sound('reject');
      this.setOutcome('over', `Every test passes, but ${esc(result.failures.map(overText).join('; '))}.`);
    } else if (st === 'accepted') {
      sound('accept');
      this.acceptedOutcome();
    }
    this.showTape(cur);
    this.maybePicture();
    this.app.renderTop();
    this.render();
  }

  acceptedOutcome() {
    const { outcome } = this.last, nx = P.nextJob(this.job);
    const acts = [];
    acts.push(nx ? [`Next job ▸`, () => this.app.openJob(nx.id), { primary: true, attrs: { 'data-next-job': nx.id, title: `${P.jobNo(nx)} ${nx.title}` } }]
      : ['Job board', () => this.app.openBoard(), { primary: true, attrs: { 'data-board': '' } }]);
    if (outcome && outcome.canPin) acts.push(['Use in library', () => this.pinThis(), { attrs: { 'data-pin': '', title: 'Later jobs that call this routine use this version' } }]);
    this.setOutcome('ok', 'Accepted', acts);
  }

  pinThis() {
    const { result } = this.last;
    P.pinSlot(this.job, this.slot, { ...this.session.sources }, result);
    this.last.outcome = { ...this.last.outcome, canPin: false, pinned: true };
    const deps = P.dependents(this.job.id).length;
    toast(deps ? `In your library. ${deps} job${deps > 1 ? 's' : ''} to run again.` : 'In your library.');
    this.acceptedOutcome();
    this.app.renderTop();
  }

  /** Step: one statement of the selected test (or of the test paused at a breakpoint). */
  stepKey() {
    if (this.mode !== 'idle' || !this.runnable()) return;
    const ctl = this.ctl;
    if (ctl && ctl.status === 'breakpoint' && this.ctlShown && !this.stepRun) {
      const run = ctl.current;
      if (run.finished) return;
      this.execOne(run);
      if (run.finished) { this.testDone(run, true); return; }
      this.setOutcome('paused', this.pausedText());
      this.afterPause();
      return;
    }
    let run = this.stepRun;
    if (!run || run.finished) {
      // the fresh test becomes the stepped one, so a statement typed into Try before stepping stays
      run = this.fresh && !this.display && this.fresh.statements === 0 && this.fresh.index === this.sel ? this.fresh : this.session.startDeck(this.sel, { tracing: true });
      if (this.ctl && this.ctl.status === 'breakpoint') { this.ctl.stop(); this.outcome = null; }
      this.stepRun = run; this.fresh = null; this.ctlShown = false;
      this.clearTape();
    }
    if (!run.finished) this.execOne(run);
    if (run.finished) this.testDone(run, true);
    else { this.setOutcome('paused', this.pausedText()); this.afterPause(); }
  }

  /** Execute one statement, traced: the tape grows. */
  execOne(run) {
    if (!run.tracing) run.setTracing(true);
    const st = run.step();
    sound('step');
    this.appendTape(st.tape, st.tapeTruncated);
    if (run.fault) this.mem.setMarks([...st.access.reads, ...st.access.writes]);
  }

  /** Run a stepped test on at full speed, to its end or the next breakpoint. */
  continueStep() {
    this.syncBps();
    this.mode = 'continuing';
    this.outcome = null;
    this.loop();
    this.render();
  }

  /** A test run by Step (or stepped while paused) finished. `stepped`: by the Step button. */
  testDone(run, stepped) {
    const r = run.result;
    if (this.views) this.views.record(run);
    if (run === this.stepRun || !this.ctl || this.ctl.current !== run) {
      this.marks[run.index] = { state: r.ok ? 'pass' : 'fail', r };
      if (r.fault) sound('fault');
      this.setOutcome(r.ok ? 'note' : 'fail', r.ok ? `test ${run.index + 1} passes${run.tampered ? ' (memory changed by Try)' : ''}` : this.failText(r));
    } else {
      // stepped to the end of the test a breakpoint paused: Continue records it and goes on
      this.marks[run.index] = { state: r.ok ? 'pass' : 'fail', r };
      this.setOutcome('paused', `test ${run.index + 1} ${r.ok ? 'passes' : 'fails'} · Continue goes on`);
    }
    if (!stepped) this.showTape(run);
    this.maybePicture();
    this.render();
  }

  /** Reset: back to the selected test's inputs. */
  reset() {
    if (this.mode !== 'idle') this.abort();
    this.clearRun();
    this.loadFresh();
    this.render(true);
  }

  selectTest(i) {
    if (!this.session || i < 0 || i >= this.session.decks.length || this.mode !== 'idle') return;
    this.sel = i;
    if (this.ctl && this.ctl.status === 'breakpoint') { this.ctl.stop(); this.ctl = null; }
    if (this.outcome?.kind === 'paused') { this.outcome = null; this.renderOutcome(); }
    this.stepRun = null; this.ctlShown = false; this.frameDepth = null;
    this.loadFresh();
    this.render(true);
  }

  afterPause() {
    sound('step');
    this.maybePicture();
    this.render();
  }

  /** Switch to the picture tab once per visit, the first time a run has something to show. */
  maybePicture() {
    if (!this.views || this.picShown) return;
    const run = this.run;
    if (!run || this.display || !(run.statements > 0 || run.finished)) return;
    this.picShown = true;
    this.setLower('pic');
  }

  // ================================================================= what the line beside the buttons says
  setOutcome(kind, html, acts = []) { this.outcome = { kind, html, acts }; this.renderOutcome(); }
  renderOutcome() {
    const el = this.outcomeEl, o = this.outcome;
    el.innerHTML = '';
    el.className = `outcome${o ? ` ${o.kind}` : ''}`;
    if (!o) return;
    const mark = { fail: '✕', ok: '✓', over: '✕', paused: '‖', note: '' }[o.kind];
    if (mark) el.append(h('i', {}, mark));
    el.append(h('span', { class: 'msg', html: o.html, title: plainText(o.html) }));
    for (const [label, fn, opt = {}] of o.acts || []) el.append(h('button', { class: `btn sm${opt.primary ? ' primary' : ''}`, ...(opt.attrs || {}), onclick: fn }, label));
  }
  pausedText() {
    const run = this.run, pos = run && run.vm.active ? run.vm.position() : null;
    const t = `test ${(run ? run.index : this.sel) + 1}`;
    if (!pos) return `${t} · between two calls`;
    const multi = this.job.routines.length > 1 || pos.routine !== this.job.routines[0].name;
    return `${t} · line ${pos.line}${multi ? ` of ${esc(pos.routine)}` : ''}`;
  }
  /** "test 2 (zero pivot) · division by zero · line 10" */
  failText(r) {
    const d = this.session.decks[r.index], head = `test ${r.index + 1} <span class="tn">(${esc(d ? d.name : '')})</span>`;
    return `${head} · ${this.shortReason(r)}`;
  }
  /** The reason in a few words, for the outcome line (the tests list gives it in full). */
  shortReason(r) {
    if (!r.fault && !r.overAllowance && r.driverFailure == null && Number.isFinite(r.error) && r.error > 1) { const e = fmtErr(r.error); return e === '> 1' ? 'error is just over the tolerance' : `error is ${e}${e.includes('×') ? ' times' : '×'} the tolerance`; }
    return this.reason(r);
  }
  /** Why a test failed, in a few words. */
  reason(r) {
    const deck = this.session.decks[r.index];
    const lim = limitReason(this.job, deck, r, (x) => this.reason(x));
    if (lim) return lim;
    if (r.fault) {
      if (r.fault.kind === 'cycle-cap') { const cap = cycleCapOf(this.job, deck); return `over the cycle limit${cap != null ? ` of ${fmtInt(cap)}` : ''}`; }
      const multi = this.job.routines.length > 1 || r.fault.routine !== this.job.routines[0].name;
      return `${esc(r.fault.message)}${r.fault.line ? ` · line ${r.fault.line}${multi ? ` of ${esc(r.fault.routine)}` : ''}` : ''}`;
    }
    if (r.quantity != null && r.tolerance != null) {
      return `${esc(r.label || 'error')} ${fmtNum(r.quantity)}, allowed ${fmtNum(r.tolerance)}${r.message ? ` · ${esc(r.message)}` : ''}`;
    }
    return esc(r.message || (r.ok ? 'passes' : 'not accepted'));
  }

  // ================================================================= Try (the immediate line)
  onImmKey(e) {
    if (e.key === 'Enter' && !e.ctrlKey) {
      const text = this.immInput.value.trim();
      if (!text) return;
      this.history.push(text); this.histPos = this.history.length;
      this.immInput.value = '';
      this.immediate(text);
      e.preventDefault();
    } else if (e.key === 'ArrowUp' && !e.altKey) {
      if (this.histPos > 0) { this.histPos--; this.immInput.value = this.history[this.histPos]; }
      e.preventDefault();
    } else if (e.key === 'ArrowDown' && !e.altKey) {
      if (this.histPos < this.history.length) { this.histPos++; this.immInput.value = this.history[this.histPos] ?? ''; }
      e.preventDefault();
    }
  }

  immediate(text) {
    if (this.mode !== 'idle') this.stop();
    this.flushCompile();
    const out = (cls, t) => { this.tryLog.append(h('div', { class: cls }, t)); this.tryLog.scrollTop = this.tryLog.scrollHeight; };
    out('in', `› ${text}`);
    const run = this.run;
    if (!run || this.display) { out('err', 'The program does not compile: fix it first.'); return; }
    let res;
    try { res = run.execImmediate(text); } catch (err) { res = { ok: false, error: { message: String(err.message || err) } }; }
    if (res.tape && res.tape.length) this.appendTape(res.tape, false, true);
    if (!res.ok) {
      if (res.error) out('err', `${res.error.col && res.error.col > 1 ? ' '.repeat(res.error.col + 1) + '^ ' : ''}${res.error.message}`);
      else if (res.fault) out('err', `The machine stopped: ${res.fault.message}`);
    } else if (res.value) {
      const v = res.value;
      out('val', `= ${v.kind === 'scalar' ? `${v.text}${v.type ? `  (${v.type})` : ''}` : v.kind === 'vector' ? `[ ${v.items.map((x) => x.text).join('  ')} ]` : v.kind === 'boolean' ? (v.value ? 'True' : 'False') : JSON.stringify(v)}`);
    } else out('val', 'done · memory changed: Run grades from fresh inputs');
    this.immCount = (this.immCount || 0) + 1;
    this.render();
  }

  // ================================================================= tape
  clearTape() { this.tapeBody.innerHTML = ''; }
  pruneTape() {
    while (this.tapeBody.childElementCount > TAPE_MAX) this.tapeBody.firstChild.remove();
    this.tapeEl.scrollTop = this.tapeEl.scrollHeight;
  }
  /** The tape of a test so far (a pause, a fault, the end): the last statement's operations marked, the earlier ones above them. */
  showTape(run) {
    this.clearTape();
    if (!run || !run.tracing) return;
    const st = run.tape();
    if (st.recentTape) this.appendTape(st.recentTape, false, false, false);
    if (st.tape) this.appendTape(st.tape, st.tapeTruncated);
  }
  /** Add operations to the tape; `last`: they are the latest statement's (marked). */
  appendTape(entries, truncated, imm = false, last = true) {
    if (!entries || !entries.length) return;
    if (last) for (const prev of this.tapeBody.querySelectorAll('tr.last')) prev.className = '';
    const frag = document.createDocumentFragment();
    for (let i = Math.max(0, entries.length - TAPE_MAX); i < entries.length; i++) {
      const e = entries[i];
      if (e.gap) { frag.append(gapRow()); continue; }
      const [left, stored] = String(e.text).split(' → ');
      const eq = left.lastIndexOf(' = ');
      let op = left, exact = '', st = stored ?? '';
      if (stored === undefined && eq >= 0) { op = left.slice(0, eq); st = left.slice(eq + 3); }      // max(a, b) = stored
      else if (eq >= 0) { op = left.slice(0, eq); exact = left.slice(eq + 3); }
      const exactTd = h('td', {});
      if (exact && isRounded(e)) {             // the digits that rounding removes
        let k = 0; while (k < exact.length && k < st.length && exact[k] === st[k]) k++;
        exactTd.append(exact.slice(0, k), h('span', { class: 'drop' }, exact.slice(k)));
      } else exactTd.textContent = exact;
      frag.append(h('tr', { class: last ? 'last' : '' }, h('td', {}, imm ? '›' : e.line ? String(e.line) : ''), h('td', { class: 'l' }, op), exactTd, h('td', {}, st), h('td', { class: 'cost' }, e.cost ? String(e.cost) : '')));
    }
    if (truncated) frag.append(gapRow());
    this.tapeBody.append(frag);
    this.pruneTape();
  }

  // ================================================================= the tabs under memory
  setLower(k) {
    if (!this.lowerBodies[k]) k = 'tape';
    this.lower = k;
    for (const [key, body] of Object.entries(this.lowerBodies)) body.hidden = key !== k;
    for (const [key, b] of Object.entries(this.lowerBtns)) { b.classList.toggle('on', key === k); b.setAttribute('aria-selected', String(key === k)); }
    if (k === 'try') this.immInput.focus({ preventScroll: true });
    if (k === 'pic' && this.views) { this.picShown = true; this.views.refresh(true); }
  }
  onViewTab() { this.renderMemory(); }
  onViewSize() {}

  renderLib() {
    const el = this.libEl, job = this.job;
    el.innerHTML = '';
    const solved = new Set(P.campaign.jobs.filter((j) => P.isDone(j)).map((j) => j.id));
    const L = listing(job, this.lib || P.libraryFor(job), solved);
    const row = (sig, desc, side, attrs = {}) => h('div', { class: 'lrow', ...attrs }, h('code', {}, sig), h('span', { class: 'd' }, desc || ''), h('span', { class: 's' }, side || ''));
    if (L.routines.length) {
      el.append(h('h4', {}, 'Your library'));
      for (const r of L.routines) {
        const whose = r.from === 'player' ? 'yours' : 'Bureau';
        // Once its job is solved, a routine also shows the textbook name of what it does.
        const owner = P.campaign.exporter.get(r.name);
        const named = owner && solved.has(owner.id) ? methodsOf(owner.id) : [];
        const desc = named.length ? `${r.description || ''}${r.description ? ' ' : ''}(${named.join(', ')})` : r.description;
        const ln = row(r.signature.replace(/^def /, '').replace(/:$/, ''), desc, whose, { 'data-routine': r.name });
        if (r.source != null) { ln.classList.add('open'); ln.title = 'Show its source'; ln.addEventListener('click', () => this.openLib(r.name, r.source)); }
        else ln.title = 'Sealed until you solve its job';
        el.append(ln);
      }
    }
    if (L.natives.length) {
      el.append(h('h4', {}, 'This job'));
      for (const n of L.natives) el.append(row(n.signature, n.description, n.cost));
    }
    el.append(h('h4', {}, 'Built in'));
    for (const b of L.builtins) el.append(row(b.signature, b.description, b.cost));
  }

  // ================================================================= views of memory
  setView(v, quiet = false) {
    if (v !== 'value' && v !== 'drift') return;
    this.view = v;
    if (!quiet) store.setSetting('view', v);
    for (const [k, b] of Object.entries(this.viewBtns)) b.classList.toggle('on', k === v);
    this.mem.setView(v);
    this.renderVars();
  }
  setIndices(on, quiet = false) {
    this.indices = on;
    if (!quiet) store.setSetting('indices', on);
    this.indicesBtn.classList.toggle('on', on);
    this.indicesBtn.setAttribute('aria-pressed', String(on));
    if (!quiet) this.render();
  }

  // ================================================================= render
  render(reveal) {
    if (!this.mem) return;
    if (this.frameDepth !== null && (!this.run || this.frameDepth >= this.run.vm.stack.length - 1)) this.frameDepth = null;
    this.acc = this.paused && this.frameDepth === null ? accessesOf(this.run) : null;
    this.renderButtons();
    this.renderFigures();
    this.renderTests();
    this.legendEl.hidden = !this.acc || !(this.acc.cellReads.length + this.acc.cellWrites.length + this.acc.scalarReads.length + this.acc.scalarWrites.length);
    this.renderMemory();
    this.renderVars();
    this.paintExec(reveal);
    if (this.views && this.lower === 'pic') this.views.refresh();
  }

  renderButtons() {
    const moving = this.mode !== 'idle';
    const ctlPaused = this.ctl && this.ctl.status === 'breakpoint' && this.ctlShown && !this.stepRun;
    const cont = !moving && (ctlPaused || (this.paused && this.run === this.stepRun));
    const can = !!this.session && this.session.decks.length > 0;
    this.btnRun.textContent = moving ? 'Stop' : cont ? 'Continue' : 'Run';
    this.btnRun.disabled = !moving && !can;
    this.btnRun.title = moving ? 'Stop (Esc)' : cont ? `Run on to the next breakpoint or the end (${keyList('run')})` : `Run every test (${keyList('run')})`;
    this.btnStep.disabled = moving || !can || (ctlPaused && this.ctl.current.finished);
    // nothing to reset: no run, no stepped test, no Try changes, and no outcome other than a compile error
    this.btnReset.disabled = moving || (!this.ctl && !this.stepRun && !(this.outcome && !this.errorsShown) && !(this.fresh && this.fresh.tampered));
  }

  /** The last graded run of what is in the editor, from this visit or the save. */
  lastFigures() {
    if (this.last && this.last.result) return { ...this.last.result, passed: this.last.result.passed };
    const r = this.rec.slots[this.slot].result;
    return r && r.hash === store.hashSources(this.sources) && P.versionsCurrent(r) ? r : null;
  }
  renderFigures() {
    const lim = this.job.limits || {}, par = this.job.par || {};
    const f = this.lastFigures(), whole = f && f.complete !== false, old = f && (f.stale || f.oldCode);
    const set = (fg, text, ok, over, sub, title) => { fg.b.textContent = text; fg.b.className = over ? 'over' : ok ? 'ok' : old ? 'old' : ''; fg.s.textContent = sub; fg.el.title = title; };
    set(this.fTime, whole ? fmtInt(f.time) : '—', f && f.passed && !old, whole && lim.cycles != null && f.time > lim.cycles, lim.cycles != null ? `/ ${fmtInt(lim.cycles)}` : '',
      `TIME: cycles over all tests at the last Run.${lim.cycles != null ? ` Limit ${fmtInt(lim.cycles)}.` : ''}${par.cycles != null ? ` A good solution: ${fmtInt(par.cycles)}.` : ''}${old ? ' From before an update: Run again.' : ''}`);
    const size = this.session && this.session.ok && !this.blank ? this.session.size : null;
    set(this.fSize, size != null ? String(size) : '—', f && f.passed && !old, size != null && lim.size != null && size > lim.size, lim.size != null ? `/ ${lim.size}` : '',
      `SIZE: statements in your program.${lim.size != null ? ` Limit ${lim.size}.` : ''}${par.size != null ? ` A good solution: ${par.size}.` : ''}`);
    set(this.fErr, whole ? fmtErr(f.error) : '—', f && f.passed && !old, whole && Number.isFinite(f.error) && !(f.error <= 1), '',
      'ERROR: the worst test\'s error ÷ the error allowed, at the last Run. 1 or less passes.');
  }

  renderTests() {
    const el = this.testsEl;
    el.innerHTML = '';
    if (!this.session) return;
    const decks = this.session.decks;
    const shownIdx = this.run && Number.isInteger(this.run.index) ? this.run.index : this.sel;
    const dots = h('div', { class: 'dots', role: 'listbox', 'aria-label': 'Tests' });
    decks.forEach((d, i) => {
      const m = this.marks[i] || {};
      const word = m.state === 'pass' ? 'passes' : m.state === 'fail' ? 'fails' : m.state === 'running' ? 'running' : 'not run';
      dots.append(h('button', { class: `dot ${m.state || ''}${i === this.sel ? ' sel' : ''}`, role: 'option', 'aria-selected': String(i === this.sel), 'data-test': String(i),
        title: `Test ${i + 1}: ${d.name} · ${word}`, onclick: () => this.selectTest(i) }));
    });
    const passed = this.marks.filter((m) => m && m.state === 'pass').length;
    const open = !!this.testsOpen;
    const head = h('button', { class: 'thead', 'aria-expanded': String(open), onclick: () => { this.testsOpen = !open; this.renderTests(); } },
      h('span', { class: 'lbl' }, 'Tests'), h('span', { class: 'cnt' }, this.marks.some((m) => m && m.r) ? `${passed}/${decks.length}` : String(decks.length)), h('i', { class: 'caret' }, open ? '▾' : '▸'));
    el.append(h('div', { class: 'trow' }, head, dots));
    if (!open) return;
    const list = h('ol', { class: 'tlist' });
    decks.forEach((d, i) => {
      const m = this.marks[i] || {};
      const live = i === shownIdx && this.run && !this.display && (this.run.statements > 0 || this.run.finished) ? { cycles: this.run.vm.cycles, steps: this.run.vm.steps, calls: runCalls(this.run) } : usedBy(m.r);
      const rows = limitRows(this.job, d, live);
      const what = m.state === 'fail' ? this.reason(m.r) : m.r ? `${fmtInt(m.r.cycles)} cycles${m.r.error != null && Number.isFinite(m.r.error) ? ` · error ${fmtErr(m.r.error)}` : ''}` : '';
      list.append(h('li', { class: `${m.state || ''}${i === this.sel ? ' sel' : ''}`, 'data-test': String(i), onclick: () => this.selectTest(i) },
        h('i', { class: 'dot' }), h('span', { class: 'n' }, String(i + 1)), h('span', { class: 'nm' }, d.name),
        h('span', { class: 'r', html: what }),
        rows.length ? h('span', { class: `lim${rows.some((r) => r.over) ? ' over' : ''}` }, rows.map((r) => `${r.id.startsWith('calls:') ? `${r.label} calls` : r.label.toLowerCase()} ${rowText(r)}`).join(' · ')) : null));
    });
    el.append(list);
  }

  renderMemory() {
    const run = this.run;
    if (!run) { this.mem.setData([], this.job.precision); this.callEl.hidden = true; return; }
    const alias = new Map();
    const st = run.vm.callStack();
    if (st.length) {
      const fr = run.frame(this.frameDepth ?? st.length - 1);
      if (fr) for (const a of fr.arrays) if (a.name !== a.array) alias.set(a.array, `${a.name} in ${fr.routine}`);
    }
    const key = this.stateKey();
    const arrays = run.memory().arrays;
    this.memWrap.hidden = !arrays.length;
    this.mem.setData(arrays, this.job.precision, alias, { key });
    // the memory column asks for what its arrays need (styles: --mem-want); it only grows during a visit
    const want = this.mem.naturalWidth();
    if (want > (this.memWant || 0)) { this.memWant = want; this.root.style.setProperty('--mem-want', `${want}px`); }
    const acc = this.acc;
    if (acc) this.mem.setAccess({ reads: acc.cellReads, writes: acc.cellWrites });
    else if (!run.fault) this.mem.setAccess(null);
    if (this.job.store && this.mode !== 'running' && key !== this.storeKey) { this.storeKey = key; this.mem.setStore(this.display ? null : runStore(run)); }
    // where a called routine was called from
    const call = this.callEl;
    call.hidden = st.length < 2;
    if (!call.hidden) {
      const depth = this.frameDepth ?? st.length - 1;
      call.innerHTML = '';
      for (let d = st.length - 1; d >= 0; d--) {
        call.append(h('span', { class: 'lbl' }, d === st.length - 1 ? 'in' : 'called from'),
          h('button', { class: d === depth ? 'on' : '', title: 'Show this routine\'s variables', onclick: () => { this.frameDepth = d === st.length - 1 ? null : d; this.render(); } }, d === st.length - 1 ? st[d].routine : `${st[d].routine} line ${st[d].line}`));
      }
    }
  }

  /** What tells one state of the run in memory from another (memory and the pictures redraw when it changes). */
  stateKey() {
    const run = this.run;
    if (!run) return 'none';
    if (!this.runIds) this.runIds = new WeakMap();
    if (!this.runIds.has(run)) this.runIds.set(run, (this.runSeq = (this.runSeq || 0) + 1));
    return `${this.runIds.get(run)}:${run.vm.steps}:${run.vm.cycles}:${this.immCount || 0}:${run.status}`;
  }
  programId() { return this.progId || 'none'; }

  /** Variables: name, type, value. While paused, the ones the next statement reads and writes are outlined. */
  renderVars() {
    const el = this.varsEl, run = this.run;
    if (!el) return;
    el.innerHTML = '';
    if (!run) return;
    const p = this.job.precision, decls = memoryDecls(this.job);
    const st = run.vm.callStack(), depth = this.frameDepth ?? st.length - 1;
    const acc = this.acc;
    const reads = new Set(acc ? [...acc.scalarReads, ...(this.indices ? acc.indexOnly : [])] : []), writes = new Set(acc ? acc.scalarWrites : []);
    let list, title = null, accReg = null;
    if (st.length) {
      const fr = run.frame(depth);
      list = fr.scalars.map((s) => ({ ...s }));
      accReg = fr.acc;
      if (depth > 0 || fr.routine !== this.job.routines[0].name) title = `in ${fr.routine}`;
    } else {
      const mem = run.memory();
      list = mem.scalars.map((s) => ({ ...s, role: (decls.find((d) => d.name === s.name) || {}).mode || 'memory' }));
      const ef = run.finished && !this.display && this.session && this.session.size > 0 ? run.endFrame() : null;        // the routine's own variables, greyed
      if (ef) list.push(...ef.scalars.filter((s) => s.role === 'local' && s.type !== null && !list.some((x) => x.name === s.name)).map((s) => ({ ...s, gone: true })));
    }
    // the read / written legend ends the variables' row while the access colours are shown
    const legend = () => { if (!this.legendEl.hidden) el.append(this.legendEl); };
    if (!list.length && !accReg) { legend(); return; }
    if (title) el.append(h('div', { class: 'vhead' }, title));
    const tt = document.getElementById('tooltip');
    const cell = (s) => {
      let cls = 'cell', d = 0;
      if (s.type === null) cls += ' unset';
      else if (s.type === 'int') cls += ' int';
      else if (this.view === 'drift') { d = scalarDrift(s.value, s.shadow); const L = driftLevel(d, p); cls += Number.isNaN(L) ? ' div' : L ? ` d${L}` : ''; }
      const rd = reads.has(s.name), wr = writes.has(s.name);
      const node = h('span', { class: `var${s.gone ? ' gone' : ''}${rd ? ' rd' : ''}${wr ? ' wr' : ''}`, 'data-var': s.name },
        h('b', {}, s.name), h('small', {}, s.type || ''), h('span', { class: cls }, s.type === null ? '—' : s.text.replace('-', '−')));
      const note = s.gone ? 'As it was when the routine ended.' : '';
      node.addEventListener('mousemove', (e) => {
        tt.innerHTML = `<div class="tt-h">${esc(s.name)}</div>${cellRows(s.text, s.type, s.shadow, s.type === 'real' ? scalarDrift(s.value, s.shadow) : 0, p)}${note ? `<div class="tt-note">${note}</div>` : ''}`;
        tt.hidden = false; placeTooltip(tt, e);
      });
      node.addEventListener('mouseleave', () => { tt.hidden = true; });
      return node;
    };
    for (const s of list) el.append(cell(s));
    if (accReg) el.append(cell({ name: 'acc', ...accReg }));
    legend();
  }

  /** The line about to run (or the faulting one), and the names in it the next statement reads and writes. */
  paintExec(reveal = this.run !== this.fresh) {
    const ed = this.editor, before = ed.current;
    ed.clearLines();
    const run = this.run;
    this.sealedEl.hidden = true;
    if (run && !this.display && this.session && (this.session.size > 0 || !this.blank)) {
      if (run.fault && run.finished) {
        const f = run.fault, st = run.vm.callStack();
        for (let d = 0; d < st.length - 1; d++) { this.ensureLibTab(st[d].routine); ed.markLine(st[d].routine, st[d].line, 'line-caller', false); }
        if (f.line) { this.ensureLibTab(f.routine); ed.markLine(f.routine, f.line, 'line-fault', reveal && this.mode === 'idle'); }
      } else if (this.paused) {
        const st = run.vm.callStack(), depth = this.frameDepth ?? st.length - 1;
        for (let d = 0; d < st.length; d++) {
          const fr = st[d];
          this.ensureLibTab(fr.routine);
          if (d === st.length - 1) ed.markLine(fr.routine, fr.line, 'line-exec', reveal && d === depth);
          else ed.markLine(fr.routine, fr.line, 'line-caller', reveal && d === depth);
        }
        const top = st[st.length - 1];
        if (top && this.acc) {
          // arrays by the names this routine knows them by (the engine reports memory names)
          const fr = run.frame(st.length - 1), local = new Map();
          for (const x of (fr && fr.arrays) || []) local.set(x.array, [...(local.get(x.array) || []), x.name]);
          const names = (cells) => [...new Set(cells.flatMap((c) => local.get(c.array) || [c.array]))];
          const reads = [...this.acc.scalarReads, ...(this.indices ? this.acc.indexOnly : []), ...names(this.acc.cellReads)];
          ed.markNames(top.routine, top.line, reads, [...this.acc.scalarWrites, ...names(this.acc.cellWrites)]);
        }
        const shown = st[depth];
        if (shown && !ed.has(shown.routine)) {
          this.sealedEl.hidden = false;
          this.sealedEl.textContent = `Running ${shown.routine}, line ${shown.line}: a Bureau routine, sealed.`;
        }
      }
    }
    if (ed.current !== before) this.renderTabs();
  }

  /** While stepping inside a library routine of the player's own, show its source read only. */
  ensureLibTab(routine) {
    if (this.editor.has(routine)) return;
    const entry = this.session.library[routine];
    if (!entry || (entry.from !== 'player' && !P.isDone(entry.job))) return;
    this.editor.addDoc(routine, entry.source, true);
    this.renderTabs();
  }
}

// ------------------------------------------------------------------ helpers
const gapRow = () => h('tr', { class: 'mark' }, h('td', { colspan: 5 }, 'More than 2000 operations in this statement; the rest are not listed.'));
function plainText(html) { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; }
/** "TIME 1200 is over the limit of 1000" → "TIME 1 200 is over the limit of 1 000" */
const overText = (s) => s.replace(/\d{4,}/g, (n) => fmtInt(Number(n)));

/** Did this tape entry store something other than its exact result? */
function isRounded(e) {
  if (e.exact === undefined || e.stored === undefined || /^(true|false)$/.test(e.stored)) return false;
  if (String(e.exact).endsWith('…')) return true;
  const a = Number(e.exact), b = Number(e.stored);
  return Number.isFinite(a) && Number.isFinite(b) ? a !== b : e.exact !== e.stored;
}

/** The read-only def line above a routine's editor: exactly `def name(args):` (PLAN §2.1). */
/** An intro item's name in code type when it is code (`sqrt(x)`, `a, b = b, a`), else in words (`Tape`). */
const isCodeName = (n) => /[()[\]=_.,+*\/@:]/.test(n) || /^[a-z_][a-z0-9_]*$/.test(n);

export function sigHTML(job, name) {
  let s = null;
  try { s = job ? signature(job, name) : null; } catch (e) { console.warn(e); }
  if (!s) return `<span class="sig-def"><span class="kw">def</span> <b>${esc(name)}</b>(…):</span>`;
  const def = esc(s.def).replace(/^def ([A-Za-z_][A-Za-z0-9_]*)/, '<span class="kw">def</span> <b>$1</b>').replace(/: int\b/g, ': <span class="ty">int</span>');
  return `<span class="sig-def">${def}</span>`;
}

/** A routine body that compiles, for showing a test's inputs while the player's program does not. It never runs. */
function blankBody(job, name) {
  try {
    const r = signature(job, name).results.map((x) => x.name);
    return r.length ? `${r.map((n) => `${n} = 0\n`).join('')}return ${r.join(', ')}\n` : '';
  } catch { return ''; }
}

/** An example for the Try line in this job's own names. */
function immExample(job) {
  const mem = memoryDecls(job);
  const mat = mem.find((d) => d.kind === 'matrix'), vec = mem.find((d) => d.kind === 'vector');
  if (mat) return `e.g. ${mat.name}[0, 0] * 2`;
  if (vec) return `e.g. ${vec.name}[0:3]`;
  return 'e.g. 1.0 + 10000.0';
}

function memoryDecls(job) {
  if (job.memory) return job.memory;
  const seen = new Map();
  for (const r of job.routines) for (const p of r.params || []) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
}
