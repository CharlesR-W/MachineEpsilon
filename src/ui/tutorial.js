// tutorial.js — the controller behind the notes column: guided steps and tips declared by a
// job's `notes` (docs/rework/INTERFACES.md §2). It consumes the events the job screen emits and
// decides which step is current and which tips show. No DOM: notes.js draws what this decides.

/** Every event name and the fields it carries (INTERFACES §2.2). `source` may be matched on any event. */
export const EVENT_FIELDS = Object.freeze({
  edit: ['source'],
  step: ['line', 'count', 'rounded', 'source'],
  run: ['deck', 'passed', 'fault'],
  checked: ['accepted', 'failedDeck', 'source'],
  fault: ['kind', 'line'],
  'compile-error': ['message'],
  deck: ['deck', 'index'],
  restart: ['deck'],
  view: ['view'],
  pause: ['line', 'reason'],
  immediate: ['text', 'ok'],
  hint: ['k'],
  next: [],
  'after-accept': [],
});

/**
 * Does a condition hold for this event?
 * @param {Object} cond   { on, ...fields } or { state: 'view', is }
 * @param {?{name: string}} ev   the event (null when only state is being tested)
 * @param {{source: string, view: string}} ctx   all routines' text joined with '\n'; the memory view
 */
export function matchCondition(cond, ev, ctx) {
  if (!cond) return false;
  if (cond.state !== undefined) return cond.state === 'view' && ctx.view === cond.is;
  if (!ev || cond.on !== ev.name) return false;
  for (const [k, want] of Object.entries(cond)) {
    if (k === 'on' || k === 'id' || k === 'html') continue;
    if (k === 'source') { if (!new RegExp(want).test(ctx.source ?? '')) return false; continue; }
    if (k === 'count') { if (!(ev.count >= want)) return false; continue; }
    if (ev[k] !== want) return false;
  }
  return true;
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Fill {name} placeholders in step or tip HTML (INTERFACES §2.4).
 * @param {string} html
 * @param {{outs: Object<string, ?string>, failedDeck: ?string}} vars  outs: scalar output name →
 *        its text as MEMORY shows it (null or absent: no value). Unknown placeholders stay as written.
 */
export function fillPlaceholders(html, vars) {
  return html.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 'failedDeck') return escapeHtml(vars.failedDeck ?? '—');
    if (vars.outs && Object.hasOwn(vars.outs, k)) return escapeHtml(vars.outs[k] ?? '—');
    return m;
  });
}

/** Does every placeholder in this HTML have a value? (False: filling it would print a dash.) */
export function placeholdersFilled(html, vars) {
  for (const [, k] of html.matchAll(/\{(\w+)\}/g)) {
    if (k === 'failedDeck') { if (vars.failedDeck == null) return false; } else if (vars.outs && Object.hasOwn(vars.outs, k) && vars.outs[k] == null) return false;
  }
  return true;
}

/** The HTML of a step: its own, or the first variant whose `when.out` matches the machine values. */
export function stepHtml(step, outValues = {}) {
  if (!step.variants) return step.html || '';
  for (const v of step.variants) {
    if (!v.when) return v.html;
    if (Object.entries(v.when.out || {}).every(([k, want]) => outValues[k] === want)) return v.html;
  }
  return '';
}

export class Tutorial {
  /**
   * @param {?Object} notes       job.notes (may be absent)
   * @param {?{step: number, tips: string[]}} saved  save.jobs[id].notes
   * @param {{accepted?: boolean, guided?: boolean}} opts  accepted: the job is already accepted
   *        (its steps open as done); guided: settings.guidedSteps
   */
  constructor(notes, saved, opts = {}) {
    this.steps = (notes && notes.steps) || [];
    this.tips = (notes && notes.tips) || [];
    this.guided = opts.guided !== false;
    this.step = opts.accepted ? this.steps.length : Math.max(0, Math.min((saved && saved.step) || 0, this.steps.length));
    this.shown = new Set((saved && saved.tips) || []);     // tip ids ever shown (saved)
    this.visible = [];                                     // tips on screen now, newest first
    this.has = { run: false, failed: false };              // what run is on screen
    this.failedDeck = null;
    this.faults = new Set();                               // fault kinds seen since the last check ended
    this.openStep = this.step;
    this.rewind();                                         // opening the job: no run is on screen
  }

