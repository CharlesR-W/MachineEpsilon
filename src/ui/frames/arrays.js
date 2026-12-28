// arrays.js — the stage of the Frames job screen: the arrays of one test, stop by stop.
//
// The card asks the adapter's TestView for one stop at a time (view.frame(i)) and draws only the latest
// answer, so scrubbing never waits on stale stops. Small arrays are DOM cells cut FLAME-style around the
// loop positions (both rows of a pair); large ones are canvas maps (arrays-map.js); a hidden matrix is a
// closed box. Each array is cut as the stop's record says (rec.cuts: outer and inner loop together).
// While the step bar is open (setCompose) every part is a target: a click picks it, a drag across two
// neighbouring parts picks their join. A stop that calls a program can be stepped into: the call is shown
// with the same stepping (a CallView), and calls inside it open the same way.
import { h, fmtQty as fmtNum, fmtCount as fmtInt, fmtTimes, esc } from '../format.js';
import {
  cutOf, cutsFor, callsIn, partRect, partAt, partShape, partWords, JOINS, numText, numValue, pathOf, loopWords, isUntil,
  cellKind, markText, faultOf, sentence, driftAllowance,
} from '../frames-adapter.js';
import {
  ArrayMap, readTheme, valueColour, driftColour, hatchColour, offColour, markColour, scaleSwatches, css, lum, splitsOf, PAIR_MODES,
} from './arrays-map.js';

const SMALL_R = 14, SMALL_C = 10;   // up to this size an array is DOM cells with digits
const MAP_H = 300;                  // the tallest map, in px (one row height for all maps, so columns line up)
const MAP_W = 620;                  // the widest map before its cells shrink
const VEC_W = 14;                   // width of a long column drawn as a map
const DIM_AFTER = 120;              // ms a far stop may take before the old picture dims
const TAPE_MAX = 60;                // machine operations listed per step
const BIG_C = 6, BIG_R = 6;         // tests this small (columns in all, rows) get larger cells
const DOTS_MAX = 40;                // more positions than this: a bar instead of dots
const CALLS_AFTER = 120;            // ms a stop must stay shown before its calls are looked up

const ICON = {
  first: 'M3 3h2v10H3zM13 3v10L6 8z', back: 'M11.5 3v10L4.5 8z', fwd: 'M4.5 3v10l7-5z', last: 'M11 3h2v10h-2zM3 3v10l7-5z',
  play: 'M4.5 2.5v11l9-5.5z', pause: 'M4 3h3v10H4zM9 3h3v10H9z',
};
const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
// the brass pointer the program view puts beside the step being shown
const POINTER = '<svg class="fa-ptr" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1v10l8-5z"/></svg>';

// ------------------------------------------------------------------ small helpers
const inRect = (r, i, j) => !!r && i >= r.r0 && i < r.r1 && j >= r.c0 && j < r.c1;
// a read or write of a half-stored matrix (half: 'lower' | 'upper') touches only that half
const inHalf = (r, i, j) => !r.half || (r.half === 'lower' ? j <= i : j >= i);
const rectsOf = (list, name) => (list || []).filter((x) => x.arr === name && x.rect).map((x) => (x.half ? { ...x.rect, half: x.half } : x.rect));
const cellName = (arr, i, j) => (arr.kind === 'vec' ? `${arr.name}[${i + 1}]` : `${arr.name}[${i + 1}, ${j + 1}]`);
const isSmall = (arr) => arr.r <= SMALL_R && arr.c <= SMALL_C;
const kindOf = (arr) => (arr.hidden ? 'box' : isSmall(arr) ? 'dom' : 'map');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const isObj = (x) => !!x && typeof x === 'object';
/**
 * A number's text cut to at most `max` characters for a narrow view: -0.0000001000000 → -1.0000e-7,
 * -0.002038112 → -2.0381e-3 (the arithmetic shown on pointing keeps every digit). The text as it was when even
 * one digit does not fit, or it is not a number.
 */
const shortNum = (t, max) => {
  const n = Number(t);
  if (!Number.isFinite(n)) return t;
  for (let d = 8; d >= 0; d--) { const s = n.toExponential(d).replace('e+', 'e'); if (s.length <= max) return s; }
  return t;
};
/** A fault met between steps, in the words every part of the screen uses (adapter sentence). */
/** How far (px) outside its array a drag on the arrays may be let go and still pick the array's nearest entry. */
const SNAP = 24;
const lateText = (f) => sentence(faultOf(f)?.message || String(f));
const hasStop = (blk) => (blk.orders || []).some((x) => typeof x === 'string' && /^\s*stop\s+if\b/i.test(x));
/** A cell's text where the array keeps numbers or row markers (an old value of a change, say). */
const valText = (arr, v) => (arr.marks ? (markText(v) ? `row ${markText(v)}` : 'no row') : v ? numText(v) : '—');
/** The joined part made of two neighbouring parts, if the notation has one. */
const joinOf = (mode, a, b) => { const hit = Object.entries((mode && JOINS[mode]) || {}).find(([, p]) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)); return hit ? hit[0] : null; };
/** The block at a block path [block, inner block, …] of a routine. */
function blockIn(program, routine, bpath) {
  let blk = program?.[routine]?.[bpath[0]];
  for (let d = 1; d < bpath.length && blk; d++) blk = blk.orders?.[bpath[d]];
  return isObj(blk) ? blk : null;
}
/** The text of the step at a stop's path [block, step] or [block, step, inner step]; null for a block. */
function stepAt(program, routine, path) {
  let x = program?.[routine]?.[path[0]];
  for (let d = 1; d < path.length && isObj(x); d++) x = x.orders?.[path[d]];
  return typeof x === 'string' ? x : null;
}
/** How many stops one pass of a block makes, about (for guessing where a position is). */
function stopsPerPass(blk, state) {
  let n = 0;
  for (const x of blk?.orders || []) {
    if (!isObj(x)) { n++; continue; }
    const passes = x.kind === 'loop' ? (cutOf(x, state)?.ks.length ?? 1) : x.kind === 'repeat' ? (x.times ?? 1) : 1;
    n += Math.max(1, passes) * Math.max(1, (x.orders || []).length);
  }
  return Math.max(1, n);
}
/** Grid tracks with a gap either side of each set-apart row or column: { tracks, at: index → grid line }. */
function tracksOf(len, size, apart) {
  const t = [], at = new Array(len), set = new Set(apart);
  let gap = false;
  for (let i = 0; i < len; i++) {
    if (set.has(i) && i > 0 && !gap) t.push('var(--fa-gap)');
    t.push(size); at[i] = t.length; gap = false;
    if (set.has(i) && i < len - 1) { t.push('var(--fa-gap)'); gap = true; }
  }
  return { tracks: t.join(' ') || '0px', at };
}
/** The mark a cut leaves on a cell: 'here' (the position itself: a plate) or 'cross' (its row and column: a tint). */
function cutClass(mode, part) {
  if (!part) return '';
  if (mode === 'both') return part === 'here' ? 'here' : ['left', 'right', 'above', 'below'].includes(part) ? 'cross' : '';
  if (mode === 'vec') return part === 'here' ? 'here' : '';
  if (mode === 'pairVec') return part === 'here' || part === 'there' ? 'here' : '';
  if (mode === 'pairs') return part === 'here' || part === 'there' || part === 'cross' ? 'here' : '';
  return part === 'here' || part === 'there' ? 'cross' : '';
}
/** A 3 × 3 (or 3 × 1) picture of a part, as on the step tiles. */
function pic(kind, mode, part) {
  const c = kind === 'vec' ? 1 : 3;
  const rect = part ? (mode ? partRect({ r: 3, c }, mode, part, 0, 2) : null) : { r0: 0, r1: 3, c0: 0, c1: c };
  let s = '';
  for (let i = 0; i < 3; i++) for (let j = 0; j < c; j++) s += inRect(rect, i, j) ? '<i class="on"></i>' : '<i></i>';
  return `<span class="fa-pic ${kind === 'vec' ? 'v' : 'm'}">${s}</span>`;
}
function shapeWords(arr, mode, part, r) {
  const R = r.r1 - r.r0, C = r.c1 - r.c0;
  if (!R || !C) return 'empty here';
  const t = partShape(arr, mode, part);
  return t === 'num' ? 'a number' : t === 'col' ? `a column of ${R}` : t === 'row' ? `a row of ${C}` : `${R} × ${C}`;
}
const chip = (kind, mode, name, part, extra = '') => `<span class="fa-chip">${pic(kind, mode, part)}${esc(name)}${part ? '.' + esc(part) : ''}${extra ? `<em>${esc(extra)}</em>` : ''}</span>`;
const TAPE_SIGN = { '*': '×', '+': '+', '-': '−', '/': '÷' };

/** Per-array figures for colouring: the largest finite |entry| among the stored numbers, and the worst drift. */
function statsOf(arr) {
  let vmax = 0, worst = 0, wi = 0, wj = 0;
  const s = { vmax, worst, wi, wj, unset: false, off: false, mirror: false, marks: !!arr.marks };
  if (arr.hidden || arr.marks) return s;
  const plain = !arr.mask && !arr.sparse && !(arr.unset && arr.unset.n);
  for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
    if (!plain) {
      const k = cellKind(arr, i, j);
      if (k !== 'number') { if (k === 'unset') s.unset = true; else if (k === 'zero') s.off = true; else if (k === 'mirror') s.mirror = true; continue; }
    }
    const v = arr.d[i]?.[j]; if (!v) continue;
    const x = numValue(v), a = Math.abs(x);
    if (a > vmax && Number.isFinite(a)) vmax = a;
    const off = Number.isFinite(v.s) ? Math.abs(x - v.s) : Infinity;
    if (off > worst) { worst = off; wi = i; wj = j; }
  }
  return Object.assign(s, { vmax, worst, wi, wj });
}

