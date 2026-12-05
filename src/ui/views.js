// views.js — the pictures panel (INTERFACES §9.4–9.6): one tab per view a job declares, drawn on
// a canvas in the colours of the memory panel. The data of every picture comes from one place,
// run.viewData(k) (API §10.6): the engine calls the job's `data` function with protected copies,
// catches what it throws, checks the result against the schema and hands back a detached copy.
// What a picture shows of that data is worked out in view-model.js.
import { h, fmtNum, fmtInt, esc } from './format.js';
import { readTheme, css, ramp, lerp, placeTooltip } from './memory.js';
import { modelFor, storeModel, traceSeries, plotSeries, decimate } from './view-model.js';
import { allowanceOf } from './engine-adapter.js';
import { validateViews } from '../engine/index.js';

const RUN_REDRAW_MS = 250;     // during RUN a picture is redrawn at most four times a second
const SLOW_MS = 30;            // a data() slower than this is not called again until the machine stops
const KEEP = 4;                // finished runs remembered per deck for the comparison
const MSG = {
  empty: 'Nothing to draw yet.',
  bad: 'No picture: this view could not be drawn from memory as it is now.',
  none: 'No picture: the program does not compile, so nothing has run.',
  store: 'No picture yet: the store has not been used.',
};
/** The mouse position inside a canvas, in CSS pixels. */
const at = (e, c) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

export class ViewPanel {
  /**
   * @param {object} screen  the JobScreen: reads .job, .run, .display, .deck, .session, .mode, programId()
   * @param {HTMLElement} tooltip
   */
  constructor(screen, tooltip) {
    this.s = screen;
    this.tooltip = tooltip;
    const problems = validateViews(screen.job);
    if (problems.length) console.warn(`job ${screen.job.id}: its views are not drawn:`, problems);
    this.views = problems.length ? [] : (screen.job.views || []);
    this.tab = 0;
    this.size = 'half';              // half | full | fold (tall windows only)
    this.raw = null;                 // { data, error, samples, ms } of the tab on show
    this.key = '';
    this.lastT = 0;
    this.slow = false;
    this.selected = new Map();       // view index -> series on show (select: true)
    this.history = new Map();        // deck index -> [{ id, series: { title: raw series }, store }]
    this.recorded = new WeakSet();
    this.storeCall = null;           // driver-level call on show in the store panel (null: the last)
    this.fetchView = false;
    this.T = readTheme();
    this.build();
  }
  get count() { return this.views.length; }
  get view() { return this.views[this.tab] || null; }

