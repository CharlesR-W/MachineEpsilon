// arrays-map.js — a large array of the Frames stage as a map: one small rectangle per entry, coloured by
// sign and size (or by drift), with the loop's cut lines and what the shown step read and wrote laid over
// it. The entries are painted once per memory into a 1-pixel-per-entry image and scaled up, so a
// 144 × 144 array redraws (pointer, highlight) in well under a millisecond.
import { partRect } from '../frames-adapter.js';

const hex = (s) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s).trim()); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The theme's colours as [r, g, b]; read again when the theme changes. */
export function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  const T = { key: document.documentElement.dataset.theme || 'light' };
  for (const k of ['paper-1', 'paper-2', 'paper-3', 'rule', 'rule-strong', 'ink', 'ink-2', 'ink-3', 'teal', 'teal-line', 'plate', 'rd', 'wr', 'd1', 'd2', 'd3', 'd4', 'd5']) T[k] = hex(cs.getPropertyValue(`--${k}`));
  T.drift = [T.d1, T.d2, T.d3, T.d4, T.d5];
  return T;
}
export const css = rgba;
export const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

export const DECADES = 6;
/**
 * Value colour: positive entries towards green, negative towards umber, darker for larger magnitude on a log
 * scale from DECADES powers of ten below `vmax` (the array's largest real entry) up to vmax. Exact zero: null
 * (plain paper). Entries too small for the scale keep a faint tint, so they never read as zero.
 */
export function valueColour(T, v, vmax) {
  if (!v || !vmax || !Number.isFinite(v)) return null;
  const t = Math.max(0, Math.min(1, 1 + Math.log10(Math.abs(v) / vmax) / DECADES));
  // dark paper makes the same mix far louder, so the dark theme stops sooner
  const [a, b] = T.key === 'dark' ? [0.1, 0.5] : [0.12, 0.68];
  return mix(T['paper-2'], v > 0 ? T.teal : T['ink-2'], a + b * t);
}
/** Working space not written yet: a fine hatch. */
export const hatchColour = (T, i, j) => ((i + j) % 4 === 0 ? mix(T['paper-3'], T['rule-strong'], 0.35) : T['paper-3']);
/** An entry that is not stored (outside a sparse pattern or a triangle; the mirror half of a half-stored matrix): flat and quiet. */
export const offColour = (T) => mix(T['paper-3'], T['rule'], 0.35);
/** A row marker that marks a row (empty markers are offColour). */
export const markColour = (T) => mix(T['paper-2'], T.teal, 0.45);

/** Loops over pairs cut at two positions, k and k2. */
export const PAIR_MODES = new Set(['pairs', 'pairRows', 'pairCols', 'pairVec']);
/**
 * The rows and columns a cut sets apart (drawn with gaps or lines either side): { rows, cols }. k2 is the
 * second row of a pair, or the column position of an array cut both ways by two nested loops.
 */
export function splitsOf(mode, k, k2 = k) {
  if (!mode || k === null || k === undefined) return { rows: [], cols: [] };
  const kk = k2 ?? k, two = kk === k ? [k] : [k, kk];
  switch (mode) {
    case 'both': return { rows: [k], cols: [kk] };
    case 'rows': case 'vec': return { rows: [k], cols: [] };
    case 'cols': return { rows: [], cols: [kk] };
    case 'pairs': return { rows: two, cols: two };
    case 'pairRows': case 'pairVec': return { rows: two, cols: [] };
    case 'pairCols': return { rows: [], cols: two };
    default: return { rows: [], cols: [] };
  }
}
/** The parts outlined at a cut: the one position, or both of a pair (and where they cross). */
export const markedParts = (mode) => (mode === 'pairs' ? ['here', 'there', 'cross'] : PAIR_MODES.has(mode) ? ['here', 'there'] : ['here']);
/** Swatches for the map key: negative large → small, then positive small → large. */
export function scaleSwatches(T, n = 4) {
  const ts = Array.from({ length: n }, (_, k) => k / (n - 1));
  const at = (t, sgn) => valueColour(T, sgn * 10 ** ((t - 1) * DECADES), 1);
  return { neg: ts.map((t) => at(1 - t, -1)), pos: ts.map((t) => at(t, 1)) };
}

/**
 * Drift colour from rel = |machine − unrounded| / the array's largest |entry|: nothing when exact, then the
 * warm ramp on a log scale from one rounding (10^-P) up to "no digit right" (rel ≥ 1).
 */
export function driftColour(T, rel, P) {
  if (!(rel > 0)) return rel === 0 ? null : T.d5;
  const t = Math.max(0, Math.min(1, (Math.log10(rel) + P) / P));
  const x = t * (T.drift.length - 1), n = Math.min(T.drift.length - 2, Math.floor(x));
  return mix(T.drift[n], T.drift[n + 1], x - n);
}

