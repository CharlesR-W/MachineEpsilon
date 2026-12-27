// arrays.js — the stage of the Frames job screen: the arrays of one test, stop by stop.
//
// The card asks the adapter's TestView for one stop at a time (view.frame(i)) and draws only the latest
// answer, so scrubbing never waits on stale stops. Small arrays are DOM cells cut FLAME-style around the
// loop position; large ones are canvas maps (arrays-map.js). While the step bar is open (setCompose) every
// part is a target: a click picks it, a drag across two neighbouring parts picks their join.
import { h, fmtNum, fmtInt, esc } from '../format.js';
import { cutOf, partRect, partAt, partShape, partWords, JOINS, numText, numValue, pathOf, loopWords } from '../frames-adapter.js';
import { ArrayMap, readTheme, valueColour, driftColour, hatchColour, scaleSwatches, css, lum } from './arrays-map.js';

const SMALL_R = 14, SMALL_C = 10;   // up to this size an array is DOM cells with digits
const MAP_H = 300;                  // the tallest map, in px (one row height for all maps, so columns line up)
const MAP_W = 620;                  // the widest map before its cells shrink
const VEC_W = 14;                   // width of a long column drawn as a map
const DIM_AFTER = 120;              // ms a far stop may take before the old picture dims
const TAPE_MAX = 60;                // machine operations listed per step
const BIG_C = 6, BIG_R = 6;         // tests this small (columns in all, rows) get larger cells

const ICON = {
  first: 'M3 3h2v10H3zM13 3v10L6 8z', back: 'M11.5 3v10L4.5 8z', fwd: 'M4.5 3v10l7-5z', last: 'M11 3h2v10h-2zM3 3v10l7-5z',
  play: 'M4.5 2.5v11l9-5.5z', pause: 'M4 3h3v10H4zM9 3h3v10H9z',
};
const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
// the brass pointer the program view puts beside the step being shown
const POINTER = '<svg class="fa-ptr" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 1v10l8-5z"/></svg>';

// ------------------------------------------------------------------ small helpers
const inRect = (r, i, j) => !!r && i >= r.r0 && i < r.r1 && j >= r.c0 && j < r.c1;
const rectsOf = (list, name) => (list || []).filter((x) => x.arr === name && x.rect).map((x) => x.rect);
const cellName = (arr, i, j) => (arr.kind === 'vec' ? `${arr.name}[${i + 1}]` : `${arr.name}[${i + 1}, ${j + 1}]`);
const unstored = (arr, i, j) => (arr.mask === 'upper' && j < i) || (arr.mask === 'lower' && j > i);
const isSmall = (arr) => arr.r <= SMALL_R && arr.c <= SMALL_C;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** The joined part made of two neighbouring parts, if the notation has one. */
const joinOf = (mode, a, b) => { const hit = Object.entries((mode && JOINS[mode]) || {}).find(([, p]) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)); return hit ? hit[0] : null; };
/** Two blocks that cut the arrays the same way have the same positions. */
const sameCut = (a, b) => !!a && !!b && a.kind === b.kind && a.of === b.of && a.how === b.how && (a.dir || 'fwd') === (b.dir || 'fwd') && (a.range || 'all') === (b.range || 'all');
/** The block a stop is in: path = [block, …, step]; blocks inside blocks are entries of `orders`. */
function blockAt(program, routine, path) {
  let blk = program?.[routine]?.[path[0]];
  for (let d = 1; d < path.length - 1 && blk; d++) blk = blk.orders?.[path[d]];
  return blk && typeof blk === 'object' ? blk : null;
}
/** A 3 × 3 (or 3 × 1) picture of a part, as on the step tiles. */
function pic(kind, mode, part) {
  const c = kind === 'vec' ? 1 : 3;
  const rect = part ? (mode ? partRect({ r: 3, c }, mode, part, 1) : null) : { r0: 0, r1: 3, c0: 0, c1: c };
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

/**
 * Working-space entries that still hold what the test put there (one-way-flow fills its working space with
 * 9s): drawn as hatch on maps and kept out of the colour scale. Zeros never count, so nothing real is hidden.
 */
function fillerOf(arr, start, role) {
  if (role !== 'scratch' || !start || start.r !== arr.r || start.c !== arr.c) return null;
  let out = null;
  for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
    const a = arr.d[i][j], b = start.d[i][j];
    if (a && b && b.m && a.m === b.m && a.e === b.e) (out ||= new Uint8Array(arr.r * arr.c))[i * arr.c + j] = 1;
  }
  return out;
}
/** Per-array figures for colouring: the largest finite |entry| that is not filler, and the worst drift. */
function statsOf(arr, filler) {
  let vmax = 0, worst = 0, wi = 0, wj = 0;
  for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
    const v = arr.d[i][j]; if (!v || (filler && filler[i * arr.c + j])) continue;
    const x = numValue(v), a = Math.abs(x);
    if (a > vmax && Number.isFinite(a)) vmax = a;
    const off = Number.isFinite(v.s) ? Math.abs(x - v.s) : Infinity;
    if (off > worst) { worst = off; wi = i; wj = j; }
  }
  return { vmax, worst, wi, wj, filler };
}

