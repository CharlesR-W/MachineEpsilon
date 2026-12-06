// memory.js — the memory panel's arrays, drawn on one canvas. Small arrays show their digits as
// cells; large ones become heat maps; vectors declared as fields are drawn as plates.
// Views: VALUE, DRIFT, LOG. Colours come from the CSS tokens (styles/main.css), so the panel
// follows the theme. Fill is drift; outline is activity (VISUAL-SPEC §1.3).
import { fp } from '../engine/index.js';
import { fmtShadow, fmtNum, digitsOk } from './format.js';

const NUMERIC_MAX = 12;        // rows/cols up to this show digits
const VEC_NUMERIC_MAX = 16;    // vectors up to this length show digits (as a column)
const LABEL_H = 24;
const GAP_X = 20, GAP_Y = 14, PAD = 14, CELL_GAP = 3;

// ---------------------------------------------------------------- theme
const hex = (s) => { const m = /^#?([0-9a-f]{6})$/i.exec(s.trim()); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  const T = { mono: v('--mono') || 'monospace', ui: v('--ui') || 'sans-serif' };
  for (const k of ['paper-1', 'paper-2', 'paper-3', 'rule', 'rule-strong', 'ink', 'ink-2', 'ink-3', 'teal', 'teal-deep', 'teal-line', 'teal-tint', 'fail', 'brass', 'rd', 'wr', 'd1', 'd2', 'd3', 'd4', 'd5', 'd3-ink', 'd5-ink']) T[k] = hex(v(`--${k}`));
  T.drift = [[0, T.d1], [0.25, T.d2], [0.5, T.d3], [0.75, T.d4], [1, T.d5]];
  T.log = [[0, T['paper-2']], [1, T.teal]];
  return T;
}
export const css = (c, a = 1) => (a === 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

// colours are returned in a shared scratch triple (no allocation per cell): use them at once
const TMP = [0, 0, 0];
export function lerp(a, b, t) { TMP[0] = a[0] + (b[0] - a[0]) * t; TMP[1] = a[1] + (b[1] - a[1]) * t; TMP[2] = a[2] + (b[2] - a[2]) * t; return TMP; }
export function ramp(stops, t) {
  if (!(t >= 0)) t = 0; if (t > 1) t = 1;
  for (let k = 1; k < stops.length; k++) {
    if (t <= stops[k][0]) { const [t0, c0] = stops[k - 1], [t1, c1] = stops[k]; return lerp(c0, c1, (t - t0) / (t1 - t0 || 1)); }
  }
  return stops[stops.length - 1][1];
}

/** Position on the drift scale: -1 exact, NaN diverged, else 0..1 (DESIGN §7.4); 0.5 or more of drift is the end of the scale. */
export function driftT(d, p) {
  if (d === 0) return -1;
  if (Number.isNaN(d)) return NaN;
  if (d >= 0.5) return 1;
  return Math.max(0, Math.min(1, (Math.log10(d) + p) / p));
}
/** The legend's level for a drift: 0 (below one rounding) to 5 (no digit correct); NaN if diverged. */
export function driftLevel(d, p) {
  const t = driftT(d, p);
  if (Number.isNaN(t)) return NaN;
  return t <= 0 ? 0 : Math.min(5, Math.floor(t * 5) + 1);
}
/** Drift of a single number against its unrounded value, on its own magnitude (variables have no array). */
export function scalarDrift(v, s) {
  if (!Number.isFinite(s)) return NaN;
  if (s === 0) return v === 0 ? 0 : 1;
  return Math.abs(v - s) / Math.abs(s);
}

// ---------------------------------------------------------------- cell data
/** Read an array once: values, shadows, drift, existence, plus summary stats. */
function readArray(A, p, prev) {
  const b = A.buf, N = b.size ?? b.rows * b.cols;
  const reuse = prev && prev.N === N;
  const vals = reuse ? prev.vals : new Float64Array(N), sh = reuse ? prev.sh : new Float64Array(N), dr = reuse ? prev.dr : new Float64Array(N);
  const ex = b.exists || null;
  let vmax = 0, lmin = Infinity, lmax = -Infinity, dmax = 0, diverged = 0;
  for (let k = 0; k < N; k++) {
    if (ex && !ex[k]) continue;
    let v, s;
    if (b.isReal) { v = b.m[k] === 0 ? 0 : fp.toNumber({ m: b.m[k], e: b.e[k] }); s = b.s[k]; } else { v = b.iv[k]; s = v; }
    vals[k] = v; sh[k] = s;
    const av = Math.abs(v);
    if (av > vmax) vmax = av;
    if (av > 0) { const l = Math.log10(av); if (l < lmin) lmin = l; if (l > lmax) lmax = l; }
  }
  dr.set(A.driftAll(p));                    // the engine's one-pass drift (§7.4)
  for (let k = 0; k < N; k++) { const d = dr[k]; if (Number.isNaN(d)) diverged++; else if (d > dmax) dmax = d; }
  return { vals, sh, dr, ex, vmax, lmin, lmax, dmax, diverged, N };
}

function textLen(A, p) {
  let L = p + 2;
  if (A.rows * A.cols > 400) return L;
  for (let i = 0; i < A.rows; i++) for (let j = 0; j < A.cols; j++) L = Math.max(L, A.text(i, j).length);
  return Math.min(L, p + 8);
}

// ---------------------------------------------------------------- the panel
export class MemoryPanel {
  /** opts.labels(): { types: bool, fields: bool } — whether int/scratch labels and field plates are unlocked */
  constructor(host, tooltip, opts = {}) {
    this.host = host;
    this.tooltip = tooltip;
    this.opts = opts;
    this.canvas = document.createElement('canvas');
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.T = readTheme();
    this.view = 'value';
    this.zoom = 1;
    this.arrays = [];
    this.p = 3;
    this.alias = new Map();
    this.reads = new Set();     // 'array:index' read by the last statement
    this.writes = new Set();    // …and written
    this.marks = new Set();     // cells a faulting statement touched
    this.blocks = [];
    this.data = new Map();
    this.hover = null;
    this.stale = false;
    this.large = false;         // some array is drawn as a heat map because it does not fit as digits
    this.ro = new ResizeObserver(() => { this.layoutDirty = true; this.request(); });
    this.ro.observe(host);
    this.canvas.addEventListener('mousemove', (e) => this.onMove(e));
    this.canvas.addEventListener('mouseleave', () => { this.hover = null; this.tooltip.hidden = true; this.request(); });
    this.raf = 0;
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); }

  /** The theme or the fonts changed: read the tokens again. */
  retheme() { this.T = readTheme(); this.hatch = null; this.heatCache = new Map(); this.layoutDirty = true; this.request(); }
  setView(v) { this.view = v; this.heatCache = new Map(); this.request(); }
  setZoom(z) { this.zoom = Math.max(0.5, Math.min(4, z)); this.layoutDirty = true; this.request(); }

  /** arrays: MemArray[]; alias: Map(memName -> 'U in backsolve') */
  setData(arrays, p, alias = new Map(), opts = {}) {
    const shapeKey = arrays.map((a) => `${a.name}:${a.rows}x${a.cols}`).join(',');
    if (shapeKey !== this.shapeKey) { this.layoutDirty = true; this.shapeKey = shapeKey; this.clearAccess(); }
    // new MemArray objects (a fresh run): rebind the blocks
    if (arrays.length !== this.arrays.length || arrays.some((a, i) => a !== this.arrays[i])) this.layoutDirty = true;
    const same = opts.key !== undefined && opts.key === this.dataKey && !this.layoutDirty;
    this.dataKey = opts.key;
    this.arrays = arrays; this.p = p; this.alias = alias;
    this.stale = !!opts.stale;
    if (!same) this.dataDirty = true;
    this.request();
  }

  /** The cells the statement just executed read and wrote. The outlines stay until the next statement. */
  setAccess(access) {
    this.reads = new Set((access && access.reads || []).map((r) => `${r.array}:${r.index}`));
    this.writes = new Set((access && access.writes || []).map((w) => `${w.array}:${w.index}`));
    this.request();
  }
  clearAccess() { this.reads = new Set(); this.writes = new Set(); this.marks = new Set(); this.request(); }
  /**
   * The drum (Track 10): run.store() (API §10.7), or null. Lines held in the fast
   * store are underlined; the lines the last statement touched are outlined, green for a line that
   * was there and red for one that had to be fetched.
   */
  setStore(tele) { this.storeTele = tele || null; this.request(); }
  /** The rectangle of a store line on screen, or null when its array is not drawn cell by cell. */
  lineRect(id) {
    const t = this.storeTele, a = t.layout.find((L) => id >= L.base && id < L.base + L.lines);
    const B = a && this.blocks.find((b) => b.A.name === a.name);
    if (!B || (B.mode !== 'num' && B.cs < 2)) return null;
    const A = B.A, k = id - a.base, row = Math.floor(k / a.perRow), first = (k % a.perRow) * t.words;
    const cols = A.kind === 'matrix' ? A.cols : A.rows;
    if (first >= cols || row >= (A.kind === 'matrix' ? A.rows : 1)) return null;
    const k0 = A.kind === 'matrix' ? row * A.cols + first : first, n = Math.min(t.words, cols - first);
    const p = this.cellRect(B, k0), q = this.cellRect(B, k0 + n - 1);
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.max(p.x + p.w, q.x + q.w) - Math.min(p.x, q.x), h: Math.max(p.y + p.h, q.y + q.h) - Math.min(p.y, q.y) };
  }
  drawStore() {
    const t = this.storeTele, ctx = this.ctx, T = this.T;
    if (!t || !Array.isArray(t.layout)) return;
    this.storeDrawn = { resident: 0, hit: 0, miss: 0 };
    ctx.fillStyle = css(T['teal-line']);
    for (const id of t.resident || []) {
      const r = this.lineRect(id);
      if (!r) continue;
      this.storeDrawn.resident++;
      // small cells (a matrix drawn as a map): a hairline round the line; larger ones: a rule under it
      if (r.h < 8) { ctx.strokeStyle = css(T['teal-line']); ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1); } else if (r.h > r.w * 1.5) ctx.fillRect(r.x - 4, r.y, 2.5, r.h); else ctx.fillRect(r.x, r.y + r.h + 0.5, r.w, 2.5);
    }
    for (const touch of t.last || []) {
      const r = this.lineRect(touch.line);
      if (!r) continue;
      this.storeDrawn[touch.hit ? 'hit' : 'miss']++;
      ctx.strokeStyle = css(touch.hit ? T['teal-line'] : T.fail); ctx.lineWidth = 2;
      const o = r.h < 8 ? 1.5 : 2.5;
      ctx.beginPath(); ctx.roundRect(r.x - o, r.y - o, r.w + 2 * o, r.h + 2 * o, r.h < 8 ? 2 : 4); ctx.stroke();
    }
  }

  /** cells involved in a fault */
  setMarks(list) { this.marks = new Set(list.map((r) => `${r.array}:${r.index}`)); this.request(); }

  request() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  /**
   * The width the widest array takes at full size (the others wrap below it): the job screen sizes
   * the memory column from it. Large arrays (drawn as cell maps) ask for 14 px a cell, more than
   * most screens give, and so get the widest column the screen allows.
   */
  naturalWidth() {
    if (!this.arrays.length) return 0;
    const ctx = this.ctx, T = this.T;
    ctx.font = `500 16px ${T.mono}`;
    const cw = ctx.measureText('0').width;
    let w = 0;
    for (const A of this.arrays) {
      const isVec = A.kind === 'vector', field = A.decl && A.decl.display && A.decl.display.field;
      const cell = Math.ceil(cw * textLen(A, this.p) + 16) + CELL_GAP;
      let bw;
      if (field && isVec && field[0] * field[1] === A.rows) bw = 28 * field[1];
      else if (isVec) bw = A.rows <= VEC_NUMERIC_MAX ? cell : 14 * A.rows;
      else bw = A.rows <= NUMERIC_MAX && A.cols <= NUMERIC_MAX ? cell * A.cols : 14 * A.cols;
      ctx.font = `600 15px ${T.mono}`;
      w = Math.max(w, bw, ctx.measureText(A.name).width + 90);
    }
    return Math.ceil(w + 2 * PAD);
  }

  // ------------------------------------------------------------- layout
  layout() {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    this.W = W; this.H = H;
    this.layoutDirty = false;
    const size = (h) => {
      this.canvas.width = Math.max(1, W * dpr); this.canvas.height = Math.max(1, h * dpr);
      this.canvas.style.width = W + 'px'; this.canvas.style.height = h + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size(H);
    if (!this.arrays.length) { this.blocks = []; this.large = false; return; }
    const ctx = this.ctx, T = this.T;
    const lab = this.opts.labels ? this.opts.labels() : { types: true, fields: true };
    // flat: short vectors lie down as a row (used when the panel is too low for columns)
    const makePlan = (flat = false) => this.arrays.map((A) => {
      const field = lab.fields && A.decl && A.decl.display && A.decl.display.field;
      const isVec = A.kind === 'vector';
      if (field && isVec && field[0] * field[1] === A.rows) return { A, mode: 'heat', rows: field[0], cols: field[1], field: true };
      if (isVec && flat && A.rows <= VEC_NUMERIC_MAX && A.rows > 1) return { A, mode: 'num', rows: 1, cols: A.rows, vec: true, flat: true };
      if (isVec) return A.rows <= VEC_NUMERIC_MAX ? { A, mode: 'num', rows: A.rows, cols: 1, vec: true } : { A, mode: 'heat', rows: 1, cols: A.rows, strip: true, big: true };
      return A.rows <= NUMERIC_MAX && A.cols <= NUMERIC_MAX ? { A, mode: 'num', rows: A.rows, cols: A.cols } : { A, mode: 'heat', rows: A.rows, cols: A.cols, big: true };
    });
    const tl = new Map(this.arrays.map((A) => [A.name, textLen(A, this.p)]));
    const fit = (plan, fsz) => {
      ctx.font = `500 ${fsz}px ${T.mono}`;
      const cw = ctx.measureText('0').width;
      for (const pl of plan) if (pl.mode === 'num') { pl.tl = tl.get(pl.A.name); pl.cw = Math.ceil(cw * pl.tl + (fsz >= 14 ? 16 : 10)) + CELL_GAP; pl.ch = Math.round(fsz * (fsz >= 14 ? 2.1 : 1.8)) + CELL_GAP; pl.fs = fsz; }
      return plan.every((pl) => pl.mode !== 'num' || pl.cw * pl.cols + 2 * PAD <= W);
    };
    const labelW = (pl) => { ctx.font = `600 15px ${T.mono}`; const a = ctx.measureText(pl.A.name).width; ctx.font = `400 13.5px ${T.ui}`; return a + 8 + ctx.measureText(this.labelText(pl).slice(1).filter(Boolean).join('   ')).width + 6; };
    const place = (plan, cell) => {
      let x = PAD, y = PAD - 4, rowH = 0;
      const blocks = [];
      for (const pl of plan) {
        let w, h, cs = 0, rows = pl.rows, cols = pl.cols;
        if (pl.mode === 'num') { w = pl.cw * cols - CELL_GAP; h = pl.ch * rows - CELL_GAP; }
        else {
          if (pl.strip) {  // long vector: a band of cells, wrapped into rows
            cs = Math.max(1, Math.min(cell, 14));
            const per = Math.max(1, Math.floor((W - 2 * PAD) / cs));
            cols = Math.min(pl.A.rows, per); rows = Math.ceil(pl.A.rows / cols);
          } else cs = Math.max(1, Math.min(pl.field ? 2 * cell : cell, Math.floor((W - 2 * PAD) / cols)));
          w = cs * cols; h = cs * rows;
        }
        const bw = Math.max(w, Math.min(labelW(pl), W - 2 * PAD)), bh = h + LABEL_H;
        if (x > PAD && x + bw > W - PAD) { x = PAD; y += rowH + GAP_Y; rowH = 0; }
        blocks.push({ ...pl, x, y: y + LABEL_H, w, h, cs, rows, cols, bw });
        x += bw + GAP_X; rowH = Math.max(rowH, bh);
      }
      return { blocks, height: y + rowH + PAD };
    };
    let res = null;
    sizes: for (let fs = 16; fs >= 10; fs--) {
      for (const flat of [false, true]) {
        const plan = makePlan(flat);
        if (flat && !plan.some((pl) => pl.flat)) continue;
        if (!fit(plan, fs) && (fs > 10 || flat)) continue;
        for (const pl of plan) if (pl.mode === 'num' && pl.cw * pl.cols + 2 * PAD > W) { pl.mode = 'heat'; pl.big = true; if (pl.vec) { pl.rows = 1; pl.cols = pl.A.rows; pl.strip = true; } }
        let cell = Math.round(14 * this.zoom);
        let r = place(plan, cell);
        // shrink to fit only at the default size: once the player zooms, the panel scrolls instead
        while (this.zoom === 1 && r.height > H && cell > 1) { cell = cell > 6 ? cell - 2 : cell - 1; r = place(plan, cell); }
        if (!flat || r.height <= H) res = r;
        if (r.height <= H || (this.zoom !== 1 && !flat)) break sizes;
      }
    }
    this.blocks = res.blocks;
    this.large = res.blocks.some((b) => b.mode === 'heat' && b.big);
    if (res.height > H) {            // still too tall: let the host scroll
      this.H = res.height; size(res.height);
      this.host.style.overflowY = 'auto';
    } else this.host.style.overflowY = 'hidden';
  }

  // ------------------------------------------------------------- drawing
  draw() {
    if (this.layoutDirty) { this.layout(); this.dataDirty = true; }
    if (this.dataDirty) {
      // a cell's text grew past its column: lay out again
      if (this.blocks.some((B) => B.mode === 'num' && textLen(B.A, this.p) > B.tl)) this.layout();
      const old = this.data || new Map();
      this.data = new Map(this.arrays.map((A) => [A.name, readArray(A, this.p, old.get(A.name))])); this.dataDirty = false; this.heatCache = new Map();
      const sum = this.summary(); this.glmin = sum.lmin; this.glmax = sum.lmax;   // one LOG scale for every array
    }
    const ctx = this.ctx, T = this.T;
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.arrays.length) { if (this.onDrawn) this.onDrawn(this.summary()); return; }
    if (!this.hatch) this.hatch = this.makeHatch();
    for (const B of this.blocks) {
      const D = this.data.get(B.A.name);
      this.drawLabel(B, D);
      if (B.mode === 'num') this.drawNumeric(B, D); else this.drawHeat(B, D);
    }
    // activity outlines on heat maps (numeric cells draw their own)
    for (const [set, kind] of [[this.reads, 'r'], [this.writes, 'w'], [this.marks, 'f']]) for (const key of set) {
      const i = key.lastIndexOf(':');
      const B = this.blocks.find((b) => b.A.name === key.slice(0, i));
      if (!B || B.mode === 'num') continue;
      const r = this.cellRect(B, +key.slice(i + 1));
      ctx.strokeStyle = css(kind === 'r' ? T.rd : kind === 'w' ? T.wr : T.fail); ctx.lineWidth = 2;
      const g = kind === 'w' ? 2.5 : 1;            // a written cell's ring sits outside a read one's
      ctx.strokeRect(r.x - g, r.y - g, Math.max(4, r.w + 2 * g), Math.max(4, r.h + 2 * g));
    }
    if (this.storeTele) this.drawStore();
    if (this.hover && this.blocks.includes(this.hover.B)) {
      const r = this.cellRect(this.hover.B, this.hover.k);
      ctx.strokeStyle = css(T.ink); ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3); ctx.setLineDash([]);
    }
    if (this.stale) { ctx.fillStyle = css(T['paper-1'], 0.6); ctx.fillRect(0, 0, this.W, this.H); }
    if (this.onDrawn) this.onDrawn(this.summary());
  }

  makeHatch() {
    const T = this.T, c = document.createElement('canvas'); c.width = c.height = 7;
    const g = c.getContext('2d');
    g.fillStyle = css(T['paper-3']); g.fillRect(0, 0, 7, 7);
    g.strokeStyle = css(T['rule-strong']); g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(-1, 8); g.lineTo(8, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(6, 8); g.lineTo(8, 6); g.stroke();
    return this.ctx.createPattern(c, 'repeat');
  }

  /** [name, shape and kind, alias] */
  labelText(B) {
    const A = B.A;
    const lab = this.opts.labels ? this.opts.labels() : { types: true, fields: true };
    const shape = A.kind === 'matrix' ? `${A.rows} × ${A.cols}` : B.field ? `${B.rows} × ${B.cols} plate` : `${A.rows}`;
    const extra = [shape, lab.types && A.type === 'int' ? 'whole numbers' : null, lab.types && A.mode === 'scratch' ? 'scratch' : A.mode === 'out' ? 'out' : A.mode === 'in' ? 'read-only' : null,
      A.mask ? `${A.mask} triangle only` : null].filter(Boolean).join(' · ');
    const al = this.alias.get(A.name);
    return [A.name, extra, al ? `as ${al}` : ''];
  }

  drawLabel(B, D) {
    const ctx = this.ctx, T = this.T;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    let x = B.x;
    const y = B.y - 8;
    const [name, extra, al] = this.labelText(B);
    ctx.save();
    ctx.beginPath(); ctx.rect(B.x - 2, B.y - LABEL_H, Math.max(B.bw, this.W - PAD - B.x) + 2, LABEL_H); ctx.clip();
    ctx.font = `600 15px ${T.mono}`; ctx.fillStyle = css(T.ink); ctx.fillText(name, x, y); x += ctx.measureText(name).width + 8;
    ctx.font = `400 13.5px ${T.ui}`; ctx.fillStyle = css(T['ink-3']);
    ctx.fillText(extra, x, y); x += ctx.measureText(extra).width + 8;
    if (al) { ctx.fillStyle = css(T.teal); ctx.fillText(al, x, y); x += ctx.measureText(al).width + 8; }
    if (this.view === 'drift' && D && D.diverged) { ctx.fillStyle = css(T['ink-2']); ctx.fillText(`${D.diverged} hatched`, x, y); }
    ctx.restore();
  }

  cellRect(B, k) {
    const A = B.A;
    let r, c;
    if (A.kind === 'matrix') { r = Math.floor(k / A.cols); c = k % A.cols; }
    else if (B.mode === 'num') { r = B.flat ? 0 : k; c = B.flat ? k : 0; }
    else { r = Math.floor(k / B.cols); c = k % B.cols; }
    if (B.mode === 'num') return { x: B.x + c * B.cw, y: B.y + r * B.ch, w: B.cw - CELL_GAP, h: B.ch - CELL_GAP };
    return { x: B.x + c * B.cs, y: B.y + r * B.cs, w: B.cs, h: B.cs };
  }

  /** fill for a cell: null = hatched (diverged); undefined = plain paper */
  cellColor(D, k, heat) {
    const T = this.T, v = D.vals[k];
    if (this.view === 'drift') {
      const t = driftT(D.dr[k], this.p);
      if (Number.isNaN(t)) return null;
      return t <= 0 ? undefined : ramp(T.drift, t);
    }
    if (this.view === 'log') {
      if (v === 0) return undefined;
      const l = Math.log10(Math.abs(v));
      return ramp(T.log, this.glmax > this.glmin ? 0.08 + 0.92 * (l - this.glmin) / (this.glmax - this.glmin) : 0.6);
    }
    if (!heat || v === 0 || !D.vmax) return undefined;
    // VALUE on a heat map: size as teal for positive, as ink for negative
    return lerp(T['paper-2'], v > 0 ? T.teal : T['ink-2'], 0.9 * Math.sqrt(Math.min(1, Math.abs(v) / D.vmax)));
  }

  drawNumeric(B, D) {
    const ctx = this.ctx, A = B.A, T = this.T;
    ctx.font = `500 ${B.fs}px ${T.mono}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const isInt = A.type === 'int';
    for (let r = 0; r < B.rows; r++) for (let c = 0; c < B.cols; c++) {
      const k = A.kind === 'matrix' ? r * A.cols + c : B.flat ? c : r;
      if (D.ex && !D.ex[k]) continue;                    // outside the mask: no cell
      const { x, y, w, h } = this.cellRect(B, k);
      const key = `${A.name}:${k}`;
      const col = isInt ? undefined : this.cellColor(D, k, false);
      let ink = isInt ? T['ink-2'] : T.ink;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 3);
      if (this.marks.has(key)) {                         // the cell a faulting statement touched
        ctx.fillStyle = css(T.fail); ctx.fill(); ink = [255, 253, 246];
      } else if (col === null) { ctx.fillStyle = this.hatch; ctx.fill(); ink = T['ink-2']; }
      else if (col === undefined) {
        ctx.fillStyle = css(T['paper-2']); ctx.fill();
        ctx.strokeStyle = css(T.rule); ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3); ctx.stroke();
      } else {
        const fill = [col[0], col[1], col[2]];
        ctx.fillStyle = css(fill); ctx.fill();
        ink = lum(fill) > 0.5 ? [30, 43, 43] : [255, 253, 246];
        const t = driftT(D.dr[k], this.p);
        if (this.view === 'drift' && t >= 0.75) {        // second, non-colour channel: a notched corner
          const n = t >= 1 ? 9 : 7;
          ctx.fillStyle = css(ink); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + n, y); ctx.lineTo(x, y + n); ctx.closePath(); ctx.fill();
        }
      }
      if (this.writes.has(key)) {                        // written: an outer ring with a paper gap
        ctx.strokeStyle = css(T.wr); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, 4); ctx.stroke();
      }
      if (this.reads.has(key)) {                         // read: an inner ring (a cell can be both)
        ctx.strokeStyle = css(T.rd); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 3); ctx.stroke();
      }
      const i = A.kind === 'matrix' ? r : k, j = A.kind === 'matrix' ? c : 0;     // 0-based; a vector lying flat runs along c
      ctx.fillStyle = css(ink);
      ctx.fillText(A.text(i, j).replace('-', '−'), x + w - (B.fs >= 14 ? 8 : 5), y + h / 2 + 1);
    }
    ctx.textAlign = 'left';
  }

  drawHeat(B, D) {
    const ctx = this.ctx, A = B.A, T = this.T;
    const rows = B.rows, cols = B.cols;
    let img = this.heatCache.get(A.name + this.view);
    if (!img) {
      this.heatCanvases = this.heatCanvases || new Map();
      let hc = this.heatCanvases.get(A.name);
      if (!hc || hc.canvas.width !== cols || hc.canvas.height !== rows) {
        const c = document.createElement('canvas'); c.width = cols; c.height = rows;
        const g0 = c.getContext('2d');
        hc = { canvas: c, g: g0, id: g0.createImageData(cols, rows) };
        this.heatCanvases.set(A.name, hc);
      }
      const px = hc.id.data;
      const diverged = [];
      const paper = T['paper-2'], off = T['paper-1'];
      for (let k = 0; k < rows * cols; k++) {
        const o = k * 4;
        if (k >= D.N) { px[o + 3] = 0; continue; }
        let col = D.ex && !D.ex[k] ? off : A.type === 'int' && this.view === 'drift' ? paper : this.cellColor(D, k, true);
        if (col === null) { diverged.push(k); col = T['paper-3']; } else if (col === undefined) col = paper;
        px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
      }
      hc.g.putImageData(hc.id, 0, 0);
      img = { canvas: hc.canvas, diverged };
      this.heatCache.set(A.name + this.view, img);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img.canvas, B.x, B.y, cols * B.cs, rows * B.cs);
    if (img.diverged.length && B.cs >= 3) {
      ctx.fillStyle = this.hatch;
      for (const k of img.diverged) { const r = this.cellRect(B, k); ctx.fillRect(r.x, r.y, r.w, r.h); }
    }
    ctx.strokeStyle = css(T['rule-strong']); ctx.lineWidth = 1;
    ctx.strokeRect(B.x - 0.5, B.y - 0.5, cols * B.cs + 1, rows * B.cs + 1);
  }

  // ------------------------------------------------------------- hover
  hit(mx, my) {
    for (const B of this.blocks) {
      if (mx < B.x || my < B.y || mx >= B.x + B.w || my >= B.y + B.h) continue;
      const A = B.A;
      let k;
      if (B.mode === 'num') {
        const c = Math.floor((mx - B.x) / B.cw), r = Math.floor((my - B.y) / B.ch);
        k = A.kind === 'matrix' ? r * A.cols + c : B.flat ? c : r;
      } else {
        const c = Math.floor((mx - B.x) / B.cs), r = Math.floor((my - B.y) / B.cs);
        k = r * B.cols + c;
      }
      if (k < 0 || k >= A.rows * A.cols) return null;
      return { B, k };
    }
    return null;
  }

  onMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const h = this.hit(e.clientX - rect.left, e.clientY - rect.top);
    const tt = this.tooltip;
    if (!h) { if (this.hover) { this.hover = null; this.request(); } tt.hidden = true; return; }
    if (!this.hover || this.hover.B !== h.B || this.hover.k !== h.k) { this.hover = h; this.request(); }
    const A = h.B.A, k = h.k;
    const D = this.data.get(A.name);
    let i, j, label;
    // indices as the order code writes them: 0-based, x[0], A[2, 0]
    if (A.kind === 'matrix') { i = Math.floor(k / A.cols); j = k % A.cols; label = `${A.name}[${i}, ${j}]`; }
    else { i = k; j = 0; label = `${A.name}[${i}]`; if (h.B.field) label += `   (row ${Math.floor(k / h.B.cols)}, column ${k % h.B.cols})`; }
    tt.innerHTML = `<div class="tt-h">${label}</div>` + (A.exists(i, j)
      ? cellRows(A.text(i, j), A.type, D.sh[k], D.dr[k], this.p)
      : '<div class="tt-note">Not stored. Reading this cell stops the machine.</div>');
    tt.hidden = false;
    placeTooltip(tt, e);
  }

  /** summary for the legend: max drift over all arrays, diverged count */
  summary() {
    let dmax = 0, diverged = 0, lmin = Infinity, lmax = -Infinity;
    for (const D of this.data.values()) {
      if (D.dmax > dmax) dmax = D.dmax; diverged += D.diverged;
      if (D.lmin < lmin) lmin = D.lmin; if (D.lmax > lmax) lmax = D.lmax;
    }
    return { dmax, diverged, lmin, lmax, large: this.large };
  }
}

/** Tooltip rows for one number: stored value, the unrounded run, drift in words. */
export function cellRows(text, type, shadow, drift, p) {
  const row = (a, b) => `<div class="tt-r"><span>${a}</span><span>${b}</span></div>`;
  if (type === null) return '<div class="tt-note">No value yet.</div>';
  if (type !== 'real') return row('stored', text) + row('', 'whole number: never rounded');
  return row('stored', text.replace('-', '−'))
    + row('in double precision', fmtShadow(shadow).replace('-', '−'))
    + row('drift', Number.isNaN(drift) ? 'cannot be measured' : drift === 0 ? 'none' : fmtNum(drift, 2))
    + row('digits that agree', digitsOk(drift, p))
    + (Number.isNaN(drift) ? '<div class="tt-note">The unrounded run did not produce a number here, so there is nothing to compare with. The machine itself carried on.</div>' : '');
}

export function placeTooltip(tt, e) {
  const x = Math.min(e.clientX + 14, window.innerWidth - tt.offsetWidth - 8);
  const y = Math.min(e.clientY + 14, window.innerHeight - tt.offsetHeight - 8);
  tt.style.left = x + 'px'; tt.style.top = y + 'px';
}
