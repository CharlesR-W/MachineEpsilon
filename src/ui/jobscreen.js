// jobscreen.js — the console for one job: card, notes, decks, program, tape, memory, the
// transport and the one status line. RUN and FAST check every deck (ONBOARDING §7.3); nothing
// is judged before it has run (§6). Controls the player has not unlocked are not drawn (§2).
import { JobSession, signature, validateViews } from '../engine/index.js';
import * as store from './store.js';
import * as P from './progress.js';
import { h, esc, fmtErr, fmtInt, fmtNum, toast, finiteOrNull } from './format.js';
import { CodeEditor, stripComment } from './editor.js';
import { MemoryPanel, driftLevel, scalarDrift, cellRows, placeTooltip } from './memory.js';
import { sound } from './audio.js';
import { isCard } from '../jobs/card.js';
import { Tutorial, fillPlaceholders, stepHtml, placeholdersFilled } from './tutorial.js';
import { NotesColumn, unlockNoteHtml } from './notes.js';
import { UNLOCK_BY_ID, anchorOf, hasNote } from './unlocks.js';
import { keyHint, keyList } from './keys.js';
import { ViewPanel } from './views.js';
import { limitRows, rowText, usedBy, limitReason, hasStatedLimits, runCalls, runStore, identity } from './engine-adapter.js';

export const SPEEDS = [1, 2, 5, 10, 20, 50, 100, 250, 1000, 3000];     // statements a second
const TAPE_MAX = 400;
const TRACE_EACH_MAX = 48;      // up to this many statements per frame are traced one by one
const FRAME_MS = 8;
const MIN_RUN_MS = 900;         // an animated deck stays on screen at least this long before the check
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

export class JobScreen {
  constructor(app, job) {
    this.app = app;
    this.job = job;
    this.chapter = P.chapterOf(job);
    this.slot = this.rec.slot;
    this.sources = store.slotSources(job, this.slot);
    this.session = null;
    this.run = null;               // the DeckRun in memory
    this.display = false;          // the run only shows the deck's inputs (the program does not compile)
    this.deck = 0;
    this.mode = 'idle';            // idle | run | fast | check
    this.marks = [];               // per deck: { state: 'pass' | 'fail' | 'unchecked' | 'running', r: DeckResult }
    this.check = null;             // the Verify behind a check
    this.last = null;              // { result, outcome } of the last full check of these sources
    this.stepping = false;         // show the next-line band (only while stepping or paused)
    this.stepCount = 0;
    this.frameDepth = null;        // selected call-stack frame (null = innermost)
    this.cardOpen = !this.rec.ran; // decided when the job opens; only the fold link changes it after that
    this.history = []; this.histPos = 0;
    this.speed = Math.min(SPEEDS.length - 1, store.settings().speed ?? 2);
    this.raf = 0; this.compileTimer = 0; this.errTimer = 0; this.editTimer = 0;
    this.saveGen = store.saveGeneration();
    // Unlock notes on this visit: the ones due now, and the ones first shown on this job that are
    // still unread. They count as introduced at once, so no other job repeats them; they go when
    // the control is used, the note is dismissed, or the job is accepted.
    const due = P.visit(job);
    const kept = this.rec.solved || store.settings().showAllControls ? [] : (this.rec.notes.fresh || []).filter((id) => UNLOCK_BY_ID[id] && P.visible(id));
    // the notes about this job's own pictures come first: no earlier job could have said them
    const own = (id) => (id === 'views' || id === 'memory-hierarchy' ? 0 : 1);
    this.freshUnlocks = [...new Set([...kept, ...due])].filter((id) => this.applies(id)).sort((a, b) => own(a) - own(b));
    store.introduce(this.freshUnlocks);
    this.saveFresh();
    this.tutorial = new Tutorial(job.notes, this.rec.notes, { accepted: this.rec.solved, guided: store.settings().guidedSteps !== false });
    this.build();
    this.compile();
    this.restoreView();
    const before = this.tutorial.step;
    this.tutorial.settle(this.tutorCtx());
    this.freezeSteps(before, 'open');
    this.saveTutorial();
    this.afterTutorial();
  }

  get rec() { return store.jobRec(this.job.id); }   // never cache: another tab may replace the save
  get deckName() { return this.session ? this.session.decks[this.deck].name : null; }
  get source() { return this.job.routines.map((r) => this.sources[r.name]).join('\n'); }
  /** The program as the tutorial matches it: comments removed, so commented-out text satisfies nothing. */
  get codeOnly() { return this.source.split('\n').map(stripComment).join('\n'); }
  /** No routine has any code (only blank or comment lines): there is nothing to run or to call an error. */
  get blank() { return !/\S/.test(this.codeOnly); }