export class ArraysView {
  /**
   * job: the Frames job; views: { tape, drift } from the adapter's viewsOf(job);
   * onStop(frame | null): the shown stop changed (frame = { i, rec, state } from TestView.frame);
   * onPick(text): the player picked a part on the arrays while composing ('A.below', 'A.hereDown', 'x').
   */
  constructor({ job, views, onStop = () => {}, onPick = () => {} }) {
    Object.assign(this, { job, views: views || {}, onStop, onPick });
    this.P = job.P ?? 4;
    this.params = new Map((job.params || []).map((p) => [p.name, p]));
    this.view = null; this.gen = 0; this.ready = false;
    this.start = null; this.frame = null; this.drawnI = null; this.target = -1; this.navGen = -1;
    this.compose = null; this.preview = null; this.lit = null; this.hover = null; this.drag = null; this.note = null;
    this.mode = 'values'; this.tapeOpen = false; this.tapeKey = null; this.tapeSeq = 0;
    this.playing = false; this.playT = 0; this.pumping = false; this.pumpP = null;
    this.blocks = new Map(); this.widths = new Map(); this.T = null; this.destroyed = false;
    this.#build();
    this.#render();
  }

  // ---------------------------------------------------------------- the public interface
  /** Show another run (an adapter TestView). keep: stay at the same stop number where the new run has it. */
  setView(view, { keep = true } = {}) {
    const had = this.view, oldI = this.drawnI ?? this.target;
    this.view = view; this.gen++; this.ready = false; this.drawnI = null; this.tapeKey = null;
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
    const given = Object.values(start?.arrays || {}).filter((a) => !a.temp);
    this.el.classList.toggle('fa-big', !!given.length && given.reduce((n, a) => n + a.c, 0) <= BIG_C && Math.max(...given.map((a) => a.r)) <= BIG_R);
    return true;
  }
  /** Go to stop i (-1: memory before the first step). */
  async show(i) {
    this.navGen = this.gen;
    await this.view?.ready;
    return this.#want(i);
  }
  /** Go to the first stop at a place { routine, path, pos? } near the shown stop; false when there is none. */
  async goTo(place) {
    const view = this.view; if (!view) return false;
    this.navGen = this.gen; this.#pause();
    await view.ready;
    if (view !== this.view || !view.count) return false;
    let i = await view.find(place, Math.max(0, this.target));
    if (i < 0 && this.target > 0 && view === this.view) i = await view.find(place, 0);
    if (i < 0 || view !== this.view) return false;
    await this.#want(i);
    return true;
  }
  /** While a step is composed in a block: draw the arrays cut as that block cuts them, parts clickable. null ends it. */
  setCompose(compose) {
    this.compose = compose && compose.block ? { block: compose.block, pos: compose.pos ?? null, routine: compose.routine ?? null, path: compose.path ?? null } : null;
    this.drag = null; this.#pause(); this.#render();
  }
  /** What a step would do (the adapter's previewAt result), drawn over the arrays; null clears. */
  setPreview(preview) {
    const p = preview && preview.frame && preview.frame.state ? preview : null;
    if (p === this.preview) return;
    this.preview = p; this.#pause(); this.#render();
  }
  /** Redraw with the theme's colours (the canvases read them once). */
  retheme() { this.T = null; this.#render(); }
  /** Light parts on the arrays (a palette tile is under the pointer): [{ name, part }] or null. */
  highlight(refs) { this.lit = refs && refs.length ? refs : null; this.#decorate(); }
  destroy() {
    this.destroyed = true; this.#pause(); clearTimeout(this.dimT);
    removeEventListener('pointerup', this.onUp); removeEventListener('pointercancel', this.onUp);
    this.themeObs?.disconnect();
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
    this.$loop = h('span', { class: 'fa-loop' });
    this.$dots = h('span', { class: 'fa-dots', 'data-fa': 'positions' });
    this.$posWords = h('span', { class: 'fa-poswords', 'data-fa': 'position' });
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
    this.$where = h('div', { class: 'fa-where' }, this.$loop, this.$dots, this.$posWords, tools);
    const transport = h('div', { class: 'fa-transport', role: 'group', 'aria-label': 'Steps' },
      this.$first, this.$back, this.$play, this.$fwd, this.$last, this.$scrub, this.$count);
    this.$tag = h('span', { class: 'fa-tag', hidden: true }, 'preview');
    this.$arrs = h('div', { class: 'fa-arrs' });
    this.$stage = h('div', { class: 'fa-stage', 'data-fa': 'stage' }, this.$tag, this.$arrs);
    this.$legend = h('div', { class: 'fa-legend', 'data-fa': 'legend', hidden: true });
    this.$mapKey = h('div', { class: 'fa-legend fa-mapkey', 'data-fa': 'mapkey', hidden: true });
    this.$nums = h('div', { class: 'fa-nums', 'data-fa': 'numbers' });
    this.$gloss = h('div', { class: 'fa-gloss', 'data-fa': 'gloss' });
    this.$hover = h('div', { class: 'fa-hover', 'data-fa': 'readout' });
    this.$tape = h('div', { class: 'fa-tape', 'data-fa': 'tape', hidden: true });
    this.el = h('section', { class: 'card fr-arrays', tabindex: '0', 'aria-label': 'The arrays, step by step' },
      h('div', { class: 'fa-head' }, transport, this.$where),
      this.$stage, this.$mapKey, this.$nums, this.$legend, h('div', { class: 'fa-say' }, this.$gloss, this.$hover), this.$tape);

    this.el.addEventListener('click', (e) => this.#onClick(e));
    this.el.addEventListener('keydown', (e) => this.#onKey(e));
    this.el.addEventListener('pointerdown', (e) => { if (!e.target.closest('[data-fa="play"]')) this.#pause(); }, true);
    this.$scrub.addEventListener('input', () => { this.navGen = this.gen; this.#want(+this.$scrub.value); });
    this.$stage.addEventListener('pointermove', (e) => this.#onMove(e));
    this.$stage.addEventListener('pointerleave', () => { if (!this.drag) this.#setHover(null); });
    this.$stage.addEventListener('pointerdown', (e) => this.#onDown(e));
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
          this.onStop(f);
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
  }
  #togglePlay() {
    if (this.playing) { this.#pause(); return; }
    const n = this.view && this.ready ? this.view.count : 0;
    if (!n || this.preview) return;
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
  /** Go to the first stop of the shown block at loop position (or repeat pass) pos. */
  async #goPos(pos) {
    const rec = this.frame?.rec, view = this.view;
    if (this.compose && !(rec && sameCut(this.#blockOfRec(rec), this.compose.block))) { this.compose.pos = pos; this.#render(); return; }
    if (!rec || !view) return;
    const path = pathOf(rec), blkPath = path.length > 1 ? path.slice(0, -1) : path, o = path.length > 1 ? path[path.length - 1] : 0;
    const blk = this.#blockOfRec(rec), L = Math.max(1, blk?.orders?.length || 1);
    const place = { routine: rec.routine, path: [...blkPath, 0], pos };
    // Stops come pass by pass, so the place is about (pos − this pass) passes away; find looks around a guess.
    const guess = clamp(rec.i - o + (pos - rec.pos) * L, 0, Math.max(0, view.count - 1));
    let i = await view.find(place, guess);
    if (i < 0 && view === this.view) i = await view.find(place, rec.i);
    if (view !== this.view) return;
    if (i < 0) { this.#say('That position is not reached on this test.'); return; }
    this.navGen = this.gen;
    this.#want(i);
  }

  // ---------------------------------------------------------------- what is drawn
  #blockOfRec(rec) { return rec && this.view ? blockAt(this.view.program, rec.routine, pathOf(rec)) : null; }
  /** The memory shown and the step whose reads and writes are marked. */
  #scene() {
    const p = this.preview;
    if (p) return { state: p.frame.state, before: p.before, rec: p.frame.rec, preview: true };
    if (this.frame) return { state: this.frame.state, rec: this.frame.rec, before: null };
    return { state: this.start, rec: null, before: null };
  }
  /** How the arrays are cut: { modes, k, blk, info, pos } for a loop, { whole: true } outside one, or null. */
  #cutFor(scene) {
    if (!scene.state) return null;
    const rec = scene.rec;
    if (this.compose) {
      const blk = this.compose.block;
      if (blk.kind !== 'loop') return { whole: true, blk };
      const info = cutOf(blk, scene.state);
      if (!info || !info.ks.length) return { whole: true, blk };
      let pos = this.compose.pos;
      if (scene.preview && rec && rec.k !== null && rec.k !== undefined) pos = info.ks.indexOf(rec.k);
      else if (pos === null && rec && (!this.compose.routine || rec.routine === this.compose.routine) && sameCut(this.#blockOfRec(rec), blk)) pos = rec.pos;
      pos = clamp(pos ?? 0, 0, info.ks.length - 1);
      return { modes: info.modes, k: info.ks[pos], blk, info, pos };
    }
    if (!rec) return null;
    const blk = this.#blockOfRec(rec);
    if (!blk || blk.kind !== 'loop' || rec.k === null || rec.k === undefined) return blk ? { blk, none: true } : null;
    const info = cutOf(blk, scene.state);
    return info ? { modes: info.modes, k: rec.k, blk, info, pos: rec.pos } : { blk, none: true };
  }
  #render() {
    if (this.destroyed) return;
    this.T ||= readTheme();
    const scene = this.#scene(), cut = this.#cutFor(scene);
    // While composing, the shown step's marks would compete with the part targets; a preview brings its own.
    const rec = this.compose && !scene.preview ? null : scene.rec, changes = new Map(), wholes = new Set(), nums = new Set();
    for (const ch of rec?.changes || []) {
      if (ch.kind === 'cell') changes.set(`${ch.name}:${ch.i}:${ch.j}`, ch);
      else if (ch.kind === 'array') wholes.add(ch.name);
      else nums.add(ch.name);
    }
    const flags = { here: false, cross: false, line: false, wr: nums.size > 0, rd: false, cells: false, maps: false, filler: false };
    this.sc = { scene, cut, changes, wholes, nums, marks: rec, flags, stats: new Map() };
    this.el.classList.toggle('fa-composing', !!this.compose);
    this.$stage.classList.toggle('fa-previewing', !!scene.preview);
    this.$stage.classList.toggle('fa-drift', this.mode === 'drift');
    this.$tag.hidden = !scene.preview;
    this.#renderArrays();
    this.#renderNums();
    this.#renderWhere();
    this.#renderTransport();
    this.#renderLegend();
    this.#sayGloss();
    this.#setHover(this.hover, true);
    this.#loadTape();
  }

  #renderTransport() {
    const v = this.view, ready = !!v && this.ready, n = ready ? v.count : 0, t = this.target ?? -1, off = !ready || !n || !!this.preview;
    this.$scrub.max = Math.max(0, n - 1); this.$scrub.value = Math.max(0, t);
    this.$scrub.disabled = off || n < 2;
    this.$first.disabled = this.$back.disabled = off || t <= -1;
    this.$fwd.disabled = this.$last.disabled = off || t >= n - 1;
    this.$play.disabled = off;
    this.$play.innerHTML = icon(this.playing ? ICON.pause : ICON.play);
    this.$play.title = this.playing ? 'Pause (Space)' : 'Play (Space)';
    this.$play.classList.toggle('on', this.playing);
    const words = !v ? '' : !ready ? 'running the test…' : !n ? 'no steps yet' : t < 0 ? `start · ${fmtInt(n)} step${n === 1 ? '' : 's'}` : `step ${fmtInt(t + 1)} of ${fmtInt(n)}`;
    // While a step is composed without a preview, the cells show where it would run, not the stop: the counter steps back.
    const aside = !!this.compose && !this.preview;
    this.$count.classList.toggle('fa-aside', aside);
    this.$count.innerHTML = (ready && n && t >= 0 && !this.preview && !aside ? POINTER : '') + esc(words);
  }

  /** The block of the shown stop (or the one being composed) and its positions, as dots or a bar. */
  #renderWhere() {
    const { scene, cut } = this.sc, rec = scene.rec;
    const blk = cut?.blk || this.#blockOfRec(rec);
    let label = '', words = '', n = 0, cur = -1, labels = null;
    if (!scene.state) label = '';
    else if (!blk) label = this.frame || scene.preview ? '' : 'Start';
    else if (blk.kind === 'loop') {
      const w = loopWords(this.job, blk), info = cut?.info || cutOf(blk, scene.state);
      label = `Loop ${w.glyph}`;
      if (info && info.ks.length) {
        n = info.ks.length; cur = cut?.pos ?? -1; labels = info.ks.map((k) => k + 1);
        const k = cut?.k;
        words = k !== null && k !== undefined ? `${w.noun} ${k + 1} of ${info.N}` : `${n} ${w.noun === 'entry' ? 'entries' : w.noun + 's'}`;
      } else words = 'no positions on this test';
    } else if (blk.kind === 'repeat') {
      n = clamp(blk.times | 0, 0, 1000); label = 'Repeat ↻';
      cur = rec && !this.compose ? rec.pass ?? -1 : -1;
      words = cur >= 0 ? `pass ${cur + 1} of ${n}` : `${n} passes`;
    } else label = 'Runs once';
    this.$loop.textContent = label;
    this.$posWords.textContent = words;
    const lock = !!scene.preview;
    if (!n) this.$dots.replaceChildren();
    else if (n <= 40) {
      this.$dots.className = 'fa-dots';
      this.$dots.replaceChildren(...Array.from({ length: n }, (_, p) => h('button', {
        type: 'button', class: `fa-dot${p === cur ? ' on' : ''}${n > 12 ? ' small' : ''}`, 'data-pos': p, disabled: lock || null,
        title: labels ? `${loopWords(this.job, blk).noun} ${labels[p]}` : `pass ${p + 1}`, 'aria-label': labels ? `${loopWords(this.job, blk).noun} ${labels[p]}` : `pass ${p + 1}`,
      }, n <= 12 ? String(labels ? labels[p] : p + 1) : '')));
    } else {
      this.$dots.className = 'fa-dots bar';
      const m = h('i', { style: { left: `${cur < 0 ? 0 : ((cur + 0.5) / n) * 100}%` }, hidden: cur < 0 || null });
      this.$dots.replaceChildren(h('button', { type: 'button', class: 'fa-bar', 'data-fa': 'posbar', 'data-n': n, disabled: lock || null, title: 'Click to go to a position', 'aria-label': 'Positions' }, m));
    }
  }

  #width(name, arr) {
    // Cells never change width while the same test is shown: the widest text seen so far wins.
    let w = Math.max(this.widths.get(name) || 0, this.P + 3);
    for (const row of arr.d) for (const v of row) { const t = v ? numText(v).length : 0; if (t > w) w = t; }
    w = Math.min(w, 14);
    this.widths.set(name, w);
    return w;
  }
  #stats(name, arr) {
    let s = this.sc.stats.get(name);
    if (!s) {
      s = statsOf(arr, isSmall(arr) ? null : fillerOf(arr, this.start?.arrays[name], this.params.get(name)?.role));
      this.sc.stats.set(name, s);
    }
    return s;
  }
  /** Fill colour of an entry in the present colouring, or null for plain paper. */
  #colour(arr, s, v) {
    if (!v) return null;
    if (this.mode === 'drift') {
      const x = numValue(v), off = Number.isFinite(v.s) ? Math.abs(x - v.s) : NaN;
      return driftColour(this.T, off === 0 ? 0 : off / (s.vmax || Math.abs(v.s) || 1), this.P);
    }
    return null;
  }

  #renderArrays() {
    const { scene } = this.sc, state = scene.state;
    if (!state) { this.$arrs.replaceChildren(h('p', { class: 'fa-empty' }, 'No test to show.')); this.blocks.clear(); return; }
    if (this.$arrs.querySelector('.fa-empty')) this.$arrs.replaceChildren();
    const names = Object.keys(state.arrays);
    const bigR = Math.max(1, ...names.map((n) => state.arrays[n]).filter((a) => !isSmall(a)).map((a) => a.r));
    const ch = clamp(Math.floor(MAP_H / bigR), 2, 12);
    let prev = null;
    const seen = new Set();
    for (const name of names) {
      const arr = state.arrays[name], kind = isSmall(arr) ? 'dom' : 'map';
      let b = this.blocks.get(name);
      if (!b || b.kind !== kind) { b?.el.remove(); b = this.#makeBlock(name, kind); this.blocks.set(name, b); }
      const ref = prev ? prev.el.nextSibling : this.$arrs.firstChild;
      if (b.el !== ref) this.$arrs.insertBefore(b.el, ref);
      b.arr = arr; prev = b; seen.add(name);
      this.#fillHead(b, arr);
      if (kind === 'dom') this.#fillGrid(b, arr);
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
    const { cut, changes, wholes, marks: rec, flags: f } = this.sc, name = b.name;
    f.maps = true;
    if (cut?.modes?.[name]) f.line = true;
    if (rec?.reads?.some((r) => r.arr === name)) f.rd = true;
    if (wholes.has(name) || rec?.writes?.some((r) => r.arr === name)) f.wr = true;
    for (const ch of changes.values()) if (ch.name === name) { f.wr = f.cells = true; break; }
    if (this.mode !== 'drift' && this.#stats(name, arr).filler) f.filler = true;
  }
  /** Key for the map colouring: sign by hue, size by depth, on a log scale. */
  #renderMapKey() {
    const f = this.sc.flags, on = f.maps && this.mode !== 'drift';
    this.$mapKey.hidden = !on;
    if (!on) return;
    const k = `${this.T.key}:${f.filler}`;
    if (this.mapKeyOf === k) return;
    this.mapKeyOf = k;
    const sw = scaleSwatches(this.T), sq = (c) => `<i style="background:${css(c)}"></i>`;
    this.$mapKey.innerHTML = '<span class="fa-sign">−</span>'
      + `<span class="fa-ramp" title="negative, large to small · zero · positive, small to large">${sw.neg.map((c) => sq(c)).join('')}<i class="zero"></i>${sw.pos.map((c) => sq(c)).join('')}</span>`
      + '<span class="fa-sign">+</span><span>darker = larger, over six powers of ten</span>'
      + (f.filler ? '<span class="fa-ramp"><i class="hatch"></i></span><span>working space not written yet</span>' : '');
  }
  #makeBlock(name, kind) {
    const b = { name, kind };
    b.$name = h('div', { class: 'fa-aname' });
    b.$note = h('div', { class: 'fa-anote' });
    if (kind === 'dom') b.grid = h('div', { class: 'fa-grid' });
    else { const c = h('canvas', { class: 'fa-map', 'data-fa': 'map', 'data-a': name }); b.map = new ArrayMap(c); b.grid = c; }
    b.el = h('div', { class: `fa-arr ${kind}`, 'data-a': name }, b.$name, b.grid, b.$note);
    return b;
  }
  #fillHead(b, arr) {
    const p = this.params.get(b.name);
    const mode = this.sc.cut?.modes?.[b.name];
    const size = arr.kind === 'vec' ? `${arr.r}` : `${arr.r} × ${arr.c}`;
    b.$name.innerHTML = `<b>${esc(b.name)}</b>${b.kind === 'map' || arr.r === 0 || arr.c === 0 ? `<span>${size}</span>` : ''}`;
    const note = arr.temp ? 'temporary' : arr.mask === 'upper' ? 'upper triangle' : arr.mask === 'lower' ? 'lower triangle'
      : p?.role === 'out' ? 'answer' : p?.role === 'scratch' ? 'working space' : '';
    b.$note.textContent = note;
    b.el.classList.toggle('cut', !!mode);
  }
  #fillGrid(b, arr) {
    const { cut, changes, wholes, marks: rec, flags: f } = this.sc, name = b.name;
    const mode = cut?.modes?.[name] || null, k = mode ? cut.k : null;
    const splitR = !!mode && mode !== 'cols' && k !== null && k < arr.r;
    const splitC = (mode === 'both' || mode === 'cols') && k !== null && k < arr.c;
    const track = (len, size, split) => { const t = []; for (let i = 0; i < len; i++) { if (split && i === k && i > 0) t.push('var(--fa-gap)'); t.push(size); if (split && i === k && i < len - 1) t.push('var(--fa-gap)'); } return t.join(' ') || '0px'; };
    const at = (i, split) => (!split ? i + 1 : i + 1 + (i >= k && k > 0 ? 1 : 0) + (i > k ? 1 : 0));
    b.grid.style.setProperty('--fa-chars', this.#width(name, arr));
    b.grid.style.gridTemplateColumns = track(arr.c, 'var(--fa-cw)', splitC);
    b.grid.style.gridTemplateRows = track(arr.r, 'var(--fa-rh)', splitR);
    const reads = rectsOf(rec?.reads, name), writes = rectsOf(rec?.writes, name), whole = wholes.has(name);
    const s = this.mode === 'drift' ? this.#stats(name, arr) : null;
    let html = '';
    for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
      const v = arr.d[i][j], un = unstored(arr, i, j), part = partAt(arr, mode, i, j, k);
      let cls = 'fa-c';
      if (un) cls += ' unst';
      if (part === 'here' && (mode === 'both' || mode === 'vec')) { cls += ' here'; f.here = true; }
      else if ((part === 'here' && (mode === 'rows' || mode === 'cols')) || (mode === 'both' && (part === 'left' || part === 'right' || part === 'above' || part === 'below'))) { cls += ' cross'; f.cross = true; }
      const wr = whole || changes.has(`${name}:${i}:${j}`) || writes.some((r) => inRect(r, i, j));
      if (wr) { cls += ' wr'; f.wr = f.cells = true; } else if (reads.some((r) => inRect(r, i, j))) { cls += ' rd'; f.rd = true; }
      let style = `grid-row:${at(i, splitR)};grid-column:${at(j, splitC)}`;
      if (s && !un) {
        const c = this.#colour(arr, s, v);
        if (c) { style += `;--fa-fill:${css(c)};--fa-on:${lum(c) > 0.5 ? '#1E2B2B' : '#FBF6EA'}`; cls += ' tint'; }
      }
      html += `<div class="${cls}" style="${style}" data-a="${esc(name)}" data-i="${i}" data-j="${j}"${part ? ` data-part="${part}"` : ''}><span>${un || !v ? '' : numText(v)}</span></div>`;
    }
    b.grid.innerHTML = html;
  }

  #renderNums() {
    const { scene, nums } = this.sc, state = scene.state;
    if (!state) { this.$nums.replaceChildren(); return; }
    const rec = scene.rec, own = rec && rec.depth > 0 && rec.numbers ? rec.numbers : null;
    const scal = own || state.scal || {}, before = scene.before;
    const items = [];
    const changed = (name) => nums.has(name) || (before && (before.scal?.[name] !== scal[name] || before.marks?.[name] !== state.marks?.[name]));
    const item = (name, text, title, extra = '') => {
      const v = scal[name];
      let style = '';
      if (this.mode === 'drift' && v && Number.isFinite(v.s)) {
        const x = numValue(v), off = Math.abs(x - v.s), c = driftColour(this.T, off === 0 ? 0 : off / (Math.abs(v.s) || 1), this.P);
        if (c) style = `background:${css(c)};color:${lum(c) > 0.5 ? '#1E2B2B' : '#FBF6EA'}`;
      }
      items.push(h('button', { type: 'button', class: `fa-num${changed(name) ? ' wr' : ''}${extra}`, 'data-num': name, title, style: style || null },
        h('b', {}, name), h('span', {}, text)));
    };
    const txt = (v) => (v ? numText(v) : '—');
    for (const p of this.job.params || []) if (p.kind === 'num') item(p.name, txt(scal[p.name]), p.role === 'out' ? `${p.name}: the number this program gives` : `${p.name}: a number the test gives`, p.role === 'out' ? ' out' : '');
    for (const name of Object.keys(scal)) if (!this.params.has(name)) item(name, txt(scal[name]), `${name}: a number the program keeps`);
    for (const [name, row] of Object.entries(state.marks || {})) item(name, `▸ row ${row + 1}`, `${name}: a row marker`, ' mark');
    this.$nums.replaceChildren(...(items.length ? [h('span', { class: 'fa-lab' }, own ? `Numbers in ${rec.routine}` : 'Numbers'), ...items] : []));
  }

  #renderLegend() {
    const on = this.mode === 'drift' && !!this.sc.scene.state;
    this.$legend.hidden = !on;
    if (!on) return;
    let best = null;
    for (const [name, arr] of Object.entries(this.sc.scene.state.arrays)) {
      const s = this.#stats(name, arr), rel = s.worst / (s.vmax || 1);
      if (s.worst > 0 && (!best || rel > best.rel)) best = { rel, where: cellName(arr, s.wi, s.wj), off: s.worst };
    }
    for (const [name, v] of Object.entries(this.sc.scene.state.scal || {})) {
      if (!v || !Number.isFinite(v.s)) continue;
      const off = Math.abs(numValue(v) - v.s), rel = off / (Math.abs(v.s) || 1);
      if (off > 0 && (!best || rel > best.rel)) best = { rel, where: name, off };
    }
    const ramp = this.T.drift.map((c) => `<i style="background:${css(c)}"></i>`).join('');
    this.$legend.innerHTML = `<span class="fa-ramp" title="from one rounding (left) to no digit right (right)"><i class="exact"></i>${ramp}</span>`
      + '<span>distance from the value without rounding, against the array’s largest entry</span>'
      + `<b>${best ? `worst: ${esc(best.where)}, off by ${esc(fmtNum(best.off, 2))}` : 'every entry is exact'}</b>`;
  }

  // ---------------------------------------------------------------- words under the arrays
  #sayGloss() {
    const v = this.view, { scene } = this.sc, rec = scene.rec;
    let html = '', cls = '';
    const fault = v && v.status === 'fault' && v.fault ? v.fault : null;
    const why = fault ? esc(fault.message || String(fault)) : '';
    if (!v) html = '';
    else if (v.error) { cls = 'fault'; html = `This test could not be run: ${esc(v.error.message || String(v.error))}`; }
    else if (scene.preview) html = rec?.note ? esc(rec.note) : 'What this step would do here.';
    else if (this.compose) html = `<span class="dim">${esc(this.#composeWords())}</span>`;
    else if (!this.ready && !this.frame) html = '<span class="dim">Running the test…</span>';
    else if (this.ready && v.count === 0) html = fault ? `<span class="fa-fault">The program stopped before its first step was done. ${why}</span>` : '<span class="dim">Add a step to see it run.</span>';
    else if (!rec) html = 'The memory as the test gives it, before the first step.';
    else {
      html = rec.note ? esc(rec.note) : this.#autoWords(rec);
      if (this.ready && this.drawnI === v.count - 1 && fault) html += ` <span class="fa-fault">The program stopped after this step. ${why}</span>`;
    }
    this.$gloss.className = `fa-gloss${cls ? ' ' + cls : ''}`;
    this.$gloss.innerHTML = html;
  }
  /** Where a step being composed would run, in the position line's own words. */
  #composeWords() {
    const blk = this.sc.cut?.blk, pos = this.$posWords.textContent;
    if (!blk || blk.kind === 'once') return 'A new step here runs once, on whole arrays.';
    if (blk.kind === 'repeat') return `A new step here runs on every pass${pos ? ` (${pos})` : ''}, on whole arrays.`;
    return `Where a new step here would run${pos ? `: ${pos}` : ''}. Pick parts on the arrays.`;
  }
  #autoWords(rec) {
    const names = (list) => [...new Set((list || []).map((x) => (x.part ? `${x.arr}.${x.part}` : x.arr)))];
    const w = names(rec.writes), r = names(rec.reads);
    const ch = (rec.changes || []).filter((c) => c.kind !== 'cell').map((c) => c.name);
    const parts = [];
    if (w.length) parts.push(`wrote ${w.join(', ')}`);
    else if (ch.length) parts.push(`changed ${[...new Set(ch)].join(', ')}`);
    if (r.length) parts.push(`read ${r.join(', ')}`);
    return parts.length ? `<span class="dim">${esc(parts.join(' · ').replace(/^./, (c) => c.toUpperCase()))}</span>` : '<span class="dim">Nothing in memory changed.</span>';
  }
  /** A passing message in the readout line (cleared by the next pointer move). */
  #say(html) { this.note = html; this.$hover.innerHTML = html; }

  // ---------------------------------------------------------------- the pointer on the arrays
  /** The entry under the pointer: { name, i, j } or null. */
  #hitAt(x, y) {
    const t = document.elementFromPoint(x, y);
    if (!t || !this.$stage.contains(t)) return null;
    const c = t.closest('.fa-c');
    if (c) return { name: c.dataset.a, i: +c.dataset.i, j: +c.dataset.j };
    const m = t.closest('canvas.fa-map');
    if (m) { const b = this.blocks.get(m.dataset.a); const at = b && b.map.cellAt({ clientX: x, clientY: y }, b.arr); return at ? { name: b.name, ...at } : null; }
    return null;
  }
  /** The part an entry belongs to under the present cut: { name, arr, mode, part, rect }. */
  #regionOf(hit) {
    const { scene, cut } = this.sc, arr = hit && scene.state?.arrays[hit.name];
    if (!arr) return null;
    const mode = cut?.modes?.[hit.name] || null, k = mode ? cut.k : null;
    const part = mode && k !== null ? partAt(arr, mode, hit.i, hit.j, k) : '';
    return { name: hit.name, arr, mode, k, part, rect: part ? partRect(arr, mode, part, k) : partRect(arr, null, null, 0) };
  }
  #onMove(e) {
    const hit = this.#hitAt(e.clientX, e.clientY), o = this.hover;
    if (hit?.name === o?.name && hit?.i === o?.i && hit?.j === o?.j) return;
    this.#setHover(hit);
  }
  #onDown(e) {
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
    const hit = e.type === 'pointerup' ? this.#hitAt(e.clientX, e.clientY) : null;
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
      if (j) return { ...r, part: j, rect: partRect(r.arr, r.mode, j, r.k), joined: true };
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
    if (this.compose) {
      if (r.apart) return `${chip(arr.kind, mode, name, this.drag.from.part)} and ${chip(arr.kind, mode, name, this.#regionOf(this.hover).part)} do not join into one part`;
      if (!part) return `${chip(arr.kind, null, name, null)} the whole ${arr.kind === 'vec' ? 'column' : 'matrix'}${sc.cut?.modes ? ' (this loop does not cut it)' : ''} <span class="dim">· click to use it</span>`;
      const joins = Object.values(JOINS[mode] || {}).some((p) => p.includes(part));
      return `${chip(arr.kind, mode, name, part, shapeWords(arr, mode, part, r.rect))} ${esc(partWords(mode, part))} <span class="dim">· ${r.joined ? 'release to use it' : `click to use it${joins ? ' · drag to a neighbour to join them' : ''}`}</span>`;
    }
    const where = cellName(arr, i, j);
    if (unstored(arr, i, j)) return `<b>${esc(where)}</b> is not stored (${arr.mask === 'upper' ? 'only the upper triangle is kept' : 'only the lower triangle is kept'})`;
    const v = arr.d[i]?.[j], key = `${name}:${i}:${j}`, rec = sc.scene.rec;
    const ch = sc.changes.get(key);
    const oldV = ch ? ch.old : sc.scene.before ? sc.scene.before.arrays[name]?.d[i]?.[j] : undefined;
    const why = rec?.explain?.[key];
    const txt = v ? numText(v) : '—';
    let html;
    if (why !== undefined || (ch && oldV !== undefined)) {
      const was = oldV && numText(oldV) !== txt ? ` <span class="dim">· was ${esc(numText(oldV))}</span>` : '';
      html = `<b>${esc(where)}</b> ${sc.scene.preview ? 'would become' : 'became'} `
        + (why !== undefined ? `<span class="fa-calc">${esc(why)}${why === txt ? '' : ` = <b>${esc(txt)}</b>`}</span>` : `<span class="fa-calc"><b>${esc(txt)}</b></span>`) + was;
    } else {
      html = `<b>${esc(where)}</b> = <span class="fa-calc">${esc(txt)}</span>`;
      if (part) html += ` <span class="dim">·</span> ${chip(arr.kind, mode, name, part)} <span class="dim">${esc(partWords(mode, part))}</span>`;
    }
    if (this.mode !== 'drift' && sc.stats.get(name)?.filler?.[i * arr.c + j]) html += ' <span class="dim">· working space not written yet</span>';
    if (this.mode === 'drift' && v && Number.isFinite(v.s)) {
      const off = Math.abs(numValue(v) - v.s);
      html += off ? ` <span class="dim">· without rounding ${esc(String(Number(v.s.toPrecision(7))))}, off by ${esc(fmtNum(off, 2))}</span>` : ' <span class="dim">· exact</span>';
    }
    return html;
  }
  /** Keys for the marks on the arrays: only those that appear at the shown step. */
  #keys() {
    const sc = this.sc;
    if (!sc || this.compose || !sc.scene.state) return '';
    const f = sc.flags, pv = sc.scene.preview, out = [];
    if (f.here || f.cross || f.line) {
      const sw = f.here ? 'here' : f.cross ? 'cross' : 'line';
      out.push(`<span class="fa-key ${sw}"></span>where the loop is`);
    }
    if (f.wr) out.push(`<span class="fa-key wr"></span>${pv ? 'would be written' : 'written'}`);
    if (f.rd) out.push('<span class="fa-key rd"></span>read');
    if (f.cells) out.push(`<span class="dim">· point at a${pv ? ' marked' : ' written'} entry for its arithmetic</span>`);
    return out.join(' ');
  }
  /** Lit regions: the part under the pointer and the parts a palette tile names. Cheap: no re-render. */
  #decorate() {
    const sc = this.sc; if (!sc || !sc.scene.state) return;
    const hov = this.#hoverRegion(), cell = this.hover;
    const lit = new Map();
    for (const ref of this.lit || []) {
      const arr = sc.scene.state.arrays[ref.name]; if (!arr) continue;
      const mode = sc.cut?.modes?.[ref.name], k = sc.cut?.k;
      const r = ref.part ? (mode && k !== null && k !== undefined ? partRect(arr, mode, ref.part, k) : null) : partRect(arr, null, null, 0);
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
      } else this.#paintMap(b, L, H, cell && cell.name === name ? [cell.i, cell.j] : null);
    }
  }
  #paintMap(b, lit, hover, cell) {
    const { cut, changes, wholes, marks: rec } = this.sc, arr = b.arr, T = this.T, name = b.name;
    const s = this.#stats(name, arr), drift = this.mode === 'drift';
    const plain = T['paper-2'], fill = drift ? null : s.filler;
    const colour = (i, j) => {
      if (unstored(arr, i, j) || (fill && fill[i * arr.c + j])) return hatchColour(T, i, j);
      const v = arr.d[i][j];
      return (drift ? this.#colour(arr, s, v) : valueColour(T, v ? numValue(v) : 0, s.vmax)) || plain;
    };
    const changed = [];
    if (!wholes.has(name)) for (const ch of changes.values()) if (ch.name === name) changed.push([ch.i, ch.j]);
    const mode = cut?.modes?.[name];
    b.map.paint({
      arr, T, colour, key: `${this.mode}:${T.key}`,
      cut: mode ? { mode, k: cut.k } : null,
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
      return `<li${rounded ? ' class="rnd" title="rounded to the machine’s digits"' : ''}><span>${lhs}</span> = ${rounded ? `<span class="ex">${esc(e.exact)}</span> <i>→</i> ` : ''}<b>${esc(e.result)}</b></li>`;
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
      this.#goPos(clamp(Math.floor(((e.clientX - r.left) / r.width) * N), 0, N - 1));
    } else if (t.dataset.pos !== undefined) this.#goPos(+t.dataset.pos);
    else if (t.dataset.num !== undefined && this.compose) this.onPick(t.dataset.num);
  }
  #nav(i) { this.#pause(); this.navGen = this.gen; this.#want(i); }
  #onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || this.preview) return;
    const n = this.view && this.ready ? this.view.count : 0;
    const go = { ArrowLeft: this.target - 1, ArrowRight: this.target + 1, Home: -1, End: n - 1 }[e.key];
    if (go !== undefined) { e.preventDefault(); if (n) this.#nav(go); }
    else if (e.key === ' ' && !e.target.closest('[data-num], [data-pos], .fa-seg, .fa-toggle')) { e.preventDefault(); this.#togglePlay(); }
  }
}