  build() {
    this.tabsEl = h('div', { class: 'vtabs', role: 'tablist', 'aria-label': 'Pictures' });
    this.sizeBtn = h('button', { class: 'textlink vsize', onclick: () => this.setSize(this.size === 'full' ? 'half' : 'full') });
    this.foldBtn = h('button', { class: 'textlink vsize', onclick: () => this.setSize(this.size === 'fold' ? 'half' : 'fold') });
    this.aboutEl = h('div', { class: 'view-about' });
    this.canvas = h('canvas', { role: 'img' });
    this.ctx = this.canvas.getContext('2d');
    this.msgEl = h('div', { class: 'view-msg', hidden: true });
    this.domEl = h('div', { class: 'view-dom', hidden: true });        // the store panel is DOM, not canvas
    this.bodyEl = h('div', { class: 'view-body' }, this.canvas, this.domEl, this.msgEl);
    this.legendEl = h('div', { class: 'view-legend' });
    this.sumEl = h('div', { class: 'view-sum' });
    this.footEl = h('div', { class: 'view-foot' }, this.legendEl, this.sumEl);
    this.el = h('section', { class: 'panel view-panel', 'data-ui': 'views', 'data-ui-custom': '' },
      h('header', {}, this.tabsEl, h('span', { class: 'sp' }), this.sizeBtn, this.foldBtn), this.aboutEl, this.bodyEl, this.footEl);
    // shown again after changes it did not draw (it was folded, or behind memory): catch up; else repaint what there is
    this.ro = new ResizeObserver(() => { if (this.pending && this.shown()) this.refresh(true); else this.paint(); });
    this.tabsEl.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d || this.count < 2) return;
      e.preventDefault();
      this.setTab(this.tab + d);
      this.tabsEl.children[this.tab].focus();
    });
    this.ro.observe(this.bodyEl);
    this.canvas.addEventListener('mousemove', (e) => this.onMove(e));
    this.canvas.addEventListener('mouseleave', () => { this.tooltip.hidden = true; });
    this.renderTabs();
    this.setSize(this.size);
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); }
  retheme() { this.T = readTheme(); this.hatch = null; this.paint(); }

  renderTabs() {
    const had = this.tabsEl.contains(document.activeElement);      // the tabs are rebuilt: keep the keyboard's place
    this.tabsEl.innerHTML = '';
    this.views.forEach((v, i) => this.tabsEl.append(h('button', { class: i === this.tab ? 'on' : '', role: 'tab', 'aria-selected': String(i === this.tab), tabindex: i === this.tab ? '0' : '-1', 'data-view': String(i), title: v.about || v.title, onclick: () => this.setTab(i) }, v.title)));
    if (had && this.tabsEl.children[this.tab]) this.tabsEl.children[this.tab].focus();
    const v = this.view;
    this.aboutEl.textContent = v && v.about ? v.about : '';
    this.aboutEl.title = this.aboutEl.textContent;
    this.aboutEl.hidden = !this.aboutEl.textContent;
  }
  setTab(i, quiet = false) {
    if (!this.count) return;
    this.tab = ((i % this.count) + this.count) % this.count;
    if (this.size === 'fold') this.setSize('half');
    this.renderTabs();
    this.key = '';
    this.refresh(true);
    if (!quiet && this.s.onViewTab) this.s.onViewTab();
  }
  /** Alt+P: the next picture. */
  next() { this.setTab(this.shown() ? this.tab + 1 : this.tab); }
  /** Is the panel's body on screen (not folded, not behind memory in a low window)? */
  shown() { return this.bodyEl.getClientRects().length > 0 && this.bodyEl.clientHeight > 8; }
  setSize(size) {
    this.size = size;
    this.el.dataset.size = size;
    this.sizeBtn.textContent = size === 'full' ? 'Smaller' : 'Larger';
    this.sizeBtn.title = size === 'full' ? 'Show memory above the picture again' : 'Give the picture the whole column (memory is hidden)';
    this.sizeBtn.hidden = size === 'fold';
    this.foldBtn.textContent = size === 'fold' ? 'Show' : 'Fold';
    this.foldBtn.title = size === 'fold' ? 'Show the picture' : 'Fold the picture away; its tabs stay';
    if (this.s.onViewSize) this.s.onViewSize(size);
    this.refresh(true);
  }
  /** Leaving the slot or the program for another: the comparison runs are forgotten. */
  forget() { this.history = new Map(); this.key = ''; }

  // ------------------------------------------------------------- data
  /** The data of a view for the run in memory, from run.viewData. Never throws. */
  compute(view) {
    const s = this.s, run = s.run;
    if (!run) return { none: true };
    const t0 = performance.now();
    let out;
    try {
      const r = run.viewData(this.views.indexOf(view));
      if (!r.ok) out = { error: r.error };
      else if (view.kind === 'store') out = { store: r.data, cycles: run.vm.cycles, finished: run.finished };
      else out = { data: r.data };
    } catch (e) { out = { error: String(e && e.message || e) }; }
    if (out.error) {
      if (!this.warned) this.warned = new Set();
      if (!this.warned.has(view.title)) { this.warned.add(view.title); console.warn(`view '${view.title}' of ${s.job.id}: ${out.error}`); }
    }
    out.ms = performance.now() - t0;
    out.fault = !!run.fault;
    return out;
  }

  /** The raw series of a chart view from what compute() returned, or null. */
  rawSeries(view, out) {
    if (!out || out.error || out.none || out.data == null) return null;
    try {
      const r = view.kind === 'trace' ? traceSeries(out.data) : plotSeries(out.data);
      return r.state === 'ok' && out.data.compare !== false ? r.series : null;
    } catch { return null; }
  }

  /** A run finished: remember what its charts showed, for the comparison (INTERFACES §9.5). */
  record(run) {
    const s = this.s;
    if (!run || !run.finished || !(run.statements > 0) || run.tampered || s.display || this.recorded.has(run)) return;     // an empty routine ends at once: nothing to compare with
    this.recorded.add(run);
    const rec = { id: s.programId(), series: {}, store: null };
    for (const v of this.views) {
      if (v.kind === 'trace' || v.kind === 'plot') { const r = this.rawSeries(v, this.compute(v)); if (r) rec.series[v.title] = r; }
      if (v.kind === 'store') { const o = this.compute(v); if (o.store) rec.store = { layout: o.store.layout, fetches: Array.from(o.store.fetches) }; }
    }
    const list = this.history.get(s.deck) || [];
    if (list.length && list.at(-1).id === rec.id) list[list.length - 1] = rec; else list.push(rec);
    this.history.set(s.deck, list.slice(-KEEP));
  }
  /** The comparison for the program in the editor: the last finished run of a different program on this deck. */
  previous() {
    const id = this.s.programId(), list = this.history.get(this.s.deck) || [];
    for (let k = list.length - 1; k >= 0; k--) if (list[k].id !== id) return list[k];
    return null;
  }

  /**
   * The machine or the screen changed. Recomputes the picture on show when the run moved on,
   * unless the machine is running flat out (FAST, a check) or the data function is slow.
   */
  refresh(force = false) {
    if (!this.count) return;
    const s = this.s, run = s.run, view = this.view;
    if (run && run.finished && s.mode !== 'check') this.record(run);
    const busy = s.mode === 'fast' || s.mode === 'check' || s.mode === 'seek';
    this.el.classList.toggle('busy', busy);
    if (!this.shown() && !force) { this.pending = true; return; }
    const key = run ? `${s.stateKey()}:${this.tab}:${s.programId()}` : `none:${this.tab}`;
    if (key === this.key && !force) return;
    if (busy) return;
    const now = performance.now();
    if (s.mode === 'run' && !force && (this.slow || now - this.lastT < RUN_REDRAW_MS)) return;
    this.key = key; this.lastT = now; this.pending = false;
    this.raw = this.compute(view);
    this.slow = this.raw.ms > SLOW_MS;
    this.paint();
  }

  // ------------------------------------------------------------- painting
  size2d() {
    const W = this.bodyEl.clientWidth, H = this.bodyEl.clientHeight, dpr = window.devicePixelRatio || 1;
    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr)) {
      this.canvas.width = Math.max(1, Math.round(W * dpr)); this.canvas.height = Math.max(1, Math.round(H * dpr));
      this.canvas.style.width = `${W}px`; this.canvas.style.height = `${H}px`;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, W, H);
    return [W, H];
  }
  message(text, why = '') {
    this.msgEl.textContent = text; this.msgEl.hidden = false;
    this.msgEl.title = why;                                  // for whoever wrote the view: what was wrong with its data
    this.canvas.hidden = true; this.domEl.hidden = true;
    this.legendEl.innerHTML = ''; this.sumEl.textContent = '';
    this.canvas.removeAttribute('aria-label');
  }

  paint() {
    const view = this.view, raw = this.raw;
    if (!view || !this.shown()) return;
    if (!raw) { this.refresh(true); return; }
    this.geom = null;
    if (raw.none) { this.model = { state: 'none' }; this.message(MSG.none); return; }
    if (raw.error) { this.model = { state: 'bad', why: raw.error }; this.message(MSG.bad, raw.error); return; }
    this.msgEl.hidden = true;
    const prev = this.previous();
    if (view.kind === 'store') { this.paintStore(raw, prev); return; }
    this.domEl.hidden = true; this.canvas.hidden = false;
    const [W, H] = this.size2d();
    const box = { w: Math.max(20, W - 28), h: Math.max(20, H - 16) };
    const m = this.model = modelFor(view.kind, raw.data, {
      box, p: this.s.job.precision, width: Math.max(40, W - 56), dot: 9,
      previous: prev && raw.data && raw.data.compare !== false ? prev.series[view.title] : null, selected: this.selected.get(this.tab) || 0,
    });
    if (m.state !== 'ok') {
      this.message(m.state === 'empty' ? MSG.empty : MSG.bad, m.why || '');
      if (m.select) this.selector(m.select);        // an empty series: the switch stays, to reach the others
      if (m.state === 'bad' && raw.data !== undefined) console.warn(`view '${view.title}':`, m.why);
      return;
    }
    this.legendEl.innerHTML = '';
    if (m.kind === 'spy') this.paintSpy(m, W, H);
    else if (m.kind === 'heat' || m.kind === 'field') this.paintMap(m, W, H);
    else if (m.kind === 'ticks') this.paintTicks(m, W, H);
    else this.paintChart(m, W, H);
    const cap = raw.data && typeof raw.data.caption === 'string' ? raw.data.caption : '';
    const text = [cap, m.summary, raw.fault ? 'Stopped by a fault.' : ''].filter(Boolean).join(' · ');
    this.sumEl.textContent = text;
    this.canvas.setAttribute('aria-label', `${view.title}. ${text}`);
  }

  swatch(cls, label, style = {}) { this.legendEl.append(h('span', { class: 'lg' }, h('i', { class: cls, style }), label)); }

  /** Where a grid of R × C cells goes: centred, cells of a whole number of pixels. */
  gridGeom(m, W, H, min, max) {
    const cs = Math.max(min, Math.min(max, Math.floor(Math.min((W - 28) / m.C, (H - 16) / m.R))));
    const w = cs * m.C, hh = cs * m.R;
    return (this.geom = { x: Math.round((W - w) / 2), y: Math.max(6, Math.round((H - hh) / 2)), cs, w, h: hh });
  }
  makeHatch() {
    const T = this.T, c = document.createElement('canvas'); c.width = c.height = 6;
    const g = c.getContext('2d');
    g.fillStyle = css(T['paper-3']); g.fillRect(0, 0, 6, 6);
    g.strokeStyle = css(T['rule-strong']); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-1, 7); g.lineTo(7, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(5, 7); g.lineTo(7, 5); g.stroke();
    return this.ctx.createPattern(c, 'repeat');
  }
  // six tints for column groups; none is rule-strong, which marks an entry that is zero now
  groupColour(g) { const T = this.T; return [T.ink, T.teal, T.brass, T['ink-3'], T['teal-line'], T.d2][g % 6]; }

  paintSpy(m, W, H) {
    const ctx = this.ctx, T = this.T, g = this.gridGeom(m, W, H, 2, 22), { x, y, cs } = g;
    if (!this.hatch) this.hatch = this.makeHatch();
    ctx.fillStyle = css(T['paper-2']); ctx.fillRect(x, y, g.w, g.h);
    const round = cs >= 5, r = Math.max(1, cs * 0.34);
    for (let i = 0; i < m.R; i++) for (let j = 0; j < m.C; j++) {
      const s = m.cell[i * m.C + j];
      if (s === 0 || s === 255) continue;
      const cx = x + j * cs, cy = y + i * cs;
      if (s === 4) { ctx.fillStyle = this.hatch; ctx.fillRect(cx, cy, cs, cs); continue; }
      if (s === 5) {                       // not a number: hatched, and outlined so it is not taken for a cell that is not stored
        ctx.fillStyle = cs >= 3 ? this.hatch : css(T.fail); ctx.fillRect(cx, cy, cs, cs);
        if (cs >= 5) { ctx.strokeStyle = css(T.fail); ctx.lineWidth = 1; ctx.strokeRect(cx + 0.5, cy + 0.5, cs - 1, cs - 1); }
        continue;
      }
      const col = s === 2 ? T.d4 : s === 3 ? T['rule-strong'] : m.groups && m.bin === 1 ? this.groupColour(m.groups[j]) : T.ink;
      if (s === 3 && round) {              // was in the pattern, zero now: a ring
        ctx.strokeStyle = css(col); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx + cs / 2, cy + cs / 2, r - 0.5, 0, 6.2832); ctx.stroke();
      } else if (round) { ctx.fillStyle = css(col); ctx.beginPath(); ctx.arc(cx + cs / 2, cy + cs / 2, r, 0, 6.2832); ctx.fill(); } else { ctx.fillStyle = css(col); ctx.fillRect(cx, cy, cs > 2 ? cs - 1 : cs, cs > 2 ? cs - 1 : cs); }
    }
    ctx.strokeStyle = css(T['rule-strong']); ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, g.w + 1, g.h + 1);
    this.swatch('dot', 'not zero', { background: css(T.ink) });
    if (m.hasBase) { this.swatch('dot', 'new', { background: css(T.d4) }); if (m.counts.gone) this.swatch(round ? 'ring' : 'dot', 'zero now', round ? {} : { background: css(T['rule-strong']) }); }
    if (m.counts.absent) this.swatch('hatch', 'not stored');
    if (m.counts.odd) this.swatch('hatch', 'not a number', { outline: `1px solid ${css(T.fail)}` });
  }

  paintMap(m, W, H) {
    const ctx = this.ctx, T = this.T, g = this.gridGeom(m, W, H, 1, 26), { x, y, cs } = g;
    if (!this.hatch) this.hatch = this.makeHatch();
    const c = this.mapCanvas && this.mapCanvas.width === m.C && this.mapCanvas.height === m.R ? this.mapCanvas : (this.mapCanvas = Object.assign(document.createElement('canvas'), { width: m.C, height: m.R }));
    const g2 = c.getContext('2d'), id = g2.createImageData(m.C, m.R), px = id.data, odd = [];
    const paper = T['paper-2'], pos = T.teal, neg = T['ink-2'];
    for (let k = 0; k < m.R * m.C; k++) {
      const t = m.level[k], o = k * 4;
      let col;
      if (m.kind === 'heat') {
        if (t === -2) { px[o + 3] = 0; continue; }
        if (Number.isNaN(t)) { odd.push(k); col = T['paper-3']; } else col = t < 0 ? paper : lerp(paper, pos, 0.1 + 0.9 * t);
      } else if (Number.isNaN(t)) { if (m.has[k]) { odd.push(k); col = T['paper-3']; } else { px[o + 3] = 0; continue; } } else col = t === 0 ? paper : lerp(paper, t > 0 ? pos : neg, 0.08 + 0.92 * Math.sqrt(Math.abs(t)));
      px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
    }
    g2.putImageData(id, 0, 0);
    ctx.fillStyle = css(T['paper-1']); ctx.fillRect(x, y, g.w, g.h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(c, x, y, g.w, g.h);
    for (const k of odd) { ctx.fillStyle = cs >= 3 ? this.hatch : css(T['rule-strong']); ctx.fillRect(x + (k % m.C) * cs, y + Math.floor(k / m.C) * cs, cs, cs); }
    ctx.strokeStyle = css(T['rule-strong']); ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, g.w + 1, g.h + 1);
    if (m.legend) {
      const stops = m.kind === 'heat' ? [0.1, 0.32, 0.55, 0.78, 1].map((t) => css(lerp(paper, pos, t))) : [[neg, 1], [neg, 0.4], [paper, 0], [pos, 0.4], [pos, 1]].map(([cl, t]) => css(lerp(paper, cl, 0.08 + 0.92 * Math.sqrt(t))).replace(/^/, ''));
      if (m.kind === 'field') stops[2] = css(paper);
      this.legendEl.append(h('span', { class: 'lg' }, m.legend.lo, h('span', { class: 'ramp' }, ...stops.map((b) => h('i', { style: { background: b } }))), m.legend.hi));
      if (m.legend.note) this.legendEl.append(h('span', { class: 'lg note' }, m.legend.note));
    }
    if (odd.length) this.swatch('hatch', 'not a number');
  }

  /** Series colours: ink, green, brass, grey. Warm colours are kept for trouble. */
  seriesStyle(s, k) {
    const T = this.T;
    if (s.role === 'previous') return { col: css(T['ink-3']), w: 1.25, dash: [4, 3] };
    if (s.faint) return { col: css(T['rule-strong']), w: 1.25, dash: [] };
    return { col: css([T.ink, T.teal, T.brass, T['ink-3']][k % 4]), w: 1.9, dash: [] };
  }

  paintChart(m, W, H) {
    const ctx = this.ctx, T = this.T;
    ctx.font = `400 12px ${T.ui}`;
    const yw = Math.max(...m.yAxis.ticks.map((t) => ctx.measureText(t.label).width), 14);
    const L = Math.min(96, Math.ceil(yw) + 14), R = 14, top = m.ylabel ? 20 : 9, B = m.xlabel ? 36 : 22;
    const pw = Math.max(20, W - L - R), ph = Math.max(20, H - top - B);
    const X = (u) => L + u * pw, Y = (v) => top + (1 - v) * ph;
    this.geom = { L, top, pw, ph, chart: m };
    ctx.fillStyle = css(T['paper-2']); ctx.fillRect(L, top, pw, ph);
    // rules and labels
    ctx.lineWidth = 1; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    for (const t of m.yAxis.ticks) {
      if (t.u < -0.001 || t.u > 1.001) continue;
      const y = Math.round(Y(t.u)) + 0.5;
      ctx.strokeStyle = css(T.rule); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke();
      ctx.fillStyle = css(T['ink-2']); ctx.fillText(t.label, L - 7, y);
    }
    ctx.textBaseline = 'top'; ctx.textAlign = 'center';
    let lastRight = -Infinity;
    for (const t of m.xAxis.ticks) {
      if (t.u < -0.001 || t.u > 1.001) continue;
      const x = Math.round(X(t.u)) + 0.5, tw = ctx.measureText(t.label).width;
      ctx.strokeStyle = css(T.rule); ctx.beginPath(); ctx.moveTo(x, top + ph); ctx.lineTo(x, top + ph + 4); ctx.stroke();
      if (x - tw / 2 < lastRight + 6) continue;                 // labels never overlap
      ctx.fillStyle = css(T['ink-2']); ctx.fillText(t.label, Math.min(Math.max(x, tw / 2 + 1), W - tw / 2 - 1), top + ph + 6);
      lastRight = x + tw / 2;
    }
    ctx.fillStyle = css(T['ink-3']);
    if (m.xlabel) ctx.fillText(m.xlabel, L + pw / 2, top + ph + 21);
    if (m.ylabel) { ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(m.ylabel, L, top - 6); }
    ctx.strokeStyle = css(T['rule-strong']); ctx.strokeRect(L - 0.5, top - 0.5, pw + 1, ph + 1);
    // stated lines (a tolerance, a band)
    for (const l of m.lines) {
      const y = Math.round(Y(l.v)) + 0.5;
      ctx.strokeStyle = css(T['ink-2']); ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.stroke(); ctx.setLineDash([]);
      if (l.label) { ctx.textAlign = 'right'; ctx.textBaseline = y - top > 16 ? 'bottom' : 'top'; ctx.fillStyle = css(T['ink-2']); ctx.fillText(l.label, L + pw - 5, y + (y - top > 16 ? -3 : 3)); }
    }
    ctx.save(); ctx.beginPath(); ctx.rect(L - 3, top - 3, pw + 6, ph + 6); ctx.clip();
    let k = 0;
    for (const s of m.series) {
      const st = this.seriesStyle(s, s.role === 'now' && !s.faint ? k++ : 0);
      const pts = m.marks ? s.points : decimate(s.points, Math.round(pw));
      ctx.strokeStyle = st.col; ctx.fillStyle = st.col; ctx.lineWidth = st.w; ctx.lineJoin = 'round';
      if (!m.marks) {
        ctx.setLineDash(st.dash); ctx.beginPath();
        pts.forEach((p, i) => { if (p.start || i === 0) ctx.moveTo(X(p.u), Y(p.v)); else ctx.lineTo(X(p.u), Y(p.v)); });
        ctx.stroke(); ctx.setLineDash([]);
      }
      // marks: every point of a scatter; the points of a short line; always the ones drawn at the floor
      const few = pts.length <= 40, r = m.marks ? (pts.length > 600 ? 1.3 : pts.length > 120 ? 2 : 2.8) : 2.6;
      for (const p of pts) {
        if (p.at) { ctx.fillStyle = css(T['paper-2']); ctx.beginPath(); ctx.arc(X(p.u), Y(0), 3.2, 0, 6.2832); ctx.fill(); ctx.lineWidth = 1.4; ctx.stroke(); ctx.lineWidth = st.w; ctx.fillStyle = st.col; } else if (m.marks || (few && s.role === 'now' && !s.faint)) { ctx.beginPath(); ctx.arc(X(p.u), Y(p.v), r, 0, 6.2832); ctx.fill(); }
      }
    }
    ctx.restore();
    // legend
    k = 0;
    for (const s of m.series) {
      const st = this.seriesStyle(s, s.role === 'now' && !s.faint ? k++ : 0);
      this.swatch(m.marks ? 'dot' : st.dash.length ? 'line dash' : 'line', s.role === 'previous' ? `${s.label}, previous program` : s.label, m.marks ? { background: st.col } : { borderTopColor: st.col });
    }
    if (m.select) this.selector(m.select);
  }
  /** The switch of a chart with `select`: one series at a time. */
  selector(sel) {
    const seg = h('span', { class: 'seg vsel' });
    sel.labels.forEach((label, i) => seg.append(h('button', { class: i === sel.selected ? 'on' : '', 'aria-pressed': String(i === sel.selected), 'data-series': String(i), onclick: () => { this.selected.set(this.tab, i); this.paint(); const b = this.legendEl.querySelector(`[data-series="${i}"]`); if (b) b.focus(); } }, label)));
    this.legendEl.prepend(seg);
  }

  paintTicks(m, W, H) {
    const ctx = this.ctx, T = this.T, L = 28, pw = Math.max(20, W - 56), y0 = Math.max(40, H - 30), dot = 9;
    const X = (u) => L + u * pw;
    this.geom = { L, pw, y0, ticks: m };
    ctx.font = `400 12px ${T.ui}`;
    ctx.strokeStyle = css(T['rule-strong']); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L - 10, y0 + 0.5); ctx.lineTo(L + pw + 10, y0 + 0.5); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineWidth = 1;
    for (const t of m.axis.ticks) { const x = Math.round(X(t.u)) + 0.5; ctx.strokeStyle = css(T['rule-strong']); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + 4); ctx.stroke(); ctx.fillStyle = css(T['ink-2']); ctx.fillText(t.label, x, y0 + 8); }
    // true values: tall ink ticks through the axis
    ctx.strokeStyle = css(T.ink); ctx.lineWidth = 2;
    for (const t of m.truth) { const x = Math.round(X(t.u)); ctx.beginPath(); ctx.moveTo(x, y0 - 12); ctx.lineTo(x, y0 + 5); ctx.stroke(); }
    // the player's values: dots above the axis, stacked where they coincide
    const room = Math.max(1, Math.floor((y0 - 26) / (dot + 2)));
    ctx.textBaseline = 'bottom';
    for (const s of m.stacks) {
      const x = X(s.u), n = Math.min(s.n, room);
      for (let k = 0; k < n; k++) { ctx.fillStyle = css(T.teal); ctx.beginPath(); ctx.arc(x, y0 - 19 - k * (dot + 2), dot / 2, 0, 6.2832); ctx.fill(); ctx.strokeStyle = css(T['paper-2']); ctx.lineWidth = 1; ctx.stroke(); }
      if (s.n > 1) { ctx.fillStyle = css(T.ink); ctx.font = `600 12px ${T.ui}`; ctx.fillText(`×${s.n}`, x, y0 - 19 - n * (dot + 2) + 3); ctx.font = `400 12px ${T.ui}`; }
    }
    ctx.fillStyle = css(T['ink-2']); ctx.textBaseline = 'middle';
    if (m.below) { ctx.textAlign = 'left'; ctx.fillText(`◂ ${m.below}`, 2, y0 - 19); }
    if (m.above) { ctx.textAlign = 'right'; ctx.fillText(`${m.above} ▸`, W - 2, y0 - 19); }
    this.swatch('tick', 'true value');
    this.swatch('dot', 'yours', { background: css(T.teal) });
  }

  // ------------------------------------------------------------- the store (Track 10)
  paintStore(raw, prev) {
    const s = this.s, T = this.T, deck = s.session.decks[s.deck];
    const m = this.model = storeModel(raw.store, { cycles: raw.cycles, finished: raw.finished, allowance: allowanceOf(s.job, deck), previous: prev && prev.store, call: this.storeCall });
    if (m.state !== 'ok') { this.message(m.state === 'empty' ? MSG.store : MSG.bad); return; }
    this.canvas.hidden = true; this.domEl.hidden = false;
    const el = this.domEl;
    el.innerHTML = '';
    const tint = (name) => `var(--a${m.arrays.indexOf(name) % 4})`;
    const fig = (k, v, cls = '') => h('div', { class: `sfig ${cls}` }, h('small', {}, k), h('b', {}, v));
    el.append(h('div', { class: 'store-figs' },
      fig('Lines fetched', fmtInt(m.misses)),
      fig(`Drum cycles (${fmtInt(m.miss)} a line)`, fmtInt(m.drum)),
      m.arithmetic != null ? fig('Arithmetic cycles', fmtInt(m.arithmetic)) : null,
      m.cycles != null ? fig(m.allowance != null ? 'Cycles of allowance' : 'Cycles', m.allowance != null ? `${fmtInt(m.cycles)} of ${fmtInt(m.allowance)}` : fmtInt(m.cycles), m.over ? 'over' : '') : null));
    // the lines in the fast store, most recent first; or each array's lines by how often they were fetched
    const left = h('div', { class: 'store-left' });
    const head = h('div', { class: 'store-h' }, this.fetchView ? `Fetches of each line (1 to ${fmtInt(Math.max(1, m.top))})` : `Fast store: ${m.lines} lines of ${m.words} cells, newest first`,
      h('button', { class: 'textlink', 'data-fetches': '', onclick: () => { this.fetchView = !this.fetchView; this.paint(); } }, this.fetchView ? 'Lines held' : 'Fetches'));
    left.append(head);
    if (this.fetchView) {
      for (const a of m.perArray) {
        const gridEl = h('div', { class: 'fgrid', style: { gridTemplateColumns: `repeat(${Math.min(a.matrix ? a.perRow : a.lines, 64)}, minmax(3px, 12px))` } });
        for (let k = 0; k < a.lines; k++) {
          const f = m.fetches[a.base + k], t = f > 0 ? (m.top > 1 ? 0.15 + 0.85 * Math.log(f) / Math.log(m.top) : 1) : 0;
          gridEl.append(h('i', { title: `${m.label(a.base + k)}: fetched ${fmtInt(f)} time${f === 1 ? '' : 's'}`, style: f ? { background: css(lerp(T['paper-2'], T.teal, t)) } : {} }));
        }
        left.append(h('div', { class: 'farr' }, h('code', {}, a.name), gridEl));
      }
    } else {
      const ol = h('ol', { class: 'slots' });
      for (const sl of m.slots) ol.append(h('li', { class: sl.leaves ? 'leaves' : '', style: `--c:${tint(sl.array)}`, title: `${sl.text}${sl.leaves ? ': the next line to go back to the drum' : ''}`, 'data-line': String(sl.id) }, h('i', {}), h('span', {}, sl.text), sl.leaves ? h('small', {}, 'next to leave') : null));
      for (let k = 0; k < m.free; k++) ol.append(h('li', { class: 'free', title: 'An empty place in the fast store' }, h('i', {}), h('span', {}, 'empty')));
      left.append(ol);
    }
    // per array: lines fetched of lines held on the drum; the previous program's count beside it
    const tb = h('table', { class: 'store-arrays' }, h('tr', {}, h('th', {}, 'Array'), h('th', {}, 'Fetched'), h('th', {}, 'Lines'), prev && prev.store ? h('th', {}, 'Previous program') : null));
    for (const a of m.perArray) tb.append(h('tr', {}, h('td', {}, h('i', { style: { background: tint(a.name) } }), h('code', {}, a.name)), h('td', {}, fmtInt(a.fetches)), h('td', {}, fmtInt(a.lines)), prev && prev.store ? h('td', { class: 'prev' }, a.previous == null ? '—' : fmtInt(a.previous)) : null));
    const right = h('div', { class: 'store-right' }, tb);
    if (m.calls.length > 1 && m.call) {
      const go = (d) => { this.storeCall = Math.max(0, Math.min(m.calls.length - 1, m.call.index + d)); this.paint(); };
      // what this call fetched from each array, in the table's order (arrays it fetched nothing from are left out)
      const by = m.perArray.filter((a) => m.call.byArray[a.name] > 0).map((a) => h('span', { class: 'by' }, h('i', { style: { background: tint(a.name) } }), h('code', {}, a.name), ` ${fmtInt(m.call.byArray[a.name])}`));
      right.append(h('div', { class: 'store-call' },
        h('button', { class: 'btn sm quiet line', disabled: m.call.index === 0, 'aria-label': 'Earlier call', onclick: () => go(-1) }, '◂'),
        h('span', {}, `Call ${m.call.index + 1} of ${m.calls.length}, ${m.call.routine}: ${fmtInt(m.call.misses)} fetched${m.call.state === 'done' ? '' : m.call.state === 'running' ? ' so far' : ' (stopped)'}`),
        h('button', { class: 'btn sm quiet line', disabled: m.call.index === m.calls.length - 1, 'aria-label': 'Later call', onclick: () => go(1) }, '▸')));
      if (by.length > 1) right.append(h('div', { class: 'store-callby', 'aria-label': `Call ${m.call.index + 1}, lines fetched from each array` }, ...by));
    } else if (m.call && m.call.state === 'stopped') right.append(h('div', { class: 'store-call' }, `${m.call.routine} was stopped before it ended.`));
    if (m.touches.length) {
      const say = m.touches.slice(-3).map((t) => `${t.text} ${t.hit ? 'was in the store' : 'was fetched'}${t.gone ? `; ${t.gone} went back` : ''}`).join('. ');
      right.append(h('div', { class: `store-last${m.touches.some((t) => !t.hit) ? ' miss' : ''}` }, `Last access: ${say}.`));
    }
    el.append(h('div', { class: 'store-main' }, left, right));
    this.legendEl.innerHTML = '';
    this.sumEl.textContent = [m.summary, raw.fault ? 'Stopped by a fault.' : ''].filter(Boolean).join(' · ');
    if (s.onStore) s.onStore(m, raw.store);
  }

  // ------------------------------------------------------------- hover
  onMove(e) {
    const m = this.model, g = this.geom, tt = this.tooltip;
    if (!m || m.state !== 'ok' || !g) { tt.hidden = true; return; }
    const [mx, my] = at(e, this.canvas);
    let html = '';
    if (m.kind === 'spy' || m.kind === 'heat' || m.kind === 'field') {
      const j = Math.floor((mx - g.x) / g.cs), i = Math.floor((my - g.y) / g.cs);
      if (i < 0 || j < 0 || i >= m.R || j >= m.C) { tt.hidden = true; return; }
      const b = m.bin, span = (a, n) => (b === 1 ? String(a) : `${a * b}–${Math.min(n, a * b + b) - 1}`);
      const where = `${b === 1 ? 'row' : 'rows'} ${span(i, m.rows)}, ${b === 1 ? 'column' : 'columns'} ${span(j, m.cols)}`;
      const k = i * m.C + j;
      const what = m.kind === 'spy' ? ['zero', 'not zero', 'new: not zero now, zero in the pattern as sent', 'zero now, not zero in the pattern as sent', 'not stored', 'not a number'][m.cell[k]] || 'zero'
        : !m.has[k] ? 'not stored' : `${b > 1 ? 'largest ' : ''}${Number.isFinite(m.value[k]) ? fmtNum(m.value[k], 3) : 'not a number'}`;
      html = `<div class="tt-h">${where}</div><div class="tt-note">${what}</div>`;
    } else if (g.chart) {
      const u = (mx - g.L) / g.pw;
      if (u < -0.02 || u > 1.02 || my < g.top - 4 || my > g.top + g.ph + 4) { tt.hidden = true; return; }
      const rows = [];
      let xText = null;
      for (const s of m.series) {
        let best = null;
        for (const p of s.points) if (!best || Math.abs(p.u - u) < Math.abs(best.u - u)) best = p;
        if (!best) continue;
        if (xText === null) xText = m.xAxis.categorical ? esc(m.xAxis.ticks[best.x].label) : fmtNum(best.x, 4);
        rows.push(`<div class="tt-r"><span>${esc(s.role === 'previous' ? `${s.label}, previous program` : s.label)}</span><span>${fmtNum(best.y, 3)}</span></div>`);
      }
      if (!rows.length) { tt.hidden = true; return; }
      html = `<div class="tt-h">${esc(m.xlabel || 'x')} = ${xText}</div>${rows.join('')}`;
    } else if (g.ticks) {
      const u = (mx - g.L) / g.pw;
      const near = (list, key) => list.filter((t) => Math.abs((key ? t[key] : t.u) - u) * g.pw < 7);
      const st = near(m.stacks), tr = near(m.truth);
      if (!st.length && !tr.length) { tt.hidden = true; return; }
      html = [...st.map((x) => `<div class="tt-r"><span>${x.n > 1 ? `yours, ${x.n} values` : 'yours'}</span><span>${x.values.slice(0, 4).map((v) => fmtNum(v, 8)).join(', ')}${x.n > 4 ? ', …' : ''}</span></div>`),
        ...tr.map((x) => `<div class="tt-r"><span>true value</span><span>${fmtNum(x.v, 8)}</span></div>`)].join('');
    }
    if (!html) { tt.hidden = true; return; }
    tt.innerHTML = html; tt.hidden = false; placeTooltip(tt, e);
  }
}