  // ================================================================= DOM
  build() {
    const job = this.job;
    const stage = !P.visible('drift') ? 'stage-b' : job.chapter >= 2 ? 'stage-d' : 'stage-c';
    const root = this.root = h('div', { class: `jobscreen ${stage}${P.visible('decks') ? '' : ' intro'}` });

    // ---- left: card, notes, decks
    this.cardEl = h('section', { class: 'card jobcard', 'data-ui': 'card' });
    this.notesEl = h('section', { class: 'notes', 'data-ui': 'notes' });
    this.deckHead = h('span', { class: 'meta' });
    this.deckList = h('ol', { class: 'decklist' });
    // the limits a job states for each deck (cycles, steps, calls), live for the deck in memory (INTERFACES §9.7)
    this.metersEl = h('div', { class: 'meters', hidden: true });
    const decks = h('section', { class: 'panel decks', 'data-ui': 'decks' }, h('header', {}, h('h3', {}, 'Test decks'), this.deckHead), this.deckList, this.metersEl);
    // one scroll region for the card and the notes; the decks stay in view under it
    this.leftScroll = h('div', { class: 'left-scroll' }, this.cardEl, this.notesEl);
    // fade the bottom edge while there is more below
    const hint = () => { const el = this.leftScroll; el.classList.toggle('more', el.scrollHeight - el.scrollTop - el.clientHeight > 12); };
    this.leftScroll.addEventListener('scroll', hint, { passive: true });
    this.leftObserver = new ResizeObserver(hint);
    for (const el of [this.leftScroll, this.cardEl, this.notesEl]) this.leftObserver.observe(el);
    this.leftEl = h('aside', { class: 'col-left' },
      h('button', { class: 'btn sm drawer-close', onclick: () => this.setDrawer(false) }, 'Close'), this.leftScroll, decks);
    root.append(this.leftEl);
    // Low or narrow windows (styles/main.css decides which): the left column becomes a drawer
    // opened from a strip that always shows the task; in the lowest ones memory and the tape share a place.
    this.stripTask = h('div', { class: 'task' });
    this.drawerBtn = h('button', { class: 'btn sm', 'data-drawer': '', onclick: () => this.setDrawer(!root.classList.contains('drawer-open')) });
    // the pictures a job declares (INTERFACES §9.4): a panel under memory, or in memory's place in a low window
    this.views = this.applies('views') ? new ViewPanel(this, document.getElementById('tooltip')) : null;
    root.classList.toggle('has-views', !!this.views);
    this.paneBtns = { mem: h('button', { onclick: () => this.setPane('mem') }, 'Memory'), tape: h('button', { class: 'p-tape', onclick: () => this.setPane('tape') }, 'Tape') };
    if (this.views) this.paneBtns.view = h('button', { class: 'p-view', title: `The pictures of this job (${keyList('pane-view')})`, onclick: () => this.setPane('view') }, this.views.count > 1 ? 'Pictures' : 'Picture');
    this.paneSeg = h('div', { class: 'seg paneseg' }, ...Object.values(this.paneBtns));
    root.append(h('div', { class: 'strip' }, this.drawerBtn, this.stripTask, this.paneSeg), h('div', { class: 'scrim', onclick: () => this.setDrawer(false) }));
    root.classList.toggle('drawer-open', !this.rec.ran);       // a job not yet run opens with its card showing

    // ---- centre: program and tape
    this.tabsEl = h('div', { class: 'tabs', 'data-ui': 'tabs', 'data-ui-custom': '' });
    this.sigEl = h('div', { class: 'sigline' });
    const cmHost = h('div', { class: 'cm-host' });
    this.sealedEl = h('div', { class: 'sealed-note', hidden: true });
    cmHost.append(this.sealedEl);
    const editorPanel = h('section', { class: 'panel editor-panel', 'data-ui': 'editor' }, this.tabsEl, this.sigEl, cmHost);
    this.tapeBody = h('tbody');
    this.tapeEmpty = h('div', { class: 'tape-empty' }, 'Each arithmetic operation is listed here as it runs: the exact result, then the number stored.');
    this.tapeScroll = h('div', { class: 'tape-scroll' }, this.tapeEmpty,
      h('table', { class: 'tape', hidden: true }, h('thead', {}, h('tr', {}, h('th', {}, 'Line'), h('th', { style: { textAlign: 'left' } }, 'Operation'), h('th', {}, 'Exact result'), h('th', {}, 'Stored'), h('th', { class: 'cost' }, 'Cycles'))), this.tapeBody));
    this.immInput = h('input', { type: 'text', spellcheck: 'false', placeholder: `Type an expression and press Enter, e.g. ${immExample(job)}`, onkeydown: (e) => this.onImmKey(e) });
    this.immInput.title = 'One statement or expression, run on memory as it is now: for example A[0, 0] * 2, x[0:3], dot(x, y), or t = inner(x, y) to call a routine.';
    const tapePanel = h('section', { class: 'panel tape-panel', 'data-ui': 'tape' },
      h('header', {}, h('h3', {}, 'Tape'), h('span', { class: 'meta' }, 'every arithmetic operation of the last statements')),
      this.tapeScroll,
      h('div', { class: 'immediate', 'data-ui': 'immediate' }, h('span', { class: 'prompt' }, '›'), this.immInput));
    root.append(h('div', { class: 'col-code' }, editorPanel, tapePanel));

    // ---- right: memory (arrays, variables), covered by the result panel after an accepted check
    this.viewBtns = {};
    const vb = (v, label, ui, title) => (this.viewBtns[v] = h('button', { ...(ui ? { 'data-ui': ui } : {}), title, onclick: () => this.setView(v) }, label));
    const seg = h('div', { class: 'seg', 'data-ui-gate': 'drift' },
      vb('value', 'VALUE', null, `The numbers as stored (${keyList('view-value')})`), vb('drift', 'DRIFT', 'drift', ''), vb('log', 'LOG', 'log', ''));
    this.legendEl = h('div', { class: 'legend', 'data-ui-gate': 'drift', hidden: true });
    this.callEl = h('div', { class: 'callline', 'data-ui': 'call-line', 'data-ui-custom': '', hidden: true });
    this.memWrap = h('div', { class: 'mem-wrap' });
    this.memMsg = h('div', { class: 'mem-msg', hidden: true });
    this.memWrap.append(this.memMsg);
    this.varsEl = h('div', { class: 'vars' });
    this.digitsEl = h('span', { class: 'chip', 'data-ui': 'digits' });
    this.zoomEl = h('div', { class: 'zoom', 'data-ui': 'zoom', 'data-off': '1' }, 'Size',
      h('button', { title: 'Draw large arrays smaller', onclick: () => this.setZoom(-1) }, '−'), h('button', { title: 'Draw large arrays larger', onclick: () => this.setZoom(1) }, '+'));
    const memPanel = h('section', { class: 'panel mem-panel', 'data-ui': 'memory' },
      h('header', {}, h('h3', {}, 'Memory'), h('span', { class: 'sp' }), seg),
      this.legendEl, this.callEl, this.memWrap, this.varsEl,
      h('div', { class: 'mem-foot' }, this.digitsEl, h('span', { class: 'sp' }), this.zoomEl));
    this.panelEl = h('section', { class: 'result-panel', hidden: true });
    root.append(h('div', { class: 'col-mem' }, memPanel, this.views ? this.views.el : null, this.panelEl));

    // ---- console: transport and the status line
    const B = (id, label, cls, fn) => h('button', { class: `btn ${cls}`, 'data-ui': id, onclick: fn }, label, h('kbd', {}, keyHint(id)));
    this.btnStep = B('step', 'STEP', 'tall', () => this.step());
    this.btnRun = B('run', 'RUN', 'run primary', () => this.runKey());
    this.btnFast = B('fast', 'FAST', 'tall', () => this.start('fast'));
    this.btnRun.title = `Run the deck in memory, then check the others (${keyList('run')})`;
    this.speedLabel = h('span', {});
    const speed = h('input', { type: 'range', min: 0, max: SPEEDS.length - 1, step: 1, value: this.speed, 'aria-label': 'RUN speed', oninput: (e) => { this.speed = +e.target.value; store.setSetting('speed', this.speed); this.updateSpeed(); } });
    this.statusEl = h('div', { class: 'status ready', 'data-ui': 'result', role: 'status' });
    root.append(h('div', { class: 'console' },
      h('div', { class: 'transport' }, this.btnStep, this.btnRun, this.btnFast, h('div', { class: 'speed', 'data-ui-gate': 'fast' }, this.speedLabel, speed)),
      this.statusEl));

    // ---- top-bar figures (main.js places this node in the top bar)
    const fig = (attr, id, label) => { const b = h('b', {}, '—'), s = h('small', {}); return { el: h('span', { class: 'tfig', [attr]: id }, label, b, s), b, s }; };
    this.fCycles = fig('data-ui', 'cycles', 'Cycles'); this.fTime = fig('data-ui', 'figures', 'Time');
    this.fSize = fig('data-ui-gate', 'figures', 'Size'); this.fErr = fig('data-ui', 'error', 'Error');
    this.fLimits = h('span', { class: 'tfigs-more' });         // Steps and call counts, when the job limits them
    this.figsEl = h('div', { class: 'tfigs' }, this.fCycles.el, this.fLimits, this.fTime.el, this.fSize.el, this.fErr.el);

    this.coachEl = h('div', { class: 'coach', hidden: true }, h('div', { class: 'ring' }), this.coachTag = h('div', { class: 'tagc' }));
    document.body.append(this.coachEl);

    this.app.mount(root);
    this.updateSpeed();
    this.editor = new CodeEditor(cmHost, {
      onChange: (routine, text) => this.onEdit(routine, text),
      onLeaveLine: () => { if (this.errTimer) this.showErrors(); },
      canBreak: () => { const ok = P.visible('breakpoints'); if (ok) this.use('breakpoints'); return ok; },
    });
    this.editor.setRoutines(job.routines.map((r) => ({ name: r.name, text: this.sources[r.name] })));
    this.mem = new MemoryPanel(this.memWrap, document.getElementById('tooltip'), { labels: () => ({ types: P.visible('int-arrays'), fields: P.visible('fields') }) });
    this.mem.onDrawn = (sum) => this.onMemDrawn(sum);
    this.notes = new NotesColumn(this.notesEl, this);
    this.view = P.visible('drift') ? (store.settings().view || 'value') : 'value';
    if (this.view === 'log' && !P.visible('log')) this.view = 'value';
    this.setView(this.view, true);
    this.digitsEl.textContent = `${job.precision} significant digits${(job.features || []).includes('acc') ? ` · acc: ${2 * job.precision} digits` : ''}`;
    this.digitsEl.title = 'Every result is rounded to this many significant digits before it is stored.';
    this.renderTabs();
    this.renderCard();
    this.applyGates();
    this.editor.refresh();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this.mem) { this.mem.retheme(); if (this.views) this.views.retheme(); this.editor.refresh(); } });
  }

  destroy() {
    this.abort();
    document.getElementById('tooltip').hidden = true;
    cancelAnimationFrame(this.raf); cancelAnimationFrame(this.coachRaf);
    clearTimeout(this.compileTimer); clearTimeout(this.errTimer); clearTimeout(this.editTimer);
    this.coachEl.remove();
    this.leftObserver.disconnect();
    if (this.views) this.views.destroy();
    this.mem.destroy(); this.mem = null;
    store.flush();
  }

  /** Hide what is not unlocked; give every gated control its note as a tooltip. */
  applyGates() {
    for (const scope of [this.root, this.figsEl, this.app.top]) {
      for (const el of scope.querySelectorAll('[data-ui], [data-ui-gate]')) {
        const id = el.dataset.ui || el.dataset.uiGate;
        if (el.dataset.uiCustom === undefined) el.hidden = !P.visible(id) || el.dataset.off === '1';
        const u = UNLOCK_BY_ID[el.dataset.ui];
        if (u && u.note && !el.title && this.applies(u.id)) el.title = plainText(this.unlockNote(u.id));
      }
    }
    this.root.classList.toggle('bp-on', P.visible('breakpoints'));
    const tapeOn = P.visible('tape');
    this.root.querySelector('.tape-panel').hidden = !tapeOn && !P.visible('immediate');
    const noTape = this.root.querySelector('.tape-panel').hidden;
    this.paneBtns.tape.hidden = noTape;
    this.paneSeg.hidden = noTape && !this.views;
    if (noTape) this.root.classList.remove('pane-tape');
    this.setPane(this.root.classList.contains('pane-tape') ? 'tape' : this.root.classList.contains('pane-view') ? 'view' : 'mem');
    this.tapeScroll.hidden = !tapeOn;
    if (this.mem) { this.mem.layoutDirty = true; this.mem.request(); }
  }

  // ================================================================= low and narrow windows
  setDrawer(open) {
    this.root.classList.toggle('drawer-open', open);
    if (open) this.drawerBtn.classList.remove('attn');
    this.renderStrip();
  }
  /** In a low window memory, the tape and the pictures share one place: show one of 'mem', 'tape', 'view'. */
  setPane(which) {
    if (which === 'view' && !this.views) which = 'mem';
    this.root.classList.toggle('pane-tape', which === 'tape');
    this.root.classList.toggle('pane-view', which === 'view');
    for (const [k, b] of Object.entries(this.paneBtns)) { b.classList.toggle('on', k === which); b.setAttribute('aria-pressed', String(k === which)); }
    if (this.mem) { this.mem.layoutDirty = true; this.mem.request(); }
    if (this.views && which === 'view') { this.use('views'); this.views.refresh(true); }
  }
  /** Do memory and the pictures share one place (a low window)? */
  get paneShared() { return getComputedStyle(this.paneSeg).display !== 'none'; }
  /** Alt+P: the pictures; pressed again, the next picture. */
  showPicture() {
    if (!this.views) return;
    this.use('views');
    if (this.paneShared && !this.root.classList.contains('pane-view')) { this.setPane('view'); return; }
    if (this.views.size === 'fold') this.views.setSize('half'); else this.views.next();
  }
  onViewSize(size) {
    this.root.dataset.views = size;
    if (this.mem) { this.mem.layoutDirty = true; this.mem.request(); }
  }
  onViewTab() { this.use('views'); this.renderMemory(); }
  /** What tells one state of the run in memory from another (memory and the pictures redraw when it changes). */
  stateKey() {
    const run = this.run;
    if (!run) return 'none';
    if (!this.runIds) this.runIds = new WeakMap();
    if (!this.runIds.has(run)) this.runIds.set(run, (this.runSeq = (this.runSeq || 0) + 1));
    return `${this.runIds.get(run)}:${run.vm.steps}:${run.vm.cycles}:${this.immCount || 0}:${run.status}`;
  }
  /** What tells one program from another: its text and the library versions it was compiled with (fixed at each compile). */
  programId() { return this.progId || 'none'; }
  /** The strip above the editor in a low or narrow window: the task, and the button for the drawer. */
  renderStrip() {
    const brief = this.job.brief, t = this.tutorial;
    this.stripTask.innerHTML = isCard(brief) ? `<b>Task</b> ${brief.ret}` : `<b>${esc(this.job.title)}</b>`;
    const open = this.root.classList.contains('drawer-open');
    const step = t && t.guided && !t.done ? ` · step ${t.step + 1} of ${t.steps.length}` : '';
    this.drawerBtn.textContent = open ? 'Close the card' : `Card and notes${step} ▸`;
    this.drawerBtn.title = 'The job card, the notes and hints, and the test decks';
  }

  // ================================================================= unlock notes and coach marks
  /** Can this unlock's note be said of this job? One that cannot waits for a job where it can. */
  applies(id) {
    const job = this.job, mem = memoryDecls(job);
    switch (id) {
      case 'callable': case 'call-line': return (job.library || []).length > 0;
      case 'tabs': return job.routines.length > 1;
      case 'int-arrays': return mem.some((d) => d.kind !== 'scalar' && (d.type === 'int' || d.mode === 'scratch'));
      case 'fields': return mem.some((d) => d.display && d.display.field);
      case 'mask': return mem.some((d) => d.mask);
      case 'natives': return !!job.natives && Object.keys(job.natives).length > 0;
      // from the declaration, not the panel: the notes are chosen before the screen is built
      case 'views': return Array.isArray(job.views) && job.views.length > 0 && !validateViews(job).length;
      case 'memory-hierarchy': return !!job.store && this.applies('views');
      case 'board-lines': return false;                       // said on the board
      default: return true;
    }
  }

  unlockNote(id) {
    const job = this.job, mem = memoryDecls(job);
    const code = (names) => names.map((n) => `<code>${n}</code>`).join(' and ');
    const lib = (job.library || [])[0];
    const owner = lib ? P.campaign.exporter.get(lib) : null;
    const field = mem.find((d) => d.display && d.display.field);
    const ints = mem.filter((d) => d.kind !== 'scalar' && d.type === 'int').map((d) => d.name);
    const scratch = mem.filter((d) => d.mode === 'scratch').map((d) => d.name);
    if (id === 'int-arrays') {       // either kind may be missing from this job
      return [ints.length ? `${code(ints)} ${ints.length > 1 ? 'hold' : 'holds'} whole numbers only` : null,
        scratch.length ? `${code(scratch)} ${scratch.length > 1 ? 'are' : 'is'} scratch space, set to zero at the start of each deck` : null].filter(Boolean).join('; ') + '.';
    }
    const ownerSkipped = owner && !(store.libEntry(owner.id) && store.libEntry(owner.id).from === 'player');     // the Bureau's routine stands in
    if (id === 'pin') return unlockNoteHtml(id, { routine: code(P.exportsOf(job)) });
    return unlockNoteHtml(id, {
      routine: lib ? `<code>${lib}</code>` : '', owner: owner ? P.jobNo(owner) : '',
      routineCount: WORDS[job.routines.length] || String(job.routines.length), routines: job.routines.map((r) => r.name).join(' and '),
      intArrays: code(ints), scratchArrays: code(scratch), maskArrays: code(mem.filter((d) => d.mask).map((d) => d.name)),
      fieldArray: field ? `<code>${field.name}</code>` : '', fieldShape: field ? field.display.field.join(' × ') : '',
      native: job.natives ? code(Object.keys(job.natives)) : '',
      viewTitles: this.applies('views') ? job.views.map((v) => `<em>${esc(v.title)}</em>`).join(', ') : '',
      storeLines: job.store ? String(job.store.lines) : '', storeWords: job.store ? String(job.store.words) : '', storeMiss: job.store ? String(job.store.miss) : '',
    }, ownerSkipped);
  }

  saveFresh() { if (this.saveGen === store.saveGeneration()) store.setNotes(this.job.id, { fresh: [...this.freshUnlocks] }); }
  /** The player used a newly unlocked control: its note and its outline go. */
  use(id) { if (this.freshUnlocks.includes(id)) this.introduced(id); }
  /** An unlock note is finished with: dismissed, or its control was used. */
  introduced(id) {
    this.freshUnlocks = this.freshUnlocks.filter((x) => x !== id);
    this.saveFresh();
    this.afterTutorial();
  }
  /** An event-driven unlock (UNLOCK_TRIGGERS) just happened. */
  trigger(name) {
    const ids = P.trigger(name).filter((id) => this.applies(id));
    this.freshUnlocks.push(...ids.filter((id) => !this.freshUnlocks.includes(id)));
    store.introduce(ids);
    this.saveFresh();
    this.applyGates();
    this.afterTutorial();
  }

  /** Redraw the notes and move the coach mark after anything the tutorial may react to. */
  afterTutorial() {
    const point = this.tutorial.done ? null : this.tutorial.point;
    // a "New" outline is for a control not yet seen at work: none once a check has run
    this.coachUnlock = point || this.coachQuiet ? null : this.freshUnlocks.find((id) => hasNote(id) && this.unlockPoint(id)) || null;
    this.coach = point ? { point, tag: `Step ${this.tutorial.step + 1}` } : this.coachUnlock ? { point: this.unlockPoint(this.coachUnlock), tag: 'New' } : null;
    if (this.status && this.status.auto) this.setReady();
    this.notes.render();
    this.renderStrip();
    // one filled button: RUN, unless a step points at another button or the result panel has the next action
    const el = point ? this.target(point) : null;
    const other = el && el.classList.contains('btn') && el !== this.btnRun ? el : null;
    for (const b of [this.btnStep, this.btnFast]) b.classList.toggle('primary', b === other);
    this.btnRun.classList.toggle('primary', !other && this.panelEl.hidden);
    cancelAnimationFrame(this.coachRaf);
    this.coachEl.hidden = true;
    if (this.coach) this.followCoach();
  }

  /** The element a coach mark points at, or null while it is hidden. */
  target(point) {
    const el = point.startsWith('deck:')
      ? [...this.deckList.children].find((li) => li.dataset.deck === point.slice(5))
      : (this.root.querySelector(`[data-ui="${point}"]`) || this.app.top.querySelector(`[data-ui="${point}"]`));
    if (!el || !el.getClientRects().length) return null;
    // scrolled out of sight inside its panel: nothing to point at
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === 'visible') continue;
      const b = p.getBoundingClientRect();
      if (r.top < b.top - 2 || r.bottom > b.bottom + 2) return null;
    }
    return el;
  }
  /** Where the coach mark for an unlock goes: the control itself when it is on screen, else its anchor. */
  unlockPoint(id) { return this.target(id) ? id : this.target(anchorOf(id)) ? anchorOf(id) : null; }
  followCoach() {
    const el = this.coach && this.target(this.coach.point);
    if (el && !this.app.ov) {
      const r = el.getBoundingClientRect(), big = r.width > 400 || (r.width > 260 && r.height > 90), pad = big ? -3 : 5;
      Object.assign(this.coachEl.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
      this.coachTag.textContent = this.coach.tag;
      this.coachEl.classList.toggle('below', r.top < 80 && !big);
      this.coachEl.classList.toggle('inside', big);
      this.coachEl.hidden = false;
    } else this.coachEl.hidden = true;
    this.coachRaf = requestAnimationFrame(() => this.followCoach());
  }

  // ================================================================= tutorial events
  tutorCtx() { return { source: this.codeOnly, view: this.view, loadedDeck: this.deckName }; }
  /**
   * Values for {placeholders} and step variants: the results of the deck in memory, as returned.
   * A provisional value (the routine has not returned yet) counts as no value.
   */
  tutorVars() {
    const outs = {}, outValues = {};
    for (const s of this.outputs()) {
      const none = s.type === null || s.provisional;
      outs[s.name] = none ? null : s.text.replace('-', '−'); outValues[s.name] = none ? undefined : s.value;
    }
    return { outs, outValues, failedDeck: this.tutorial.failedDeck };
  }
  saveTutorial() { store.setNotes(this.job.id, this.tutorial.saved()); }
  /** Send an event to the tutorial controller (INTERFACES §2.2). */
  emit(name, fields = {}) {
    const before = this.tutorial.step;
    const r = this.tutorial.handle({ name, ...fields }, this.tutorCtx());
    if (name === 'checked') this.coachQuiet = true;
    this.freezeSteps(before, name);
    this.saveTutorial();
    this.afterTutorial();
    if (r.moved || r.tips.length) {
      this.notes.reveal();
      if (!this.root.classList.contains('drawer-open')) this.drawerBtn.classList.add('attn');     // something new to read in the drawer
    }
    if (r.goto === 'next-job') this.goNext();
  }

  /** A step's text with its placeholders filled from what is in memory now. */
  stepText(k) {
    const vars = this.tutorVars(), raw = stepHtml(this.tutorial.steps[k], vars.outValues);
    return { html: fillPlaceholders(raw, vars), whole: placeholdersFilled(raw, vars) };
  }
  /**
   * Fix the wording of guided steps (save.jobs[id].notes.texts). A step's text is taken when the
   * step becomes current and again when a check ends while it is current; it is not redrawn from
   * memory after that, so a finished step never describes a later run, and a reload shows no
   * blanks. '' = no fixed text (drawn live); '~' = the step was passed without being shown.
   */
  freezeSteps(before, name) {
    const t = this.tutorial, n = t.steps.length, cur = Math.min(t.step, n);
    const texts = [...(this.rec.notes.texts || [])];
    const live = (this.notes && this.notes.liveText) || [];
    for (let k = before; k < cur; k++) if (!texts[k]) texts[k] = k === before ? live[k] || '' : '~';
    if (cur < n && (cur !== before || name === 'checked')) {
      const m = this.stepText(cur);
      if (m.whole) texts[cur] = m.html; else if (cur !== before) texts[cur] = '';
    }
    texts.length = Math.min(texts.length, cur + 1);
    for (let k = 0; k < texts.length; k++) texts[k] = texts[k] || '';
    if (this.saveGen === store.saveGeneration()) store.setNotes(this.job.id, { texts });
  }

  // ================================================================= what was on screen
  /** Remember the deck in memory and whether a finished check of this program is showing. */
  saveView(checked) {
    if (this.saveGen !== store.saveGeneration()) return;
    store.setView(this.job.id, { deck: this.deck, checked: checked ? store.hashSources(this.sources) : '' });
  }
  /**
   * Opening the job: put back the deck that was loaded and, when a finished check of the same
   * program was showing, run that check again without sound or events, so the deck marks, the
   * failed deck as it ended and the Accepted panel are there after a reload.
   */
  restoreView() {
    const v = this.rec.view || {}, sess = this.session;
    if (!sess) return;
    if (v.deck > 0 && v.deck < sess.decks.length) { this.deck = v.deck; this.freshRun(); this.setReady(); }
    if (!v.checked || !sess.ok || sess.size === 0 || v.checked !== store.hashSources(this.sources)) return;
    const n = sess.decks.length;
    const order = [this.deck, ...Array.from({ length: n }, (_, i) => i).filter((i) => i !== this.deck)];
    const ver = sess.verify({ order, stopAtFail: true, keep: this.deck });
    const t0 = performance.now();
    let done = false;
    while (!(done = ver.advance(20)) && performance.now() - t0 < 600);
    if (!done) { ver.stop(); return; }                       // too long to do unasked
    // a pass is shown again only if it is the one on record
    if (!ver.failed && !(ver.result.passed && this.lastFigures() && this.lastFigures().passed)) return;
    this.checkSources = { ...sess.sources };
    for (const r of ver.decks) this.marks[r.index] = { state: r.ok ? 'pass' : 'fail', r };
    this.checked(ver, true);
  }

  // ================================================================= card
  renderCard() {
    const job = this.job, rec = this.rec, el = this.cardEl, brief = job.brief;
    const state = P.jobState(job);
    const open = this.cardOpen;
    const hints = (job.hints || []).length && P.visible('hints');
    el.className = `card jobcard${open ? '' : ' folded'}`;
    el.innerHTML = '';
    el.append(
      h('div', { class: 'num' }, `${P.jobNo(job)}${job.optional ? ' ★' : ''}`,
        h('span', { class: `state${state === 'solved' ? ' ok' : ''}` }, state === 'solved' ? '✓ accepted' : job.optional ? 'optional' : ''),
        hints ? h('button', { class: 'textlink jump', title: 'Show the hints, further down this column', onclick: () => this.notes.showHints() }, 'Hints ▾') : null),
      h('h1', {}, job.title));
    const toggle = (label) => h('button', { class: 'textlink more', onclick: () => { this.cardOpen = !open; this.renderCard(); this.mem.layoutDirty = true; } }, label);
    if (!isCard(brief)) {                 // a plain HTML brief (the dev fixture)
      if (open) el.append(h('div', { class: 'letter', style: { border: 0, marginTop: 0, paddingTop: 0 }, html: brief || '' }));
      el.append(toggle(open ? 'fold' : 'more ▸'));
      return;
    }
    const dl = h('dl', {});
    const row = (label, html, attrs = {}) => { const dd = h('dd', { html }); dl.append(h('dt', attrs, label), dd); if (attrs['data-ui'] || attrs['data-ui-gate']) dd.setAttribute('data-ui-gate', attrs['data-ui'] || attrs['data-ui-gate']); return dd; };
    row('Task', brief.ret);
    if (brief.budget) row('Limit', brief.budget);
    // the rule a failure message refers to stays on the card, folded or not.
    // The formula is the lesson from 0.4 on; before that it sits behind "exact rule"
    const from04 = P.campaign.order.includes('small-difference') ? P.indexOf(job) >= P.campaign.order.indexOf('small-difference') : job.chapter > 0;
    if (brief.acceptPlain && (!from04 || !open) && !this.ruleOpen) {
      const dd = row('Accepted when', brief.acceptPlain);
      dd.append(' ', h('button', { class: 'textlink', onclick: () => { this.ruleOpen = true; this.renderCard(); } }, 'exact rule ▸'));
    } else row('Accepted when', (brief.acceptPlain ? brief.acceptPlain : '') + `<span class="rule-formula">${brief.accept}</span>`);
    if (open) {
      row('Given', brief.given);         // after the rule: it is the longest part, and the rule must not sink below it
      if (brief.note) row('Library', brief.note, { 'data-ui': 'library' });
      const lib = P.libraryFor(job);
      if (lib.info.length) {
        const dd = row('You may call', '', { 'data-ui': 'callable' });
        const list = h('div', { class: 'lib' });
        for (const l of lib.info) {
          const own = l.owner ? `${P.jobNo(l.owner)} ${l.owner.title}` : 'its job';
          const src = !l.available ? `not available: solve ${own} first` : l.from === 'bureau' ? `Bureau routine: you have not solved ${own} yet` : `yours, from ${l.owner ? P.jobNo(l.owner) : 'an earlier job'}`;
          list.append(h('div', {}, l.available && l.from === 'player'
            ? h('button', { class: 'textlink mono', title: 'Read this routine', onclick: () => this.openLib(l.name) }, l.name)
            : h('code', {}, l.name), h('span', { class: `tag${l.from === 'player' ? ' yours' : ''}` }, src)));
        }
        dd.append(list);
      }
      if (job.natives) for (const [n, nat] of Object.entries(job.natives)) {
        row('Bureau routine', `<code>${n}(${(nat.params || []).map((p) => p.name).join(', ')})</code> cannot be read. ${typeof nat.cost === 'number' ? `It costs ${nat.cost} cycles a call.` : nat.costText || 'The card gives its cost.'}`, { 'data-ui': 'natives' });
      }
    }
    el.append(dl);
    if (P.isStale(job)) el.append(h('div', { class: 'stale' }, 'This job needs checking again: a routine it calls, or its decks, changed. Press RUN.'));
    if (open) el.append(h('div', { class: 'letter' }, h('div', { class: 'from' }, `From: ${plainText(brief.from)}`), h('div', { html: brief.body })));
    el.append(toggle(open ? 'fold' : 'more ▸'));
  }

  goNext() {
    const nx = P.nextJob(this.job);
    if (nx) this.app.openJob(nx.id); else this.app.openBoard();
  }

  // ================================================================= tabs / slots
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
    for (const name of libs) el.append(tab(name, h('small', {}, 'library, read only'), ' lib'));
    // the def line of the routine on screen (API §6.10): for a library routine, from the job that declares it
    const name = this.editor.current, own = job.routines.some((r) => r.name === name);
    const owner = own ? job : P.campaign.exporter.get(name);
    this.sigEl.innerHTML = sigHTML(owner, name) + (own ? '' : `<span class="sig-lib">${owner ? `Change it in ${esc(P.jobNo(owner))} ${esc(owner.title)}.` : 'Change it in its own job.'}</span>`);
    this.sigEl.title = own ? 'The def line comes from the job and cannot be changed. Write the routine\'s body below it.' : 'A library routine, shown read only.';
  }

  /** Show a library routine of the player's own, read only. */
  openLib(name) {
    this.ensureLibTab(name);
    if (!this.editor.has(name)) { toast('This routine is sealed.'); return; }
    this.editor.show(name); this.renderTabs(); this.paintExec(false);
    this.use('callable');
  }

  setSlot(k) {
    if (k === this.slot) return;
    this.abort();
    store.setActiveSlot(this.job.id, k);
    this.slot = k;
    this.sources = store.slotSources(this.job, k);
    for (const r of this.job.routines) this.editor.setText(r.name, this.sources[r.name]);
    this.marks = []; this.last = null; this.hidePanel();
    this.editor.clearErrors(); this.errorsShown = false; this.status = null;
    if (this.views) this.views.forget();
    this.compile();
    this.saveView(false);
    this.emit('restart', { deck: this.deckName });
    this.use('slots');
    this.app.renderTop();
  }

  // ================================================================= compile
  onEdit(routine, text) {
    this.sources[routine] = text;
    store.setSlotSource(this.job.id, this.slot, routine, text);
    // the edit throws away whatever run was on screen: for the notes that is a restart
    const hadRun = this.run && !this.display && this.session && this.session.size > 0 && (this.run.statements > 0 || this.run.finished);
    this.abort();
    this.marks = []; this.last = null; this.hidePanel();
    this.editor.clearLines();
    this.editor.clearErrors(); this.errorsShown = false;
    clearTimeout(this.compileTimer); this.compileTimer = setTimeout(() => this.compile(), 250);
    // an error is shown only after 600 ms without typing, or when the cursor leaves the line (§6.1)
    clearTimeout(this.errTimer); this.errTimer = setTimeout(() => this.showErrors(), 600);
    clearTimeout(this.editTimer); this.editTimer = setTimeout(() => this.emit('edit'), 400);
    if (this.status && this.status.kind !== 'ready') this.setReady();
    this.saveView(false);
    this.renderDecks(); this.renderFigures();
    if (hadRun) { this.emit('restart', { deck: this.deckName }); }
  }

  /** an edit is waiting for its debounced compile: compile now, so we run what is on screen */
  flushCompile() { if (this.compileTimer) this.compile(); }

  compile() {
    clearTimeout(this.compileTimer); this.compileTimer = 0;
    const lib = P.libraryFor(this.job);
    // the identity of what is compiled now: later pins (another tab) do not change a program already compiled
    this.progId = identity(store.hashSources(this.sources), P.libVersions(this.job.library || []));
    try {
      this.session = new JobSession(this.job, { ...this.sources }, { library: lib.map, unavailable: lib.unavailable });
    } catch (e) {
      console.error(e);
      this.session = null; this.run = null;
      this.setStatus('bad', `This job's definition is faulty (not your program): ${esc(e.message)}`);
      this.render();
      return;
    }
    if (this.deck >= this.session.decks.length) this.deck = 0;
    this.freshRun();
    if (!this.status || this.status.kind === 'ready' || this.status.compile) this.setReady();
  }

  /** Show the compile errors of what is in the editor, inline and in the status line. */
  showErrors() {
    clearTimeout(this.errTimer); this.errTimer = 0;
    this.flushCompile();
    if (!this.session) return false;
    // an empty routine is not an error (a routine with results does not compile without its return)
    if (this.blank) { this.editor.clearErrors(); this.errorsShown = false; this.renderTabs(); if (this.status && this.status.compile) this.setReady(); return false; }
    this.errorsShown = true;
    this.editor.showErrors(this.session.errors);
    this.renderTabs();
    if (this.session.ok) { if (this.status && this.status.compile) this.setReady(); return false; }
    const e = this.session.errors[0], n = this.session.errors.length;
    this.setStatus('bad', `${n > 1 ? `${n} errors. The first: line` : 'Line'} ${e.line}${this.job.routines.length > 1 ? ` of <code>${esc(e.routine)}</code>` : ''}: ${esc(e.message)}`,
      [['Go to the line', () => { this.editor.show(e.routine); this.renderTabs(); this.editor.cm.setCursor({ line: e.line - 1, ch: e.col - 1 }); this.editor.focus(); }]], { compile: true });
    this.emit('compile-error', { message: e.message });
    return true;
  }

  /** Load the selected deck: memory shows its inputs and nothing has run (the Ready state). */
  freshRun() {
    this.mode = 'idle';
    this.frameDepth = null; this.stepping = false; this.stepCount = 0; this.scalarWrites = null; this.paused = false;
    this.run = null; this.display = false;
    if (this.session) {
      try {
        if (this.session.ok) this.run = this.session.startDeck(this.deck, { tracing: true });
        else {                 // the program does not compile: still show the deck's inputs
          // the smallest body that compiles: nothing, or a return of the results (it never runs)
          const blank = Object.fromEntries(this.job.routines.map((r) => [r.name, blankBody(this.job, r.name)]));
          this.run = new JobSession(this.job, blank, { library: P.libraryFor(this.job).map }).startDeck(this.deck, { tracing: false });
          this.display = true;
        }
      } catch (e) {
        // when the program does not compile for want of a library routine, no deck can be shown
        if (this.session.ok) { console.error(e); this.setStatus('bad', `This deck could not be loaded: ${esc(e.message)}`); }
        this.run = null; this.display = false;
      }
    }
    this.mem.clearAccess();
    this.clearTape();
    this.render();
  }

  setReady() {
    const empty = this.session && (this.blank || (this.session.ok && this.session.size === 0));
    // while a guided step is current the step says what to do; the status line must not say otherwise
    const t = this.tutorial, step = t && t.guided && !t.done && t.current.point !== 'run' ? t.step + 1 : 0;
    this.setStatus('ready', step ? `Ready. Follow step ${step} on the left.`
      : empty ? 'Ready. Write the routine in the editor, then press RUN.'
        : P.visible('step') ? 'Ready. Press RUN, or STEP to go one statement at a time.' : 'Ready. Press RUN.', [], { auto: true });
  }

  /** Reset memory to the loaded deck's inputs without running (fires `restart`). */
  restartDeck(andStep = false) {
    this.abort();
    this.hidePanel();
    this.freshRun();
    this.setReady();
    this.saveView(false);
    this.emit('restart', { deck: this.deckName });
    if (andStep && this.runnable()) { this.stepping = true; this.pausedStatus(); this.render(); }
  }

  selectDeck(i) {
    if (!this.session || i < 0 || i >= this.session.decks.length || !P.visible('deck-load')) return;
    this.abort();
    this.hidePanel();
    this.deck = i;
    this.freshRun();
    const m = this.marks[i];
    if (m && m.state === 'fail') this.setStatus('bad', `${this.deckLabel(i)} failed at the last check: ${this.reason(m.r)}. Its inputs are loaded.`);
    else this.setReady();
    this.saveView(!!(this.last && this.last.result.passed));
    this.use('deck-load');
    this.emit('deck', { deck: this.deckName, index: i });
  }

  // ================================================================= transport
  /** Can the program run? Says why not in the status line. */
  runnable() {
    this.flushCompile();
    if (!this.session) return false;
    if (this.blank) { this.setStatus('bad', 'The routine is empty: write it in the editor first.'); sound('reject'); return false; }
    if (!this.session.ok) { this.showErrors(); sound('reject'); return false; }
    if (this.session.size === 0) { this.setStatus('bad', 'The routine is empty: write it in the editor first.'); sound('reject'); return false; }
    return !!this.run;
  }

  /** RUN's button and keys: RUN, or STOP while something runs. */
  runKey() { if (this.mode !== 'idle') this.stop(); else this.start('run'); }

  step() {
    if (!P.visible('step') || this.mode === 'check') return;
    if (this.mode !== 'idle') { this.stop(); return; }
    if (!this.runnable()) return;
    this.use('step');
    this.hidePanel();
    if (this.run.finished || this.display) { this.restartDeck(true); return; }     // STEP after a finished deck starts it again
    const line = this.run.vm.position()?.line ?? 0;
    this.stepping = true;
    this.execOne();
    this.stepCount++;
    sound('step');
    this.emit('step', { line, count: this.stepCount, rounded: this.lastRounded });
    if (this.run.finished) this.deckFinished('step'); else this.pausedStatus();
    this.render();
  }

  pausedStatus(lead = '') {
    const pos = this.run.vm.position();
    // between two calls made by the job's driver (API §10.4): the deck is still running, and there is no next line yet
    if (!pos) { this.setStatus('paused', `${lead}Paused between two calls. STEP runs the first statement of the next call; RUN continues from here.`); return; }
    this.setStatus('paused', `${lead}Paused before line ${pos ? pos.line : '?'}${pos && pos.routine !== this.job.routines[0].name ? ` of <code>${esc(pos.routine)}</code>` : ''}. STEP runs it; RUN continues from here.`);
  }

  /** execute one statement traced, collecting outlines and tape */
  execOne() {
    const run = this.run;
    if (!run.tracing) run.setTracing(true);
    run.run({ maxSteps: 1 });
    const acc = run.vm.lastAccess();
    this.mem.setAccess(acc);
    if (run.fault) this.mem.setMarks([...acc.reads, ...acc.writes]);   // the cells the faulting statement touched
    this.scalarWrites = acc.scalars;
    this.lastRounded = (run.vm.tape || []).some(isRounded);
    this.appendTape(run.vm.tape, run.vm.tapeTruncated);
  }

  /** RUN (animated) or FAST: the deck in memory, then every other deck. */
  start(m) {
    if (m === 'fast' && !P.visible('fast')) return;
    if (this.mode !== 'idle') return;
    if (!this.runnable()) return;
    if (m === 'fast') this.use('fast');
    if (!this.rec.ran) { store.markRan(this.job.id); this.renderCard(); }
    this.hidePanel();
    this.saveView(false);
    const resume = !this.run.finished && !this.display && (this.run.statements > 0 || this.paused);     // a pause: go on from where it is
    if (!resume) { this.freshRun(); this.marks = []; }
    this.mode = m;
    this.stepping = m === 'run';
    this.resumeKey = resume ? posKey(this.run.vm.position()) : null;     // run past the breakpoint it is paused on
    this.startT = this.lastT = performance.now();
    this.budget = 0;
    this.setStatus('running', `Running ${this.deckLabel(this.deck)}… Esc stops.`);
    this.loop();
    this.render();
  }

  /** STOP: pause the deck being run, or abandon the check of the others. */
  stop() {
    const was = this.mode;
    if (was === 'idle') return;
    this.abort();
    if (was === 'check') { this.marks = []; this.saveView(false); this.setStatus('ready', 'Stopped before every deck was checked. Nothing was judged.'); this.render(); return; }
    if (was === 'seek') { this.freshRun(); this.setReady(); return; }
    this.stepping = true; this.paused = true;
    const pos = this.run.vm.position();
    this.pausedStatus('Stopped. ');
    this.render();
    this.emit('pause', { line: pos ? pos.line : 0, reason: 'stop' });
  }

  /** Stop whatever runs, silently (an edit, a slot change, leaving). */
  abort() {
    if (this.check) { this.check.stop(); this.check = null; }
    this.seeker = null;
    this.mode = 'idle';
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.run && !this.run.tracing && !this.display) this.run.setTracing(true);
  }

  loop() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.tick());
  }

  tick() {
    this.raf = 0;
    const t0 = performance.now();
    if (this.seeker) {
      const r = this.seeker.next();          // each step of the seeker is one engine slice of under 8 ms
      if (r.done) { this.seeker = null; this.mode = 'idle'; this.render(); return; }
      this.loop();
      return;
    }
    if (this.mode === 'check') { this.tickCheck(); return; }
    if (this.mode !== 'run' && this.mode !== 'fast') return;
    const run = this.run;
    let hitBp = false;
    if (this.mode === 'run' && !run.finished) {
      const bps = P.visible('breakpoints') ? this.editor.breakpoints() : new Set();
      const tracedStep = () => {
        const k = posKey(run.vm.position());
        if (bps.has(k) && k !== this.resumeKey) { hitBp = true; return false; }
        this.resumeKey = null;
        this.execOne();
        return !run.finished;
      };
      const dt = Math.min(250, t0 - this.lastT);
      this.lastT = t0;
      // until the speed slider exists, a long deck speeds up by itself: double every 2 s after the first 4
      const ramp = P.visible('fast') ? 1 : 2 ** Math.max(0, (t0 - this.startT - 4000) / 2000);
      this.budget += dt / 1000 * SPEEDS[this.speed] * ramp;
      let n = Math.floor(this.budget);
      this.budget -= n;
      if (n > TRACE_EACH_MAX) {
        // untraced bulk, then a short traced burst so the panel still shows activity
        run.setTracing(false);
        // one engine call: it passes the breakpoint it resumes from and stops at every later one,
        // including the first line of a later driver call
        const k0 = run.vm.active ? posKey(run.vm.position()) : null;
        if (k0 !== null && bps.has(k0) && k0 !== this.resumeKey) hitBp = true;
        // with breakpoints set the slice is bounded by its statements alone: a slice that ends on the clock may end
        // between two driver calls, and the engine then passes a breakpoint on the next call's first line
        else run.run({ maxSteps: n - 24, ms: bps.size ? Infinity : FRAME_MS - 2, breakpoints: bps.size ? bps : null });
        this.resumeKey = null;
        run.setTracing(true);
        if (!run.finished && bps.has(posKey(run.vm.position()))) hitBp = true;
        n = 24;
        if (!hitBp && !run.finished) this.tapeMark('· · ·');
      }
      for (let i = 0; i < n && !hitBp && !run.finished; i++) {
        if (!tracedStep()) break;
        if (performance.now() - t0 > FRAME_MS) { this.budget = 0; break; }
      }
      if (n > 0) sound('step');
    } else if (!run.finished) {              // FAST: no animation, no breakpoints
      run.setTracing(false);
      run.run({ ms: FRAME_MS - 1 });
      run.setTracing(true);
    }
    if (run.finished) {
      if (this.mode === 'run' && t0 - this.startT < MIN_RUN_MS) { this.render(); this.loop(); return; }   // let the last statement be seen
      const how = this.mode;
      this.mode = 'idle';
      this.deckFinished(how);
    } else if (hitBp) {
      this.mode = 'idle'; this.stepping = true; this.paused = true;
      const pos = run.vm.position();
      this.pausedStatus('Breakpoint. ');
      this.render();
      this.emit('pause', { line: pos.line, reason: 'breakpoint' });
      return;
    }
    this.render();
    if (this.mode !== 'idle') this.loop();
  }

  /** The `fault` and `run` events for one finished deck. */
  emitDeck(r) {
    if (r.fault) this.emit('fault', { kind: r.fault.kind, line: r.fault.line || 0 });
    this.emit('run', { deck: r.name, passed: !!r.ok, fault: r.fault ? r.fault.kind : null });
  }

  /** The deck in memory finished under STEP, RUN or FAST. */
  deckFinished(how) {
    const run = this.run, r = run.result, others = this.session.decks.length - 1;
    this.stepping = false;
    if (this.views) this.views.record(run);        // before the other decks are checked: a failed one would take its place
    if (r.fault) sound('fault');
    if (!r.fault && !this.job.routines.some((x) => x.name === this.editor.current)) { this.editor.show(this.job.routines[0].name); this.renderTabs(); }
    this.emitDeck(r);
    if (run.tampered) {
      if (how === 'step') { this.setStatus('ready', 'This run does not count: the immediate line changed memory. RUN checks every deck from its inputs.'); return; }
      this.startCheck(null);                     // rerun it from its inputs with the others
      return;
    }
    if (how === 'step') {
      this.marks[this.deck] = { state: r.ok ? 'pass' : 'fail', r };
      if (r.ok) this.setStatus('ready', others ? 'This deck passed. RUN checks the others.' : 'This deck passed. Press RUN to have it checked.');
      else this.setStatus('bad', `${this.deckLabel(this.deck)} failed: ${this.reason(r)}.`, this.failActions(r));
      return;
    }
    if (!r.ok) {                                 // the first deck failed: the check stops here
      this.marks = this.session.decks.map((_, i) => (i === this.deck ? { state: 'fail', r } : { state: 'unchecked' }));
      sound('reject');
      this.setStatus('bad', `${this.deckLabel(this.deck)} failed: ${this.reason(r)}.${others ? ' The other decks were not checked.' : ''}`, this.failActions(r));
      this.saveView(true);
      this.emit('checked', { accepted: false, failedDeck: r.name });
      return;
    }
    this.startCheck(this.deck);
  }

  failActions(r) {
    const a = [['Restart this deck', () => this.restartDeck()]];
    if (P.visible('step')) {
      if (r.fault && r.fault.statement > 1) a.push(['Go to just before the fault', () => this.seekBeforeFault()]);
      else a.push(['Step it from the start', () => this.restartDeck(true)]);
    }
    return a;
  }

  /** Check every deck from fresh inputs, unanimated. `already`: the deck that just ran clean (its events have fired). */
  startCheck(already) {
    const n = this.session.decks.length;
    const order = [this.deck, ...Array.from({ length: n }, (_, i) => i).filter((i) => i !== this.deck)];
    this.check = this.session.verify({ order, stopAtFail: true, keep: this.deck });
    this.checkSources = { ...this.session.sources };
    this.checkSeen = 0;
    this.checkSilent = already;
    this.mode = 'check';
    this.marks = this.session.decks.map((_, i) => (i === already ? this.marks[i] || { state: 'running' } : { state: 'running' }));
    this.setStatus('running', n > 1 ? `Checking the other decks… Esc stops.` : 'Checking…');
    this.loop();
    this.render();
  }

  tickCheck() {
    const v = this.check;
    if (!v) { this.mode = 'idle'; return; }
    const done = v.advance(FRAME_MS);
    for (; this.checkSeen < v.decks.length; this.checkSeen++) {
      const r = v.decks[this.checkSeen];
      this.marks[r.index] = { state: r.ok ? 'pass' : 'fail', r };
      if (r.index !== this.checkSilent) this.emitDeck(r);
    }
    if (!done) { this.setStatus('running', `Checking the other decks: ${v.decks.length} of ${v.order.length} done. Esc stops.`); this.renderDecks(); this.loop(); return; }
    this.mode = 'idle'; this.check = null;
    this.checked(v);
  }

  /** A check ended with a verdict. `restored`: it was run again on opening the job, to show what was on screen. */
  checked(v, restored = false) {
    const result = v.result;
    this.stepping = false; this.frameDepth = null;
    if (v.failed) {
      const i = v.failed.index, r = v.failed.result;
      this.marks = this.session.decks.map((_, k) => this.marks[k] && this.marks[k].r ? this.marks[k] : { state: 'unchecked' });
      const moved = i !== this.deck || this.run !== v.failed;
      this.deck = i;
      this.run = v.failed; this.display = false;
      this.run.setTracing(true);
      this.mem.clearAccess();
      this.clearTape();
      this.tapeMark('This deck ran without the tape. Restart it and STEP to see each operation.');
      if (!restored) sound(r.fault ? 'fault' : 'reject');
      this.setStatus('bad', `${this.deckLabel(i)} failed: ${this.reason(r)}.${moved ? ' It is loaded now, as it ended.' : ''}`, this.failActions(r));
      this.render();
      this.saveView(true);
      if (restored) this.tutorial.restore({ failedDeck: r.name });
      else this.emit('checked', { accepted: false, failedDeck: r.name });
      return;
    }
    const outcome = restored ? { firstSolve: false, pinned: false, canPin: this.differsFromLibrary() }
      : P.recordCheck(this.job, this.slot, this.checkSources, { ...result, error: finiteOrNull(result.error) });
    this.last = { result, outcome };
    if ((this.run.tampered || !this.run.finished || this.display) && v.kept) { this.run = v.kept; this.run.setTracing(true); this.display = false; this.mem.clearAccess(); }
    this.saveView(true);
    if (restored) this.tutorial.restore({ failedDeck: null });
    if (result.passed) {
      if (!restored) sound('accept');
      this.setStatus('ok', this.acceptedText());
      if (!restored && this.freshUnlocks.length) { this.freshUnlocks = []; this.saveFresh(); }     // the job is done: its notes go
      if (outcome.canPin && !restored) this.trigger('pin-offered');
      this.showPanel();
    } else {
      if (!restored) sound('reject');
      this.setStatus('bad', `Every deck passed, but the run is not accepted: ${esc(result.failures.join('; '))}.`);
    }
    this.renderCard();
    this.app.renderTop();
    this.render();
    if (!restored) this.emit('checked', { accepted: result.passed, failedDeck: null });
  }
  /** Is this program another version than the player's routine in the library? */
  differsFromLibrary() {
    const e = store.libEntry(this.job.id);
    return !!e && e.from === 'player' && store.hashSources(e.sources) !== store.hashSources(this.sources);
  }

  // ================================================================= seek
  /** Replay the selected deck to just before its fault. */
  seekBeforeFault() {
    this.abort();
    if (!this.session || !this.session.ok || !this.run || !this.run.fault || !this.run.fault.statement) return;
    const deck = this.deck, target = this.run.fault.statement - 1, self = this;
    this.hidePanel();
    this.setStatus('running', 'Running the deck again up to the statement before the fault…');
    this.mode = 'seek';
    this.seeker = (function* () {
      const run = self.session.startDeck(deck, { tracing: false });
      while (!run.finished && run.statements < target) { run.run({ untilStatement: target, ms: FRAME_MS - 1 }); yield; }
      run.setTracing(true);
      self.run = run; self.display = false;
      self.frameDepth = null; self.stepping = true; self.stepCount = target;
      self.mem.clearAccess();
      self.clearTape();
      self.setStatus('paused', `Paused before line ${run.vm.position()?.line ?? '?'}. This statement faults: press STEP to watch it.`);
      self.emit('restart', { deck: self.deckName });
    })();
    this.loop();
  }

  // ================================================================= status line
  /** The one place state is reported. actions: [[label, fn], …] */
  setStatus(kind, html, actions = [], extra = {}) {
    this.status = { kind, html, actions, ...extra };
    this.renderStatus();
  }
  renderStatus() {
    const s = this.status, el = this.statusEl;
    if (!s) return;
    el.className = `status ${s.kind}`;
    el.innerHTML = '';
    // three lines at most; a longer message opens in full when clicked
    const msg = h('div', { class: 'msg', html: s.html, onclick: () => el.classList.toggle('open') });
    msg.title = msg.textContent;
    const live = this.liveCheck();
    if (live) msg.append(h('span', { class: 'live', 'data-ui': 'live-check' }, live));
    el.append(h('i', { class: 'dot' }), msg);
    if (s.actions.length) el.append(h('div', { class: `acts${s.actions.length > 1 ? ' two' : ''}` }, ...s.actions.map(([label, fn]) => h('button', { class: 'btn sm', onclick: fn }, label))));
  }
  /** While paused (from 5.1): what the check would say if the routine stopped here. Grey, never a verdict. */
  liveCheck() {
    const run = this.run;
    if (!P.visible('live-check') || !run || this.display || run.finished || this.mode !== 'idle' || !run.statements) return null;
    const c = run.checkLive();
    if (c.waiting) return `Check: waiting for ${c.waiting.join(', ')}.`;
    if (c.checkError || !Number.isFinite(c.error)) return null;
    return `If the routine stopped here: ERROR ${fmtErr(c.error)}.`;
  }

  deckLabel(i) {
    const d = this.session.decks[i];
    const dims = Object.entries(d.dims || {}).map(([k, v]) => `${k} = ${v}`).join(', ');
    return `Deck ${i + 1}, <em>${esc(d.name)}</em>${dims ? ` (${dims})` : ''}`;
  }
  /** Why a deck failed (or how it passed), in words. */
  reason(r) {
    const deck = this.session.decks[r.index ?? this.deck];
    const lim = limitReason(this.job, deck, r, (x) => this.reason(x));
    if (lim) return lim;
    if (r.fault) {
      if (r.fault.kind === 'cycle-cap') return `it went over the cycle limit${deck && deck.cycleCap != null ? `: at most ${fmtInt(deck.cycleCap)} cycles on this deck` : ''}`;
      const multi = this.job.routines.length > 1 || r.fault.routine !== this.job.routines[0].name;
      // the line first: after the message, "(line 2)" read as part of its advice
      return `${r.fault.line ? `at line ${r.fault.line}${multi ? ` of ${esc(r.fault.routine)}` : ''}, ` : ''}${esc(r.fault.message)}`;
    }
    if (r.quantity !== null && r.quantity !== undefined && r.tolerance != null) {
      return `${esc(r.label || 'the error')} is ${fmtNum(r.quantity)}; allowed ${fmtNum(r.tolerance)}${r.message ? `. ${esc(r.message)}` : ''}`;
    }
    return esc(r.message || (r.ok ? 'passed' : 'not accepted'));
  }

  // ================================================================= result panel
  acceptedText() {
    const n = this.session.decks.length;
    return `<b>Accepted.</b>${!P.visible('decks') ? '' : n > 1 ? ` All ${n} decks passed.` : ' The deck passed.'}`;
  }
  hidePanel() {
    if (this.panelEl.hidden) return;
    this.panelEl.hidden = true;
    if (this.status && this.status.kind === 'ok') this.setStatus('ok', this.acceptedText(), [['Show the result', () => this.showPanel()]]);
    if (this.tutorial) this.afterTutorial();
  }
  showPanel() {
    if (!this.last || !this.last.result.passed) return;
    const { result, outcome } = this.last;
    const job = this.job, el = this.panelEl, par = job.par || {}, lim = result.limits || {}, brief = isCard(job.brief) ? job.brief : {};
    el.innerHTML = '';
    el.append(h('div', { class: 'stamp' }, 'ACCEPTED'));
    // the acceptance measure of the deck in memory (INTERFACES §5)
    const r = this.run && this.run.result && this.run.result.ok ? this.run.result : result.decks[this.deck];
    if (!P.visible('error') && brief.acceptPlain) el.append(h('p', { html: brief.acceptPlain }));
    else if (r && r.quantity != null && r.tolerance != null) el.append(h('p', { html: `On ${this.deckLabel(this.deck)}: ${this.reason(r)}.` }));
    const figs = h('div', { class: 'figrow' });
    const F = (k, v, s, attr) => h('div', { class: 'fig', [attr[0]]: attr[1] }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), h('div', { class: 's' }, s));
    figs.append(F('Error', fmtErr(result.error), 'passes at 1 or less', ['data-ui-gate', 'error']),
      F('Time', fmtInt(result.time), [lim.cycles != null ? `limit ${fmtInt(lim.cycles)}` : null, par.cycles != null ? `target: ${fmtInt(par.cycles)}` : 'cycles, all decks'].filter(Boolean).join(' · '), ['data-ui-gate', 'figures']),
      F('Size', String(result.size), [lim.size != null ? `limit ${lim.size}` : null, par.size != null ? `target: ${par.size}` : 'statements'].filter(Boolean).join(' · '), ['data-ui-gate', 'figures']));
    el.append(figs);
    const outs = this.outputs();
    if (outs.length) {
      const ref = (brief.reference || {})[this.deckName] || {};
      const box = h('div', { class: 'outs' }, h('div', { class: 'lbl' }, `Outputs on the deck in memory, ${this.session.decks[this.deck].name}:`));
      for (const s of outs) box.append(h('div', {}, `${s.name} = ${s.type === null ? '—' : s.text.replace('-', '−')}`, ref[s.name] !== undefined ? h('small', {}, ` · exact ${String(ref[s.name])}`) : null));
      el.append(box);
    }
    if (brief.acceptedNote) el.append(h('p', { html: brief.acceptedNote }));
    // other slots, and the version in the library
    const rec = this.rec, N = store.SLOT_NAMES, lib = store.libEntry(job.id);
    const cols = [{ label: `Slot ${N[this.slot]} (this one)`, f: result }];
    for (let k = 0; k < 3; k++) { const sr = rec.slots[k].result; if (k !== this.slot && sr && sr.passed && !sr.stale && P.visible('slots')) cols.push({ label: `Slot ${N[k]}${sr.oldCode ? ' (old code)' : ''}`, f: sr }); }
    if (outcome.canPin && lib && lib.figures) cols.push({ label: 'In your library', f: lib.figures });
    if (cols.length > 1) {
      const t = h('table', { 'data-ui-gate': outcome.canPin ? 'pin' : 'slots' }, h('tr', {}, h('th', {}, ''), ...cols.map((c) => h('th', {}, c.label)), (lim.cycles != null || lim.size != null) ? h('th', {}, 'Limit') : null));
      for (const [lab, key, limit] of [['Time', 'time', lim.cycles], ['Size', 'size', lim.size], ['Error', 'error', 1]]) {
        t.append(h('tr', {}, h('td', {}, lab), ...cols.map((c) => h('td', {}, key === 'error' ? fmtErr(c.f[key]) : fmtInt(c.f[key]))),
          (lim.cycles != null || lim.size != null) ? h('td', {}, limit != null ? (key === 'error' ? '1' : fmtInt(limit)) : '') : null));
      }
      el.append(t);
    }
    if (outcome.canPin) {
      const deps = P.dependents(job.id).length;
      el.append(h('div', { class: 'pinbox', 'data-ui': 'pin' }, h('div', {}, 'This version differs from the one in your library.'),
        h('div', {}, h('button', { class: 'btn sm secondary', onclick: () => {
          P.pinSlot(job, this.slot, this.checkSources, result);
          this.last.outcome = { ...outcome, canPin: false, pinned: true };
          toast(deps ? `Pinned. ${deps} job${deps > 1 ? 's' : ''} marked for re-checking.` : 'Pinned.');
          this.use('pin'); this.showPanel(); this.app.renderTop();
        } }, 'Pin this version'))));
    }
    const nx = P.nextJob(job);
    const optional = P.jobsIn(job.chapter).find((j) => j.optional && !P.isDone(j) && j !== nx && j !== job);
    if (optional && P.visible('jobs')) el.append(h('p', { style: { color: 'var(--ink-2)' } }, `${P.jobNo(optional)} ${optional.title} ★ is optional. It is on the job board.`));
    if (!nx && !P.campaign.fixture) {               // the last job of the core, or of a track (INTERFACES §9.3)
      const [req, opt] = P.scopeOpen(job), track = P.isTrack(this.chapter);
      const what = track ? `the track ${this.chapter.title}` : 'the core chapters';
      const rest = req ? `${req} of its jobs ${req > 1 ? 'are' : 'is'} still open, on the job board.`
        : opt ? `Its required jobs are all accepted; ${opt} optional job${opt > 1 ? 's are' : ' is'} still open.` : 'All of its jobs are accepted.';
      el.append(h('p', { 'data-scope-end': P.scopeOf(job) }, `This is the last job of ${what}. ${rest}${track ? ' The job board lists the other tracks.' : P.scopes().length > 1 ? ' The tracks are on the job board.' : ''}`));
    }
    el.append(h('div', { class: 'acts' },
      nx ? h('button', { class: 'btn primary', 'data-next-job': nx.id, onclick: () => this.app.openJob(nx.id) }, `Next job: ${P.jobNo(nx)} ${nx.title} ▸`)
        : P.visible('jobs') ? h('button', { class: 'btn primary', 'data-board': '', onclick: () => this.app.openBoard() }, 'Job board') : null,
      h('button', { class: 'btn quiet line', onclick: () => this.hidePanel() }, this.views ? 'Back to the program and its pictures' : 'Back to the program')));
    el.hidden = false;
    if (this.status && this.status.kind === 'ok') this.setStatus('ok', this.acceptedText());
    this.applyGates();
    this.afterTutorial();
  }

  // ================================================================= immediate line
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
    this.immCount = (this.immCount || 0) + 1;
    this.use('immediate');
    if (!this.run || this.display) { this.tapeLine('err', `› ${text}\n  The program does not compile. Fix it first.`); this.emit('immediate', { text, ok: false }); return; }
    let res;
    try { res = this.run.execImmediate(text); } catch (err) { res = { ok: false, error: { message: String(err.message || err) } }; }
    this.tapeLine('', `› ${text}`);
    if (res.tape && res.tape.length) this.appendTape(res.tape, false, true);
    if (!res.ok) {
      if (res.error) this.tapeLine('err', `  ${res.error.col && res.error.col > 1 ? ' '.repeat(res.error.col - 1) + '^ ' : ''}${res.error.message}`);
      else if (res.fault) this.tapeLine('err', `  The machine stopped: ${res.fault.message}`);
    } else if (res.value) {
      const v = res.value;
      const out = v.kind === 'scalar' ? `${v.text}${v.type === 'real' && Number.isFinite(v.shadow) && v.shadow !== v.value ? `   (unrounded: ${fmtNum(v.shadow, 7)})` : ''}`
        : v.kind === 'vector' ? `[ ${v.items.map((x) => x.text).join('  ')} ]` : v.kind === 'boolean' ? (v.value ? 'true' : 'false') : JSON.stringify(v);
      this.tapeLine('', `  = ${out}`);
    } else {
      this.tapeLine('', '  done');
      if (this.status.kind !== 'bad') this.setStatus(this.status.kind === 'paused' ? 'paused' : 'ready', 'The immediate line changed memory, so this run will not count. RUN checks every deck from its inputs.');
    }
    if (res.access) { this.mem.setAccess(res.access); this.scalarWrites = res.access.scalars; }
    this.render();
    this.emit('immediate', { text, ok: !!res.ok });
  }

  // ================================================================= tape
  clearTape() { this.tapeBody.innerHTML = ''; this.tapeBody.parentNode.hidden = true; this.tapeEmpty.hidden = false; }
  pruneTape() {
    const el = this.tapeBody;
    this.tapeEmpty.hidden = true; el.parentNode.hidden = false;
    while (el.childElementCount > TAPE_MAX) el.firstChild.remove();
    this.tapeScroll.scrollTop = this.tapeScroll.scrollHeight;
  }
  tapeMark(text) {
    const lastRow = this.tapeBody.lastChild;
    if (lastRow && lastRow.dataset.mark === text) return;
    const tr = h('tr', { class: 'mark' }, h('td', { colspan: 5 }, text));
    tr.dataset.mark = text;
    this.tapeBody.append(tr);
    this.pruneTape();
  }
  tapeLine(cls, text) {
    this.tapeBody.append(h('tr', { class: `imm ${cls}` }, h('td', { colspan: 5 }, text)));
    this.pruneTape();
  }
  appendTape(entries, truncated, imm = false) {
    if (!entries || !entries.length) return;
    for (const prev of this.tapeBody.querySelectorAll('tr.last')) prev.className = '';
    const frag = document.createDocumentFragment();
    for (let i = Math.max(0, entries.length - TAPE_MAX); i < entries.length; i++) {
      const e = entries[i];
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
      frag.append(h('tr', { class: 'last new' }, h('td', {}, imm ? '›' : e.line ? String(e.line) : ''), h('td', { class: 'op' }, op), exactTd, h('td', {}, st), h('td', { class: 'cost' }, e.cost ? String(e.cost) : '')));
    }
    if (truncated) frag.append(h('tr', { class: 'mark' }, h('td', { colspan: 5 }, 'More than 2000 operations in this statement; the rest are not listed.')));
    this.tapeBody.append(frag);
    this.pruneTape();
  }

  // ================================================================= view
  setView(v, quiet = false) {
    if (v !== 'value' && !P.visible(v === 'log' ? 'log' : 'drift')) return;
    this.view = v;
    if (!quiet) { store.setSetting('view', v); this.use(v === 'log' ? 'log' : 'drift'); }
    for (const [k, b] of Object.entries(this.viewBtns)) b.classList.toggle('on', k === v);
    this.mem.setView(v);
    this.renderLegend();
    this.renderVars();
    if (!quiet) this.emit('view', { view: v });
  }
  renderLegend(sum) {
    const el = this.legendEl;
    el.dataset.off = this.view === 'value' ? '1' : '';
    el.hidden = this.view === 'value' || !P.visible('drift');
    if (el.hidden) return;
    const key = `${this.view}:${sum ? sum.diverged > 0 : ''}:${sum && this.view === 'log' ? `${Math.floor(sum.lmin)}:${Math.ceil(sum.lmax)}` : ''}`;
    if (key === this.legendKey) return;
    this.legendKey = key;
    el.innerHTML = '';
    if (this.view === 'drift') {
      el.append('Drift: none', h('span', { class: 'ramp' }, ...['paper-2', 'd1', 'd2', 'd3', 'd4', 'd5'].map((c) => h('i', { style: { background: `var(--${c})` } }))), 'no digit right');
      if (sum && sum.diverged) el.append(h('span', { title: 'The unrounded run of your program did not produce a number here, so there is nothing to compare with.' }, '· hatched: no comparison'));
    } else {
      const lo = sum && Number.isFinite(sum.lmin) ? fmtNum(10 ** Math.floor(sum.lmin), 1) : 'small', hi = sum && Number.isFinite(sum.lmax) ? fmtNum(10 ** Math.ceil(sum.lmax), 1) : 'large';
      el.append(`Size: ${lo}`, h('span', { class: 'ramp' }, ...[8, 30, 55, 78, 100].map((t) => h('i', { style: { background: `color-mix(in srgb, var(--teal) ${t}%, var(--paper-2))` } }))), hi);
    }
  }
  onMemDrawn(sum) {
    this.renderLegend(sum);
    if (sum.large !== (this.zoomEl.dataset.off !== '1')) {
      this.zoomEl.dataset.off = sum.large ? '' : '1';
      if (sum.large && !P.visible('zoom')) this.trigger('array-too-large'); else this.applyGates();
    }
  }
  setZoom(dir) { this.mem.setZoom(this.mem.zoom * (dir > 0 ? 1.4 : 1 / 1.4)); this.use('zoom'); }
  updateSpeed() { this.speedLabel.textContent = `Speed: ${SPEEDS[this.speed]} a second`; }

  // ================================================================= render
  render() {
    // a selected caller frame may have returned
    if (this.frameDepth !== null && (!this.run || this.frameDepth >= this.run.vm.stack.length - 1)) this.frameDepth = null;
    this.btnRun.firstChild.textContent = this.mode === 'idle' ? 'RUN' : 'STOP';
    this.btnRun.lastChild.textContent = this.mode === 'idle' ? keyHint('run') : 'Esc';
    this.btnStep.disabled = this.mode === 'check';
    this.btnFast.disabled = this.mode !== 'idle';
    this.renderFigures();
    this.renderDecks();
    this.renderMemory();
    this.renderVars();
    this.paintExec();
    this.renderStatus();
    if (this.views) this.views.refresh();
  }

  /** The last full check of what is in the editor, from this visit or the save. */
  lastFigures() {
    if (this.last) return this.last.result;
    const r = this.rec.slots[this.slot].result;
    return r && !r.stale && !r.oldCode && r.hash === store.hashSources(this.sources) && P.versionsCurrent(r.libVersions) ? r : null;
  }
  renderFigures() {
    const run = this.run, sess = this.session, lim = this.job.limits || {}, par = this.job.par || {};
    const rows = this.limitRows();
    const cyc = rows.find((r) => r.id === 'cycles');
    this.fCycles.b.textContent = run && !this.display ? fmtInt(run.vm.cycles) : '—';
    this.fCycles.b.className = (run && run.fault && run.fault.kind === 'cycle-cap') || (cyc && cyc.over) ? 'over' : '';
    this.fCycles.s.textContent = cyc ? `limit ${fmtInt(cyc.limit)}` : '';
    this.fCycles.el.title = `Cycles used so far by the deck in memory.${cyc ? ` This deck allows ${fmtInt(cyc.limit)}.` : ''}`;
    this.fLimits.innerHTML = '';
    if (P.visible('cycles')) for (const r of rows) {
      if (r.id === 'cycles') continue;
      this.fLimits.append(h('span', { class: 'tfig', 'data-limit': r.id, title: r.id === 'steps' ? 'Steps (statements run) so far by the deck in memory, and the most this deck allows.' : `Calls of ${r.label} so far by the deck in memory, and the most this deck allows.` },
        r.id === 'steps' ? 'Steps' : `${r.label} calls`, h('b', { class: r.over ? 'over' : '' }, r.used == null ? '—' : fmtInt(r.used)), h('small', {}, `of ${fmtInt(r.limit)}`)));
    }
    const f = this.lastFigures();
    const set = (fg, text, ok, over, sub, title) => { fg.b.textContent = text; fg.b.className = over ? 'over' : ok ? 'ok' : ''; fg.s.textContent = sub; fg.el.title = title; };
    set(this.fTime, f ? fmtInt(f.time) : '—', f && f.passed, f && lim.cycles != null && f.time > lim.cycles, lim.cycles != null ? `limit ${fmtInt(lim.cycles)}` : '',
      `TIME: cycles over all decks at the last check.${par.cycles != null ? ` Target (a good solution): ${fmtInt(par.cycles)}.` : ''}`);
    const size = sess && sess.ok ? sess.size : null;
    set(this.fSize, size != null ? String(size) : '—', f && f.passed, size != null && lim.size != null && size > lim.size, lim.size != null ? `limit ${lim.size}` : '',
      `SIZE: statements in your program.${par.size != null ? ` Target (a good solution): ${par.size}.` : ''}`);
    set(this.fErr, f ? fmtErr(f.error) : '—', f && f.passed, f && !(f.error <= 1) && Number.isFinite(f.error), '',
      'ERROR: the worst deck\'s error divided by the error the card allows, at the last check. 1 or less passes.');
  }

  /** The stated limits of the deck in memory with what the run has used: [{ id, label, used, limit, over }]. */
  limitRows() {
    const sess = this.session, run = this.run;
    if (!sess || !sess.decks[this.deck]) return [];
    const deck = sess.decks[this.deck];
    const live = run && !this.display ? { cycles: run.vm.cycles, steps: run.vm.steps, calls: runCalls(run) } : {};
    return limitRows(this.job, deck, live);
  }

  renderDecks() {
    const el = this.deckList;
    el.innerHTML = '';
    this.metersEl.hidden = true;
    if (!this.session) return;
    const decks = this.session.decks, can = P.visible('deck-load'), showCyc = P.visible('cycles');
    const stated = showCyc && hasStatedLimits(this.job, decks);      // each deck's line carries its own figures
    el.classList.toggle('two', decks.length > 3 && !stated);
    el.classList.toggle('figs', stated);
    // the deck in memory: every stated limit as a row with a bar
    const rows = stated ? this.limitRows() : [];
    this.metersEl.hidden = !rows.length;
    this.metersEl.innerHTML = '';
    if (rows.length) {
      this.metersEl.append(h('div', { class: 'mh' }, `Deck in memory: ${decks[this.deck].name}`));
      for (const r of rows) {
        const frac = r.used == null ? 0 : Math.min(1, r.used / Math.max(1, r.limit));
        this.metersEl.append(h('div', { class: `meter${r.over ? ' over' : ''}`, 'data-limit': r.id },
          h('span', { class: 'k' }, r.id.startsWith('calls:') ? `${r.label} calls` : r.label),
          h('span', { class: 'bar' }, h('i', { style: { width: `${(frac * 100).toFixed(1)}%` } })),
          h('span', { class: 'v' }, rowText(r))));
      }
    }
    decks.forEach((d, i) => {
      const m = this.marks[i] || {};
      const dims = Object.entries(d.dims || {}).map(([k, v]) => `${k} = ${v}`).join(', ');
      const word = m.state === 'pass' ? 'passed' : m.state === 'fail' ? 'failed' : m.state === 'unchecked' ? 'not checked' : m.state === 'running' ? 'being checked' : 'not run yet';
      const li = h('li', { class: `${m.state || ''}${i === this.deck ? ' cur' : ''}${can ? ' can' : ''}`, 'data-deck': d.name,
        title: `Deck ${i + 1}: ${d.name}${dims ? ` (${dims})` : ''}. ${word[0].toUpperCase()}${word.slice(1)}${m.r ? `: ${plainText(this.reason(m.r))}` : ''}.${showCyc && m.r ? ` ${fmtInt(m.r.cycles)} cycles${d.cycleCap != null ? ` of ${fmtInt(d.cycleCap)} allowed` : ''}.` : ''}${can && i !== this.deck ? ' Click to load it.' : ''}`,
        onclick: () => { if (i !== this.deck) this.selectDeck(i); } },
      h('span', { class: 'mark' }, m.state === 'pass' ? '✓' : m.state === 'fail' ? '✕' : m.state === 'unchecked' ? '–' : ''),
      h('span', { class: 'nm' }, d.name),
      stated ? this.deckFigure(d, i, m) : null);
      el.append(li);
    });
    const passed = this.marks.filter((m) => m && m.state === 'pass').length;
    this.deckHead.textContent = this.marks.some((m) => m && m.r) ? `${passed} of ${decks.length} passed` : `${decks.length} set${decks.length > 1 ? 's' : ''} of test inputs`;
  }

  /** A deck's line in a job with stated limits: what it used of its first limit, red when over. */
  deckFigure(d, i, m) {
    const live = i === this.deck && this.run && !this.display && (this.run.statements > 0 || this.run.finished);
    const used = live ? { cycles: this.run.vm.cycles, steps: this.run.vm.steps, calls: runCalls(this.run) } : usedBy(m.r);
    const rows = limitRows(this.job, d, used);
    if (!rows.length) return null;
    const r = rows.find((x) => x.over) || rows[0];
    const unit = r.id === 'cycles' ? '' : r.id === 'steps' ? ' steps' : ` ${r.label}`;
    return h('span', { class: `cyc${r.over ? ' over' : ''}`, title: rows.map((x) => `${x.id.startsWith('calls:') ? `${x.label} calls` : x.label}: ${rowText(x)}`).join('; ') }, r.used == null ? `limit ${fmtInt(r.limit)}${unit}` : `${fmtInt(r.used)} of ${fmtInt(r.limit)}${unit}`);
  }

  renderMemory() {
    const run = this.run;
    if (!run) { this.mem.setData([], this.job.precision); return; }
    this.memMsg.hidden = !run.tampered;
    this.memMsg.textContent = 'The immediate line changed memory: this run does not count.';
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
    // the drum (Track 10): the lines in the fast store, marked on the grid while the machine is not running flat out
    if (this.job.store && P.visible('memory-hierarchy') && this.mode !== 'fast' && this.mode !== 'check') {
      if (key !== this.storeKey) { this.storeKey = key; this.mem.setStore(this.display ? null : runStore(run)); }
    }
    // the call line: where a called routine was called from
    const call = this.callEl;
    call.hidden = st.length < 2 || !P.visible('call-line');
    if (!call.hidden) {
      const depth = this.frameDepth ?? st.length - 1;
      call.innerHTML = '';
      for (let d = st.length - 1; d >= 0; d--) {
        call.append(h('span', { class: 'lbl' }, d === st.length - 1 ? 'in' : 'called from'),
          h('button', { class: d === depth ? 'on' : '', title: 'Show this routine\'s variables', onclick: () => { this.frameDepth = d === st.length - 1 ? null : d; this.use('call-line'); this.render(); } }, d === st.length - 1 ? st[d].routine : `${st[d].routine} line ${st[d].line}`));
      }
    }
  }

  /**
   * Scalar outputs of the job as memory holds them now. While the routine runs, a result it has not
   * returned yet is its provisional preview (API §6.9: `provisional: true`, `from` the variable that
   * the final return names) or, without one, waiting (`type: null`, `waiting: true`).
   */
  outputs() {
    const run = this.run;
    if (!run) return [];
    const names = memoryDecls(this.job).filter((d) => d.kind === 'scalar' && (d.mode === 'out' || d.mode === 'inout')).map((d) => d.name);
    const mem = run.memory().scalars, pv = this.previews();
    return names.map((n) => pv[n] || mem.find((s) => s.name === n) || { name: n, type: null, text: '—' });
  }
  /** The results of the running routine, by memory scalar: provisional values, or waiting. Empty when none runs. */
  previews() {
    const run = this.run, out = {};
    if (!run || this.display || run.finished || !run.vm.stack.length) return out;
    const pv = run.previews(), fr = run.frame(0), f0 = run.vm.stack[0];
    // which variable previews which memory scalar: the final return's name in that result's place,
    // matched to the call's result bindings in the same order as DeckRun.previews() does
    const names = (f0.routine && f0.routine.preview) || [], source = new Map();
    (f0.outs || []).forEach((o, k) => { if (o && o.ref && names[k]) source.set(o.ref.name, names[k]); });
    for (const [n, v] of Object.entries(pv)) {
      const from = source.get(n) || null;
      if (v === undefined) { out[n] = { name: n, role: 'result', type: null, value: null, text: '—', shadow: null, from, waiting: true }; continue; }
      const s = fr.scalars.find((x) => x.name === from && x.type !== null);
      out[n] = { ...(s || { type: 'real', value: v, text: fmtNum(v, this.job.precision), shadow: v }), name: n, role: 'result', from, provisional: true };
    }
    return out;
  }

  /** Variables as cells under the arrays (ONBOARDING §6.2): one list, read from the routine's frame. */
  renderVars() {
    const el = this.varsEl, run = this.run;
    if (!el) return;
    el.innerHTML = '';
    if (!run) return;
    const p = this.job.precision, decls = memoryDecls(this.job);
    const st = run.vm.callStack(), depth = this.frameDepth ?? st.length - 1;
    const wrote = new Set(this.scalarWrites || []);
    let list, title = null, acc = null;
    if (st.length) {
      const fr = run.frame(depth);
      list = fr.scalars.map((s) => ({ ...s }));
      acc = fr.acc;
      if (depth > 0 || fr.routine !== this.job.routines[0].name) title = `in ${fr.routine}`;
      // the routine's results, which exist only once it returns: shown first, marked as not final
      if (depth === 0) {
        const res = [];
        for (const r of Object.values(this.previews())) {
          // the variable of the result's name carries the mark when the final return gives it; any
          // other result (previewed from another variable, or waiting) gets a cell of its own
          const same = list.find((s) => s.name === r.name && s.name === r.from);
          if (same) same.result = r.waiting ? 'waiting' : 'so-far';
          else res.push({ ...r, result: r.waiting ? 'waiting' : 'so-far' });
        }
        list.unshift(...res);
      }
    } else {
      const mem = run.memory();
      list = mem.scalars.map((s) => ({ ...s, role: (decls.find((d) => d.name === s.name) || {}).mode || 'memory' }));
      for (const [name, v] of Object.entries(mem.dims)) list.push({ name, role: 'dim', type: 'int', value: v, text: String(v), shadow: v });
      const ef = run.finished && !this.display && this.session.size > 0 ? run.endFrame() : null;        // the routine's own variables, greyed
      if (ef) list.push(...ef.scalars.filter((s) => s.role === 'local' && s.type !== null && !list.some((x) => x.name === s.name)).map((s) => ({ ...s, gone: true })));
    }
    if (!list.length && !acc) return;
    list.sort((a, b) => (a.role === 'dim') - (b.role === 'dim'));
    if (title) el.append(h('div', { class: 'vhead' }, 'Variables ', h('span', {}, title)));
    const tt = document.getElementById('tooltip');
    const cell = (s, tag) => {
      let cls = 'cell', d = 0;
      if (s.type === null) cls += ' unset';
      else if (s.type === 'int') cls += ' int';
      else if (this.view === 'drift') { d = scalarDrift(s.value, s.shadow); const L = driftLevel(d, p); cls += Number.isNaN(L) ? ' div' : L ? ` d${L}` : ''; }
      if (wrote.has(s.name) && !s.gone) cls += ' wr';
      if (s.result) cls += ' prov';
      const c = h('span', { class: cls }, s.type === null ? '—' : s.text.replace('-', '−'));
      const node = h('span', { class: `var${s.gone ? ' gone' : ''}${s.result ? ' result' : ''}`, 'data-var': s.name, ...(s.result ? { 'data-result': s.result } : {}) }, s.name, c, tag ? h('small', {}, tag) : null);
      const note = s.gone ? 'A variable of the routine, as it was when the routine ended.'
        : s.result === 'so-far' ? `Not a result yet: the routine returns ${esc(s.name)} when it ends. This is the value of ${esc(s.from || s.name)} now, which its last line returns.`
          : s.result === 'waiting' ? `The routine has not returned ${esc(s.name)} yet.` : '';
      node.addEventListener('mousemove', (e) => {
        tt.innerHTML = `<div class="tt-h">${esc(s.name)}</div>${s.result === 'waiting' && s.type === null ? '' : cellRows(s.text, s.type, s.shadow, s.type === 'real' ? scalarDrift(s.value, s.shadow) : 0, p)}${note ? `<div class="tt-note">${note}</div>` : ''}`;
        tt.hidden = false; placeTooltip(tt, e);
      });
      node.addEventListener('mouseleave', () => { tt.hidden = true; });
      return node;
    };
    const tagOf = (s) => (s.result === 'so-far' ? 'result so far' : s.result === 'waiting' ? 'not returned yet'
      : s.role === 'out' || s.role === 'inout' ? 'result' : null);
    for (const s of list) el.append(cell(s, tagOf(s)));
    if (acc) el.append(cell({ name: 'acc', ...acc }, `${2 * p} digits`));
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
    if (!run || this.display || this.session.size === 0) return;
    if (run.fault && run.finished) {
      const f = run.fault;
      const st = run.vm.callStack();
      for (let d = 0; d < st.length - 1; d++) { this.ensureLibTab(st[d].routine); ed.markLine(st[d].routine, st[d].line, 'line-caller', false); }
      this.ensureLibTab(f.routine);
      ed.markLine(f.routine, f.line, 'line-fault', this.reveal && this.mode === 'idle');
      return;
    }
    if (!this.stepping) return;              // the next-line band exists only while stepping or paused
    const st = run.vm.callStack();
    if (!st.length) return;
    const depth = this.frameDepth ?? st.length - 1;
    for (let d = 0; d < st.length; d++) {
      const fr = st[d];
      this.ensureLibTab(fr.routine);
      if (d === st.length - 1) ed.markLine(fr.routine, fr.line, 'line-exec', this.reveal && d === depth);
      else ed.markLine(fr.routine, fr.line, 'line-caller', this.reveal && d === depth && this.mode === 'idle');
    }
    const top = st[depth];
    if (top && !ed.has(top.routine)) {
      this.sealedEl.hidden = false;
      this.sealedEl.textContent = `Running ${top.routine}, line ${top.line}. This is a Bureau routine; it cannot be read.`;
    }
  }

  /** While stepping inside a library routine of the player's own, show its source read only. */
  ensureLibTab(routine) {
    if (this.editor.has(routine)) return;
    const owner = P.campaign.exporter.get(routine);
    const entry = owner ? P.libraryEntry(owner) : null;
    if (!entry || entry.from !== 'player' || typeof entry.sources[routine] !== 'string') return;
    this.editor.addDoc(routine, entry.sources[routine], true);
    this.renderTabs();
  }
}