export class ArraysView {
  /**
   * job: the Frames job; views: { tape, drift } from the adapter's viewsOf(job);
   * onStop(frame | null): the shown stop changed (frame = { i, rec, state } from TestView.frame); while a
   *   call is open it is not told about the call's own stops (the calling stop stays shown in the program);
   * onPick(text): the player picked a part on the arrays while composing ('A.below', 'A.hereDown', 'x');
   * onMove(): the player moved the position shown while composing (the step bar previews there: composeAt).
   */
  constructor({ job, views, onStop = () => {}, onPick = () => {}, onMove = () => {} }) {
    Object.assign(this, { job, views: views || {}, onStop, onPick, onMove });
    this.P = job.P ?? 4;
    this.jobParams = new Map((job.params || []).map((p) => [p.name, p]));
    this.view = null; this.gen = 0; this.ready = false;
    this.stack = [];   // open calls: [{ view, i, frame, start, widths }] of the views they were opened from
    this.start = null; this.frame = null; this.drawnI = null; this.target = -1; this.navGen = -1;
    this.compose = null; this.preview = null; this.lit = null; this.hover = null; this.drag = null; this.note = null;
    this.mode = 'values'; this.tapeOpen = false; this.tapeKey = null; this.tapeSeq = 0; this.callsKey = null;
    this.playing = false; this.playT = 0; this.pumping = false; this.pumpP = null;
    this.blocks = new Map(); this.widths = new Map(); this.T = null; this.destroyed = false;
    this.#build();
    this.#render();
  }

