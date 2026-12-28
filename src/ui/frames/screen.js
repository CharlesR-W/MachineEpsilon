// screen.js — the Frames job screen: the task, the program, the tiles, the tests and the arrays, and the one
// place that owns the program. Every change goes through setProgram(): it is saved, the tests forget their
// outcomes, and (a moment later, so typing stays quick) the shown test is run again for the arrays.
import { h, fmtCount as fmtInt, fmtTimes, toast } from '../format.js';
import * as store from '../store.js';
import { programOf, viewsOf, textOf, savedFrom, tilesOf, TestView, testsFor, defaultTest, draftOf, IdleView, resultNeed, faultOf } from '../frames-adapter.js';
import { ArraysView } from './arrays.js';
import { ProgramView } from './program.js';
import { Palette } from './palette.js';
import { TestsBar } from './tests.js';

const VIEW_DELAY = 120;
const N = store.SLOT_NAMES;
const taskKey = (id) => `fr-task-open:${id}`;
const testKey = (id) => `fr-test:${id}`;
/** Any step in the program (blocks without steps do not count). */
const hasSteps = (orders) => orders.some((t) => (typeof t === 'string' ? true : hasSteps(t.orders || [])));
/** The task's first sentence, for the folded strip. */
const firstSentence = (t) => (/^.*?[.!?](?=\s|$)/.exec(t || '') || [t || ''])[0];
// "New in this job" as its writer broke it: one paragraph per line, and a paragraph of more than three
// sentences as a list, a sentence a line, so a long note reads as steps rather than as one block of text
const sentences = (p) => p.split(/(?<=[.!?][”"’)]?)\s+(?=\S)/).filter(Boolean);
const freshParts = (text) => String(text).split(/\n+/).map((p) => p.trim()).filter(Boolean)
  .map((p) => { const s = sentences(p); return s.length > 3 ? h('ul', { class: 'fr-fresh' }, s.map((x) => h('li', {}, x))) : h('p', {}, p); });

export class FramesScreen {
  /** app: the App of main.js; job: the Frames job (adapter frameJob(id)). Mounts itself with app.mount(). */
  constructor(app, job) {
    Object.assign(this, { app, job });
    this.text = textOf(job);
    this.views = viewsOf(job);
    // the test shown first: the one the player picked this session, else one big enough to see the loop move
    const picked = Number(sessionStorage.getItem(testKey(job.id)));
    this.testIndex = sessionStorage.getItem(testKey(job.id)) !== null && picked >= 0 && picked < testsFor(job).length ? picked : defaultTest(job);
    this.gen = store.saveGeneration();
    this.readSlot();
    this.taskOpen = !Object.values(this.program).some((sheet) => hasSteps(sheet));   // a job already begun opens folded
    this.arrays = new ArraysView({ job, views: this.views, onStop: (f) => this.prog.setStop(f), onPick: (t) => this.insert(t), onMove: () => this.prog.onText() });
    this.trayOpen = true;   // the tiles' tray: open unless the player folds it (this visit only)
    this.prog = new ProgramView(this);
    this.palette = new Palette(this);
    this.tests = new TestsBar(this);
    this.task = h('section', { class: 'card fr-task' });
    // desktop: the task and program scroll; the tiles stay in a tray at the foot of the column, always in reach
    this.leftScroll = h('div', { class: 'fr-lscroll' }, this.task, this.prog.el);
    this.left = h('div', { class: 'fr-col fr-left' }, this.leftScroll, this.palette.el);
    this.right = h('div', { class: 'fr-col fr-right' }, this.tests.el, this.arrays.el);
    this.root = h('div', { class: 'fr-screen' }, this.left, this.right);
    this.root.addEventListener('click', (e) => this.onNotice(e));
    // Esc closes the step bar from anywhere on the screen. main.js handles Esc before its shortcut table
    // (overlays, menus) and never passes it on, so the screen listens itself, after main.js.
    this.onEsc = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !this.prog.comp || this.app.ov || document.querySelector('.menu-pop')) return;
      e.preventDefault();
      this.prog.close();
    };
    document.addEventListener('keydown', this.onEsc, true);
    this.renderTask();
    this.renderCopies();
    this.prog.render();
    this.palette.render();
    app.mount(this.root);
    // the first run and the arrays' first drawing come in their own task, so opening a large job is not one long one
    this.viewTimer = setTimeout(() => this.makeView(false), 0);
  }
  /** The Escape handler of main.js stops a running typed screen; this one has no such mode. */
  get mode() { return 'idle'; }

  readSlot() {
    const rec = store.framesJob(this.job.id);
    this.slot = rec.slot ?? 0;
    this.program = programOf(this.job, rec.slots[this.slot].program);
    this.programKey = JSON.stringify(this.program);
  }
  /** The tiles' programs as the engine wants them. Read fresh: another tab or a pin may have changed them. */
  saved() { return savedFrom(store.tilesFor(this.job.id).programs); }
  /** The programs a step may call: memoised by the save's tile stamp. */
  tiles() {
    // which tiles have a program of the player's is part of the key: a pin or unpin changes the tags
    // the calls' arguments are the arrays of the routine the step bar (or the palette) is in
    const routine = (this.prog?.routines && this.prog.contextBlock().routine) || null;
    const t = store.tilesFor(this.job.id), key = JSON.stringify([t.stamp, Object.keys(t.programs).sort(), routine]);
    if (key !== this.tilesKey) { this.tilesKey = key; this.tileList = tilesOf(this.job, savedFrom(t.programs), routine); }
    return this.tileList;
  }

  // ---------------------------------------------------------------- the program
  setProgram(program) {
    this.program = program;
    this.programKey = JSON.stringify(program);
    store.setProgram(this.job.id, this.slot, program);
    this.tests.programChanged();
    this.prog.render();
    this.palette.render();
    this.app.renderTop();
    this.scheduleView();
  }
  /** A tile or a picked part goes into the step bar; with no block anywhere, point at the block tiles. */
  insert(text) {
    if (!this.prog.insert(text)) { this.prog.pulseBlocks(); toast('Add a block first.'); }
  }
  scheduleView() {
    clearTimeout(this.viewTimer);
    if (this.view) { this.view.cancel(); this.view = null; }
    this.viewTimer = setTimeout(() => this.makeView(true), VIEW_DELAY);
  }
  makeView(keep) {
    clearTimeout(this.viewTimer);
    if (this.view) this.view.cancel();
    // draftOf: a block still being filled in (no steps, or an until without its stop) does not stop the run
    // with no step anywhere there is nothing to run: the test's start, neutral (a job whose tests call the
    // routine would only stop at once); a begun program that lacks a routine or a result says so quietly
    const begun = Object.values(this.program).some((sheet) => hasSteps(sheet));
    const view = new (begun ? TestView : IdleView)(this.job, draftOf(this.program), this.testIndex, { saved: this.saved(), drift: this.views.drift, tape: this.views.tape });
    const need = begun ? resultNeed(this.job, this.program) : null;
    this.view = view;
    this.arrays.setView(view, { keep, need });
    view.ready.then(() => {
      if (this.view !== view || view.cancelled) return;
      this.tests.setLive(view);
      this.prog.setFault(need && view.fault && !faultOf(view.fault)?.place ? null : view.fault);
    }, (e) => console.warn('Frames: the test view failed', e));
  }
  setTest(i) {
    const n = testsFor(this.job).length;
    if (i < 0 || i >= n || i === this.testIndex) return;
    this.testIndex = i;
    sessionStorage.setItem(testKey(this.job.id), String(i));
    this.prog.abortPreview();
    this.prog.onText();     // the step bar's preview is of the shown test
    this.tests.render();
    this.makeView(false);
  }
  setSlot(k) {
    if (k === this.slot) return;
    store.setFramesSlot(this.job.id, k);   // changed() → onStore() picks the new slot up
  }
  /** Load whatever the save now holds for this screen (another slot, another tab's edit, a loaded save). */
  reload() {
    this.readSlot();
    this.prog.reset();
    this.tests.programChanged();
    this.renderCopies();
    this.prog.render();
    this.palette.render();
    this.makeView(false);
  }

  // ---------------------------------------------------------------- the task strip
  renderTask() {
    const t = this.text, said = sessionStorage.getItem(taskKey(this.job.id));
    const open = said ? said === 'open' : this.taskOpen;
    const rec = store.framesJob(this.job.id);
    const head = h('button', { class: 'fr-taskhead', 'data-task-toggle': '', 'aria-expanded': String(open), title: open ? 'Fold the task away' : 'Show the whole task' },
      h('span', { class: 'fr-chev', 'aria-hidden': 'true' }, open ? '▾' : '▸'), h('span', { class: 'fr-tasktext' }, open ? t.task || this.job.title : firstSentence(t.task) || this.job.title));
    head.addEventListener('click', () => { sessionStorage.setItem(taskKey(this.job.id), open ? 'closed' : 'open'); this.renderTask(); });
    const kids = [head];
    if (open) {
      const body = h('div', { class: 'fr-taskbody' });
      if (t.accept) body.append(h('p', {}, h('span', { class: 'fr-lab' }, 'Passes when'), ' ', t.accept));
      if (t.fresh) {
        const parts = freshParts(t.fresh);
        // a short note keeps the label at the start of its line; a list goes under it
        if (parts.length === 1 && parts[0].tagName === 'P') parts[0].prepend(h('span', { class: 'fr-lab' }, 'New in this job'), ' ');
        else parts.unshift(h('p', {}, h('span', { class: 'fr-lab' }, 'New in this job')));
        body.append(h('div', { class: 'fr-freshbox', 'data-fresh': '' }, ...parts));
      }
      const hints = t.hints || [], shown = Math.min(rec.hints || 0, hints.length);
      if (hints.length) {
        hints.slice(0, shown).forEach((x, i) => body.append(h('p', { class: 'fr-hintline' }, h('span', { class: 'fr-lab' }, `Hint ${i + 1}`), ' ', x)));
        if (shown < hints.length) {
          body.append(h('button', { class: 'btn sm quiet', 'data-hint': '', onclick: () => { store.setFramesHints(this.job.id, shown + 1); this.renderTask(); } },
            `Show a hint (${shown + 1} of ${hints.length})`));
        }
      }
      if (body.childNodes.length) kids.push(body);
    }
    this.task.replaceChildren(...kids);
    this.task.classList.toggle('open', open);
  }

  // ---------------------------------------------------------------- another tab's version
  renderCopies() {
    const copies = store.framesJob(this.job.id).slots[this.slot].copies || [];
    const c = copies[copies.length - 1];
    this.prog.notice = c ? h('div', { class: 'fr-notice', 'data-copy': c.id },
      h('span', {}, copies.length > 1 ? `Other tabs changed this program (${copies.length} versions).` : 'Another tab changed this program.'),
      h('span', { class: 'sp' }),
      h('button', { class: 'btn sm', 'data-keep-mine': '' }, 'Keep mine'),
      h('button', { class: 'btn sm quiet', 'data-take-copy': '' }, 'Take the other')) : null;
  }
  onNotice(e) {
    const n = e.target.closest('.fr-notice');
    if (!n) return;
    const id = n.dataset.copy;
    if (e.target.closest('[data-keep-mine]')) store.dropCopy(this.job.id, this.slot, id);
    else if (e.target.closest('[data-take-copy]')) store.takeCopy(this.job.id, this.slot, id);
  }

  // ---------------------------------------------------------------- the shell's hooks
  /** Elements for the right of the top bar: this slot's figures, the A B C slots. */
  topEls() {
    const rec = store.framesJob(this.job.id), cur = rec.slots[this.slot], res = cur.result;
    // each figure with the job's par beneath it (the Bureau's own figure; ✓ when this slot's run meets it)
    const par = this.text.par || {}, has = (x) => x !== null && x !== undefined;
    const fig = (key, label, value, parV, title) => {
      // ✓ only on an accepted run (every test passed, to the end); a failed run's TIME of 0 (a fault at once) is a dash
      const accepted = cur.current && !!res?.passed && res.complete !== false;
      if (key === 'time' && !accepted && value === 0) value = null;
      const fmt = (x) => (key === 'error' ? fmtTimes(x) : fmtInt(x)), met = accepted && has(value) && has(parV) && value <= parV;
      // no run yet in this slot: the label and par only, nothing that reads as a figure or as stale
      return h('span', { class: `tfig${!res || cur.current ? '' : ' stale'}`, 'data-fig': key, title: has(parV) ? `${title}. Par, the Bureau’s own program: ${fmt(parV)}.` : title },
        label, res ? h('b', {}, has(value) ? fmt(value) : '–') : null,
        h('small', { class: `fr-par${met ? ' met' : ''}`, 'data-par': has(parV) ? key : null, 'data-met': met ? '' : null }, has(parV) ? `${met ? '✓ ' : ''}par ${fmt(parV)}` : ''));
    };
    const figs = h('div', { class: 'tfigs fr-topfigs', title: !res ? null : cur.current ? 'The last run of this slot' : 'From an earlier version of this program' },
      fig('time', 'TIME', res?.time, par.cycles, 'Cycles over every test'), fig('size', 'SIZE', res?.size, par.size, 'Steps in the program, plus one for each loop or repeat'),
      fig('error', 'ERROR', res?.error, par.error, 'The largest error on any test ÷ its allowance; 1× or less passes'));
    const seg = h('div', { class: 'seg slots fr-slots', title: 'Three slots, each with its own version of the program' },
      rec.slots.map((s, k) => h('button', {
        class: k === this.slot ? 'on' : '', 'data-slot': N[k], title: `Slot ${N[k]}${s.current && s.result?.passed ? ': passes every test' : ''}`, 'aria-pressed': k === this.slot ? 'true' : 'false',
        onclick: () => this.setSlot(k),
      }, N[k], s.current && s.result?.passed ? h('i', { class: 'dot' }) : null)));
    return [figs, seg];
  }
  /** Extra items for the ☰ menu: [label, fn] or null for a rule. */
  menuItems() {
    const id = this.job.id, cur = this.slot, items = [];
    for (let k = 0; k < N.length; k++) if (k !== cur) items.push([`Copy slot ${N[cur]} to slot ${N[k]}`, () => { store.copyFramesSlot(id, cur, k); toast(`Slot ${N[cur]} copied to slot ${N[k]}.`); }]);
    items.push([`Clear slot ${N[cur]}…`, () => this.app.confirm(`Clear slot ${N[cur]}?`, '<p>The program in this slot is removed.</p>', 'Clear the slot', () => {
      store.setProgram(id, cur, null);
      this.reload();
      this.app.renderTop();
    })]);
    return items;
  }
  /** The save changed (remote: { conflicts, copies } when another tab did it). */
  onStore(remote) {
    const gen = store.saveGeneration();
    const rec = store.framesJob(this.job.id);
    if (gen !== this.gen || (rec.slot ?? 0) !== this.slot) { this.gen = gen; this.reload(); return; }
    const stored = JSON.stringify(programOf(this.job, rec.slots[this.slot].program));
    if (stored !== this.programKey) { this.reload(); if (remote) toast('This program was changed in another tab.'); return; }
    this.renderCopies();
    this.prog.render();
    this.palette.render();   // a pin or unpin (here or in another tab) changes the program tiles' tags
    this.tests.render();
  }
  /** Shortcuts from main.js's key table (Ctrl+Enter / F5 run). True: taken here; false: the browser's. */
  keyAction(id) {
    if (id === 'run') { if (this.tests.run) this.tests.stop(); else this.tests.runAll(); return true; }
    if (id === 'test-prev' || id === 'test-next') {
      if (document.activeElement?.closest?.('.fr-step')) return false;   // the step's own Alt+↑/↓ moves it
      this.setTest(this.testIndex + (id === 'test-prev' ? -1 : 1));
      return true;
    }
    return false;
  }
  /** The theme changed: canvases that read the colours redraw. */
  retheme() { this.arrays.retheme?.(); }
  destroy() {
    document.removeEventListener('keydown', this.onEsc, true);
    clearTimeout(this.viewTimer);
    if (this.view) this.view.cancel();
    this.view = null;
    this.tests.destroy();   // a run still going is dropped: leaving the job records nothing
    this.prog.destroy();
    this.arrays.destroy();
  }
}
