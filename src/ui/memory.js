// memory.js — the memory panel: every memory array drawn on one canvas.
// Small arrays show their exact digits; large ones become heat maps; vectors
// flagged as fields are drawn as images. Views: VALUE, DRIFT, LOG.
import { fp } from '../engine/index.js';
import { fmtShadow, fmtSci, digitsOk } from './format.js';

const NUMERIC_MAX = 12;        // rows/cols up to this show digits
const VEC_NUMERIC_MAX = 16;    // vectors up to this length show digits (as columns)
const LABEL_H = 17;
const GAP_X = 18, GAP_Y = 12, PAD = 10;
const FLASH_MS = 520;

const C = {
  bg: [10, 12, 11], cell: [17, 22, 21], rule: '#23302c', rule2: '#36463f',
  text: '#d9d3c1', dim: '#5a6660', label: '#a9a492', muted: '#6f7a73',
  amber: [242, 169, 59], teal: [69, 208, 189], red: [255, 91, 74],
};

// ---------------------------------------------------------------- colour maps
// colours are returned in a shared scratch triple (no allocation per cell): use them at once
const TMP = [0, 0, 0];
function lerp(a, b, t) { TMP[0] = a[0] + (b[0] - a[0]) * t; TMP[1] = a[1] + (b[1] - a[1]) * t; TMP[2] = a[2] + (b[2] - a[2]) * t; return TMP; }
function ramp(stops, t) {
  if (!(t >= 0)) t = 0; if (t > 1) t = 1;
  for (let k = 1; k < stops.length; k++) {
    if (t <= stops[k][0]) { const [t0, c0] = stops[k - 1], [t1, c1] = stops[k]; return lerp(c0, c1, (t - t0) / (t1 - t0 || 1)); }
  }
  return stops[stops.length - 1][1];
}
// drift: exact → dark; one rounding → dim teal; half the digits → amber; none → red
const DRIFT_STOPS = [[0, [22, 38, 35]], [0.25, [24, 78, 70]], [0.5, [150, 118, 40]], [0.72, [235, 140, 40]], [0.9, [255, 80, 50]], [1, [255, 40, 60]]];
const LOG_STOPS = [[0, [20, 30, 48]], [0.3, [30, 90, 110]], [0.6, [69, 180, 160]], [0.85, [235, 170, 70]], [1, [255, 236, 190]]];

export function driftT(d, p) {
  if (d === 0) return -1;                        // exact
  if (Number.isNaN(d)) return NaN;
  return Math.max(0.02, Math.min(1, (Math.log10(d) + p) / p));
}
export function driftColor(d, p) {
  const t = driftT(d, p);
  if (t < 0) return C.cell;
  return ramp(DRIFT_STOPS, t);
}
export const driftLegendCSS = () => `linear-gradient(90deg, ${DRIFT_STOPS.map(([t, c]) => `rgb(${c.map(Math.round)}) ${t * 100}%`).join(', ')})`;
export const logLegendCSS = () => `linear-gradient(90deg, ${LOG_STOPS.map(([t, c]) => `rgb(${c.map(Math.round)}) ${t * 100}%`).join(', ')})`;
export const valueLegendCSS = () => `linear-gradient(90deg, rgb(69,208,189), rgb(17,22,21) 50%, rgb(242,169,59))`;

function valueColor(v, vmax, strong) {
  if (v === 0 || !vmax) return C.cell;
  const a = Math.sqrt(Math.min(1, Math.abs(v) / vmax));
  const c = v > 0 ? C.amber : C.teal;
  return lerp(C.cell, c, (strong ? 0.85 : 0.32) * a);
}
function logColor(v, lo, hi) {
  if (v === 0) return [8, 10, 10];
  const l = Math.log10(Math.abs(v));
  const t = hi > lo ? (l - lo) / (hi - lo) : 1;
  return ramp(LOG_STOPS, t);
}
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