  // ---------------------------------------------------------------- the public interface
  /** Show another run (an adapter TestView). keep: stay at the same stop number where the new run has it. */
  setView(view, { keep = true, need = null } = {}) {
    // need: what the program still lacks (adapter resultNeed); a fault with no place in the program is then said as that, quietly
    this.need = need;
    const had = this.view, oldI = this.stack.length ? this.stack[0].i : this.drawnI ?? this.target;
    if (this.stack.length) { this.#dropCalls(); this.frame = null; }
    this.view = view; this.gen++; this.ready = false; this.drawnI = null; this.tapeKey = null; this.callsKey = null;
    this.#pause();
    if (!keep) this.widths.clear();
    this.#setStart(view?.start ?? null);
    // With keep the old picture stays (dimmed) until the new run is ready, so an edit does not flash.
    if (!keep || !had || !this.frame) { this.frame = null; this.target = -1; this.onStop(null); }
    this.#stale(!!this.frame);
    this.#render();
    if (!view) return;
    const gen = this.gen;
    view.ready.then(() => {
      if (gen !== this.gen || this.destroyed) return;
      this.ready = true;
      const moved = this.#setStart(view.start ?? null), n = view.count;
      const land = n === 0 ? -1 : keep && had && oldI !== null ? Math.min(oldI, n - 1) : n - 1;
      if (this.navGen !== gen) this.#want(land);
      else if (moved) this.#render();
      else this.#renderTransport();
      if (n === 0) { this.frame = null; this.#stale(false); this.#render(); }
    });
  }
  /** The test's memory before any step, from the adapter (null while another run holds the engine). True when it changed. */
  #setStart(start) {
    if (start === this.start) return false;
    this.start = start;
    // Decided from the test's own arrays, not temporaries, so the size never changes while stepping.
    const given = Object.values(start?.arrays || {}).filter((a) => !a.temp && !a.hidden);
    this.el.classList.toggle('fa-big', !!given.length && given.reduce((n, a) => n + a.c, 0) <= BIG_C && Math.max(...given.map((a) => a.r)) <= BIG_R);
    return true;
  }
  /** Go to stop i of the program's run (-1: memory before the first step). */
  async show(i) {
    this.#leaveCalls();
    this.#leaveAside();
    this.navGen = this.gen;
    await this.view?.ready;
    return this.#want(i);
  }
  /** Go to the first stop at a place { routine, path, pos?, innerPos? } near the shown stop; false when there is none. */
  async goTo(place) {
    this.#leaveCalls();
    const view = this.view; if (!view) return false;
    this.navGen = this.gen; this.#pause();
    await view.ready;
    if (view !== this.view || !view.count) return false;
    let i = await view.find(place, Math.max(0, this.target));
    if (i < 0 && this.target > 0 && view === this.view) i = await view.find(place, 0);
    if (i < 0 || view !== this.view) return false;
    this.#leaveAside();
    await this.#want(i);
    return true;
  }
  /**
   * While a step is composed in a block: draw the arrays cut as that block cuts them, parts clickable. null
   * ends it. path: the block's path ([block], or [block, step] for a block inside a block); pos: the loop
   * position to show (of the outer block when the path has two places).
   */
  setCompose(compose) {
    if (compose && compose.block) this.#leaveCalls();
    // aside: the arrays show where a step here would run (cut as this block cuts them) instead of the shown
    // stop, until the player moves the replay; the block is always read from `program`, the program as it now is
    this.compose = compose && compose.block ? { block: compose.block, program: compose.program ?? null, pos: compose.pos ?? null, routine: compose.routine ?? null, path: compose.path ?? null, innerPos: null, aside: true } : null;
    this.drag = null; this.#pause(); this.#render();
  }
  /**
   * The program changed while a step is composed (a block's head, a step added, a block moved): the block is
   * read again from it, at its path now, and everything drawn from it is redrawn at once.
   */
  updateCompose({ program, routine, path, block = null }) {
    const c = this.compose;
    if (!c) return;
    if (routine !== c.routine || path?.join(',') !== c.path?.join(',')) { c.pos = null; c.innerPos = null; }
    Object.assign(c, { program, routine, path, block: block || c.block });
    this.#render();
  }
  /** The block being composed, as the program now has it. */
  #composeBlock() {
    const c = this.compose;
    return (c && c.program && c.path ? blockIn(c.program, c.routine, c.path) : null) || c?.block || null;
  }
  /**
   * Do the arrays show where the composed step would run, rather than the shown stop? Only until the player
   * moves the replay, never over a preview, and never when the shown stop is in that block (it is drawn as it is).
   */
  #asideOn(rec = this.frame?.rec ?? null) {
    const c = this.compose;
    return !!c && c.aside && !this.preview && !(rec && this.#inCompose(rec));
  }
  /** The player moved the replay: from now on it is shown as it is, whatever the step bar holds. */
  #leaveAside() {
    const c = this.compose;
    if (!c || !c.aside) return;
    c.aside = false; c.pos = null; c.innerPos = null;
    this.#render();
  }
  /**
   * While a step is composed: the positions the arrays show its block at, { pos, innerPos } (the outer
   * block's pass and the inner block's, counted from 0 as trace records count them; null where none is
   * shown), for the step bar's preview. null when nothing is composed.
   */
  composeAt() {
    if (!this.compose) return null;
    const levels = this.#composeLevels(this.frame?.rec ?? null);
    return { pos: levels[0]?.pos ?? null, innerPos: levels.length > 1 ? levels[1].pos ?? null : null };
  }
  /** What a step would do (the adapter's previewAt result), drawn over the arrays; null clears. */
  setPreview(preview) {
    const p = preview && preview.frame && preview.frame.state ? preview : null;
    if (p === this.preview) return;
    if (p) this.#leaveCalls();
    this.preview = p; this.#pause(); this.#render();
  }
  /** Redraw with the theme's colours (the canvases read them once). */
  retheme() { this.T = null; this.mapKeyOf = null; this.#render(); }
  /** Light parts on the arrays (a palette tile is under the pointer): [{ name, part }] or null. */
  highlight(refs) { this.lit = refs && refs.length ? refs : null; this.#decorate(); }
  destroy() {
    this.destroyed = true; this.#pause(); clearTimeout(this.dimT); clearTimeout(this.callsT);
    removeEventListener('pointerup', this.onUp); removeEventListener('pointercancel', this.onUp);
    this.themeObs?.disconnect(); this.sizeObs?.disconnect();
    this.#dropCalls();
    this.view = null; this.frame = null; this.preview = null; this.start = null;
  }

  // ---------------------------------------------------------------- building the card
  #build() {
    const btn = (name, title) => h('button', { type: 'button', class: 'fa-t', 'data-fa': name, title, 'aria-label': title, html: icon(ICON[name]) });
    this.$first = btn('first', 'Before the first step (Home)');
    this.$back = btn('back', 'One step back (←)');
    this.$play = btn('play', 'Play (Space)');
    this.$fwd = btn('fwd', 'One step forward (→)');
    this.$last = btn('last', 'Last step (End)');
    this.$scrub = h('input', { type: 'range', class: 'fa-scrub', 'data-fa': 'scrub', min: 0, max: 0, value: 0, step: 1, 'aria-label': 'Step' });
    this.$count = h('span', { class: 'fa-count', 'data-fa': 'count', 'aria-live': 'polite' });
    this.$levels = h('span', { class: 'fa-levels', 'data-fa': 'where' });
    const tools = h('span', { class: 'fa-tools' });
    if (this.views.drift) {
      this.$seg = h('span', { class: 'seg fa-seg', role: 'group', 'aria-label': 'Colour the entries by' },
        h('button', { type: 'button', class: 'on', 'data-fa': 'values', title: 'The numbers as the machine holds them' }, 'Values'),
        h('button', { type: 'button', 'data-fa': 'drift', title: 'How far each entry is from its value without rounding' }, 'Drift'));
      tools.append(this.$seg);
    }
    if (this.views.tape) {
      this.$tapeBtn = h('button', { type: 'button', class: 'fa-toggle', 'data-fa': 'tape-toggle', 'aria-expanded': 'false', title: 'Every operation the machine did in this step' }, 'Machine operations');
      tools.append(this.$tapeBtn);
    }
    this.$where = h('div', { class: 'fa-where' }, this.$levels, tools);
    const transport = h('div', { class: 'fa-transport', role: 'group', 'aria-label': 'Steps' },
      this.$first, this.$back, this.$play, this.$fwd, this.$last, this.$scrub, this.$count);
    // inside an opened call: where it was called, the way back, and the call's own step
    this.$inside = h('div', { class: 'fa-inside', 'data-fa': 'inside', hidden: true });
    this.$tag = h('span', { class: 'fa-tag', hidden: true }, 'preview');
    this.$arrs = h('div', { class: 'fa-arrs' });
    this.$stage = h('div', { class: 'fa-stage', 'data-fa': 'stage' }, this.$tag, this.$arrs);
    // a fade on each clipped side and a › on the right while the row of arrays goes on past the card's edge
    this.$stageBox = h('div', { class: 'fa-stagebox', 'data-fa': 'stagebox' }, this.$stage, h('span', { class: 'fa-more', 'data-fa': 'more', 'aria-hidden': 'true' }, '›'));
    this.$legend = h('div', { class: 'fa-legend', 'data-fa': 'legend', hidden: true });
    this.$mapKey = h('div', { class: 'fa-legend fa-mapkey', 'data-fa': 'mapkey', hidden: true });
    this.$nums = h('div', { class: 'fa-nums', 'data-fa': 'numbers' });
    this.$gloss = h('div', { class: 'fa-gloss', 'data-fa': 'gloss' });
    this.$calls = h('div', { class: 'fa-calls', 'data-fa': 'calls' });
    this.$hover = h('div', { class: 'fa-hover', 'data-fa': 'readout' });
    this.$tape = h('div', { class: 'fa-tape', 'data-fa': 'tape', hidden: true });
    this.el = h('section', { class: 'card fr-arrays', tabindex: '0', 'aria-label': 'The arrays, step by step' },
      this.$inside, h('div', { class: 'fa-head' }, transport, this.$where),
      this.$stageBox, this.$mapKey, this.$nums, this.$legend, h('div', { class: 'fa-say' }, this.$gloss, this.$calls, this.$hover), this.$tape);

    this.el.addEventListener('click', (e) => this.#onClick(e));
    this.el.addEventListener('keydown', (e) => this.#onKey(e));
    this.el.addEventListener('pointerdown', (e) => { if (!e.target.closest('[data-fa="play"]')) this.#pause(); }, true);
    this.$scrub.addEventListener('input', () => { this.#leaveAside(); this.navGen = this.gen; this.#want(+this.$scrub.value); });
    this.$stage.addEventListener('pointermove', (e) => this.#onMove(e));
    // a finger leaves as it lifts: what a tap showed stays until the next tap
    this.$stage.addEventListener('pointerleave', (e) => { if (!this.drag && e.pointerType !== 'touch') this.#setHover(null); });
    this.$stage.addEventListener('pointerdown', (e) => this.#onDown(e));
    this.$stage.addEventListener('scroll', () => this.#edges(), { passive: true });
    this.sizeObs = new ResizeObserver(() => this.#edges());
    this.sizeObs.observe(this.$stage); this.sizeObs.observe(this.$arrs);
    this.onUp = (e) => this.#onUp(e);
    addEventListener('pointerup', this.onUp); addEventListener('pointercancel', this.onUp);
    this.themeObs = new MutationObserver(() => this.retheme());
    this.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  // ---------------------------------------------------------------- moving between stops
  /** Ask for stop i; only the latest wish is drawn. Resolves once nothing newer is pending. */
  #want(i) {
    const n = this.view && this.ready ? this.view.count : 0;
    this.target = clamp(i, -1, Math.max(-1, n - 1));
    this.#renderTransport();
    return this.#pump();
  }
  #pump() {
    // A flag, not the promise: a loop with nothing to do ends before `pumpP` is even assigned.
    if (this.pumping) return this.pumpP;
    this.pumping = true;
    this.pumpP = (async () => {
      try {
        while (!this.destroyed && this.view && this.ready && this.target !== this.drawnI) {
          const view = this.view, i = this.target;
          clearTimeout(this.dimT);
          this.dimT = setTimeout(() => this.#stale(true), DIM_AFTER);
          let f = null;
          try { f = await view.frame(i); } catch (e) { console.warn('Frames: a stop could not be shown', e); }
          clearTimeout(this.dimT);
          if (view !== this.view || this.destroyed) continue;   // another run: the loop asks it instead
          if (i !== this.target) continue;                       // a newer wish: drop this answer
          if (!f) { this.drawnI = i; break; }
          this.frame = f; this.drawnI = i;
          this.#stale(false); this.#render();
          if (!this.stack.length) this.onStop(f);
        }
      } finally { this.pumping = false; }
      return this.frame;
    })();
    return this.pumpP;
  }
  #stale(on) { this.$stage.classList.toggle('fa-stale', on); }
  #pause() {
    if (!this.playing) return;
    this.playing = false; clearTimeout(this.playT); this.#renderTransport();
    this.callsKey = null; this.#loadCalls();
  }
  #togglePlay() {
    if (this.playing) { this.#pause(); return; }
    const n = this.view && this.ready ? this.view.count : 0;
    if (!n || this.preview) return;
    this.#leaveAside();
    this.playing = true; this.#renderTransport();
    const step = async () => {
      if (!this.playing || !this.view) return;
      if (this.target >= this.view.count - 1) { this.#pause(); return; }
      await this.#want(this.target + 1);
      if (this.playing) this.playT = setTimeout(step, clamp(9000 / this.view.count, 140, 650));
    };
    if (this.target >= n - 1) this.#want(-1).then(() => { this.playT = setTimeout(step, 400); });
    else step();
  }
  /** Does the shown stop lie in the block being composed? */
  #inCompose(rec) {
    const c = this.compose;
    if (!c || !rec || !c.path || (c.routine && rec.routine !== c.routine)) return false;
    const p = pathOf(rec);
    return p.length > c.path.length && c.path.every((x, d) => p[d] === x);
  }
  /** Go to position (or pass) p of level lv of the "where" strip: 0 the outer block, 1 a block inside it. */
  async #goPos(lv, p) {
    const rec = this.frame?.rec, view = this.view, c = this.compose;
    if (this.#asideOn(rec)) {
      if (c.path && c.path.length > 1) { if (lv === 0) c.pos = p; else c.innerPos = p; } else c.pos = p;
      this.#render(); this.onMove(); return;
    }
    const levels = this.sc?.cut?.levels || [], state = this.sc?.scene.state;
    if (!rec || !view || !levels[lv]) return;
    const path = pathOf(rec);
    let place, guess;
    // Stops come pass by pass, so the place is about (p − this pass) passes away; find looks around a guess.
    if (lv === 0) {
      place = { routine: rec.routine, path, pos: p, innerPos: null };
      guess = rec.i + (p - (rec.pos ?? 0)) * stopsPerPass(levels[0].blk, state);
    } else {
      place = { routine: rec.routine, path, pos: rec.pos, innerPos: p };
      guess = rec.i + (p - (rec.inner?.pass ?? 0)) * Math.max(1, (levels[1].blk.orders || []).length);
    }
    let i = await view.find(place, clamp(guess, 0, Math.max(0, view.count - 1)));
    if (i < 0 && view === this.view) i = await view.find(place, rec.i);
    if (view !== this.view) return;
    if (i < 0) { this.#say('That position is not reached on this test.'); return; }
    this.#leaveAside();
    this.navGen = this.gen;
    this.#want(i);
  }

  // ---------------------------------------------------------------- opened calls
  /** Open call `which` of the shown stop: its own steps, with the same stepping. */
  #stepInto(which, name) {
    const v = this.view, i = this.drawnI, f = this.frame;
    if (!v || i === null || i < 0 || !f) return;
    this.#pause();
    this.#say(`Opening ${esc(name)}…`);
    // openCall runs the test up to this stop at once: let the words show first
    setTimeout(() => {
      if (v !== this.view || i !== this.drawnI || this.destroyed) return;
      let cv = null;
      try { cv = v.openCall(i, which); } catch (e) { console.warn('Frames: a call could not be opened', e); }
      if (!cv) { this.#say(`${esc(name)} could not be opened at this step.`); return; }
      this.stack.push({ view: v, i, frame: f, start: this.start, widths: new Map(this.widths) });
      this.view = cv; this.gen++; this.ready = false; this.drawnI = null; this.frame = null; this.target = -1;
      this.tapeKey = null; this.callsKey = null; this.note = null;
      this.widths = new Map();
      this.#setStart(cv.start ?? null);
      this.#stale(false); this.#render();
      const gen = this.gen;
      cv.ready.then(() => {
        if (gen !== this.gen || this.destroyed) return;
        this.ready = true; this.#setStart(cv.start ?? null); this.navGen = gen;
        this.#want(-1);
        this.#render();
      });
    }, 30);
  }
  /** Close the innermost open call: back to the stop that made it. */
  #backOut() {
    const top = this.stack.pop();
    if (!top) return;
    this.view?.cancel();
    this.view = top.view; this.gen++; this.ready = true; this.drawnI = null; this.frame = top.frame;
    this.tapeKey = null; this.callsKey = null; this.note = null; this.widths = top.widths;
    this.#setStart(top.start);
    this.navGen = this.gen;
    this.#want(top.i);
    this.el.focus({ preventScroll: true });
  }
  /** Close every open call without drawing (the program's own run is shown next). */
  #leaveCalls() {
    if (!this.stack.length) return;
    const root = this.stack[0];
    this.#dropCalls();
    this.view = root.view; this.gen++; this.ready = true; this.frame = root.frame; this.drawnI = null;
    this.target = root.i; this.widths = root.widths; this.tapeKey = null; this.callsKey = null;
    this.#setStart(root.start);
    this.#want(root.i);
  }
  #dropCalls() {
    if (!this.stack.length) return;
    this.view?.cancel();
    for (const s of this.stack.slice(1)) s.view.cancel();
    this.stack = [];
  }

  // ---------------------------------------------------------------- what is drawn
  /** The parameters of what is shown: the job's, or those of the opened call. */
  #params() {
    if (!this.stack.length) return this.jobParams;
    return new Map((this.view?.params || []).filter(isObj).map((p) => [p.name, p]));
  }
  /** The memory shown and the step whose reads and writes are marked. */
  #scene() {
    const p = this.preview;
    if (p) return { state: p.frame.state, before: p.before, rec: p.frame.rec, preview: true };
    if (this.frame) return { state: this.frame.state, rec: this.frame.rec, before: null, fault: this.frame.fault || null };
    return { state: this.start, rec: null, before: null };
  }
  /**
   * How the arrays are cut and where the stop is: { at: { name: { mode, k, k2 } }, levels: [{ blk, pos }] }
   * (levels: the block of the stop, then the block inside it when there is one), or null with no memory.
   */
  #cutFor(scene) {
    if (!scene.state) return null;
    const prog = this.view?.program;
    if (!scene.preview && this.#asideOn(scene.rec)) {
      const levels = this.#composeLevels(scene.rec);
      return { at: cutsFor(levels.map((L) => ({ blk: L.blk, pos: L.pos })), scene.state), levels: levels.filter((L) => L.blk), compose: true };
    }
    let rec = scene.rec;
    if (!rec) return { at: {}, levels: [] };
    // a step that faults before it runs has no place on its record: the fault has it (pass: the visit, as records count pos)
    const pl = scene.fault?.place;
    if ((rec.b === null || rec.b === undefined) && pl && pl.path?.length) {
      rec = { routine: pl.routine, path: pl.path, pos: pl.pass ?? 0, inner: pl.inner ? { pass: pl.inner.pass ?? 0 } : null, cuts: null };
    }
    const path = pathOf(rec), outer = path[0] === null || path[0] === undefined ? null : blockIn(prog, rec.routine, [path[0]]);
    if (!outer) return { at: {}, levels: [] };
    const levels = [{ blk: outer, pos: rec.pos ?? rec.pass ?? null }];
    const inner = path.length > 2 ? outer.orders?.[path[1]] : null;
    if (isObj(inner)) levels.push({ blk: inner, pos: rec.inner?.pass ?? null });
    return { at: rec.cuts || cutsFor(levels, scene.state), levels };
  }
  /** The blocks of the step being composed and the positions shown: [{ blk, pos }], the outer block first. */
  #composeLevels(rec) {
    // the blocks as the program now is (a head changed with the bar open counts at once); the positions the
    // player picked here count only while the arrays are aside, else the shown stop's
    const c = this.compose, prog = c.program || this.view?.program, inner = c.path && c.path.length > 1, own = this.#asideOn(rec);
    const outer = inner ? blockIn(prog, c.routine, [c.path[0]]) : this.#composeBlock();
    const here = rec && (!c.routine || rec.routine === c.routine) && c.path && pathOf(rec)[0] === c.path[0];
    const levels = [{ blk: outer, pos: (own ? c.pos : null) ?? (here ? rec.pos : null) }];
    if (inner) levels.push({ blk: this.#composeBlock(), pos: (own ? c.innerPos : null) ?? (here && this.#inCompose(rec) && rec.inner ? rec.inner.pass : null) });
    for (const L of levels) if (L.blk?.kind === 'loop') L.pos ??= 0;
    return levels;
  }
  /** The cut of one array at the shown stop: { mode, k, k2 } or null. */
  #cutAt(name) {
    const c = this.sc?.cut?.at?.[name];
    return c && c.mode ? { mode: c.mode, k: c.k, k2: c.k2 ?? c.k } : null;
  }
  #render() {
    if (this.destroyed) return;
    this.T ||= readTheme();
    const scene = this.#scene(), cut = this.#cutFor(scene);
    // While composing, the shown step's marks would compete with the part targets; a preview brings its own.
    const rec = cut?.compose ? null : scene.rec, changes = new Map(), wholes = new Set(), nums = new Set();
    for (const ch of rec?.changes || []) {
      if (ch.kind === 'cell') changes.set(`${ch.name}:${ch.i}:${ch.j}`, ch);
      else if (ch.kind === 'array') wholes.add(ch.name);
      else if (ch.kind === 'number' || ch.kind === 'mark') nums.add(ch.name);
    }
    const flags = { here: false, cross: false, line: false, wr: nums.size > 0, rd: false, cells: false, maps: false, unset: false, off: false, mirror: false, marks: false };
    this.sc = { scene, cut, changes, wholes, nums, marks: rec, flags, stats: new Map(), params: this.#params() };
    this.el.classList.toggle('fa-composing', !!this.compose);
    this.el.classList.toggle('fa-in-call', this.stack.length > 0);
    this.$stage.classList.toggle('fa-previewing', !!scene.preview);
    this.$stage.classList.toggle('fa-drift', this.mode === 'drift');
    this.$tag.hidden = !scene.preview;
    this.#renderInside();
    this.#renderArrays();
    this.#renderNums();
    this.#renderWhere();
    this.#renderTransport();
    this.#renderLegend();
    this.#sayGloss();
    this.#setHover(this.hover, true);
    this.#loadTape();
    this.#loadCalls();
    this.#edges();
  }
  /** Mark the sides where the row of arrays is clipped (the cue goes at either end of the scroll). */
  #edges() {
    const s = this.$stage, max = s.scrollWidth - s.clientWidth;
    this.$stageBox.classList.toggle('fa-more-l', max > 1 && s.scrollLeft > 1);
    this.$stageBox.classList.toggle('fa-more-r', max > 1 && s.scrollLeft < max - 1);
  }

  #renderTransport() {
    const v = this.view, ready = !!v && this.ready, n = ready ? v.count : 0, t = this.target ?? -1, off = !ready || !n || !!this.preview;
    // one step: the (disabled) handle sits at the left at the start and at the right on "step 1 of 1"
    this.$scrub.max = n === 1 ? 1 : Math.max(0, n - 1); this.$scrub.value = n === 1 ? (t >= 0 ? 1 : 0) : Math.max(0, t);
    this.$scrub.disabled = off || n < 2;
    this.$first.disabled = this.$back.disabled = off || t <= -1;
    this.$fwd.disabled = this.$last.disabled = off || t >= n - 1;
    this.$play.disabled = off;
    this.$play.innerHTML = icon(this.playing ? ICON.pause : ICON.play);
    this.$play.title = this.playing ? 'Pause (Space)' : 'Play (Space)';
    this.$play.classList.toggle('on', this.playing);
    const words = !v ? '' : !ready ? 'running the test…' : !n ? 'no steps yet' : t < 0 ? `start · ${fmtInt(n)} step${n === 1 ? '' : 's'}` : `step ${fmtInt(t + 1)} of ${fmtInt(n)}`;
    // While a step is composed without a preview, the cells show where it would run, not the stop: the counter steps back.
    const aside = this.#asideOn();
    this.$count.classList.toggle('fa-aside', aside);
    this.$count.classList.toggle('fa-faulted', ready && t >= 0 && t === v.faultAt && !this.#unfinished(this.frame?.fault));
    this.$count.innerHTML = (ready && n && t >= 0 && !this.preview && !aside && !this.stack.length ? POINTER : '') + esc(words);
  }

  /** Inside an opened call: "Inside arnoldi, called at step 1 · Back out", and the call's step being shown. */
  #renderInside() {
    const on = this.stack.length > 0;
    this.$inside.hidden = !on;
    if (!on) { this.$inside.replaceChildren(); return; }
    const top = this.stack[this.stack.length - 1], v = this.view;
    const chain = [...this.stack.slice(1).map((s) => s.view.name), v.name];
    const from = this.stack.length > 1 ? ` of ${esc(top.view.name)}` : '';
    const rec = this.frame?.rec, text = rec ? stepAt(v.program, rec.routine, pathOf(rec)) : null;
    const step = text ? `<code>${esc(text)}</code>` : `<span class="dim">${this.ready ? (this.drawnI === -1 || this.target === -1 ? `What ${esc(v.name)} was handed, before its first step` : '') : 'Running the call…'}</span>`;
    this.$inside.innerHTML = `<div class="fa-in-head"><span class="fa-in-where">Inside <b>${chain.map(esc).join(' › ')}</b>, called at step ${fmtInt(top.i + 1)}${from}</span>`
      + `<button type="button" class="fa-toggle" data-fa="out" title="Back to the step that made this call">Back out</button></div>`
      + `<div class="fa-in-step" data-fa="call-step">${step}</div>`;
  }

  /** The block of the shown stop (or the one being composed) and its positions, as dots or a bar: outer, then inner. */
  #renderWhere() {
    const { scene, cut } = this.sc, state = scene.state, groups = [], words = [];
    const lock = !!scene.preview;
    (cut?.levels || []).forEach((L, lv) => {
      const g = this.#levelGroup(L, lv, state, lock);
      if (groups.length) groups.push(h('span', { class: 'fa-sep', 'aria-hidden': 'true' }, '›'));
      groups.push(g.el); if (g.words) words.push(g.words);
    });
    if (!groups.length && state && !this.frame && !scene.preview && !this.compose) groups.push(h('span', { class: 'fa-loop' }, 'Start'));
    this.$levels.replaceChildren(...groups);
    this.sc.whereWords = words.join(', ');
  }
  /** One block of the "where" strip: { el, words }. */
  #levelGroup(L, lv, state, lock) {
    const blk = L.blk;
    let label, words = '', n = 0, cur = -1, labels = null, titles = null;
    if (blk.kind === 'loop') {
      const w = loopWords(this.job, blk), info = state ? cutOf(blk, state) : null;
      label = `Loop ${w.glyph}`;
      if (info && info.ks.length) {
        const pair = !!info.k2s;
        n = info.ks.length; cur = L.pos ?? -1;
        labels = info.ks.map((k, p) => (pair ? `${k + 1},${info.k2s[p] + 1}` : String(k + 1)));
        titles = info.ks.map((k, p) => w.at(k, pair ? info.k2s[p] : null));
        if (cur >= 0 && cur < n) words = pair ? `${titles[cur]} · pair ${cur + 1} of ${n}` : `${titles[cur]} of ${info.N}`;
        else words = w.count(n);
      } else words = 'no positions on this test';
    } else if (blk.kind === 'repeat') {
      cur = this.sc.cut?.compose ? -1 : L.pos ?? -1;
      if (isUntil(blk)) { label = 'Repeat until ⟳'; words = cur >= 0 ? `pass ${fmtInt(cur + 1)}` : 'until a stop holds'; }
      else {
        const times = Math.max(0, blk.times | 0), most = hasStop(blk) ? 'at most ' : '';
        label = 'Repeat ↻'; n = times;
        words = cur >= 0 ? `pass ${fmtInt(cur + 1)} of ${most}${fmtInt(times)}` : `${most}${fmtInt(times)} pass${times === 1 ? '' : 'es'}`;
        if (blk.unset) words = 'no count yet';   // a repeat whose count the player has not given (adapter countUnset)
      }
    } else label = 'Runs once';
    const el = h('span', { class: 'fa-lv', 'data-lv': lv }, h('span', { class: 'fa-loop' }, label));
    if (n && n <= DOTS_MAX) {
      el.append(h('span', { class: 'fa-dots', 'data-fa': 'positions' }, ...Array.from({ length: n }, (_, p) => h('button', {
        type: 'button', class: `fa-dot${p === cur ? ' on' : ''}${n > 12 ? ' small' : ''}`, 'data-pos': p, 'data-lv': lv, disabled: lock || null,
        title: titles ? titles[p] : `pass ${p + 1}`, 'aria-label': titles ? titles[p] : `pass ${p + 1}`,
      }, n <= 12 ? (labels ? labels[p] : String(p + 1)) : ''))));
    } else if (n) {
      const m = h('i', { style: { left: `${cur < 0 ? 0 : ((cur + 0.5) / n) * 100}%` }, hidden: cur < 0 || null });
      el.append(h('span', { class: 'fa-dots bar', 'data-fa': 'positions' },
        h('button', { type: 'button', class: 'fa-bar', 'data-fa': 'posbar', 'data-lv': lv, 'data-n': n, disabled: lock || null, title: 'Click to go to a position', 'aria-label': 'Positions' }, m)));
    }
    if (words) el.append(h('span', { class: 'fa-poswords', 'data-fa': 'position' }, words));
    return { el, words };
  }

  /** The most characters a cell's number may take: on a narrow view (a phone) no more than the machine's digits need. */
  #fit() { const cw = this.el.clientWidth; return cw > 0 && cw < 560 ? this.P + 3 : 16; }
  /** An entry's number as a cell shows it: the machine's text, or on a narrow view, when that is longer, fewer digits in powers of ten. */
  #num(v) {
    const t = v ? numText(v) : '', max = this.#fit();
    return t.length <= max ? t : shortNum(t, max);
  }
  #width(name, arr) {
    // Cells never change width while the same test is shown: the widest text seen so far wins.
    let w = Math.max(this.widths.get(name) || 0, arr.marks ? 3 : this.P + 3);
    if (!arr.marks) for (const row of arr.d) for (const v of row) { const t = v ? this.#num(v).length : 0; if (t > w) w = t; }
    w = Math.min(w, this.#fit());
    this.widths.set(name, w);
    return w;
  }
  #stats(name, arr) {
    let s = this.sc.stats.get(name);
    if (!s) { s = statsOf(arr); this.sc.stats.set(name, s); }
    return s;
  }
  /**
   * The Drift view's scale at the shown stop: { ans, other }. ans: the answer's allowances once the run is
   * judged (adapter driftAllowance; null inside a call, before the verdict, or when the job's check gives
   * none); other: the largest drift shown outside the answer, the darkest colour for everything else.
   */
  #driftScale() {
    if (this.sc.drift) return this.sc.drift;
    const st = this.sc.scene.state, ans = !this.stack.length && this.ready ? driftAllowance(this.view) : null;
    let other = 0;
    for (const [name, arr] of Object.entries(st?.arrays || {})) if (name !== ans?.name) { const w = this.#stats(name, arr).worst; if (w > other && Number.isFinite(w)) other = w; }
    for (const [name, v] of Object.entries(st?.scal || {})) if (name !== ans?.name && v && Number.isFinite(v.s)) other = Math.max(other, Math.abs(numValue(v) - v.s));
    return (this.sc.drift = { ans, other });
  }
  /** An entry's drift ÷ what the darkest colour stands for: its allowance in the answer, else the largest drift shown (k: row by row from 0). */
  #driftRel(name, k, off) {
    if (!(off > 0)) return off === 0 ? 0 : NaN;
    const { ans, other } = this.#driftScale();
    return off / ((ans?.name === name && ans.at(k)) || other || off);
  }
  /** Fill colour of an entry in the present colouring, or null for plain paper. */
  #colour(arr, s, v, name, i, j) {
    if (!v) return null;
    if (this.mode === 'drift') {
      const x = numValue(v), off = Number.isFinite(v.s) ? Math.abs(x - v.s) : NaN;
      return driftColour(this.T, this.#driftRel(name, i * arr.c + j, off), this.P);
    }
    return null;
  }

  #renderArrays() {
    const { scene } = this.sc, state = scene.state;
    if (!state) { this.$arrs.replaceChildren(h('p', { class: 'fa-empty' }, this.view && !this.ready ? 'Running the test…' : 'No test to show.')); this.blocks.clear(); return; }
    if (this.$arrs.querySelector('.fa-empty')) this.$arrs.replaceChildren();
    const names = Object.keys(state.arrays);
    const bigR = Math.max(1, ...names.map((n) => state.arrays[n]).filter((a) => kindOf(a) === 'map').map((a) => a.r));
    const ch = clamp(Math.floor(MAP_H / bigR), 2, 12);
    let prev = null;
    const seen = new Set();
    for (const name of names) {
      const arr = state.arrays[name], kind = kindOf(arr);
      let b = this.blocks.get(name);
      if (!b || b.kind !== kind) { b?.el.remove(); b = this.#makeBlock(name, kind); this.blocks.set(name, b); }
      const ref = prev ? prev.el.nextSibling : this.$arrs.firstChild;
      if (b.el !== ref) this.$arrs.insertBefore(b.el, ref);
      b.arr = arr; prev = b; seen.add(name);
      this.#fillHead(b, arr);
      if (kind === 'dom') this.#fillGrid(b, arr);
      else if (kind === 'box') this.#fillBox(b, arr);
      else {
        b.map.layout(arr, arr.kind === 'vec' ? VEC_W : clamp(Math.min(ch, Math.floor(MAP_W / Math.max(1, arr.c))), 2, 12), ch);
        this.#mapFlags(b, arr);
      }
    }
    this.#renderMapKey();
    for (const [n, b] of this.blocks) if (!seen.has(n)) { b.el.remove(); this.blocks.delete(n); }
  }
  /** What a map shows at this step, so the keys name only what is there. */
  #mapFlags(b, arr) {
    const { changes, wholes, marks: rec, flags: f } = this.sc, name = b.name;
    f.maps = true;
    if (this.#cutAt(name)) f.line = true;
    if (rec?.reads?.some((r) => r.arr === name)) f.rd = true;
    if (wholes.has(name) || rec?.writes?.some((r) => r.arr === name)) f.wr = true;
    for (const ch of changes.values()) if (ch.name === name) { f.wr = f.cells = true; break; }
    const s = this.#stats(name, arr);
    if (s.unset) f.unset = true;
    if (s.off) f.off = true;
    if (s.mirror) f.mirror = true;
    if (s.marks) f.marks = true;
  }
  /** Key for the map colouring: sign by hue, size by depth, on a log scale; then the quiet tones that appear. */
  #renderMapKey() {
    const f = this.sc.flags, on = f.maps && this.mode !== 'drift';
    this.$mapKey.hidden = !on;
    if (!on) return;
    const k = `${this.T.key}:${f.unset}:${f.off}:${f.mirror}:${f.marks}`;
    if (this.mapKeyOf === k) return;
    this.mapKeyOf = k;
    const sw = scaleSwatches(this.T), sq = (c) => `<i style="background:${css(c)}"></i>`;
    const item = (sw, words) => `<span class="fa-ki">${sw}<span>${words}</span></span>`;
    this.$mapKey.innerHTML = `<span class="fa-ki"><span class="fa-sign">−</span><span class="fa-ramp" title="negative, large to small · zero · positive, small to large">${sw.neg.map((c) => sq(c)).join('')}<i class="zero"></i>${sw.pos.map((c) => sq(c)).join('')}</span><span class="fa-sign">+</span></span>`
      + '<span>darker = larger, over six powers of ten</span>'
      + (f.off ? item(`<span class="fa-ramp">${sq(offColour(this.T))}</span>`, 'not stored: always zero') : '')
      + (f.mirror ? item(`<span class="fa-ramp">${sq(offColour(this.T))}</span>`, 'not stored: the same as the entry across the diagonal') : '')
      + (f.unset ? item('<span class="fa-ramp"><i class="hatch"></i></span>', 'working space not written yet') : '')
      + (f.marks ? item(`<span class="fa-ramp">${sq(markColour(this.T))}</span>`, 'a row is marked') : '');
  }
  #makeBlock(name, kind) {
    const b = { name, kind };
    b.$name = h('div', { class: 'fa-aname' });
    b.$note = h('div', { class: 'fa-anote' });
    if (kind === 'dom') b.grid = h('div', { class: 'fa-grid' });
    else if (kind === 'box') b.grid = h('div', { class: 'fa-box', 'data-fa': 'hidden', 'data-a': name });
    else { const c = h('canvas', { class: 'fa-map', 'data-fa': 'map', 'data-a': name }); b.map = new ArrayMap(c); b.grid = c; }
    b.el = h('div', { class: `fa-arr ${kind}`, 'data-a': name }, b.$name, b.grid, b.$note);
    return b;
  }
  #fillHead(b, arr) {
    const p = this.sc.params.get(b.name), cut = this.#cutAt(b.name);
    const size = arr.kind === 'vec' ? `${arr.r}` : `${arr.r} × ${arr.c}`;
    b.$name.innerHTML = b.kind === 'box' ? '' : `<b>${esc(b.name)}</b>${b.kind === 'map' || arr.r === 0 || arr.c === 0 ? `<span>${size}</span>` : ''}`;
    const notes = [];
    if (arr.temp) notes.push('temporary');
    if (arr.marks) notes.push('row markers');
    if (arr.mask && arr.symmetric) notes.push(`symmetric: only the ${arr.mask} half is kept`);
    else if (arr.mask) notes.push(`${arr.mask} triangle`);
    if (arr.sparse) notes.push('sparse');
    if (p?.role === 'out') notes.push('answer');
    else if (p?.role === 'scratch') notes.push('working space');
    if (cut && PAIR_MODES.has(cut.mode)) {
      const u = cut.mode === 'pairCols' ? 'column' : arr.kind === 'vec' ? 'entry' : 'row';
      notes.push(`here: ${u} ${cut.k + 1} · there: ${u} ${cut.k2 + 1}`);
    }
    b.$note.textContent = notes.join(' · ');
    b.el.classList.toggle('cut', !!cut);
  }
  /** A hidden matrix: a closed box with its name and size, never its entries. */
  #fillBox(b, arr) {
    const { marks: rec, flags: f, cut } = this.sc, name = b.name;
    const rd = !!rec?.reads?.some((r) => r.arr === name);
    if (rd) f.rd = true;
    const w = clamp(arr.c * 22, 150, 230), hh = clamp(arr.r * 22, 96, 180);
    b.grid.style.width = `${w}px`; b.grid.style.minHeight = `${hh}px`;
    b.grid.classList.toggle('rd', rd);
    b.grid.classList.toggle('cut', !!cut?.at?.[name]?.mode);
    b.grid.innerHTML = `<span class="fa-box-name"><b>${esc(name)}</b> · ${arr.r} × ${arr.c}</span><span class="fa-box-why">hidden: it can only be multiplied by a column</span>`;
  }
  #fillGrid(b, arr) {
    const { changes, wholes, marks: rec, flags: f } = this.sc, name = b.name;
    const cut = this.#cutAt(name), mode = cut?.mode || null, k = cut ? cut.k : null, k2 = cut ? cut.k2 : null;
    const sp = splitsOf(mode, k, k2), pairs = mode === 'pairs' ? new Set(sp.rows) : null;
    const R = tracksOf(arr.r, 'var(--fa-rh)', sp.rows.filter((x) => x < arr.r)), C = tracksOf(arr.c, 'var(--fa-cw)', sp.cols.filter((x) => x < arr.c));
    b.grid.style.setProperty('--fa-chars', this.#width(name, arr));
    b.grid.style.gridTemplateColumns = C.tracks;
    b.grid.style.gridTemplateRows = R.tracks;
    const reads = rectsOf(rec?.reads, name), writes = rectsOf(rec?.writes, name), whole = wholes.has(name);
    const s = this.mode === 'drift' ? this.#stats(name, arr) : null;
    let html = '';
    for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
      const kd = cellKind(arr, i, j), part = mode && k !== null ? partAt(arr, mode, i, j, k, k2) : '';
      const v = arr.marks ? arr.d[i]?.[0] : arr.d[i]?.[j];
      let cls = 'fa-c', text = '';
      if (kd === 'number') text = v ? this.#num(v) : '';
      else if (kd === 'marker') { text = markText(v); cls += text ? ' mk' : ' mk none'; }
      else if (kd === 'unset') { cls += ' unst'; f.unset = true; }
      else if (kd === 'mirror') { cls += ' mirror'; f.mirror = true; }
      else if (kd === 'zero') { cls += ' zero'; f.off = true; }
      const cc = cutClass(mode, part) || (pairs && (pairs.has(i) || pairs.has(j)) ? 'cross' : '');
      if (cc) { cls += ` ${cc}`; f[cc] = true; }
      // a half-stored matrix is read and written only on its kept half
      const kept = kd !== 'mirror';
      const wr = kept && (whole || changes.has(`${name}:${i}:${j}`) || writes.some((r) => inRect(r, i, j) && inHalf(r, i, j)));
      if (wr) { cls += ' wr'; f.wr = f.cells = true; } else if (kept && reads.some((r) => inRect(r, i, j) && inHalf(r, i, j))) { cls += ' rd'; f.rd = true; }
      let style = `grid-row:${R.at[i]};grid-column:${C.at[j]}`;
      if (s && kd === 'number') {
        const c = this.#colour(arr, s, v, name, i, j);
        if (c) { style += `;--fa-fill:${css(c)};--fa-on:${lum(c) > 0.5 ? '#1E2B2B' : '#FBF6EA'}`; cls += ' tint'; }
      }
      html += `<div class="${cls}" style="${style}" data-a="${esc(name)}" data-i="${i}" data-j="${j}"${part ? ` data-part="${part}"` : ''}><span>${esc(text)}</span></div>`;
    }
    b.grid.innerHTML = html;
  }

  #renderNums() {
    const { scene, nums } = this.sc, state = scene.state;
    if (!state) { this.$nums.replaceChildren(); return; }
    const rec = scene.rec, own = rec && rec.depth > 0 && rec.numbers ? rec.numbers : null;
    const scal = own || state.scal || {}, before = scene.before, params = this.sc.params;
    const items = [];
    const changed = (name) => nums.has(name) || (before && (before.scal?.[name] !== scal[name] || before.marks?.[name] !== state.marks?.[name]));
    const item = (name, text, title, extra = '') => {
      const v = scal[name];
      let style = '';
      if (this.mode === 'drift' && v && Number.isFinite(v.s)) {
        const x = numValue(v), off = Math.abs(x - v.s), c = driftColour(this.T, this.#driftRel(name, 0, off), this.P);
        if (c) style = `background:${css(c)};color:${lum(c) > 0.5 ? '#1E2B2B' : '#FBF6EA'}`;
      }
      items.push(h('button', { type: 'button', class: `fa-num${changed(name) ? ' wr' : ''}${extra}`, 'data-num': name, title, style: style || null },
        h('b', {}, name), h('span', {}, text)));
    };
    const txt = (v) => (v ? numText(v) : '—');
    for (const p of params.values()) if (p.kind === 'num') item(p.name, txt(scal[p.name]), p.role === 'out' ? `${p.name}: the number this program gives` : `${p.name}: a number the test gives`, p.role === 'out' ? ' out' : '');
    for (const name of Object.keys(scal)) if (!params.has(name)) item(name, txt(scal[name]), `${name}: a number the program keeps`);
    for (const [name, row] of Object.entries(state.marks || {})) item(name, markText(row) ? `▸ row ${markText(row)}` : 'no row yet', `${name}: a row marker`, ' mark');
    const lab = own ? `Numbers in ${rec.routine}` : this.stack.length ? `Numbers in ${this.view.name}` : 'Numbers';
    this.$nums.replaceChildren(...(items.length ? [h('span', { class: 'fa-lab' }, lab), ...items] : []));
  }

  #renderLegend() {
    const on = this.mode === 'drift' && !!this.sc.scene.state;
    this.$legend.hidden = !on;
    if (!on) return;
    // The scale in words and numbers: the answer by each entry's allowance where the check gives one, the rest by the largest drift shown.
    const st = this.sc.scene.state, { ans, other } = this.#driftScale(), drift = (v) => (v && Number.isFinite(v.s) ? Math.abs(numValue(v) - v.s) : 0);
    let big = null, worst = null, least = null;
    for (const [name, arr] of Object.entries(st.arrays)) {
      if (name === ans?.name) {
        arr.d.forEach((row, i) => row.forEach((v, j) => {
          const k = i * arr.c + j, u = ans.at(k), off = drift(v), where = cellName(arr, i, j);
          if (u && (!least || u < least.u)) least = { u, where };
          if (u && off > 0 && (!worst || off / u > worst.rel)) worst = { rel: off / u, u, off, where };
        }));
        continue;
      }
      const s = this.#stats(name, arr);
      if (s.worst > 0 && Number.isFinite(s.worst) && (!big || s.worst > big.off)) big = { off: s.worst, where: cellName(arr, s.wi, s.wj) };
    }
    for (const [name, v] of Object.entries(st.scal || {})) {
      const off = drift(v), u = name === ans?.name ? ans.at(0) : null;
      if (u) { least = { u, where: name }; if (off > 0) worst = { rel: off / u, u, off, where: name }; } else if (off > 0 && (!big || off > big.off)) big = { off, where: name };
    }
    const at = worst || least, n = (x) => esc(fmtNum(x, 2));
    const words = ['no drift: plain', `faintest colour: 1/${fmtInt(10 ** this.P)} of the strongest`];
    if (ans && at) words.push(`strongest colour in ${esc(ans.name)}: at or past ${ans.uniform ? `the allowance, ${n(at.u)}` : `each entry’s own allowance (${esc(at.where)}: ${n(at.u)})`}`);
    if (other > 0) words.push(`strongest colour${ans && at ? ' elsewhere' : ''}: the largest drift shown, ${n(other)}`);
    const ramp = this.T.drift.map((c) => `<i style="background:${css(c)}"></i>`).join('');
    this.$legend.innerHTML = `<span class="fa-ramp" title="drift: how far each entry is from its value without rounding"><i class="exact"></i>${ramp}</span>`
      + `<span data-fa="drift-scale">${words.join(' · ')}</span>`
      + `<b>${worst ? `${esc(worst.where)} is off by ${n(worst.off)}, ${esc(fmtTimes(worst.rel))} its allowance` : big ? `largest drift: ${esc(big.where)}, off by ${n(big.off)}` : 'every entry is exact'}</b>`;
  }

  // ---------------------------------------------------------------- words under the arrays
  #sayGloss() {
    const v = this.view, { scene } = this.sc, rec = scene.rec, F = scene.fault;
    let html = '', cls = '';
    // a fault met between steps (no stop of its own): said after the last step
    const late = v && this.ready && v.status === 'fault' && v.fault && v.faultAt < 0 ? v.fault : null;
    const unfinished = this.#unfinished(F) || (late && this.#unfinished(late)), quiet = `<span class="dim" data-fa="need">${esc(this.need?.note || '')}</span>`;
    if (!v) html = '';
    else if (v.error) { cls = 'fault'; html = `This test could not be run: ${esc(v.error.message || String(v.error))}`; }
    else if (scene.preview) html = rec?.note ? esc(rec.note) : 'What this step would do here.';
    else if (this.#asideOn(rec)) html = `<span class="dim">${esc(this.#composeWords())}</span>`;
    else if (!this.ready && !this.frame) html = `<span class="dim">${this.stack.length ? 'Running the call…' : 'Running the test…'}</span>`;
    else if (unfinished && (F || v.count === 0 || this.drawnI === v.count - 1)) html = quiet;
    else if (F) {
      // the place is on screen (the program marks the step, the strip its position): the reason alone
      // (a step that faults before it runs is placed by its fault: the strip and the program show it too)
      html = (rec?.note ? `${esc(rec.note)} ` : '') + `<span class="fa-fault" data-fa="fault"><b>The run stopped at this step.</b> ${esc(sentence(F.place ? F.short : F.message))}</span>`;
    } else if (this.ready && v.count === 0) html = late ? `<span class="fa-fault" data-fa="fault">The run stopped before its first step. ${esc(lateText(late))}</span>` : '<span class="dim">Add a step to see it run.</span>';
    else if (!rec) html = this.stack.length ? `The memory as ${esc(v.name)} was handed it, before its first step.` : 'The memory as the test gives it, before the first step.';
    else {
      html = rec.note ? esc(rec.note) : this.#autoWords(rec);
      if (late && this.drawnI === v.count - 1) html += ` <span class="fa-fault" data-fa="fault">The run stopped after this step. ${esc(lateText(late))}</span>`;
    }
    this.$gloss.className = `fa-gloss${cls ? ' ' + cls : ''}`;
    this.$gloss.innerHTML = html;
  }
  /** Is this fault only the program being unfinished (setView need): one with no place in the program, in the run itself (not an opened call)? */
  #unfinished(f) {
    if (!this.need || !f || this.stack.length) return false;
    const F = f.place !== undefined ? f : faultOf(f);
    return !F?.place;
  }
  /** Where a step being composed would run, in the position line's own words. */
  #composeWords() {
    const blk = this.#composeBlock(), pos = this.sc.whereWords;
    const inner = this.compose?.path?.length > 1, lv = this.sc.cut?.levels || [];
    const cuts = lv.some((L) => L.blk?.kind === 'loop');
    if (!blk || (blk.kind === 'once' && !inner)) return 'A new step here runs once, on whole arrays.';
    if (!cuts) return `A new step here runs on every pass${pos ? ` (${pos})` : ''}, on whole arrays.`;
    return `Where a new step here would run${pos ? `: ${pos}` : ''}. Pick parts on the arrays.`;
  }
  #autoWords(rec) {
    const names = (list) => [...new Set((list || []).map((x) => (x.part ? `${x.arr}.${x.part}` : x.arr)))];
    const w = names(rec.writes), r = names(rec.reads);
    const ch = (rec.changes || []).filter((c) => c.kind !== 'cell' && c.kind !== 'unset').map((c) => c.name);
    const parts = [];
    if (w.length) parts.push(`wrote ${w.join(', ')}`);
    else if (ch.length) parts.push(`changed ${[...new Set(ch)].join(', ')}`);
    if (r.length) parts.push(`read ${r.join(', ')}`);
    return parts.length ? `<span class="dim">${esc(parts.join(' · ').replace(/^./, (c) => c.toUpperCase()))}</span>` : '<span class="dim">Nothing in memory changed.</span>';
  }
  /** A passing message in the readout line (cleared by the next pointer move). */
  #say(html) { this.note = html; this.$hover.innerHTML = html; }

  /** "Step into …" for each program the shown stop calls (looked up once the stop stays shown, never while playing). */
  #loadCalls() {
    const v = this.view, f = this.frame, i = this.drawnI, key = `${this.gen}:${i}`;
    if (key === this.callsKey) return;
    this.callsKey = key;
    clearTimeout(this.callsT);
    this.$calls.replaceChildren();
    if (!v || !this.ready || !f?.rec || i === null || i < 0 || this.preview || this.compose || f.fault) return;
    const text = stepAt(v.program, f.rec.routine, pathOf(f.rec));
    if (!text || !callsIn(text).length) return;
    if (this.playing) { this.callsKey = null; return; }
    this.callsT = setTimeout(async () => {
      let list = [];
      try { list = await v.callsAt(i); } catch (e) { console.warn('Frames: the calls of a step could not be listed', e); }
      if (this.callsKey !== key || v !== this.view || this.destroyed) return;
      const seen = new Map();
      this.$calls.replaceChildren(...list.map((c) => {
        const n = (seen.get(c.name) || 0) + 1; seen.set(c.name, n);
        const again = list.filter((x) => x.name === c.name).length > 1 ? ` (call ${n})` : '';
        return c.opens
          ? h('button', { type: 'button', class: 'fa-toggle fa-into', 'data-fa': 'into', 'data-which': c.which, 'data-name': c.name, title: `Step through ${c.name} as this step runs it` }, `Step into ${c.name}${again}`)
          : h('span', { class: 'fa-nope', 'data-fa': 'supplied' }, c.why);
      }));
    }, CALLS_AFTER);
  }

  // ---------------------------------------------------------------- the pointer on the arrays
  /** The entry under the pointer: { name, i, j } or null ({ name, box: true } for a hidden matrix). */
  #hitAt(x, y) {
    const t = document.elementFromPoint(x, y);
    if (!t || !this.$stage.contains(t)) return null;
    const c = t.closest('.fa-c');
    if (c) return { name: c.dataset.a, i: +c.dataset.i, j: +c.dataset.j };
    const bx = t.closest('.fa-box');
    if (bx) return { name: bx.dataset.a, i: -1, j: -1, box: true };
    const m = t.closest('canvas.fa-map');
    if (m) { const b = this.blocks.get(m.dataset.a); const at = b && b.map.cellAt({ clientX: x, clientY: y }, b.arr); return at ? { name: b.name, ...at } : null; }
    return null;
  }
  /**
   * A drag let go between cells (the gaps between them) or a little outside its array: the entry of the
   * array it began on nearest the pointer, within SNAP px of the array's edge; null when further away.
   */
  #nearest(from, x, y) {
    if (!from?.name || from.box) return from?.box ? { name: from.name, i: -1, j: -1, box: true } : null;
    let best = null, bd = Infinity;
    for (const c of this.$stage.querySelectorAll(`.fa-c[data-a="${CSS.escape(from.name)}"]`)) {
      const r = c.getBoundingClientRect(), dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = c; }
    }
    return best && bd <= SNAP * SNAP ? { name: from.name, i: +best.dataset.i, j: +best.dataset.j } : null;
  }
  /** The part an entry belongs to under the present cut: { name, arr, mode, k, k2, part, rect }. */
  #regionOf(hit) {
    const { scene } = this.sc, arr = hit && scene.state?.arrays[hit.name];
    if (!arr) return null;
    if (hit.box) return { name: hit.name, arr, mode: null, k: null, k2: null, part: '', rect: null, box: true };
    const c = this.#cutAt(hit.name), mode = c?.mode || null, k = c ? c.k : null, k2 = c ? c.k2 : null;
    const part = mode && k !== null ? partAt(arr, mode, hit.i, hit.j, k, k2) : '';
    return { name: hit.name, arr, mode, k, k2, part, rect: part ? partRect(arr, mode, part, k, k2) : partRect(arr, null, null, 0) };
  }
  #onMove(e) {
    const hit = this.#hitAt(e.clientX, e.clientY), o = this.hover;
    if (hit?.name === o?.name && hit?.i === o?.i && hit?.j === o?.j) return;
    this.#setHover(hit);
  }
  #onDown(e) {
    // a tap (no pointer to rest on a cell) shows what pointing shows: the entry's arithmetic; a tap off the cells clears it
    if (!this.compose && e.pointerType === 'touch') { this.#setHover(this.#hitAt(e.clientX, e.clientY)); return; }
    if (!this.compose || e.button > 0) return;
    const hit = this.#hitAt(e.clientX, e.clientY);
    if (!hit) return;
    e.preventDefault();
    this.drag = { from: this.#regionOf(hit) };
    this.#setHover(hit, true);
  }
  #onUp(e) {
    const d = this.drag; if (!d) return;
    this.drag = null;
    const hit = e.type === 'pointerup' ? this.#hitAt(e.clientX, e.clientY) ?? this.#nearest(d.from, e.clientX, e.clientY) : null;
    const to = hit && this.#regionOf(hit);
    if (to && this.compose) this.#pick(d.from, to);
    this.#setHover(this.$stage.matches(':hover') ? hit : null, true);
  }
  #pick(from, to) {
    if (to.part && from && from.name === to.name && from.part && from.part !== to.part) {
      const j = joinOf(to.mode, from.part, to.part);
      if (!j) {
        const list = Object.keys(JOINS[to.mode] || {}).map((x) => `${to.name}.${x}`).join(', ');
        this.#say(`${esc(to.name)}.${esc(from.part)} and ${esc(to.name)}.${esc(to.part)} do not join into one part.${list ? ` The joined parts here are ${esc(list)}.` : ''}`);
        return;
      }
      this.onPick(`${to.name}.${j}`);
      return;
    }
    this.onPick(to.part ? `${to.name}.${to.part}` : to.name);
  }
  /** The part region lit under the pointer: a drag across two neighbours lights their join. */
  #hoverRegion() {
    const r = this.#regionOf(this.hover);
    if (!r) return null;
    const f = this.drag?.from;
    if (f && f.name === r.name && f.part && r.part && f.part !== r.part) {
      const j = joinOf(r.mode, f.part, r.part);
      if (j) return { ...r, part: j, rect: partRect(r.arr, r.mode, j, r.k, r.k2), joined: true };
      return { ...r, apart: true };
    }
    if (!this.compose && !r.part) return { ...r, rect: null };
    return r;
  }
  #setHover(hit, force = false) {
    if (!force && hit === this.hover) return;
    this.hover = hit; this.note = null;
    this.#decorate();
    this.$hover.innerHTML = this.#hoverWords();
  }
  #hoverWords() {
    const r = this.#hoverRegion(), sc = this.sc;
    if (!r) return this.note || this.#keys();
    const { name, arr, mode, part } = r, i = this.hover.i, j = this.hover.j;
    if (r.box) return `<b>${esc(name)}</b> is hidden: its entries cannot be seen. A step can only multiply it by a column, as in ${esc(name)} * x${this.compose ? ' <span class="dim">· click to use it</span>' : ''}`;
    if (this.compose) {
      if (r.apart) return `${chip(arr.kind, mode, name, this.drag.from.part)} and ${chip(arr.kind, mode, name, this.#regionOf(this.hover).part)} do not join into one part`;
      if (!part) {
        const clash = sc.cut?.at?.[name]?.clash, any = Object.values(sc.cut?.at || {}).some((c) => c.mode);
        const why = clash ? ' (both loops cut it the same way, so it has no parts here)' : any ? ' (no loop here cuts it)' : '';
        return `${chip(arr.kind, null, name, null)} the whole ${arr.kind === 'vec' ? 'column' : 'matrix'}${why} <span class="dim">· click to use it</span>`;
      }
      const joins = Object.values(JOINS[mode] || {}).some((p) => p.includes(part));
      return `${chip(arr.kind, mode, name, part, shapeWords(arr, mode, part, r.rect))} ${esc(partWords(mode, part))} <span class="dim">· ${r.joined ? 'release to use it' : `click to use it${joins ? ' · drag to a neighbour to join them' : ''}`}</span>`;
    }
    const where = cellName(arr, i, j), kd = cellKind(arr, i, j);
    if (kd === 'mirror') {
      const kept = arr.d[j]?.[i];
      return `<b>${esc(where)}</b> is not stored: ${esc(name)} is symmetric and keeps only its ${esc(arr.mask)} half. It equals ${esc(cellName(arr, j, i))}${kept ? ` = <span class="fa-calc">${esc(numText(kept))}</span>` : ''}`;
    }
    if (kd === 'zero') return arr.sparse ? `<b>${esc(where)}</b> is not stored: ${esc(name)} is sparse, and this entry is always 0` : `<b>${esc(where)}</b> is not stored: only the ${esc(arr.mask)} triangle of ${esc(name)} is kept`;
    if (kd === 'unset') return `<b>${esc(where)}</b> has nothing stored in it yet`;
    const v = arr.marks ? arr.d[i]?.[0] : arr.d[i]?.[j], key = `${name}:${i}:${j}`, rec = sc.scene.rec;
    const ch = sc.changes.get(key);
    const oldV = ch ? ch.old : sc.scene.before ? (arr.marks ? sc.scene.before.arrays[name]?.d[i]?.[0] : sc.scene.before.arrays[name]?.d[i]?.[j]) : undefined;
    const why = rec?.explain?.[key];
    const txt = valText(arr, v);
    let html;
    if (why !== undefined || (ch && oldV !== undefined)) {
      const was = oldV !== undefined && valText(arr, oldV) !== txt ? ` <span class="dim">· was ${esc(valText(arr, oldV))}</span>` : '';
      html = `<b>${esc(where)}</b> ${sc.scene.preview ? 'would become' : 'became'} `
        + (why !== undefined ? `<span class="fa-calc">${esc(why)}${why === txt ? '' : ` = <b>${esc(txt)}</b>`}</span>` : `<span class="fa-calc"><b>${esc(txt)}</b></span>`) + was;
    } else {
      html = arr.marks ? `<b>${esc(where)}</b> ${markText(v) ? `marks <span class="fa-calc">row ${esc(markText(v))}</span>` : 'marks no row yet'}`
        : `<b>${esc(where)}</b> = <span class="fa-calc">${esc(txt)}</span>`;
      if (part) html += ` <span class="dim">·</span> ${chip(arr.kind, mode, name, part)} <span class="dim">${esc(partWords(mode, part))}</span>`;
    }
    if (this.mode === 'drift' && !arr.marks && v && Number.isFinite(v.s)) {
      const off = Math.abs(numValue(v) - v.s);
      html += off ? ` <span class="dim">· without rounding ${esc(String(Number(v.s.toPrecision(7))))}, off by ${esc(fmtNum(off, 2))}</span>` : ' <span class="dim">· exact</span>';
    }
    return html;
  }
  /** Keys for the marks on the arrays: only those that appear at the shown step. */
  #keys() {
    const sc = this.sc;
    if (!sc || sc.cut?.compose || !sc.scene.state) return '';
    const f = sc.flags, pv = sc.scene.preview, out = [];
    if (f.here || f.cross || f.line) {
      const sw = f.here ? 'here' : f.cross ? 'cross' : 'line';
      out.push(`<span class="fa-key ${sw}"></span>where the loop is`);
    }
    if (f.wr) out.push(`<span class="fa-key wr"></span>${pv ? 'would be written' : 'written'}`);
    if (f.rd) out.push('<span class="fa-key rd"></span>read');
    if (!f.maps) {   // the map key names these for maps
      if (f.unset) out.push('<span class="fa-key unst"></span>not written yet');
      if (f.off || f.mirror) out.push('<span class="fa-key off"></span>not stored');
    }
    if (f.cells) out.push(`<span class="dim" data-fa="point-hint">· point at or tap a${pv ? ' marked' : ' written'} entry to see its arithmetic</span>`);
    return out.join(' ');
  }
  /** Lit regions: the part under the pointer and the parts a palette tile names. Cheap: no re-render. */
  #decorate() {
    const sc = this.sc; if (!sc || !sc.scene.state) return;
    const hov = this.#hoverRegion(), cell = this.hover;
    const lit = new Map();
    for (const ref of this.lit || []) {
      const arr = sc.scene.state.arrays[ref.name]; if (!arr) continue;
      const c = this.#cutAt(ref.name);
      const r = ref.part ? (c ? partRect(arr, c.mode, ref.part, c.k, c.k2) : null) : partRect(arr, null, null, 0);
      if (r) (lit.get(ref.name) || lit.set(ref.name, []).get(ref.name)).push(r);
    }
    for (const [name, b] of this.blocks) {
      const L = lit.get(name) || [], H = hov && hov.name === name && hov.rect ? hov.rect : null;
      if (b.kind === 'dom') {
        for (const c of b.grid.children) {
          const i = +c.dataset.i, j = +c.dataset.j;
          c.classList.toggle('hv', inRect(H, i, j));
          c.classList.toggle('lit', L.some((r) => inRect(r, i, j)));
          c.classList.toggle('at', !!cell && cell.name === name && cell.i === i && cell.j === j);
        }
      } else if (b.kind === 'box') {
        b.grid.classList.toggle('lit', L.length > 0);
        b.grid.classList.toggle('hv', !!hov && hov.name === name);
      } else this.#paintMap(b, L, H, cell && cell.name === name ? [cell.i, cell.j] : null);
    }
  }
  #paintMap(b, lit, hover, cell) {
    const { changes, wholes, marks: rec } = this.sc, arr = b.arr, T = this.T, name = b.name;
    const s = this.#stats(name, arr), drift = this.mode === 'drift';
    const plain = T['paper-2'], off = offColour(T), mk = markColour(T);
    const simple = !arr.mask && !arr.sparse && !arr.marks && !(arr.unset && arr.unset.n);
    const colour = (i, j) => {
      const kd = simple ? 'number' : cellKind(arr, i, j);
      if (kd === 'unset') return hatchColour(T, i, j);
      if (kd === 'zero' || kd === 'mirror') return off;
      if (kd === 'marker') { const v = arr.d[i]?.[0]; return v === null || v === undefined ? off : mk; }
      const v = arr.d[i][j];
      return (drift ? this.#colour(arr, s, v, name, i, j) : valueColour(T, v ? numValue(v) : 0, s.vmax)) || plain;
    };
    const changed = [];
    if (!wholes.has(name)) for (const ch of changes.values()) if (ch.name === name) changed.push([ch.i, ch.j]);
    const c = this.#cutAt(name);
    b.map.paint({
      arr, T, colour, key: `${this.mode}:${T.key}`,
      cut: c,
      reads: rectsOf(rec?.reads, name), writes: wholes.has(name) ? [partRect(arr, null, null, 0)] : rectsOf(rec?.writes, name),
      changed, hover, cell, lit,
    });
  }

  // ---------------------------------------------------------------- the tape
  async #loadTape() {
    if (!this.views.tape) return;
    this.$tape.hidden = !this.tapeOpen;
    if (!this.tapeOpen) return;
    const view = this.view, i = this.drawnI, key = `${this.gen}:${i}:${!!this.preview}`;
    if (key === this.tapeKey) return;
    this.tapeKey = key;
    const head = (extra = '') => `<div class="fa-lab">Machine operations${extra}</div>`;
    if (!view || !this.ready || i === null || i < 0 || this.preview) {
      this.$tape.innerHTML = head() + `<p class="dim">${this.preview ? 'Shown for steps already in the program.' : 'Pick a step to see the machine’s operations in it.'}</p>`;
      return;
    }
    const seq = ++this.tapeSeq;
    this.$tape.classList.add('fa-stale');
    let t = null;
    try { t = await view.tapeOf(i, TAPE_MAX); } catch (e) { console.warn('Frames: the tape could not be read', e); }
    if (seq !== this.tapeSeq || this.destroyed) return;
    this.$tape.classList.remove('fa-stale');
    if (!t || !t.total) { this.$tape.innerHTML = head() + '<p class="dim">No arithmetic in this step.</p>'; return; }
    const lines = t.entries.map((e) => {
      const g = TAPE_SIGN[e.op], lhs = e.op === 'sqrt' ? `√${esc(e.a)}` : `${esc(e.a)} ${g || esc(e.op)} ${esc(e.b)}`;
      // "0.25" and "0.2500" are the same number: only a changed value counts as rounded (a cut-off exact text does)
      const rounded = e.exact !== e.result && Number(e.exact) !== Number(e.result);
      const cls = [rounded ? 'rnd' : '', e.wide ? 'wide' : ''].filter(Boolean).join(' ');
      const wide = e.wide ? ' <em class="fa-wide" title="Worked out inside wide(…), with twice the machine’s digits">twice the digits</em>' : '';
      return `<li${cls ? ` class="${cls}"` : ''}${rounded ? ' title="rounded to the machine’s digits"' : ''}><span>${lhs}</span> = ${rounded ? `<span class="ex">${esc(e.exact)}</span> <i>→</i> ` : ''}<b>${esc(e.result)}</b>${wide}</li>`;
    }).join('');
    const more = t.total - t.entries.length;
    this.$tape.innerHTML = head(` <span>${fmtInt(t.total)} in this step</span>`) + `<ol>${lines}</ol>${more > 0 ? `<p class="dim">… and ${fmtInt(more)} more</p>` : ''}`;
  }

  // ---------------------------------------------------------------- buttons and keys
  #onClick(e) {
    const t = e.target.closest('button, [data-pos]');
    if (!t || !this.el.contains(t) || t.disabled) return;
    const fa = t.dataset.fa, n = this.view && this.ready ? this.view.count : 0;
    if (fa === 'first') this.#nav(-1);
    else if (fa === 'back') this.#nav(this.target - 1);
    else if (fa === 'fwd') this.#nav(this.target + 1);
    else if (fa === 'last') this.#nav(n - 1);
    else if (fa === 'play') this.#togglePlay();
    else if (fa === 'into') this.#stepInto(+t.dataset.which, t.dataset.name);
    else if (fa === 'out') this.#backOut();
    else if (fa === 'values' || fa === 'drift') {
      this.mode = fa;
      for (const x of this.$seg.children) x.classList.toggle('on', x.dataset.fa === fa);
      this.#render();
    } else if (fa === 'tape-toggle') {
      this.tapeOpen = !this.tapeOpen; this.tapeKey = null;
      t.setAttribute('aria-expanded', String(this.tapeOpen)); t.classList.toggle('on', this.tapeOpen);
      this.#loadTape();
    } else if (fa === 'posbar') {
      const r = t.getBoundingClientRect(), N = +t.dataset.n;
      this.#goPos(+t.dataset.lv || 0, clamp(Math.floor(((e.clientX - r.left) / r.width) * N), 0, N - 1));
    } else if (t.dataset.pos !== undefined) this.#goPos(+t.dataset.lv || 0, +t.dataset.pos);
    else if (t.dataset.num !== undefined && this.compose) this.onPick(t.dataset.num);
  }
  #nav(i) { this.#pause(); this.#leaveAside(); this.navGen = this.gen; this.#want(i); }
  /** Keys act only while focus is inside this card (the listener is on it): arrows, Home, End, Space. */
  #onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || this.preview) return;
    const n = this.view && this.ready ? this.view.count : 0;
    const go = { ArrowLeft: this.target - 1, ArrowRight: this.target + 1, Home: -1, End: n - 1 }[e.key];
    if (go !== undefined) { e.preventDefault(); if (n) this.#nav(go); }
    else if (e.key === ' ' && !e.target.closest('button, input, .fa-seg')) { e.preventDefault(); this.#togglePlay(); }
  }
}
