// jobscreen.js — the console for one job: card, order code, memory, tape,
// transport, decks, Verify and the score card.
import { JobSession } from '../engine/index.js';
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt, fmtSci, toast, finiteOrNull } from './format.js';
import { CodeEditor } from './editor.js';
import { MemoryPanel, driftLegendCSS, logLegendCSS, valueLegendCSS } from './memory.js';
import { sound } from './audio.js';
import { cardToHtml } from '../jobs/card.js';

const SPEEDS = [1, 2, 4, 8, 15, 30, 60, 120, 250, 500, 1000, 3000];
const TAPE_MAX = 400;
const TRACE_EACH_MAX = 48;      // up to this many statements per frame are traced one by one
const FRAME_MS = 8;

export class JobScreen {
  constructor(app, job) {
    this.app = app;
    this.job = job;
    this.chapter = P.chapterOf(job);
    this.slot = this.rec.slot;
    this.sources = store.slotSources(job, this.slot);
    this.session = null;
    this.run = null;
    this.deck = 0;
    this.mode = 'idle';            // idle | run | fast | verify | seek
    this.deckResults = [];         // per deck: DeckResult from verify or a finished run (for the current sources)
    this.verify = null;
    this.verifyResult = null;
    this.bar = null;               // failbar content
    this.frameDepth = null;        // selected call-stack frame (null = innermost)
    this.history = [];
    this.histPos = 0;
    this.lastCheckAt = 0;
    this.speed = store.settings().speed ?? 4;
    this.raf = 0;
    this.compileTimer = 0;
    this.build();
    this.compile();
  }

  // ================================================================= DOM
  build() {
    const job = this.job;
    const root = this.root = h('div', { class: 'jobscreen' });

    // ---- job card
    this.cardBody = h('div', { class: 'card-body' });
    root.append(h('section', { class: 'panel col-card' },
      h('div', { class: 'phead' }, h('span', { class: 'title' }, 'Job card'), h('span', { class: 'grow' }), h('span', {}, P.jobNo(job))),
      this.cardBody));

    // ---- code column
    this.tabsEl = h('div', { class: 'tabs' });
    this.sigEl = h('div', { class: 'sigbar' });
    const cmHost = h('div', { class: 'cm-host' });
    this.sealedEl = h('div', { class: 'sealed-note', hidden: true });
    cmHost.append(this.sealedEl);
    const editorPanel = h('section', { class: 'panel editor-panel' },
      h('div', { class: 'phead' }, h('span', { class: 'title' }, 'Order code'), h('span', { class: 'grow' }),
        h('span', { title: 'click a line number to set a breakpoint' }, 'gutter: breakpoints')),
      this.tabsEl, this.sigEl, cmHost);
    this.tapeEl = h('div', { class: 'tape' });
    this.immInput = h('input', { type: 'text', spellcheck: 'false', placeholder: 'immediate line — Enter runs it now:  A[2,2] * 3    t = sqrt(2.)    ↑↓ history', onkeydown: (e) => this.onImmKey(e) });
    this.tapeCount = h('span', {}, '');
    const tapePanel = h('section', { class: 'panel tape-panel' },
      h('div', { class: 'phead' }, h('span', { class: 'title' }, 'Tape'), h('span', {}, 'operands · exact · stored'), h('span', { class: 'grow' }), this.tapeCount,
        h('button', { class: 'btn small', onclick: () => this.clearTape() }, 'clear')),
      this.tapeEl,
      h('div', { class: 'immediate' }, h('span', { class: 'prompt' }, '›'), this.immInput));
    root.append(h('div', { class: 'col-code' }, editorPanel, tapePanel));

    // ---- memory column
    this.memWrap = h('div', { class: 'mem-wrap' });
    this.memOverlay = h('div', { class: 'mem-overlay', hidden: true });
    this.memWrap.append(this.memOverlay);
    this.viewBtns = {};
    const seg = h('div', { class: 'seg' }, ...['value', 'drift', 'log'].map((v) => (this.viewBtns[v] = h('button', { onclick: () => this.setView(v), title: { value: 'machine values (V)', drift: 'rounding drift: distance from the unrounded twin (D)', log: 'orders of magnitude (L)' }[v] }, v.toUpperCase()))));
    this.legendBar = h('span', { class: 'bar' });
    this.legendLo = h('span', {}); this.legendHi = h('span', {});
    this.legend = h('span', { class: 'legend' }, this.legendLo, this.legendBar, this.legendHi);
    const memPanel = h('section', { class: 'panel mem-panel' },
      h('div', { class: 'phead' }, h('span', { class: 'title' }, 'Memory'), seg, h('span', { class: 'grow' }), this.legend), this.memWrap);
    this.varsEl = h('div', { class: 'vars' });
    this.stackEl = h('div', { class: 'stack' });
    const regsPanel = h('section', { class: 'panel regs-panel' },
      h('div', { class: 'phead' }, h('span', { class: 'title' }, 'Registers'), h('span', { class: 'grow' }), this.regsInfo = h('span', {})),
      h('div', { class: 'regs' }, this.varsEl, this.stackEl));
    root.append(h('div', { class: 'col-mem' }, memPanel, regsPanel));

    // ---- failbar
    this.barEl = h('div', { class: 'failbar', hidden: true });
    root.append(this.barEl);

    // ---- console
    const B = (label, icon, key, fn, title, cls = '') => h('button', { class: `btn ${cls}`, onclick: fn, title }, h('span', { class: 'ic' }, icon), label, h('span', { class: 'k' }, key));
    this.btnStep = B('Step', '▸|', 'F10', () => this.step(), 'execute one statement (F10 or Alt+S)');
    this.btnRun = B('Run', '▶', 'F5', () => this.startMode('run'), 'run, animated, at the set speed (F5 or Alt+R)');
    this.btnFast = B('Fast', '▶▶', 'F6', () => this.startMode('fast'), 'run as fast as the machine goes (F6 or Alt+F)');
    this.btnStop = B('Stop', '■', 'Esc', () => this.stop(), 'stop (Esc)');
    this.btnReset = B('Reset', '↺', 'F8', () => this.resetDeck(), 'reload this deck from fresh inputs (F8 or Alt+X)');
    this.speedLabel = h('span', {});
    const speed = h('input', { type: 'range', min: 0, max: SPEEDS.length - 1, step: 1, value: this.speed, oninput: (e) => { this.speed = +e.target.value; store.setSetting('speed', this.speed); this.updateSpeed(); } });
    this.lightsEl = h('div', { class: 'lights' });
    this.deckHead = h('div', { class: 'hd' });
    this.scCycles = this.scoreBox('cycles');
    this.scSize = this.scoreBox('size');
    this.scAccept = this.scoreBox('acceptance', 'accept');
    this.btnVerify = h('button', { class: 'btn primary', onclick: () => this.startVerify(), title: 'run every deck and score the program (F9 or Alt+V)' }, 'Verify', h('span', { class: 'k' }, 'F9'));
    this.progressFill = h('div', { class: 'fill' });
    root.append(h('div', { class: 'console' },
      h('div', { class: 'console-inner', style: { gridColumn: '1 / 4' } },
        h('div', { class: 'transport' }, this.btnStep, this.btnRun, this.btnFast, this.btnStop, this.btnReset,
          h('div', { class: 'speed' }, h('span', {}, 'speed ', this.speedLabel), speed)),
        h('div', { class: 'decks' }, this.deckHead, this.lightsEl),
        h('div', { class: 'scores' }, this.scCycles.el, this.scSize.el, this.scAccept.el, h('div', { class: 'verify-box' }, this.btnVerify)),
        h('div', { class: 'progress' }, this.progressFill))));

    this.app.mount(root);
    this.updateSpeed();

    // editor + memory need layout
    this.editor = new CodeEditor(cmHost, {
      onChange: (routine, text) => this.onEdit(routine, text),
      onBreakpoints: () => {},
    });
    this.editor.setRoutines(job.routines.map((r) => ({ name: r.name, text: this.sources[r.name] })));
    this.mem = new MemoryPanel(this.memWrap, document.getElementById('tooltip'));
    this.mem.onDrawn = (sum) => this.updateLegendRange(sum);
    this.setView(store.settings().view || 'value');
    this.renderTabs();
    this.renderCard();
    this.renderTape();
    this.editor.refresh();
  }