// ---------------------------------------------------------------- cell data
/** Read an array once: values, shadows, drift, existence, plus summary stats. */
function readArray(A, p, prev) {
  const b = A.buf, N = b.size ?? b.rows * b.cols;
  const reuse = prev && prev.N === N;
  const vals = reuse ? prev.vals : new Float64Array(N), sh = reuse ? prev.sh : new Float64Array(N), dr = reuse ? prev.dr : new Float64Array(N);
  const ex = b.exists || null;
  let vmax = 0, smax = 0, lmin = Infinity, lmax = -Infinity, dmax = 0, diverged = 0;
  for (let k = 0; k < N; k++) {
    if (ex && !ex[k]) continue;
    let v, s;
    if (b.isReal) { v = b.m[k] === 0 ? 0 : fp.toNumber({ m: b.m[k], e: b.e[k] }); s = b.s[k]; } else { v = b.iv[k]; s = v; }
    vals[k] = v; sh[k] = s;
    const av = Math.abs(v);
    if (av > vmax) vmax = av;
    if (av > 0) { const l = Math.log10(av); if (l < lmin) lmin = l; if (l > lmax) lmax = l; }
    if (Number.isFinite(s)) { const as = Math.abs(s); if (as > smax) smax = as; }
  }
  const floor = 10 ** -p * smax;
  for (let k = 0; k < N; k++) {
    if (ex && !ex[k]) { dr[k] = 0; continue; }
    if (!b.isReal) { dr[k] = 0; continue; }
    const s = sh[k], v = vals[k];
    if (!Number.isFinite(s)) { dr[k] = NaN; diverged++; continue; }
    const den = Math.max(Math.abs(s), floor);
    const d = den === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - s) / den;
    dr[k] = d;
    if (d > dmax) dmax = d;
  }
  return { vals, sh, dr, ex, vmax, lmin, lmax, dmax, diverged, N };
}

function textLen(A, p) {
  let L = p + 2;
  if (A.rows * A.cols > 400) return L;
  for (let i = 1; i <= A.rows; i++) for (let j = 1; j <= A.cols; j++) L = Math.max(L, A.text(i, j).length);
  return Math.min(L, p + 8);
}

// ---------------------------------------------------------------- the panel
export class MemoryPanel {
  constructor(host, tooltip) {
    this.host = host;
    this.tooltip = tooltip;
    this.canvas = document.createElement('canvas');
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.view = 'value';
    this.arrays = [];
    this.p = 3;
    this.alias = new Map();
    this.flashes = new Map();   // key -> { t, kind }
    this.blocks = [];
    this.data = new Map();
    this.dirty = true;
    this.hover = null;
    this.stale = false;
    this.offscreen = document.createElement('canvas');
    this.hatch = null;
    this.ro = new ResizeObserver(() => { this.layoutDirty = true; this.request(); });
    this.ro.observe(host);
    this.canvas.addEventListener('mousemove', (e) => this.onMove(e));
    this.canvas.addEventListener('mouseleave', () => { this.hover = null; this.tooltip.hidden = true; });
    this.raf = 0;
  }

  setView(v) { this.view = v; this.heatCache = new Map(); this.dirty = true; this.request(); }

  /** arrays: MemArray[]; alias: Map(memName -> 'U in backsolve') */
  setData(arrays, p, alias = new Map(), opts = {}) {
    const shapeKey = arrays.map((a) => `${a.name}:${a.rows}x${a.cols}`).join(',');
    if (shapeKey !== this.shapeKey) { this.layoutDirty = true; this.shapeKey = shapeKey; this.flashes.clear(); }
    // new MemArray objects (a fresh run): rebind the blocks
    if (arrays.length !== this.arrays.length || arrays.some((a, i) => a !== this.arrays[i])) this.layoutDirty = true;
    const same = opts.key !== undefined && opts.key === this.dataKey && !this.layoutDirty;
    this.dataKey = opts.key;
    this.arrays = arrays; this.p = p; this.alias = alias;
    this.stale = !!opts.stale;
    if (!same) this.dataDirty = true;
    this.dirty = true;
    this.request();
  }