/** One canvas map. paint() is cheap; the entry image is rebuilt only when the memory or colouring changes. */
export class ArrayMap {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.img = null; this.imgKey = null; this.imgArr = null;
    this.off = document.createElement('canvas'); this.offCtx = this.off.getContext('2d');
  }
  /** Size in CSS pixels for arr with cells cw × ch. */
  layout(arr, cw, ch) {
    const w = Math.max(1, arr.c * cw), hgt = Math.max(1, arr.r * ch), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.w !== w || this.h !== hgt || this.dpr !== dpr) {
      Object.assign(this, { w, h: hgt, dpr });
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(hgt * dpr);
      this.canvas.style.width = w + 'px'; this.canvas.style.height = hgt + 'px';
    }
    this.cw = cw; this.ch = ch;
  }
  /** The entry under a pointer event, or null. */
  cellAt(e, arr) {
    const r = this.canvas.getBoundingClientRect();
    const j = Math.floor((e.clientX - r.left) / this.cw), i = Math.floor((e.clientY - r.top) / this.ch);
    return i >= 0 && j >= 0 && i < arr.r && j < arr.c ? { i, j } : null;
  }
  #entries(arr, colour, key) {
    if (this.imgArr === arr && this.imgKey === key) return;
    if (this.off.width !== arr.c || this.off.height !== arr.r) { this.off.width = Math.max(1, arr.c); this.off.height = Math.max(1, arr.r); this.img = null; }
    if (!this.img) this.img = this.offCtx.createImageData(Math.max(1, arr.c), Math.max(1, arr.r));
    const px = this.img.data;
    for (let i = 0, o = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++, o += 4) {
      const c = colour(i, j);
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
    this.offCtx.putImageData(this.img, 0, 0);
    this.imgArr = arr; this.imgKey = key;
  }
  /**
   * o: { arr, T, colour(i, j) → rgb, key (what the colouring depends on besides arr), cut: { mode, k, k2 } | null,
   *      reads: [rect], writes: [rect], changed: [[i, j]], hover: rect | null, cell: [i, j] | null, lit: [rect] }
   * A read or write rect with half: 'lower' | 'upper' (a half-stored matrix) is filled only on that half.
   */
  paint(o) {
    const { arr, T } = o, ctx = this.ctx, cw = this.cw, ch = this.ch;
    this.#entries(arr, o.colour, o.key);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.drawImage(this.off, 0, 0, arr.c, arr.r, 0, 0, this.w, this.h);
    const box = (r) => [r.c0 * cw, r.r0 * ch, (r.c1 - r.c0) * cw, (r.r1 - r.r0) * ch];
    const fill = (r, c, a) => {
      if (!(r.r1 > r.r0 && r.c1 > r.c0)) return;
      ctx.fillStyle = rgba(c, a);
      if (!r.half) { ctx.fillRect(...box(r)); return; }
      ctx.save(); this.#half(r.half, arr); ctx.clip(); ctx.fillRect(...box(r)); ctx.restore();
    };
    const stroke = (r, c, wdt, a = 1) => {
      if (!(r.r1 > r.r0 && r.c1 > r.c0)) return;
      const [x, y, w, hh] = box(r);
      ctx.strokeStyle = rgba(c, a); ctx.lineWidth = wdt; ctx.strokeRect(x + wdt / 2, y + wdt / 2, Math.max(0, w - wdt), Math.max(0, hh - wdt));
    };
    for (const r of o.reads || []) fill(r, T.rd, 0.22);
    for (const r of o.writes || []) fill(r, T.wr, 0.4);
    if (o.changed?.length) { ctx.fillStyle = rgba(T.wr, 0.55); for (const [i, j] of o.changed) ctx.fillRect(j * cw, i * ch, cw, ch); }
    // the cut: thin lines either side of the loop's current rows and columns (both rows of a pair), its parts outlined
    if (o.cut && o.cut.mode && o.cut.k !== null && o.cut.k !== undefined) {
      const { mode, k } = o.cut, k2 = o.cut.k2 ?? k, sp = splitsOf(mode, k, k2);
      ctx.fillStyle = rgba(T.ink, 0.55);
      for (const r of sp.rows) if (r < arr.r) for (const y of [r * ch, (r + 1) * ch]) if (y > 0 && y < this.h) ctx.fillRect(0, y - 0.5, this.w, 1);
      for (const c of sp.cols) if (c < arr.c) for (const x of [c * cw, (c + 1) * cw]) if (x > 0 && x < this.w) ctx.fillRect(x - 0.5, 0, 1, this.h);
      for (const part of markedParts(mode)) { const r = partRect(arr, mode, part, k, k2); if (r) stroke(r, T.ink, 1.5); }
    }
    for (const r of o.reads || []) stroke(r, T.rd, 1.5);
    for (const r of o.writes || []) stroke(r, T.wr, 1.5);
    for (const r of o.lit || []) { fill(r, T.teal, 0.16); stroke(r, T['teal-line'], 2.5); }
    if (o.hover) { fill(o.hover, T['teal-line'], 0.12); stroke(o.hover, T['teal-line'], 2); }
    if (o.cell) { const [i, j] = o.cell; ctx.strokeStyle = rgba(T.ink); ctx.lineWidth = 1; ctx.strokeRect(j * cw - 0.5, i * ch - 0.5, cw + 1, ch + 1); }
  }
  /** A path around the kept half of a half-stored matrix (lower: j ≤ i; upper: j ≥ i), cell edges as steps. */
  #half(which, arr) {
    const ctx = this.ctx, cw = this.cw, ch = this.ch, n = arr.r;
    ctx.beginPath();
    if (which === 'lower') {
      ctx.moveTo(0, 0);
      for (let i = 0; i < n; i++) { ctx.lineTo(Math.min(i + 1, arr.c) * cw, i * ch); ctx.lineTo(Math.min(i + 1, arr.c) * cw, (i + 1) * ch); }
      ctx.lineTo(0, n * ch);
    } else {
      ctx.moveTo(arr.c * cw, 0); ctx.lineTo(0, 0);
      for (let i = 0; i < n; i++) { ctx.lineTo(Math.min(i, arr.c) * cw, i * ch); ctx.lineTo(Math.min(i, arr.c) * cw, (i + 1) * ch); }
      ctx.lineTo(arr.c * cw, n * ch);
    }
    ctx.closePath();
  }
}