  get rec() { return store.jobRec(this.job.id); }   // never cache: another tab may replace the save

  scoreBox(label, cls = '') {
    const vl = h('div', { class: 'vl' }, '—'), sub = h('div', { class: 'sub' }, '');
    const lb = h('div', { class: 'lb' }, label);
    return { el: h('div', { class: `score ${cls}` }, lb, vl, sub), vl, sub, lb };
  }

  destroy() {
    this.stop();
    document.getElementById('tooltip').hidden = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.compileTimer);
    store.flush();
  }

  // ================================================================= card
  renderCard() {
    const job = this.job, ch = this.chapter, rec = this.rec;
    const el = this.cardBody;
    el.innerHTML = '';
    const state = P.jobState(job);
    el.append(
      h('div', { class: 'jobno' }, `JOB ${P.jobNo(job)}${job.optional ? ' ★' : ''} · CHAPTER ${job.chapter}${ch ? ' · ' + ch.title.toUpperCase() : ''}`),
      h('h1', {}, job.title),
      h('div', { class: 'statusline' },
        state === 'solved' ? h('span', { class: 'ok' }, '● accepted') : state === 'skipped' ? h('span', { class: 'skip' }, '◌ requisitioned (bureau routine issued)') : h('span', { class: 'note' }, '○ open'),
        P.isStale(job) ? h('span', { class: 'stale' }, '  · stale: a library routine changed; re-verify') : null),
      h('h2', {}, 'Brief'),
      h('div', { class: 'brief', html: cardToHtml(job.brief) || '<p>(no brief)</p>' }),
    );
    // signatures
    el.append(h('h2', {}, 'Routines you write'));
    for (const r of job.routines) el.append(h('div', { class: 'sig', html: sigHTML(r) }));
    // memory
    const decls = memoryDecls(job);
    if (decls.length) {
      el.append(h('h2', {}, 'Memory'));
      const t = h('table', { class: 'decls' });
      for (const d of decls) {
        const shape = d.kind === 'scalar' ? '' : `[${(d.shape || []).join(', ')}]`;
        t.append(h('tr', {}, h('td', {}, d.name), h('td', {}, `${d.type === 'int' ? 'int ' : ''}${d.kind}${shape}${d.mask ? ` (${d.mask} triangle)` : ''}${d.display && d.display.field ? ` · ${d.display.field.join('×')} field` : ''}`),
          h('td', { class: `mode-${d.mode || 'inout'}` }, d.mode || 'inout')));
      }
      el.append(t);
      const notes = [];
      if ((job.features || []).length) notes.push(`units fitted: ${job.features.map((f) => (f === 'acc' ? 'double-length accumulator' : 'vector unit')).join(', ')}`);
      if ((job.disabled || []).length) notes.push(`disabled: ${job.disabled.join(', ')}`);
      if (job.natives) for (const [n, nat] of Object.entries(job.natives)) notes.push(`${n}(${(nat.params || []).map((p) => p.name).join(', ')}) — black box, ${typeof nat.cost === 'number' ? nat.cost + ' cycles' : nat.costText || 'cost stated in the brief'}`);
      const lim = job.limits || {};
      if (lim.cyclesPerTest) notes.push(`cycle cap per deck: ${fmtInt(lim.cyclesPerTest)}`);
      if (lim.cycles) notes.push(`TIME budget: ${fmtInt(lim.cycles)} over all decks`);
      if (lim.size) notes.push(`SIZE budget: ${lim.size} statements`);
      for (const n of notes) el.append(h('div', { class: 'note' }, n));
    }
    // library
    const lib = P.libraryFor(job);
    if (lib.info.length) {
      el.append(h('h2', {}, 'Library in use'));
      for (const l of lib.info) {
        const src = !l.available ? 'not available' : l.from === 'bureau' ? 'bureau issue (sealed)' : `your ${l.owner ? P.jobNo(l.owner) + ' ' + l.owner.title : ''}${l.slot != null ? ', slot ' + store.SLOT_NAMES[l.slot] : ''}`;
        el.append(h('div', { class: `libline${l.available ? '' : ' missing'}` }, h('span', { class: 'lname' }, l.name), h('span', { class: 'lsrc' }, src),
          l.owner ? h('button', { class: 'linkish', onclick: () => this.app.openJob(l.owner.id) }, 'open') : null));
      }
    }
    // memos
    const hints = job.hints || [];
    if (hints.length) {
      el.append(h('h2', {}, 'Memos from the senior analyst', h('span', { class: 'grow' }), h('span', {}, `${rec.memos.length}/${hints.length} opened`)));
      hints.forEach((txt, k) => {
        const open = rec.memos.includes(k);
        const locked = !open && k > 0 && !rec.memos.includes(k - 1);
        const memo = h('div', { class: `memo ${open ? 'open' : 'sealed'}${locked ? ' locked' : ''}` });
        const head = h('div', { class: 'memo-head', title: locked ? 'open the earlier memo first' : open ? '' : 'opening a memo is noted on the score card (no penalty)' },
          `Memo ${k + 1}`, h('span', { class: 'grow', style: { flex: 1 } }), h('span', { class: 'mstamp' }, open ? 'OPENED' : locked ? 'SEALED' : 'CLICK TO OPEN'));
        memo.append(head);
        if (open) memo.append(h('div', { class: 'memo-body', html: txt }));
        else if (!locked) head.addEventListener('click', () => { store.openMemo(job.id, k); sound('click'); this.renderCard(); });
        el.append(memo);
      });
    }
    // requisition
    if (state !== 'solved' && state !== 'skipped') {
      const can = !!P.referenceSources(job);
      el.append(h('div', { class: 'requisition' },
        h('p', { style: { margin: '0 0 6px' } }, 'Stuck? The bureau can requisition this job: it is marked skipped, the bureau\'s own routine is issued to your library, and the next job opens. You may come back and solve it later.'),
        h('button', { class: 'btn danger', disabled: !can, onclick: () => this.requisition() }, 'Requisition…')));
    }
    if (state === 'skipped') {
      el.append(h('div', { class: 'requisition' }, 'The bureau routine stands in for this job in your library. Solving it yourself replaces it.'));
    }
  }

  requisition() {
    this.app.confirm('Requisition this job?', `<p>${this.job.title} will be marked <b>skipped</b>. The bureau's reference routine is issued to your library in its place, sealed, and the next job opens.</p><p>Nothing is lost: you can return and solve it at any time.</p>`, 'Requisition', () => {
      P.requisition(this.job);
      sound('click');
      this.renderCard();
      const nx = P.nextJob(this.job);
      toast(nx ? `Requisitioned. Next: ${nx.title}` : 'Requisitioned.');
    });
  }

  // ================================================================= tabs / slots
  renderTabs() {
    const el = this.tabsEl;
    el.innerHTML = '';
    const errs = this.session ? this.session.errors : [];
    for (const r of this.job.routines) {
      const n = errs.filter((e) => e.routine === r.name).length;
      el.append(h('div', { class: `tab${this.editor.current === r.name ? ' on' : ''}`, onclick: () => { this.editor.show(r.name); this.renderTabs(); this.paintExec(false); } },
        r.name, n ? h('span', { class: 'err' }, `✗${n}`) : null));
    }
    for (const name of this.editor.docs.keys()) {
      if (this.job.routines.some((r) => r.name === name)) continue;
      el.append(h('div', { class: `tab lib${this.editor.current === name ? ' on' : ''}`, onclick: () => { this.editor.show(name); this.renderTabs(); this.paintExec(false); } }, `${name} (library, read-only)`));
    }
    el.append(h('span', { class: 'grow' }));
    const routine = this.job.routines.find((r) => r.name === this.editor.current);
    this.sigEl.innerHTML = routine ? sigHTML(routine) : `<span class="rname">${this.editor.current}</span> <span class="pmode">— library routine; edit it in its own job</span>`;
  }

  setSlot(k) {
    if (k === this.slot) return;
    this.stop();
    store.setActiveSlot(this.job.id, k);
    this.slot = k;
    this.sources = store.slotSources(this.job, k);
    for (const r of this.job.routines) this.editor.setText(r.name, this.sources[r.name]);
    this.app.renderTop();
    this.deckResults = [];
    this.verifyResult = null;
    this.compile();
  }

  // ================================================================= compile
  onEdit(routine, text) {
    this.sources[routine] = text;
    store.setSlotSource(this.job.id, this.slot, routine, text);
    if (this.mode !== 'idle') this.stop();
    if (this.verify) { this.verify.stop(); this.verify = null; }
    this.run = null;
    this.deckResults = [];
    this.setBar(null);
    this.mem.stale = true; this.mem.request();
    this.editor.clearLines();
    clearTimeout(this.compileTimer);
    this.compileTimer = setTimeout(() => this.compile(), 220);
  }

  compile() {
    clearTimeout(this.compileTimer);
    this.compileTimer = 0;
    const lib = P.libraryFor(this.job);
    try {
      this.session = new JobSession(this.job, { ...this.sources }, { library: lib.map });
    } catch (e) {
      this.session = null;
      this.run = null;
      console.error(e);
      this.setBar({ kind: 'fail', tag: 'JOB DEFINITION', text: `The job card itself is faulty (not your program): ${e.message}` });
      return;
    }
    if (this.deck >= this.session.decks.length) this.deck = 0;
    this.editor.showErrors(this.session.errors);
    this.renderTabs();
    if (!this.session.ok) {
      this.run = null;
      const e = this.session.errors[0];
      this.setBar({ kind: 'fail', tag: `${this.session.errors.length} COMPILE ERROR${this.session.errors.length > 1 ? 'S' : ''}`,
        html: `<span class="where">${e.routine} line ${e.line}:${e.col}</span> ${escapeHTML(e.message)}`,
        actions: [['go to line', () => { this.editor.show(e.routine); this.renderTabs(); this.editor.cm.setCursor({ line: e.line - 1, ch: e.col - 1 }); this.editor.focus(); }]] });
    } else if (this.bar && this.bar.tag && /COMPILE/.test(this.bar.tag)) this.setBar(null);
    this.freshRun();
  }

  /** A new paused run of the selected deck (memory shows the loaded inputs). */
  freshRun() {
    this.mode = 'idle';
    this.frameDepth = null;
    if (!this.session || !this.session.ok) { this.run = null; this.render(); return; }
    try {
      this.run = this.session.startDeck(this.deck, { tracing: true });
    } catch (e) {
      console.error(e);
      this.run = null;
      this.setBar({ kind: 'fail', tag: 'JOB DEFINITION', text: `deck could not be loaded: ${e.message}` });
    }
    this.mem.clearFlashes();
    this.mem.setMarks([]);
    this.tapeMark(`deck ${this.deck + 1} · ${this.session.decks[this.deck].name} · loaded`, true);
    if (this.run && this.run.finished) {
      if (this.session.size === 0) this.setBar({ kind: 'info', tag: 'EMPTY', text: 'The routine has no statements yet. Write it in the editor, then Step (F10) to watch it run.' });
      else this.onRunFinished();
    }
    this.render();
  }

  resetDeck() { this.stop(); this.setBar(null); this.freshRun(); }

  selectDeck(i) {
    if (!this.session) return;
    this.stop();
    this.deck = i;
    this.setBar(this.deckBar(i));
    this.freshRun();
  }

  // ================================================================= transport
  ensureRunnable() {
    if (!this.session || !this.session.ok) {
      sound('reject');
      if (this.session && this.session.errors.length) { const e = this.session.errors[0]; this.editor.show(e.routine); this.renderTabs(); }
      return false;
    }
    if (!this.run || this.run.finished) { if (this.run && this.run.finished) this.freshRun(); else this.freshRun(); }
    return !!this.run;
  }

  step() {
    if (this.mode === 'verify') return;
    this.flushCompile();
    if (this.mode !== 'idle') { this.stop(); return; }
    if (!this.session || !this.session.ok) { this.ensureRunnable(); return; }
    if (!this.run || this.run.finished) { this.freshRun(); return; }   // first press loads the deck
    this.execOne();
    sound('step');
    if (this.run.finished) this.onRunFinished();
    this.render();
  }

  /** execute one statement traced, collecting flashes and tape */
  execOne() {
    const run = this.run;
    if (!run.tracing) run.setTracing(true);
    run.run({ maxSteps: 1 });
    const acc = run.vm.lastAccess();
    this.mem.flash(acc);
    if (run.fault) this.mem.setMarks([...acc.reads, ...acc.writes]);   // the cells the faulting statement touched
    this.scalarFlash = acc.scalars;
    this.appendTape(run.vm.tape, run.vm.tapeTruncated);
  }

  startMode(m) {
    if (this.mode === 'verify') return;
    this.flushCompile();
    if (this.mode === m) return;
    if (!this.ensureRunnable()) return;
    this.mode = m;
    this.resumeKey = posKey(this.run.vm.position());
    this.lastT = performance.now();
    this.budget = 0;
    if (m === 'fast') this.tapeMark('fast — tape records only the last statements of each frame');
    this.loop();
    this.render();
  }

  stop() {
    if (this.mode === 'verify' && this.verify) { this.verify.stop(); this.verify = null; this.progressFill.style.width = '0'; }
    if (this.seeker) this.seeker = null;
    const was = this.mode;
    this.mode = 'idle';
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.run && !this.run.tracing) this.run.setTracing(true);
    if (was !== 'idle') this.render();
  }

  loop() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  tick() {
    this.raf = 0;
    const t0 = performance.now();
    if (this.mode === 'run' || this.mode === 'fast') {
      const run = this.run;
      if (!run || run.finished) { this.mode = 'idle'; this.render(); return; }
      const bps = this.editor.breakpoints();
      let hitBp = false;
      const tracedStep = () => {
        const k = posKey(run.vm.position());
        if (bps.has(k) && k !== this.resumeKey) { hitBp = true; return false; }
        this.resumeKey = null;
        this.execOne();
        return !run.finished;
      };
      if (this.mode === 'run') {
        const dt = Math.min(250, t0 - this.lastT);
        this.lastT = t0;
        this.budget += dt / 1000 * SPEEDS[this.speed];
        let n = Math.floor(this.budget);
        this.budget -= n;
        if (n > TRACE_EACH_MAX) {
          // untraced bulk, then a short traced burst so the panel still flashes
          const bulk = n - 24;
          run.setTracing(false);
          if (this.resumeKey && bps.has(this.resumeKey)) { this.resumeKey = null; }
          run.run({ maxSteps: bulk, ms: FRAME_MS - 2, breakpoints: bps.size ? bps : null });
          run.setTracing(true);
          if (!run.finished && bps.has(posKey(run.vm.position()))) hitBp = true;
          n = 24;
          if (!hitBp && !run.finished) { this.tapeMark('· · ·', true); }
        }
        for (let i = 0; i < n && !hitBp && !run.finished; i++) {
          if (!tracedStep()) break;
          if (performance.now() - t0 > FRAME_MS) { this.budget = 0; break; }
        }
        if (n > 0) sound('step');
      } else {
        run.setTracing(false);
        run.run({ ms: FRAME_MS - 1, breakpoints: bps.size ? bps : null });
        run.setTracing(true);
        if (bps.has(posKey(run.vm.position())) && !run.finished) hitBp = true;
        else if (!run.finished) { this.tapeMark('· · ·', true); for (let i = 0; i < 6 && !hitBp && !run.finished; i++) tracedStep(); }
      }
      if (run.finished) { this.mode = 'idle'; this.onRunFinished(); }
      else if (hitBp) { this.mode = 'idle'; toast('breakpoint'); this.resumeKey = posKey(run.vm.position()); }
      this.render();
      if (this.mode !== 'idle') this.loop();
      return;
    }
    if (this.mode === 'verify') {
      const v = this.verify;
      if (!v) { this.mode = 'idle'; return; }
      const done = v.advance(FRAME_MS);
      const pr = v.progress;
      this.progressFill.style.width = `${(100 * pr.deck / pr.of).toFixed(1)}%`;
      // light up decks as they finish
      for (let i = 0; i < v.decks.length; i++) this.deckResults[i] = v.decks[i];
      this.verifyRunning = pr.deck;
      this.renderDecks();
      if (done) { this.mode = 'idle'; this.verify = null; this.onVerified(v.result); return; }
      this.loop();
      return;
    }
    if (this.mode === 'seek' && this.seeker) {
      const r = this.seeker.next();          // each step of the seeker is one engine slice of under 8 ms
      if (r && r.done) { this.seeker = null; this.mode = 'idle'; this.render(); return; }
      this.renderConsole();
      this.loop();
    }
  }

  onRunFinished() {
    const run = this.run;
    const r = run.result;
    if (!r) return;
    if (!run.tampered) this.deckResults[this.deck] = r;
    if (r.fault) sound('fault'); else sound(r.ok ? 'accept' : 'reject');
    this.setBar(this.runBar(r, run.tampered));
    this.renderDecks();
  }

  // ================================================================= seek
  /** Replay the selected deck to just before its fault. */
  seekBeforeFault() {
    this.stop();
    if (!this.session || !this.session.ok) return;
    const deck = this.deck;
    const self = this;
    this.mode = 'seek';
    this.setBar({ kind: 'info', tag: 'WINDING', text: 'replaying the deck to the statement before the fault…' });
    this.seeker = (function* () {
      // pass 1 (skipped when this deck's fault is already known): find the faulting statement
      let fault = self.deckResults[deck] && self.deckResults[deck].fault;
      if (!fault || !fault.statement) {
        const probe = self.session.startDeck(deck, { tracing: false });
        while (!probe.finished) { probe.run({ ms: FRAME_MS - 1 }); yield; }
        if (!probe.fault) { self.run = probe; probe.setTracing(true); self.mode = 'idle'; self.onRunFinished(); return; }
        fault = probe.fault;
        if (!fault.statement) { self.run = probe; self.mode = 'idle'; self.setBar(self.runBar(probe.result, false)); return; }  // a load fault: nothing precedes it
      }
      // pass 2: stop one statement short
      const run = self.session.startDeck(deck, { tracing: false });
      const target = fault.statement - 1;
      while (!run.finished && run.statements < target) { run.run({ untilStatement: target, ms: FRAME_MS - 1 }); yield; }
      run.setTracing(true);
      self.run = run;
      self.frameDepth = null;
      self.mem.setMarks([]);
      self.tapeMark(`deck ${deck + 1}: wound forward ${fmtInt(target)} statements — the next statement faults`);
      self.setBar({ kind: 'fail', tag: 'NEXT STATEMENT FAULTS', html: 'The machine is paused just before the fault. Inspect memory and registers, try the immediate line, then <b>Step</b> to watch it happen.', actions: [['step', () => self.step()]] });
      self.mem.clearFlashes();
    })();
    this.loop();
  }

  // ================================================================= verify
  /** an edit is waiting for its debounced compile: compile now, so we run what is on screen */
  flushCompile() { if (this.compileTimer) { this.compile(); } }

  startVerify() {
    if (this.mode === 'verify') return;
    this.stop();
    this.flushCompile();
    if (!this.session) return;
    if (!this.session.ok) { this.ensureRunnable(); toast('fix the compile errors first'); return; }
    this.deckResults = [];
    this.verify = this.session.verify();
    this.verifySources = { ...this.session.sources };
    this.mode = 'verify';
    this.setBar({ kind: 'info', tag: 'VERIFYING', text: `running all ${this.session.decks.length} decks…  (Esc stops)` });
    this.loop();
    this.render();
  }

  onVerified(result) {
    this.verifyResult = result;
    this.verifyRunning = null;
    this.progressFill.style.width = '0';
    const outcome = P.recordVerify(this.job, this.slot, this.verifySources, { ...result, error: finiteOrNull(result.error) });
    sound(result.passed ? 'accept' : 'reject');
    const firstFail = result.decks.findIndex((d) => !d.ok);
    if (!result.passed && firstFail >= 0) {
      this.deck = firstFail;
      this.freshRun();
      this.setBar(this.deckBar(firstFail, true));
    } else if (!result.passed) {
      this.setBar({ kind: 'fail', tag: 'NOT ACCEPTED', text: result.failures.join(' · ') });
      this.render();
    } else {
      this.setBar({ kind: 'ok', tag: 'ACCEPTED', text: `TIME ${fmtInt(result.time)} · SIZE ${result.size} · ERROR ${fmtErr(result.error)}${outcome.pinned ? ' · pinned to the library' : ''}` });
      this.render();
    }
    this.renderCard();
    this.app.renderTop();
    this.app.showScoreCard(this, result, outcome);
  }

  // ================================================================= failbar
  /** Bar describing deck i's last result (from verify or a run). */
  deckBar(i, fromVerify = false) {
    const r = this.deckResults[i];
    if (!r) return null;
    const name = this.session ? this.session.decks[i].name : r.name;
    const head = `${fromVerify ? 'VERIFY · ' : ''}DECK ${i + 1} '${name}'`;
    if (r.ok) return { kind: 'ok', tag: 'DECK ACCEPTED', text: `${head}: ${verdictText(r)}` };
    if (r.fault) {
      const replay = r.fault.statement ? [['to just before the fault', () => this.seekBeforeFault()]] : [];
      return { kind: 'fail', tag: 'FAULT', html: `${escapeHTML(head)}: <span class="where">${r.fault.routine}${r.fault.line ? ' line ' + r.fault.line : ''}</span> ${escapeHTML(r.fault.message)}`,
        actions: [...replay, ['step from start', () => { this.resetDeck(); }]] };
    }
    return { kind: 'fail', tag: 'NOT ACCEPTED', html: `${escapeHTML(head)}: ${escapeHTML(verdictText(r))}`,
      actions: [['step from start', () => this.resetDeck()], ['run to end', () => { this.resetDeck(); this.startMode('fast'); }]] };
  }
  runBar(r, tampered) {
    const b = this.deckBar(this.deck) || {};
    if (tampered) return { kind: 'info', tag: 'TAMPERED RUN', text: `${r.fault ? 'fault: ' + r.fault.message : verdictText(r)} — the immediate line changed this run, so it does not count. Verify scores fresh decks.` };
    if (r.fault) return { ...b, actions: [...(r.fault.statement ? [['to just before the fault', () => this.seekBeforeFault()]] : []), ['restart deck', () => this.resetDeck()]] };
    return b;
  }

  setBar(b) {
    this.bar = b;
    const el = this.barEl;
    if (!b) { el.hidden = true; this.root.classList.remove('has-bar'); this.mem.layoutDirty = true; this.mem.request(); return; }
    el.hidden = false;
    this.root.classList.add('has-bar');
    el.className = `failbar${b.kind === 'ok' ? ' ok' : b.kind === 'info' ? ' info' : ''}`;
    el.innerHTML = '';
    const why = h('span', { class: 'why' });
    if (b.html) why.innerHTML = b.html; else why.textContent = b.text || '';
    why.title = why.textContent;
    el.append(h('span', { class: 'tag' }, b.tag), why);
    for (const [label, fn] of b.actions || []) el.append(h('button', { class: 'btn small teal', onclick: fn }, label));
    el.append(h('button', { class: 'btn small', title: 'dismiss', onclick: () => this.setBar(null) }, '×'));
    this.mem.layoutDirty = true; this.mem.request();
  }

  // ================================================================= immediate line
  onImmKey(e) {
    if (e.key === 'Enter') {
      const text = this.immInput.value.trim();
      if (!text) return;
      this.history.push(text); this.histPos = this.history.length;
      this.immInput.value = '';
      this.immediate(text);
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      if (this.histPos > 0) { this.histPos--; this.immInput.value = this.history[this.histPos]; }
      e.preventDefault();
    } else if (e.key === 'ArrowDown') {
      if (this.histPos < this.history.length) { this.histPos++; this.immInput.value = this.history[this.histPos] ?? ''; }
      e.preventDefault();
    } else if (e.key === 'Escape') { this.immInput.blur(); }
    e.stopPropagation();
  }

  immediate(text) {
    if (this.mode !== 'idle') this.stop();
    this.flushCompile();
    this.immCount = (this.immCount || 0) + 1;
    if (!this.run) { if (!this.ensureRunnable()) { this.tapeLine('imm-err', `› ${text}   — the program does not compile; fix it first`); return; } }
    let res;
    try { res = this.run.execImmediate(text); } catch (err) { res = { ok: false, error: { message: String(err.message || err) } }; }
    this.tapeLine('imm', `› ${text}`);
    if (res.tape && res.tape.length) this.appendTape(res.tape, false, true);
    if (!res.ok) {
      if (res.error) this.tapeLine('imm-err', `  ${res.error.col && res.error.col > 1 ? ' '.repeat(res.error.col - 1) + '^ ' : ''}${res.error.message}`);
      else if (res.fault) this.tapeLine('imm-err', `  fault: ${res.fault.message}`);
    } else if (res.value) {
      const v = res.value;
      let out;
      if (v.kind === 'scalar') out = `${v.text}${v.type === 'real' && Number.isFinite(v.shadow) && v.shadow !== v.value ? `   (shadow ${fmtSci(v.shadow, 6)})` : ''}`;
      else if (v.kind === 'vector') out = `[ ${v.items.map((x) => x.text).join('  ')} ]`;
      else if (v.kind === 'boolean') out = v.value ? 'true' : 'false';
      else out = JSON.stringify(v);
      this.tapeLine('imm-out', `  = ${out}`);
    } else this.tapeLine('imm-out', '  done');
    if (res.access) { this.mem.flash(res.access); this.scalarFlash = res.access.scalars; }
    this.render();
  }

  // ================================================================= tape
  clearTape() { this.tapeEl.innerHTML = ''; this.tapeRows = 0; this.renderTape(); }
  renderTape() {
    if (!this.tapeEl.childElementCount) this.tapeEl.append(h('div', { class: 'empty' }, 'Every real operation is printed here while you step: operands, the exact result, and what was stored.'));
  }
  pruneTape() {
    const el = this.tapeEl;
    const empty = el.querySelector('.empty'); if (empty) empty.remove();
    while (el.childElementCount > TAPE_MAX) el.firstChild.remove();
    el.scrollTop = el.scrollHeight;
  }
  tapeMark(text, dedupe = false) {
    if (dedupe && this.tapeEl.lastChild && this.tapeEl.lastChild.dataset.mark === text) return;
    const d = h('div', { class: 'row' }, h('span', { class: 'ln' }, ''), h('span', { class: 'op', style: { color: 'var(--faint)' } }, text));
    d.dataset.mark = text;
    this.tapeEl.append(d);
    this.pruneTape();
  }
  tapeLine(cls, text) {
    this.tapeEl.append(h('div', { class: `row ${cls}` }, h('span', { class: 'ln' }, ''), h('span', { class: cls }, text)));
    this.pruneTape();
  }
  appendTape(entries, truncated, imm = false) {
    if (!entries || !entries.length) return;
    for (const prev of this.tapeEl.querySelectorAll('.row.latest')) prev.classList.remove('latest');
    const frag = document.createDocumentFragment();
    const start = Math.max(0, entries.length - TAPE_MAX);
    for (let i = start; i < entries.length; i++) {
      const e = entries[i];
      const op = h('span', { class: 'op' });
      const parts = String(e.text).split(' → ');
      if (parts.length === 2) {
        const lossy = e.exact !== undefined && e.stored !== undefined && e.exact !== e.stored && !/^(true|false)$/.test(e.stored);
        op.classList.add(lossy ? 'lossy' : 'exactop');
        const eq = parts[0].lastIndexOf(' = ');
        if (eq >= 0) op.append(parts[0].slice(0, eq + 3), h('span', { class: 'exact' }, parts[0].slice(eq + 3)));
        else op.append(parts[0]);
        op.append(h('span', { class: 'arrow' }, ' → '), h('span', { class: 'stored' }, parts[1]));
      } else op.textContent = e.text;
      frag.append(h('div', { class: 'row latest' }, h('span', { class: 'ln' }, imm ? '›' : e.line ? `L${e.line}` : ''), op, h('span', { class: 'cost' }, e.cost ? `${e.cost}c` : '')));
    }
    if (truncated) frag.append(h('div', { class: 'row' }, h('span', { class: 'ln' }, ''), h('span', { class: 'op' }, '… (more than 2000 operations in this statement)')));
    this.tapeEl.append(frag);
    this.pruneTape();
  }

  // ================================================================= view
  setView(v) {
    this.view = v;
    store.setSetting('view', v);
    for (const [k, b] of Object.entries(this.viewBtns)) b.classList.toggle('on', k === v);
    this.mem.setView(v);
    this.renderLegend();
  }
  renderLegend() {
    const p = this.job.precision;
    if (this.view === 'drift') { this.legendBar.style.background = driftLegendCSS(); this.legendLo.textContent = `10^-${p}`; this.legendHi.textContent = '1 ▨ diverged'; }
    else if (this.view === 'log') { this.legendBar.style.background = logLegendCSS(); this.legendLo.textContent = 'small |x|'; this.legendHi.textContent = 'large'; }
    else { this.legendBar.style.background = valueLegendCSS(); this.legendLo.textContent = '−'; this.legendHi.textContent = '+'; }
  }

  updateLegendRange(sum) {
    const p = this.job.precision;
    if (this.view === 'log') {
      if (Number.isFinite(sum.lmin)) { this.legendLo.textContent = `1e${Math.floor(sum.lmin)}`; this.legendHi.textContent = `1e${Math.ceil(sum.lmax)}`; }
      else { this.legendLo.textContent = 'small'; this.legendHi.textContent = 'large'; }
    } else if (this.view === 'drift') {
      this.legendLo.textContent = `1e-${p}`;
      this.legendHi.textContent = `1${sum.diverged ? ` · ${sum.diverged} ▨` : ''}  worst ${sum.dmax ? fmtSci(sum.dmax, 1) : '0'}`;
    }
  }

  updateSpeed() { this.speedLabel.textContent = `${SPEEDS[this.speed]} /s`; }

  // ================================================================= render
  render() {
    // a selected caller frame may have returned
    if (this.frameDepth !== null && (!this.run || this.frameDepth >= this.run.vm.stack.length - 1)) this.frameDepth = null;
    this.renderConsole();
    this.renderDecks();
    this.renderMemory();
    this.renderRegisters();
    this.paintExec();
  }

  paintExec(reveal = true) {
    const ed = this.editor;
    const before = ed.current;
    this.reveal = reveal;
    this.paintExecInner();
    if (ed.current !== before) this.renderTabs();
  }

  paintExecInner() {
    const ed = this.editor;
    ed.clearLines();
    const run = this.run;
    this.sealedEl.hidden = true;
    if (!run) return;
    if (run.fault && run.finished) {
      const f = run.fault;
      const st = run.vm.callStack();
      for (let d = 0; d < st.length - 1; d++) { this.ensureLibTab(st[d].routine); ed.markLine(st[d].routine, st[d].line, 'line-caller', false); }
      this.ensureLibTab(f.routine);
      ed.markLine(f.routine, f.line, 'line-fault', this.reveal && this.mode === 'idle');
      return;
    }
    const st = run.vm.callStack();
    if (!st.length) return;
    const depth = this.frameDepth ?? st.length - 1;
    for (let d = 0; d < st.length; d++) {
      const fr = st[d];
      this.ensureLibTab(fr.routine);
      if (d === st.length - 1) ed.markLine(fr.routine, fr.line, 'line-exec', this.reveal && d === depth && (this.mode === 'idle' || this.mode === 'run'));
      else ed.markLine(fr.routine, fr.line, 'line-caller', this.reveal && d === depth && this.mode === 'idle');
    }
    const top = st[depth];
    if (top && !ed.has(top.routine) && (this.mode === 'idle' || this.mode === 'run')) {
      this.sealedEl.hidden = false;
      this.sealedEl.textContent = `executing ${top.routine}, line ${top.line} — a bureau routine; its source is sealed`;
    }
  }

  /** While stepping inside a player library routine, show its source read-only. */
  ensureLibTab(routine) {
    if (this.editor.has(routine)) return;
    const owner = P.campaign.exporter.get(routine);
    const entry = owner ? store.libEntry(owner.id) : null;
    if (!entry || entry.from !== 'player' || typeof entry.sources[routine] !== 'string') return;
    this.editor.addDoc(routine, entry.sources[routine], true);
    this.renderTabs();
  }

  renderConsole() {
    const run = this.run, sess = this.session;
    const m = this.mode;
    this.btnStop.disabled = m === 'idle';
    this.btnRun.classList.toggle('on', m === 'run');
    this.btnFast.classList.toggle('on', m === 'fast');
    this.btnVerify.classList.toggle('on', m === 'verify');
    this.btnStep.disabled = m === 'verify' || m === 'seek';
    // cycles
    const lim = this.job.limits || {};
    if (run) {
      const cap = this.session.decks[this.deck].cycleCap ?? lim.cyclesPerTest;
      this.scCycles.vl.textContent = fmtInt(run.vm.cycles);
      this.scCycles.vl.classList.toggle('over', run.fault && run.fault.kind === 'cycle-cap');
      this.scCycles.sub.textContent = `${cap ? 'cap ' + fmtInt(cap) + ' · ' : ''}${fmtInt(run.vm.steps)} steps`;
    } else { this.scCycles.vl.textContent = '—'; this.scCycles.sub.textContent = ''; }
    // size
    if (sess) {
      this.scSize.vl.textContent = sess.ok ? sess.size : '—';
      this.scSize.vl.classList.toggle('over', lim.size != null && sess.size > lim.size);
      const par = this.job.par || {};
      this.scSize.sub.textContent = `${lim.size != null ? 'limit ' + lim.size + ' · ' : ''}${par.size != null ? 'bureau ' + par.size : ''}`;
    }
    // acceptance quantity, live
    const now = performance.now();
    if (run && (m === 'idle' || m === 'seek' || now - this.lastCheckAt > 250)) {
      this.lastCheckAt = now;
      const c = run.finished && run.result ? run.result : run.checkNow();
      const box = this.scAccept;
      box.lb.textContent = (c.label || 'acceptance').toLowerCase();
      if (run.fault) { box.vl.textContent = 'FAULT'; box.vl.className = 'vl bad'; box.sub.textContent = run.fault.kind; }
      else if (c.quantity !== null && c.quantity !== undefined) {
        box.vl.textContent = `${fmtSci(c.quantity, 2)}`;
        box.vl.className = `vl ${c.error <= 1 ? 'good' : 'bad'}`;
        box.sub.textContent = `tol ${fmtSci(c.tolerance, 1)} · ERROR ${fmtErr(c.error)}${run.finished ? '' : ' · live'}`;
      } else {
        box.vl.textContent = c.ok === false || !(c.error <= 1) ? '✗' : '✓';
        box.vl.className = `vl ${c.error <= 1 ? 'good' : 'bad'}`;
        box.sub.textContent = (c.message || `ERROR ${fmtErr(c.error)}`).slice(0, 40);
      }
    } else if (!run) { this.scAccept.vl.textContent = '—'; this.scAccept.vl.className = 'vl'; this.scAccept.sub.textContent = ''; }
  }

  renderDecks() {
    const el = this.lightsEl;
    el.innerHTML = '';
    if (!this.session) return;
    const decks = this.session.decks;
    decks.forEach((d, i) => {
      const r = this.deckResults[i];
      const running = this.mode === 'verify' && this.verifyRunning === i;
      const cls = running ? 'running' : r ? (r.ok ? 'pass' : 'fail') : '';
      el.append(h('button', { class: `deck-light ${cls}${i === this.deck ? ' sel' : ''}`, title: `${i + 1}: ${d.name}${r ? ' — ' + (r.ok ? 'accepted' : r.fault ? 'fault: ' + r.fault.message : verdictText(r)) : ''}`,
        onclick: () => this.selectDeck(i) }));
    });
    const d = decks[this.deck];
    const dims = Object.entries(d.dims || {}).map(([k, v]) => `${k}=${v}`).join(' ');
    const passed = this.deckResults.filter((r) => r && r.ok).length;
    const known = this.deckResults.filter(Boolean).length;
    this.deckHead.innerHTML = '';
    this.deckHead.append(h('span', {}, `DECK ${this.deck + 1}/${decks.length}`), h('span', { class: 'dname' }, `${d.name}${dims ? '  ·  ' + dims : ''}`),
      ...(known ? [h('span', {}, `${passed}/${decks.length} pass`)] : []));
  }

  renderMemory() {
    const run = this.run;
    if (!run) { this.mem.stale = true; this.mem.request(); this.memOverlay.hidden = !(this.session && !this.session.ok); this.memOverlay.textContent = 'the program does not compile — memory shows the last run'; return; }
    this.memOverlay.hidden = !run.tampered;
    this.memOverlay.textContent = 'tampered: the immediate line changed this run; it will not count';
    const mem = run.memory();
    const alias = new Map();
    const st = run.vm.callStack();
    if (st.length) {
      const fr = run.frame(this.frameDepth ?? st.length - 1);
      if (fr) for (const a of fr.arrays) if (a.name !== a.array) alias.set(a.array, `${a.name} in ${fr.routine}`);
    }
    if (!this.runIds) this.runIds = new WeakMap();
    if (!this.runIds.has(run)) this.runIds.set(run, (this.runSeq = (this.runSeq || 0) + 1));
    const key = `${this.runIds.get(run)}:${run.vm.steps}:${run.vm.cycles}:${this.immCount || 0}:${run.status}`;
    this.mem.setData(mem.arrays, this.job.precision, alias, { stale: false, key });
  }

  renderRegisters() {
    const el = this.varsEl, sk = this.stackEl;
    el.innerHTML = ''; sk.innerHTML = '';
    const run = this.run;
    if (!run) { el.append(h('span', { class: 'note' }, 'no run')); this.regsInfo.textContent = ''; return; }
    const p = this.job.precision;
    const flash = new Set(this.scalarFlash || []);
    this.scalarFlash = null;
    const ff = !!run.fault;
    const st = run.vm.callStack();          // kept by the engine after a fault
    const depth = this.frameDepth ?? st.length - 1;
    const varEl = (s, cls = '') => {
      const vcls = s.type === null ? 'unset' : s.type === 'real' ? 'real' : '';
      let dr = null;
      if (s.type === 'real') {
        const d = !Number.isFinite(s.shadow) ? NaN : s.shadow === 0 ? (s.value === 0 ? 0 : 1) : Math.abs(s.value - s.shadow) / Math.abs(s.shadow);
        dr = h('span', { class: 'dr', style: { background: Number.isNaN(d) ? '#ff3b5c' : d === 0 ? 'transparent' : `rgb(${driftRGB(d, p)})` } });
      }
      const title = s.type === 'real' ? `${s.name} = ${s.text}\nshadow ${s.shadow}` : s.type === 'int' ? `${s.name} = ${s.text} (int)` : `${s.name}: no value yet`;
      return h('span', { class: `var${flash.has(s.name) ? ' flash' : ''} ${cls}`, title },
        h('span', { class: `nm${s.role === 'dim' ? ' dim' : ''}` }, s.name), h('span', { class: `vl ${vcls}` }, s.text), dr);
    };
    // after a fault the innermost frame is reported at the faulting line (a cycle-cap fault can leave the frame on the next one)
    const lineOf = (d, fr) => (ff && d === st.length - 1 && run.fault.routine === fr.routine && run.fault.line) || fr.line;
    if (st.length) {
      const fr = run.frame(depth);
      el.append(h('span', { class: 'frame-name' }, `${fr.routine.toUpperCase()} · line ${lineOf(depth, fr)}${depth !== st.length - 1 ? ' (caller)' : ff ? ' · AT THE FAULT' : ''}`));
      for (const s of fr.scalars) el.append(varEl(s));
      if (fr.acc) el.append(h('span', { class: 'var acc' }, h('span', { class: 'nm' }, 'ACC'), h('span', { class: 'vl real' }, fr.acc.text), h('span', { class: 'note' }, `  ${2 * p} digits`)));
    }
    const ms = run.memory().scalars;
    if (ms.length) {
      el.append(h('span', { class: 'frame-name' }, 'MEMORY SCALARS'));
      for (const s of ms) el.append(varEl(s));
    }
    if (!st.length && !ms.length) el.append(h('span', { class: 'note' }, run.finished ? 'deck finished' : '—'));
    // stack
    sk.append(h('div', { class: 'hd' }, 'CALL STACK'));
    if (!st.length) sk.append(h('div', { class: 'note' }, run.finished ? (run.fault ? 'stopped by fault' : 'finished') : 'driver'));
    for (let d = st.length - 1; d >= 0; d--) {
      const fr = st[d];
      sk.append(h('div', { class: `fr${d === depth ? ' top' : ''}`, onclick: () => { this.frameDepth = d === st.length - 1 ? null : d; this.render(); } }, `${d === depth ? '▸ ' : '  '}${fr.routine}:${lineOf(d, fr)}`));
    }
    this.regsInfo.textContent = run.finished ? (run.fault ? 'FAULTED' : 'DONE') : this.mode === 'idle' ? 'PAUSED' : this.mode.toUpperCase();
  }
}