  /** access: { reads, writes } from state().access */
  flash(access) {
    if (!access) return;
    const t = performance.now();
    for (const r of access.reads || []) { const k = `${r.array}:${r.index}`; const f = this.flashes.get(k); if (!f || f.kind !== 'w' || t - f.t > 60) this.flashes.set(k, { t, kind: 'r' }); }
    for (const w of access.writes || []) this.flashes.set(`${w.array}:${w.index}`, { t, kind: 'w' });
    this.dirty = true;
    this.request();
  }
  /** persistent red outlines (cells involved in a fault) */
  setMarks(list) { this.marks = new Set(list.map((r) => `${r.array}:${r.index}`)); this.dirty = true; this.request(); }

  clearFlashes() { this.flashes.clear(); this.dirty = true; this.request(); }

  request() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  // ------------------------------------------------------------- layout
  layout() {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    this.W = W; this.H = H;
    this.canvas.width = Math.max(1, W * dpr); this.canvas.height = Math.max(1, H * dpr);
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.layoutDirty = false;
    if (!this.arrays.length) { this.blocks = []; return; }

    // numeric font: the largest that lets every block fit, width and height
    const ctx = this.ctx;
    const family = getComputedStyle(document.body).fontFamily;
    const makePlan = () => this.arrays.map((A) => {
      const field = A.decl && A.decl.display && A.decl.display.field;
      const isVec = A.kind === 'vector';
      if (field && isVec && field[0] * field[1] === A.rows) return { A, mode: 'heat', rows: field[0], cols: field[1], field: true };
      if (isVec) return A.rows <= VEC_NUMERIC_MAX ? { A, mode: 'num', rows: A.rows, cols: 1, vec: true } : { A, mode: 'heat', rows: 1, cols: A.rows, strip: true };
      return A.rows <= NUMERIC_MAX && A.cols <= NUMERIC_MAX ? { A, mode: 'num', rows: A.rows, cols: A.cols } : { A, mode: 'heat', rows: A.rows, cols: A.cols };
    });
    const tl = new Map(this.arrays.map((A) => [A.name, textLen(A, this.p)]));
    const fit = (plan, fsz) => {
      ctx.font = `${fsz}px ${family}`;
      const cw = ctx.measureText('0').width;
      for (const pl of plan) if (pl.mode === 'num') { pl.tl = tl.get(pl.A.name); pl.cw = Math.ceil(cw * pl.tl + 7); pl.ch = Math.round(fsz * 1.55); pl.fs = fsz; }
      return plan.every((pl) => pl.mode !== 'num' || pl.cw * pl.cols + 2 * PAD <= W);
    };
    const place = (plan, cell) => {
      let x = PAD, y = PAD, rowH = 0;
      const blocks = [];
      for (const pl of plan) {
        let w, h, cs = 0, rows = pl.rows, cols = pl.cols;
        if (pl.mode === 'num') { w = pl.cw * cols; h = pl.ch * rows; }
        else {
          if (pl.strip) {  // long vector: a band of cells, wrapped into rows
            cs = Math.max(1, Math.min(cell, 14));
            const per = Math.max(1, Math.floor((W - 2 * PAD) / cs));
            cols = Math.min(pl.A.rows, per); rows = Math.ceil(pl.A.rows / cols);
          } else cs = Math.max(1, Math.min(pl.field ? 2 * cell : cell, Math.floor((W - 2 * PAD) / cols)));
          w = cs * cols; h = cs * rows;
        }
        const bw = Math.max(w, labelW(pl)), bh = h + LABEL_H;
        if (x > PAD && x + bw > W - PAD) { x = PAD; y += rowH + GAP_Y; rowH = 0; }
        blocks.push({ ...pl, x, y: y + LABEL_H, w, h, cs, rows, cols, bw: Math.max(bw, Math.min(W - PAD - x, w)) });
        x += bw + GAP_X; rowH = Math.max(rowH, bh);
      }
      return { blocks, height: y + rowH + PAD };
    };
    const labelW = (pl) => { ctx.font = `11px ${family}`; return ctx.measureText(this.labelText(pl).join('       ')).width + 8; };
    let res = null;
    for (let fs = 18; fs >= 9; fs--) {
      const plan = makePlan();
      if (!fit(plan, fs) && fs > 9) continue;
      for (const pl of plan) if (pl.mode === 'num' && pl.cw * pl.cols + 2 * PAD > W) { pl.mode = 'heat'; if (pl.vec) { pl.rows = 1; pl.cols = pl.A.rows; pl.strip = true; } }
      let cell = 22;
      res = place(plan, cell);
      while (res.height > H && cell > 1) { cell = cell > 6 ? cell - 2 : cell - 1; res = place(plan, cell); }
      if (res.height <= H) break;
    }
    this.blocks = res.blocks;
    this.contentH = res.height;
    if (res.height > H) {
      // still too tall (many numeric arrays): let the host scroll
      this.H = res.height;
      this.canvas.height = res.height * dpr; this.canvas.style.height = res.height + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.host.style.overflowY = 'auto';
    } else this.host.style.overflowY = 'hidden';
  }