  /**
   * The job screen put a finished check back on screen when the job opened (after a reload):
   * the saved step stands if that run is what it needs. No event fires and no tip shows.
   * @param {{failedDeck: ?string}} state  the deck that failed, or null when every deck passed
   */
  restore({ failedDeck = null }) {
    this.has = { run: true, failed: failedDeck != null };
    this.failedDeck = failedDeck;
    this.step = this.openStep;
    this.rewind();
  }

  get done() { return this.step >= this.steps.length; }
  get current() { return this.steps[this.step] || null; }
  /** The current step's coach-mark target, or null. */
  get point() { const s = this.current; return this.guided && s && s.point ? s.point : null; }
  saved() { return { step: this.step, tips: [...this.shown] }; }

  needOk(step) {
    return !step.needs || (step.needs === 'run' ? this.has.run || this.has.failed : this.has.failed);
  }

  /** The current step needs a run that is gone: go back to the nearest earlier step done by a check. */
  rewind() {
    const s = this.current;
    if (!s || this.needOk(s)) return;
    let k = this.step - 1;
    while (k > 0 && this.steps[k].done.on !== 'checked') k--;
    this.step = Math.max(0, k);
  }

  /** Re-test the current step against state alone (after the view changed outside an event, on open). */
  settle(ctx) { return this.advance(null, ctx); }

  advance(ev, ctx) {
    let moved = false;
    while (this.current && this.needOk(this.current) && matchCondition(this.current.done, ev, ctx)) { this.step++; moved = true; }
    return moved;
  }

  /**
   * Process one event (INTERFACES §2.5). Returns what changed.
   * @param {{name: string}} ev
   * @param {{source: string, view: string, loadedDeck: ?string}} ctx
   * @returns {{moved: boolean, tips: Object[], goto: ?string}} tips newly shown; goto 'next-job' when
   *          a `next` step with that button was just completed
   */
  handle(ev, ctx) {
    const before = this.step;
    // (1) what run is on screen
    if (ev.name === 'restart' || ev.name === 'deck') { this.has = { run: false, failed: false }; this.rewind(); }
    else if (ev.name === 'step') this.has.run = true;
    else if (ev.name === 'run') {
      if (!ev.passed) this.has = { run: true, failed: true };
      else if (ev.deck === ctx.loadedDeck) this.has = { run: true, failed: false };
    } else if (ev.name === 'checked') {
      this.failedDeck = ev.failedDeck;
      this.has = { run: true, failed: ev.failedDeck != null };
    }
    // (2) the current step, and the ones after it, against the same event
    const pressed = ev.name === 'next' ? this.current : null;
    this.advance(ev, ctx);
    // (3) acceptance ends the steps
    let afterAccept = false;
    if (ev.name === 'checked' && ev.accepted === true) {
      let k = this.step;
      while (k < this.steps.length && this.steps[k].done.on !== 'next') { k++; afterAccept = true; }
      this.step = k;
    }
    // (4) tips that no longer apply go: one about a compile error once the program runs, one about
    // a fault after a check without that fault, and every tip once the job is accepted
    if (ev.name === 'fault') this.faults.add(ev.kind);
    if (ev.name === 'run' || ev.name === 'step') this.visible = this.visible.filter((t) => t.on !== 'compile-error');
    if (ev.name === 'checked') {
      this.visible = ev.accepted === true ? [] : this.visible.filter((t) => t.on !== 'fault' || (t.kind ? this.faults.has(t.kind) : this.faults.size > 0));
      this.faults = new Set();
    }
    // (5) tips this event brings
    const fresh = [];
    const test = (e) => {
      for (const t of this.tips) {
        if (this.shown.has(t.id) || !matchCondition(t, e, ctx)) continue;
        if (!this.guided) continue;                     // hidden: not shown and not marked shown
        this.shown.add(t.id); this.visible.unshift(t); fresh.push(t);
      }
    };
    test(ev);
    if (afterAccept) test({ name: 'after-accept' });
    const goto = pressed && this.step > before && pressed.button && pressed.button.goto ? pressed.button.goto : null;
    return { moved: this.step !== before, tips: fresh, goto };
  }

  dismissTip(id) { this.visible = this.visible.filter((t) => t.id !== id); }
  /** The per-job "hide" link: the steps count as done. */
  hide() { this.step = this.steps.length; }
}