// ------------------------------------------------------------------ helpers
function posKey(pos) { return pos ? `${pos.routine}:${pos.line}` : null; }
function plainText(html) { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; }

/** Did this tape entry store something other than its exact result? */
function isRounded(e) {
  if (e.exact === undefined || e.stored === undefined || /^(true|false)$/.test(e.stored)) return false;
  if (String(e.exact).endsWith('…')) return true;
  const a = Number(e.exact), b = Number(e.stored);
  return Number.isFinite(a) && Number.isFinite(b) ? a !== b : e.exact !== e.stored;
}

/**
 * The read-only def line above a routine's editor, as code: `def eliminate(A, b, x):` and the
 * note as a comment, `# n = len(b); changes A, b; writes x` (API §6.10). `job` declares the routine.
 */
export function sigHTML(job, name) {
  let s = null;
  try { s = job ? signature(job, name) : null; } catch (e) { console.warn(e); }
  if (!s) return `<span class="sig-def"><span class="kw">def</span> <b>${esc(name)}</b>(…):</span>`;
  const def = esc(s.def).replace(/^def ([A-Za-z_][A-Za-z0-9_]*)/, '<span class="kw">def</span> <b>$1</b>').replace(/: int\b/g, ': <span class="ty">int</span>');
  return `<span class="sig-def">${def}</span>${s.note ? `<span class="sig-note"># ${esc(s.note)}</span>` : ''}`;
}

/**
 * A routine body that compiles, for showing a deck's inputs while the player's program does not:
 * empty, or `s = 0` and `return s` for a routine with results. It is never run.
 */
function blankBody(job, name) {
  try {
    const r = signature(job, name).results.map((x) => x.name);
    return r.length ? `${r.map((n) => `${n} = 0\n`).join('')}return ${r.join(', ')}\n` : '';
  } catch { return ''; }
}

/** An example for the immediate line in this job's own names: A[0, 0] * 2, x[0:3], or plain arithmetic. */
function immExample(job) {
  const mem = memoryDecls(job);
  const mat = mem.find((d) => d.kind === 'matrix'), vec = mem.find((d) => d.kind === 'vector');
  const vu = (job.features || []).includes('vector');
  if (mat) return `${mat.name}[0, 0] * 2`;
  if (vec) return vu ? `${vec.name}[0:3]` : `${vec.name}[0] * 2`;
  return '1.0 + 10000.0';
}

function memoryDecls(job) {
  if (job.memory) return job.memory;
  const seen = new Map();
  for (const r of job.routines) for (const p of r.params || []) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
}