// ------------------------------------------------------------------ helpers
function posKey(pos) { return pos ? `${pos.routine}:${pos.line}` : null; }

function escapeHTML(s) { return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

function verdictText(r) {
  if (r.fault) return `fault: ${r.fault.message}`;
  if (r.quantity !== null && r.quantity !== undefined) {
    const lbl = r.label || 'quantity';
    return `${lbl} ${fmtSci(r.quantity, 2)} ${r.ok ? '≤' : '>'} tolerance ${fmtSci(r.tolerance, 1)}${r.message ? ' — ' + r.message : ''}`;
  }
  return r.message || (r.ok ? 'accepted' : `ERROR ${fmtErr(r.error)}`);
}

function driftRGB(d, p) {
  const t = Math.max(0, Math.min(1, (Math.log10(d) + p) / p));
  const stops = [[0, [24, 78, 70]], [0.5, [150, 118, 40]], [0.8, [255, 110, 50]], [1, [255, 40, 60]]];
  for (let k = 1; k < stops.length; k++) if (t <= stops[k][0]) {
    const [t0, a] = stops[k - 1], [t1, b] = stops[k], u = (t - t0) / (t1 - t0);
    return a.map((x, i) => Math.round(x + (b[i] - x) * u)).join(',');
  }
  return '255,40,60';
}

export function sigHTML(r) {
  const ps = (r.params || []).map((p) => {
    const shape = p.kind === 'scalar' ? '' : `[${(p.shape || []).join(',')}]`;
    return `<span class="pmode">${p.mode}</span> <span class="pname">${p.name}</span><span class="pmode">${shape ? ' ' + (p.type === 'int' ? 'int ' : '') + (p.kind === 'matrix' ? 'matrix' : 'vector') + shape : p.type === 'int' ? ' int' : ''}${p.mask ? ' ' + p.mask : ''}</span>`;
  });
  return `<span class="rname">${r.name}</span>(${ps.join(', ')})`;
}

function memoryDecls(job) {
  if (job.memory) return job.memory;
  const seen = new Map();
  for (const r of job.routines) for (const p of r.params || []) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
}