  // ------------------------------------------------------------- drawing
  draw() {
    if (this.layoutDirty) { this.layout(); this.dataDirty = true; }
    if (this.dataDirty) {
      // a cell's text grew past its column (e.g. 1.23e-5): lay out again
      if (this.blocks.some((B) => B.mode === 'num' && textLen(B.A, this.p) > B.tl)) this.layout();
      const old = this.data || new Map();
      this.data = new Map(this.arrays.map((A) => [A.name, readArray(A, this.p, old.get(A.name))])); this.dataDirty = false; this.heatCache = new Map();
      const sum = this.summary(); this.glmin = sum.lmin; this.glmax = sum.lmax;   // one LOG scale for every array
    }
    const ctx = this.ctx, now = performance.now();
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.arrays.length) {
      ctx.fillStyle = C.muted; ctx.font = `12px ${getComputedStyle(document.body).fontFamily}`;
      ctx.fillText('no memory: step the program to load a deck', PAD, PAD + 14);
      return;
    }
    if (!this.hatch) this.hatch = this.makeHatch();
    let flashing = false;
    for (const B of this.blocks) {
      const D = this.data.get(B.A.name);
      this.drawLabel(B, D);
      if (B.mode === 'num') this.drawNumeric(B, D); else this.drawHeat(B, D);
    }
    // flashes on top
    for (const [key, f] of this.flashes) {
      const age = now - f.t;
      if (age > FLASH_MS) { this.flashes.delete(key); continue; }
      flashing = true;
      const [name, idx] = key.split(':');
      const B = this.blocks.find((b) => b.A.name === name);
      if (!B) continue;
      const r = this.cellRect(B, +idx);
      if (!r) continue;
      const a = 1 - age / FLASH_MS;
      const col = f.kind === 'w' ? C.amber : C.teal;
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(f.kind === 'w' ? 0.45 : 0.28) * a})`;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      if (r.w >= 4) {
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.95 * a})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5);
      }
    }
    if (this.marks && this.marks.size) {
      ctx.save(); ctx.setLineDash([3, 2]); ctx.strokeStyle = '#ff5b4a'; ctx.lineWidth = 2;
      for (const key of this.marks) {
        const [name, idx] = key.split(':');
        const B = this.blocks.find((b) => b.A.name === name);
        const r = B && this.cellRect(B, +idx);
        if (r) ctx.strokeRect(r.x + 1, r.y + 1, Math.max(2, r.w - 2), Math.max(2, r.h - 2));
      }
      ctx.restore();
    }
    if (this.hover) this.drawHover();
    if (this.stale) { ctx.fillStyle = 'rgba(10,12,11,0.55)'; ctx.fillRect(0, 0, this.W, this.H); }
    if (flashing) this.request();
    if (this.onDrawn) this.onDrawn(this.summary());
  }

  makeHatch() {
    const c = document.createElement('canvas'); c.width = c.height = 6;
    const g = c.getContext('2d');
    g.fillStyle = '#2a0d12'; g.fillRect(0, 0, 6, 6);
    g.strokeStyle = '#ff3b5c'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(-1, 7); g.lineTo(7, -1); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(5, 7); g.lineTo(7, 5); g.stroke();
    return this.ctx.createPattern(c, 'repeat');
  }

  labelText(B) {
    const A = B.A;
    const shape = A.kind === 'matrix' ? `${A.rows}×${A.cols}` : B.field ? `${B.rows}×${B.cols} field` : `${A.rows}`;
    const extra = [shape, A.type === 'int' ? 'int' : null, A.mode, A.mask ? `${A.mask} only` : null].filter(Boolean).join(' · ');
    const al = this.alias.get(A.name);
    return [A.name, extra, al ? `as ${al}` : ''];
  }

  drawLabel(B, D) {
    const ctx = this.ctx;
    ctx.font = `11px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textBaseline = 'alphabetic';
    let x = B.x;
    const y = B.y - 5;
    const [name, extra, al] = this.labelText(B);
    ctx.save();
    ctx.beginPath(); ctx.rect(B.x - 2, B.y - LABEL_H, B.bw + 2, LABEL_H); ctx.clip();
    ctx.fillStyle = '#f2a93b'; ctx.fillText(name, x, y); x += ctx.measureText(name).width + 7;
    ctx.fillStyle = C.muted;
    ctx.fillText(extra, x, y); x += ctx.measureText(extra).width + 7;
    if (al) { ctx.fillStyle = '#45d0bd'; ctx.fillText(al, x, y); x += ctx.measureText(al).width + 7; }
    if (this.view === 'drift' && D && D.diverged) { ctx.fillStyle = '#ff5b4a'; ctx.fillText(`${D.diverged} diverged`, x, y); }
    ctx.restore();
  }

  cellRect(B, k) {
    const A = B.A;
    let r, c;
    if (A.kind === 'matrix') { r = Math.floor(k / A.cols); c = k % A.cols; }
    else if (B.mode === 'num') { r = k; c = 0; }
    else { r = Math.floor(k / B.cols); c = k % B.cols; }
    if (B.mode === 'num') return { x: B.x + c * B.cw, y: B.y + r * B.ch, w: B.cw, h: B.ch };
    return { x: B.x + c * B.cs, y: B.y + r * B.cs, w: B.cs, h: B.cs };
  }

  cellColor(D, k) {
    const v = D.vals[k], p = this.p;
    if (this.view === 'drift') { const d = D.dr[k]; if (Number.isNaN(d)) return null; return driftColor(d, p); }
    if (this.view === 'log') return logColor(v, this.glmin, this.glmax);
    return valueColor(v, D.vmax, false);
  }

  drawNumeric(B, D) {
    const ctx = this.ctx, A = B.A;
    ctx.font = `${B.fs}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let r = 0; r < B.rows; r++) for (let c = 0; c < B.cols; c++) {
      const k = A.kind === 'matrix' ? r * A.cols + c : r;
      const x = B.x + c * B.cw, y = B.y + r * B.ch;
      if (D.ex && !D.ex[k]) {
        ctx.strokeStyle = '#1a2321'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 4, y + B.ch - 4); ctx.lineTo(x + B.cw - 4, y + 4); ctx.stroke();
        continue;
      }
      const col = this.cellColor(D, k);
      if (col === null) { ctx.fillStyle = this.hatch; ctx.fillRect(x + 1, y + 1, B.cw - 2, B.ch - 2); }
      else { ctx.fillStyle = rgb(col); ctx.fillRect(x + 1, y + 1, B.cw - 2, B.ch - 2); }
      const i = A.kind === 'matrix' ? r + 1 : r + 1, j = A.kind === 'matrix' ? c + 1 : 1;
      const t = A.text(i, j);
      const bright = col && lum(col) > 0.45;
      ctx.fillStyle = bright ? '#0a0c0b' : (D.vals[k] === 0 ? C.dim : C.text);
      if (col === null) ctx.fillStyle = '#ffd0d6';
      ctx.fillText(t, x + B.cw - 5, y + B.ch / 2 + 1);
    }
    // frame: matrix brackets
    ctx.strokeStyle = C.rule2; ctx.lineWidth = 1;
    const x0 = B.x - 3.5, x1 = B.x + B.w + 3.5, y0 = B.y + 0.5, y1 = B.y + B.h - 0.5;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0); ctx.lineTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x0 + 4, y1);
    ctx.moveTo(x1 - 4, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1 - 4, y1);
    ctx.stroke();
    ctx.textAlign = 'left';
  }

  drawHeat(B, D) {
    const ctx = this.ctx, A = B.A;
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
      const oc = hc.canvas, g = hc.g, id = hc.id;
      const px = id.data;
      const diverged = [];
      for (let k = 0; k < rows * cols; k++) {
        const o = k * 4;
        if (k >= D.N) { px[o + 3] = 0; continue; }
        if (D.ex && !D.ex[k]) { px[o] = 12; px[o + 1] = 15; px[o + 2] = 14; px[o + 3] = 255; continue; }
        let col;
        if (this.view === 'value') col = valueColor(D.vals[k], D.vmax, true);
        else col = this.cellColor(D, k);
        if (col === null) { diverged.push(k); col = [255, 59, 92]; }
        px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
      }
      g.putImageData(id, 0, 0);
      img = { canvas: oc, diverged };
      this.heatCache.set(A.name + this.view, img);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img.canvas, B.x, B.y, cols * B.cs, rows * B.cs);
    if (img.diverged.length && B.cs >= 3) {
      ctx.fillStyle = this.hatch;
      for (const k of img.diverged) { const r = this.cellRect(B, k); ctx.fillRect(r.x, r.y, r.w, r.h); }
    }
    ctx.strokeStyle = C.rule2; ctx.lineWidth = 1;
    ctx.strokeRect(B.x - 1.5, B.y - 1.5, cols * B.cs + 3, rows * B.cs + 3);
  }

  drawHover() {
    const { B, k } = this.hover;
    if (!this.blocks.includes(B)) return;
    const r = this.cellRect(B, k);
    const ctx = this.ctx;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
  }

  // ------------------------------------------------------------- hover
  hit(mx, my) {
    for (const B of this.blocks) {
      if (mx < B.x || my < B.y || mx >= B.x + B.w || my >= B.y + B.h) continue;
      const A = B.A;
      let k;
      if (B.mode === 'num') {
        const c = Math.floor((mx - B.x) / B.cw), r = Math.floor((my - B.y) / B.ch);
        k = A.kind === 'matrix' ? r * A.cols + c : r;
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
    if (A.kind === 'matrix') { i = Math.floor(k / A.cols) + 1; j = k % A.cols + 1; label = `${A.name}[${i}, ${j}]`; }
    else { i = k + 1; j = 1; label = `${A.name}[${i}]`; if (h.B.field) label += `   (row ${Math.floor(k / h.B.cols) + 1}, col ${k % h.B.cols + 1})`; }
    const rows = [];
    if (!A.exists(i, j)) rows.push(['', 'not stored (outside the mask)']);
    else {
      rows.push(['machine', A.text(i, j)]);
      if (A.type === 'real') {
        rows.push(['shadow', fmtShadow(D.sh[k])]);
        const d = D.dr[k];
        rows.push(['drift', Number.isNaN(d) ? 'diverged' : fmtSci(d, 2)]);
        rows.push(['digits held', digitsOk(d, this.p)]);
      } else rows.push(['type', 'int']);
    }
    tt.innerHTML = `<div class="tt-h">${label}</div>` + rows.map(([a, b]) => `<div class="tt-r"><span>${a}</span><span>${b}</span></div>`).join('')
      + (Number.isNaN(D.dr[k]) ? '<div class="tt-note">The unrounded twin of this program produced a non-number here; the machine itself carried on.</div>' : '');
    tt.hidden = false;
    const x = Math.min(e.clientX + 14, window.innerWidth - tt.offsetWidth - 8);
    const y = Math.min(e.clientY + 14, window.innerHeight - tt.offsetHeight - 8);
    tt.style.left = x + 'px'; tt.style.top = y + 'px';
  }

  /** summary for the legend: max drift over all arrays, diverged count */
  summary() {
    let dmax = 0, diverged = 0, lmin = Infinity, lmax = -Infinity;
    for (const D of this.data.values()) {
      if (D.dmax > dmax) dmax = D.dmax; diverged += D.diverged;
      if (D.lmin < lmin) lmin = D.lmin; if (D.lmax > lmax) lmax = D.lmax;
    }
    return { dmax, diverged, lmin, lmax };
  }
}
