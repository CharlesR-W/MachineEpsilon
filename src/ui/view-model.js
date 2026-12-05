// view-model.js — what a picture shows, worked out from a view's data. The schema of that data is
// src/engine/API.md §10.6, checked by src/engine/views.js before anything reaches this file
// (run.viewData); the checks here are a second line, so that data of the wrong form is a quiet
// "No picture" and never an exception. Pure: no DOM, no run. views.js paints these models; the
// node tests read them directly. Every builder returns { state: 'ok', … }, { state: 'empty' }
// (nothing to draw yet) or { state: 'bad', why }.
import { fmtNum, fmtInt } from './format.js';
import { VIEW_KINDS, VIEW_LIMITS } from '../engine/views.js';

export { VIEW_KINDS };
export const GRID_MAX = VIEW_LIMITS.grid;          // rows or columns of a grid
export const SERIES_MAX = VIEW_LIMITS.points;      // points of one series

const bad = (why) => ({ state: 'bad', why });
const EMPTY = Object.freeze({ state: 'empty' });
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isNum = (x) => typeof x === 'number';
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const list = (x) => Array.isArray(x) || ArrayBuffer.isView(x);
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** 10 to a whole power, as the player reads it: 0.01, 1, 1000, 10⁻⁹. */
export const pow10 = (e) => (e >= -3 && e <= 4 ? fmtNum(10 ** e, 1) : `10${[...String(e)].map((c) => SUP[c]).join('')}`);
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- grids: spy, heat, field
/** Check a grid of numbers and nulls. Returns { rows, cols } or a string saying what is wrong. */
function gridShape(cells, what = 'cells') {
  if (!Array.isArray(cells)) return `${what} must be an array of rows`;
  const rows = cells.length, cols = rows ? (list(cells[0]) ? cells[0].length : -1) : 0;
  if (rows > GRID_MAX || cols > GRID_MAX) return `${what} is larger than ${GRID_MAX} × ${GRID_MAX}`;
  for (let i = 0; i < rows; i++) {
    const r = cells[i];
    if (!list(r)) return `${what}[${i}] is not a row`;
    if (r.length !== cols) return `the rows of ${what} have different lengths`;
  }
  return { rows, cols };
}
/** The bin size: the smallest b with rows/b and cols/b cells of `min` pixels inside w × h. */
export function binFor(rows, cols, w, h, min) {
  const R = Math.max(1, Math.floor(h / min)), C = Math.max(1, Math.floor(w / min));
  return Math.max(1, Math.ceil(rows / R), Math.ceil(cols / C));
}
const binNote = (b, word) => (b > 1 ? `1 ${word} = ${b} × ${b} entries` : '');

/**
 * spy. box: { w, h } pixels available. Cell states: 0 zero, 1 not zero, 2 new (not zero and
 * outside base), 3 gone (in base, zero now), 4 not stored (null).
 */
export function spyModel(data, box = { w: 240, h: 240 }) {
  if (data == null) return EMPTY;
  if (!isObj(data)) return bad('spy data must be an object');
  const sh = gridShape(data.cells);
  if (typeof sh === 'string') return bad(sh);
  const { rows, cols } = sh;
  if (!rows || !cols) return EMPTY;
  const th = data.threshold ?? 0;
  if (!fin(th) || th < 0 || th >= 1) return bad('threshold must be a number from 0 up to, not including, 1');
  let base = null;
  if (data.base !== undefined) {
    const bs = gridShape(data.base, 'base');
    if (typeof bs === 'string') return bad(bs);
    if (bs.rows !== rows || bs.cols !== cols) return bad('base and cells have different shapes');
    base = data.base;
  }
  const groups = data.groups;
  if (groups !== undefined && (!list(groups) || groups.length !== cols || [...groups].some((g) => !Number.isInteger(g) || g < 0))) return bad('groups must give one whole number, 0 or more, for each column');
  let max = 0, stored = 0;
  for (const r of data.cells) for (const v of r) {
    if (v === null || v === undefined) continue;
    if (!isNum(v)) return bad('cells may hold numbers and null only');
    stored++;
    const a = Math.abs(v);
    if (Number.isFinite(a) && a > max) max = a;       // NaN and ±∞ are not sizes: they do not move the threshold
  }
  if (!stored) return EMPTY;
  const cut = th * max;
  const b = binFor(rows, cols, box.w, box.h, 2), R = Math.ceil(rows / b), C = Math.ceil(cols / b);
  const cell = new Uint8Array(R * C).fill(255);
  const counts = { nonzero: 0, fresh: 0, gone: 0, absent: 0, odd: 0 };
  const rank = [1, 3, 4, 2, 0, 5];  // which state wins a bin: not a number, then new, then not zero, then gone, then zero, then not stored
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const v = data.cells[i][j], inBase = base ? !!base[i][j] : true;
    let s;
    if (v === null || v === undefined) { s = 4; counts.absent++; } else if (!Number.isFinite(v)) { s = 5; counts.odd++; } else if (Math.abs(v) > cut) { counts.nonzero++; if (base && !inBase) { s = 2; counts.fresh++; } else s = 1; } else if (base && inBase) { s = 3; counts.gone++; } else s = 0;
    const k = Math.floor(i / b) * C + Math.floor(j / b);
    if (cell[k] === 255 || rank[s] > rank[cell[k]]) cell[k] = s;
  }
  const parts = [`${fmtInt(counts.nonzero)} not zero`];
  if (base) parts.push(`${fmtInt(counts.fresh)} new`);
  if (base && counts.gone) parts.push(`${fmtInt(counts.gone)} now zero`);
  if (counts.absent) parts.push(`${fmtInt(counts.absent)} not stored`);
  if (counts.odd) parts.push(plural(counts.odd, 'entry is not a number', 'entries are not numbers'));
  if (b > 1) parts.push(binNote(b, 'dot'));
  return { state: 'ok', kind: 'spy', rows, cols, bin: b, R, C, cell, counts, hasBase: !!base, groups: groups ? [...groups] : null, summary: parts.join(' · ') };
}

/** For a bin: the entry of largest magnitude (non-finite wins; null only when every entry is null). */
function binned(cells, rows, cols, b) {
  const R = Math.ceil(rows / b), C = Math.ceil(cols / b);
  const value = new Float64Array(R * C), has = new Uint8Array(R * C);
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const v = cells[i][j];
    if (v === null || v === undefined) continue;
    if (!isNum(v)) return null;
    const k = Math.floor(i / b) * C + Math.floor(j / b);
    if (!has[k]) { has[k] = 1; value[k] = v; } else if (!Number.isFinite(v) || (Number.isFinite(value[k]) && Math.abs(v) > Math.abs(value[k]))) value[k] = v;
  }
  return { R, C, value, has };
}

/**
 * heat. level[k]: −2 not stored, −1 plain paper (zero or under the floor), NaN not a number
 * (hatched), else 0..1 on the scale. p: the machine's digits (sets the default floor).
 */
export function heatModel(data, box = { w: 240, h: 240 }, p = 6) {
  if (data == null) return EMPTY;
  if (!isObj(data)) return bad('heat data must be an object');
  const sh = gridShape(data.cells);
  if (typeof sh === 'string') return bad(sh);
  const { rows, cols } = sh;
  if (!rows || !cols) return EMPTY;
  const log = data.log === true;
  for (const k of ['floor', 'max']) if (data[k] !== undefined && !(fin(data[k]) && data[k] > 0)) return bad(`${k} must be a number above zero`);
  const b = binFor(rows, cols, box.w, box.h, 1), g = binned(data.cells, rows, cols, b);
  if (!g) return bad('cells may hold numbers and null only');
  const { R, C, value, has } = g;
  let top = 0, stored = 0, odd = 0;
  for (let k = 0; k < R * C; k++) if (has[k]) { stored++; const a = Math.abs(value[k]); if (!Number.isFinite(a)) odd++; else if (a > top) top = a; }
  if (!stored) return EMPTY;
  // odd counts entries, not bins
  let oddEntries = 0;
  if (odd) for (const r of data.cells) for (const v of r) if (isNum(v) && !Number.isFinite(v)) oddEntries++;
  const max = data.max ?? top, floor = data.floor ?? max * 10 ** -(p + 2);
  const level = new Float32Array(R * C);
  const hi = Math.log10(max), lo = Math.log10(floor);
  for (let k = 0; k < R * C; k++) {
    if (!has[k]) { level[k] = -2; continue; }
    const a = Math.abs(value[k]);
    if (!Number.isFinite(a)) level[k] = NaN;
    else if (a === 0 || !(max > 0)) level[k] = -1;
    else if (log) level[k] = a < floor ? -1 : Math.min(1, hi > lo ? (Math.log10(a) - lo) / (hi - lo) : 1);
    else level[k] = Math.min(1, a / max);
  }
  const allZero = !(max > 0);
  const parts = [];
  if (allZero) parts.push('all zero');
  if (oddEntries) parts.push(`${plural(oddEntries, 'entry is not a number', 'entries are not numbers')}`);
  if (b > 1) parts.push(`${binNote(b, 'cell')}, the largest shown`);
  const legend = allZero ? null : log ? { lo: pow10(Math.ceil(lo)), hi: fmtNum(max, 2), note: `paper: zero or under ${pow10(Math.ceil(lo))}` } : { lo: '0', hi: fmtNum(max, 2), note: '' };
  return { state: 'ok', kind: 'heat', rows, cols, bin: b, R, C, level, value, has, log, lo, hi, max, floor, allZero, odd: oddEntries, legend, summary: parts.join(' · ') };
}

/** field. level[k]: NaN not stored or not a number, else −1..1 (sign and depth). */
export function fieldModel(data, box = { w: 240, h: 240 }) {
  if (data == null) return EMPTY;
  if (!isObj(data)) return bad('field data must be an object');
  const sh = gridShape(data.cells);
  if (typeof sh === 'string') return bad(sh);
  const { rows, cols } = sh;
  if (!rows || !cols) return EMPTY;
  if (data.scale !== undefined && !(fin(data.scale) && data.scale > 0)) return bad('scale must be a number above zero');
  const b = binFor(rows, cols, box.w, box.h, 1), g = binned(data.cells, rows, cols, b);
  if (!g) return bad('cells may hold numbers and null only');
  const { R, C, value, has } = g;
  let top = 0, stored = 0, odd = 0;
  for (let k = 0; k < R * C; k++) if (has[k]) { stored++; const a = Math.abs(value[k]); if (!Number.isFinite(a)) odd++; else if (a > top) top = a; }
  if (!stored) return EMPTY;
  const scale = data.scale ?? top;
  const level = new Float32Array(R * C);
  for (let k = 0; k < R * C; k++) level[k] = !has[k] || !Number.isFinite(value[k]) ? NaN : scale > 0 ? Math.max(-1, Math.min(1, value[k] / scale)) : 0;
  const parts = [];
  if (!(top > 0)) parts.push('all zero');
  else parts.push(`largest size ${fmtNum(top, 2)}`);
  if (odd) parts.push(`${plural(odd, 'cell is not a number', 'cells are not numbers')}`);
  if (b > 1) parts.push(`${binNote(b, 'cell')}, the largest shown`);
  return { state: 'ok', kind: 'field', rows, cols, bin: b, R, C, level, value, has, scale, top, legend: top > 0 ? { lo: `−${fmtNum(scale, 2)}`, hi: `+${fmtNum(scale, 2)}` } : null, summary: parts.join(' · ') };
}

// ---------------------------------------------------------------- axes
/** About n round tick values covering [lo, hi]. */
export function niceTicks(lo, hi, n = 5) {
  if (!(hi > lo) || !Number.isFinite(lo) || !Number.isFinite(hi)) return [lo];
  const raw = (hi - lo) / Math.max(1, n), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag;
  // counted in whole steps, and never more than 60: adjacent floats give a step too small to add
  if (!(step > 0) || !Number.isFinite(step) || lo + step === lo || hi + step === hi) return [lo, hi];
  const k0 = Math.ceil(lo / step - 1e-9), k1 = Math.min(Math.floor(hi / step + 1e-9), k0 + 60);
  const out = [];
  for (let k = k0; k <= k1; k++) { const v = k * step; out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12))); }
  return out.length ? out : [lo, hi];
}
/** A linear or log axis over the values given. Returns { log, lo, hi, u(v), ticks: [{ v, u, label }] }. */
function axis(values, { log = false, floor = null, pad = 0.06, n = 5, include = [] } = {}) {
  let lo = Infinity, hi = -Infinity;
  for (const v of [...values, ...include]) { if (!Number.isFinite(v)) continue; if (log && !(v > 0)) continue; if (v < lo) lo = v; if (v > hi) hi = v; }
  if (log) {
    if (!(hi > 0)) { hi = 1; lo = floor ?? 1e-16; }
    // values within a decade or so (inputs between 0.5 and 2): the axis hugs them, ticks at 1, 2 and 5
    if (floor == null && lo > 0 && hi > lo && Math.log10(hi / lo) < 1.5) {
      const w = Math.log10(hi / lo), la = Math.log10(lo) - 0.05 * w, lb = Math.log10(hi) + 0.05 * w;
      const u = (v) => (Math.log10(v) - la) / (lb - la), ticks = [];
      for (let e = Math.floor(la); e <= Math.ceil(lb); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e, t = u(v); if (t >= -1e-9 && t <= 1 + 1e-9) ticks.push({ v, u: t, label: fmtNum(v, 2) }); }
      return { log: true, lo: 10 ** la, hi: 10 ** lb, floor: 10 ** la, clip: 0, u, ticks };
    }
    let fl = floor ?? Math.max(lo, hi * 1e-16);
    if (!(fl < hi)) fl = hi / 10;
    // a stated floor is the bottom of the axis exactly; otherwise the bottom is the decade at or under the smallest value
    const a = floor != null ? Math.log10(fl) : Math.floor(Math.log10(fl) + 1e-9);
    let b = Math.ceil(Math.log10(hi) - 1e-9);
    if (b <= a) b = Math.floor(a) + 1;
    const span = b - a, every = Math.max(1, Math.ceil(span / (n + 1)));
    const u = (v) => (Math.log10(v) - a) / span;
    const ticks = [];
    for (let e = b; e >= a - 1e-9; e -= every) ticks.push({ v: 10 ** e, u: (e - a) / span, label: pow10(e) });
    // what is drawn hollow on the bottom line: at or below a stated floor; with none, zero, negatives and anything 16 decades under the largest
    const clip = floor != null ? fl : (lo < fl ? fl : 0);
    return { log: true, lo: 10 ** a, hi: 10 ** b, floor: 10 ** a, clip, u, ticks: ticks.reverse() };
  }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo <= Math.max(Math.abs(lo), Math.abs(hi)) * 1e-12) { const d = Math.abs(lo) || 1; lo -= d / 2; hi += d / 2; }   // one value, or values a few rounding errors apart
  const d = (hi - lo) * pad;
  lo -= d; hi += d;
  const u = (v) => (v - lo) / (hi - lo);
  return { log: false, lo, hi, u, ticks: niceTicks(lo, hi, n).map((v) => ({ v, u: u(v), label: fmtNum(v, 3) })) };
}

// ---------------------------------------------------------------- trace and plot
const seriesBad = (s, k) => (!isObj(s) ? `series[${k}] must be an object` : typeof s.label !== 'string' || !s.label ? `series[${k}] needs a label` : null);
function linesOf(data) {
  if (data.lines === undefined) return [];
  if (!Array.isArray(data.lines) || data.lines.some((l) => !isObj(l) || !fin(l.y))) return null;
  return data.lines.map((l) => ({ y: l.y, label: typeof l.label === 'string' ? l.label : '' }));
}

/**
 * The raw points of a trace: per series { label, faint, x: (number|null)[], y: (number|null)[] }.
 * `data` is what run.viewData returned: every series already carries its x and y (a
 * `from: 'samples'` series was resolved against the sample points by the engine).
 */
export function traceSeries(data) {
  if (!isObj(data)) return bad('trace data must be an object');
  if (!Array.isArray(data.series) || !data.series.length) return bad('trace data needs a series list');
  const out = [];
  for (let k = 0; k < data.series.length; k++) {
    const s = data.series[k], why = seriesBad(s, k);
    if (why) return bad(why);
    if (!list(s.y)) return bad(`series[${k}] has no y (a trace is drawn from run.viewData, which resolves its samples)`);
    if (s.x !== undefined && (!list(s.x) || s.x.length !== s.y.length)) return bad(`series[${k}]: x must have one value for each y`);
    if (s.y.length > SERIES_MAX) return bad(`series[${k}] has more than ${fmtInt(SERIES_MAX)} points`);
    out.push({ label: s.label, faint: !!s.faint, x: s.x ? Array.from(s.x, (v) => (fin(v) ? v : null)) : Array.from(s.y, (_, i) => i), y: Array.from(s.y, (v) => (fin(v) ? v : null)) });
  }
  return { state: 'ok', series: out };
}
/** The words under a trace's x axis when the view gives none. */
export function traceXLabel(data) {
  if (!data.series.some((s) => s && s.from === 'samples')) return '';
  const x = data.x ?? 'cycles';
  return x === 'k' ? 'checkpoints' : isObj(x) ? `calls of ${x.calls}` : x;
}

/** The raw points of a plot. With xlabels the positions are 0, 1, 2, … */
export function plotSeries(data) {
  if (!isObj(data)) return bad('plot data must be an object');
  if (!list(data.x)) return bad('plot data needs x, a list of numbers');
  if (!Array.isArray(data.series) || !data.series.length) return bad('plot data needs a series list');
  if (data.x.length > SERIES_MAX) return bad(`x has more than ${fmtInt(SERIES_MAX)} points`);
  const cat = data.xlabels !== undefined;
  if (cat && (!Array.isArray(data.xlabels) || data.xlabels.length !== data.x.length)) return bad('xlabels must give one label for each x');
  const x = Array.from(data.x, (v, i) => (cat ? i : fin(v) ? v : null));
  const out = [];
  for (let k = 0; k < data.series.length; k++) {
    const s = data.series[k], why = seriesBad(s, k);
    if (why) return bad(why);
    if (!list(s.y) || s.y.length !== x.length) return bad(`series[${k}]: y must have one value for each x`);
    out.push({ label: s.label, faint: !!s.faint, x, y: Array.from(s.y, (v) => (fin(v) ? v : null)) });
  }
  return { state: 'ok', series: out, xlabels: cat ? data.xlabels.map(String) : null };
}

/**
 * A chart from raw series (traceSeries / plotSeries). opts: the view's data (logx, logy, floor,
 * lines, points, select, xlabel, ylabel) plus { previous: raw series of the comparison run,
 * selected: index when `select` }. Points carry u, v in 0..1 (v up); `at` is true for a value
 * drawn at the floor of a log axis.
 */
export function chartModel(raw, opts = {}, kind = 'plot') {
  if (raw.state !== 'ok') return raw;
  const lines = linesOf(opts);
  if (lines === null) return bad('lines must be a list of { y, label }');
  if (opts.floor !== undefined && !(fin(opts.floor) && opts.floor > 0)) return bad('floor must be a number above zero');
  const select = !!opts.select && raw.series.length > 1;
  const selected = select ? Math.max(0, Math.min(raw.series.length - 1, opts.selected | 0)) : -1;
  const shown = select ? [raw.series[selected]] : raw.series;
  const prev = (opts.previous || []).filter((s) => shown.some((t) => t.label === s.label));
  const all = [...shown, ...prev];
  const total = shown.reduce((n, s) => n + s.y.filter((v) => v !== null).length, 0);
  // an empty series under `select` keeps its switch, so the other series can still be reached
  if (!total) return select ? { state: 'empty', select: { labels: raw.series.map((s) => s.label), selected } } : EMPTY;
  const logx = !!opts.logx && !raw.xlabels, logy = !!opts.logy;
  const xs = all.flatMap((s) => s.x.filter((v, i) => v !== null && s.y[i] !== null));
  const ys = all.flatMap((s) => s.y.filter((v) => v !== null));
  // rules on the y axis count only when they are near the data or the data is near them: a tolerance stays in view
  const xAxis = raw.xlabels
    ? (() => { const n = raw.xlabels.length, lo = -0.5, hi = n - 0.5, u = (v) => (v - lo) / (hi - lo); return { log: false, lo, hi, u, categorical: true, ticks: raw.xlabels.map((label, i) => ({ v: i, u: u(i), label })) }; })()
    : axis(xs, { log: logx, pad: kind === 'trace' ? 0 : 0.03, n: 6 });
  // counts (calls, checkpoints, rows): no ticks between whole numbers
  if (!xAxis.log && !xAxis.categorical && xs.length && xs.every(Number.isInteger)) { const whole = xAxis.ticks.filter((t) => Number.isInteger(t.v)); if (whole.length) xAxis.ticks = whole; }
  const yAxis = axis(ys, { log: logy, floor: opts.floor ?? null, n: 4, include: lines.map((l) => l.y) });
  let atFloor = 0, gaps = 0, dropped = 0;
  const place = (s, role) => {
    const pts = [];
    let gap = true;
    for (let i = 0; i < s.x.length; i++) {
      const x = s.x[i], y = s.y[i];
      if (y === null || x === null) { gap = true; if (role === 'now') gaps++; continue; }
      if (logx && !(x > 0)) { gap = true; if (role === 'now') dropped++; continue; }
      const at = logy && !(y > yAxis.clip);
      if (at && role === 'now') atFloor++;
      pts.push({ x, y, u: xAxis.u(x), v: at ? 0 : yAxis.u(y), at, start: gap });
      gap = false;
    }
    return { label: s.label, faint: !!s.faint, role, points: pts };
  };
  const series = [...prev.map((s) => place(s, 'previous')), ...shown.map((s) => place(s, 'now'))];
  const notes = [];
  if (atFloor) notes.push(`${plural(atFloor, 'value', 'values')} at or below ${yAxis.clip > 0 ? fmtNum(yAxis.clip, 2) : 'zero'} ${atFloor === 1 ? 'is' : 'are'} drawn hollow on the bottom line`);
  if (dropped) notes.push(`${plural(dropped, 'point', 'points')} with x at or below zero ${dropped === 1 ? 'is' : 'are'} left out`);
  if (prev.length) notes.push('dashed: the previous program on this deck');
  return {
    state: 'ok', kind, xAxis, yAxis, series, lines: lines.map((l) => ({ ...l, v: logy && !(l.y > 0) ? null : yAxis.u(l.y) })).filter((l) => l.v !== null && l.v >= -0.001 && l.v <= 1.001),
    marks: !!opts.points, select: select ? { labels: raw.series.map((s) => s.label), selected } : null,
    xlabel: typeof opts.xlabel === 'string' ? opts.xlabel : kind === 'trace' ? traceXLabel(opts) : '',
    ylabel: typeof opts.ylabel === 'string' ? opts.ylabel : '',
    counts: { points: total, atFloor, gaps, dropped }, summary: notes.join(' · '),
  };
}

/**
 * Reduce a run of points to at most two per pixel column (the lowest and the highest), keeping
 * the first and last, so a spike survives. Points are { u, v, … }; W is the width in pixels.
 */
export function decimate(points, W) {
  if (points.length <= 2 * W) return points;
  const out = [];
  // each unbroken run of points is thinned on its own, so a gap in the data stays a gap in the line
  const thin = (seg) => {
    const at = out.length;
    let col = -1, lo = null, hi = null, first = null, last = null;
    const flush = () => {
      if (!lo) return;
      for (const q of [...new Set([first, lo, hi, last])].sort((x, y) => x.i - y.i)) out.push(q);     // in the order they came
    };
    seg.forEach((p, i) => {
      const c = Math.min(W - 1, Math.max(0, Math.floor(p.u * W)));
      if (c !== col) { flush(); col = c; lo = hi = first = null; }
      const q = { ...p, i, start: false };
      if (!first) first = q;
      last = q;
      if (!lo || q.v < lo.v) lo = q;
      if (!hi || q.v > hi.v) hi = q;
    });
    flush();
    if (out.length > at) out[at].start = true;
  };
  let from = 0;
  for (let i = 1; i <= points.length; i++) if (i === points.length || points[i].start) { thin(points.slice(from, i)); from = i; }
  return out;
}

// ---------------------------------------------------------------- ticks
/** ticks. width: pixels of the axis; dot: a dot's diameter in pixels. */
export function ticksModel(data, width = 300, dot = 9) {
  if (data == null) return EMPTY;
  if (!isObj(data)) return bad('ticks data must be an object');
  if (!list(data.truth) || !list(data.marks)) return bad('ticks data needs truth and marks, two lists of numbers');
  if (data.truth.length > VIEW_LIMITS.ticks || data.marks.length > VIEW_LIMITS.ticks) return bad(`more than ${fmtInt(VIEW_LIMITS.ticks)} ticks or marks`);
  const w = data.window;
  if (w !== undefined && !(Array.isArray(w) && w.length === 2 && fin(w[0]) && fin(w[1]) && w[0] < w[1])) return bad('window must be [lo, hi] with lo below hi');
  const log = !!data.log;
  if (log && w && !(w[0] > 0)) return bad('a log axis needs a window above zero');
  const scale = data.scale ?? 1;
  if (!(fin(scale) && scale > 0)) return bad('scale must be a number above zero');
  const good = (v) => fin(v) && (!log || v > 0);
  // every value is drawn divided by `scale`; the window is in those units
  const truth = Array.from(data.truth, (v) => (fin(v) ? v / scale : v)).filter(good), marks = Array.from(data.marks, (v) => (fin(v) ? v / scale : v)).filter(good);
  const lost = data.marks.length - marks.length;
  if (!truth.length && !marks.length) return EMPTY;
  let ax;
  if (w) {
    const [lo, hi] = w, u = log ? (v) => (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : (v) => (v - lo) / (hi - lo);
    const tk = log ? axis([lo, hi], { log: true }).ticks.map((t) => ({ ...t, u: u(t.v) })) : niceTicks(lo, hi, 5).map((v) => ({ v, u: u(v), label: fmtNum(v, 3) }));
    ax = { log, lo, hi, u, ticks: tk.filter((t) => t.u >= -1e-9 && t.u <= 1 + 1e-9) };
  } else ax = axis([...truth, ...marks], { log, pad: 0.08, n: 5 });
  const inside = (v) => { const u = ax.u(v); return u >= -1e-9 && u <= 1 + 1e-9; };
  const below = marks.filter((v) => ax.u(v) < -1e-9).length, above = marks.filter((v) => ax.u(v) > 1 + 1e-9).length;
  const tr = truth.filter(inside).map((v) => ({ v, u: ax.u(v) }));
  // dots closer than one dot width share a stack
  const eps = dot / Math.max(1, width), stack = data.stack !== false;
  const stacks = [];
  for (const v of marks.filter(inside).sort((a, b) => a - b)) {
    const u = ax.u(v), last = stacks.at(-1);
    if (stack && last && u - last.u0 < eps) { last.values.push(v); last.n++; last.u = (last.u * (last.n - 1) + u) / last.n; } else stacks.push({ u, u0: u, n: 1, values: [v] });
  }
  const parts = [`${plural(marks.length, 'value', 'values')} of yours`, `${plural(truth.length, 'tick', 'ticks')}`];
  const tall = stacks.filter((s) => s.n > 1);
  if (tall.length) parts.push(`${plural(tall.length, 'place holds', 'places hold')} more than one of your values`);
  if (below) parts.push(`${fmtInt(below)} below the axis`);
  if (above) parts.push(`${fmtInt(above)} above the axis`);
  if (lost) parts.push(`${plural(lost, 'value is not a number', 'values are not numbers')}${log ? ' above zero' : ''}`);
  return { state: 'ok', kind: 'ticks', axis: ax, truth: tr, stacks, stacked: stack, below, above, lost, summary: parts.join(' · ') };
}

// ---------------------------------------------------------------- store
/** "A row 17 · 8–15", "c · 0–7": the cells a line holds, as the order code indexes them. */
export function lineLabel(tele, id) {
  const a = (tele.layout || []).find((L) => id >= L.base && id < L.base + L.lines);
  if (!a) return { array: '?', text: `line ${id}` };
  const matrix = a.kind === 'matrix';
  const k = id - a.base, row = matrix ? Math.floor(k / a.perRow) : 0, first = (matrix ? k % a.perRow : k) * tele.words;
  const last = Math.min(first + tele.words, matrix ? a.cols : a.rows) - 1;          // the last line of a row may be short
  const cells = last > first ? `${first}–${last}` : String(first);
  return { array: a.name, matrix, row, first, last, text: matrix ? `${a.name} row ${row} · ${cells}` : `${a.name} · ${cells}` };
}
/**
 * The store panel's figures from run.store() (API §10.7). opts: { cycles, allowance,
 * finished, previous: the comparison run's telemetry or null, call: index into calls or null }.
 */
export function storeModel(tele, opts = {}) {
  if (tele == null) return EMPTY;
  if (!isObj(tele) || !Array.isArray(tele.layout) || !list(tele.resident) || !list(tele.fetches) || !fin(tele.lines) || !fin(tele.words) || !fin(tele.miss)) return bad('store telemetry is not in the agreed form');
  const arrays = tele.layout.map((a) => a.name);
  const slots = Array.from(tele.resident).reverse().map((id, k, all) => ({ id, ...lineLabel(tele, id), leaves: k === all.length - 1 && all.length >= tele.lines }));
  const prevBy = opts.previous && opts.previous.layout ? Object.fromEntries(opts.previous.layout.map((a) => [a.name, sum(opts.previous.fetches, a.base, a.lines)])) : null;
  let top = 0;
  for (const f of tele.fetches) if (f > top) top = f;
  const perArray = tele.layout.map((a) => ({ name: a.name, matrix: a.kind === 'matrix', lines: a.lines, rows: a.rows, perRow: a.perRow, base: a.base, fetches: sum(tele.fetches, a.base, a.lines), previous: prevBy ? prevBy[a.name] ?? null : null }));
  const misses = tele.misses ?? perArray.reduce((n, a) => n + a.fetches, 0), drum = tele.drumCycles ?? misses * tele.miss;
  const cycles = opts.cycles ?? null;
  // one record per driver-level call: state 'running' (the machine is inside it), 'done', or 'stopped' (a fault or a cap)
  const calls = Array.isArray(tele.calls) ? tele.calls.map((c, i) => ({ index: i, routine: c.routine, state: c.state || 'done', completed: (c.state || 'done') === 'done', byArray: c.byArray || {}, touches: c.touches ?? 0, misses: c.misses ?? Object.values(c.byArray || {}).reduce((a, b) => a + b, 0) })) : [];
  const call = calls.length ? calls[Math.max(0, Math.min(calls.length - 1, opts.call ?? calls.length - 1))] : null;
  // the touches of the statement just run (null when the machine was not tracing)
  const touches = Array.isArray(tele.last) ? tele.last.map((t) => ({ ...t, ...lineLabel(tele, t.line), gone: t.evicted != null ? lineLabel(tele, t.evicted).text : null })) : [];
  const over = opts.allowance != null && cycles != null && cycles > opts.allowance;
  return {
    state: 'ok', kind: 'store', lines: tele.lines, words: tele.words, miss: tele.miss, arrays, slots, free: Math.max(0, tele.lines - slots.length),
    perArray, top, misses, drum, arithmetic: cycles != null && cycles >= drum ? cycles - drum : null, cycles, allowance: opts.allowance ?? null, over,
    calls, call, touches, traced: Array.isArray(tele.last), finished: !!opts.finished, fetches: tele.fetches, label: (id) => lineLabel(tele, id).text,
    summary: `${plural(misses, 'line fetched', 'lines fetched')} from the drum · ${fmtInt(drum)} drum cycles`,
  };
}
function sum(arr, from, n) { let s = 0; for (let k = from; k < from + n && k < arr.length; k++) s += arr[k]; return s; }

/** Build the model for any kind but store. ctx: { box, p, previous, selected, width, dot }. */
export function modelFor(kind, data, ctx = {}) {
  try {
    if (data === null || data === undefined) return EMPTY;
    if (kind === 'spy') return spyModel(data, ctx.box);
    if (kind === 'heat') return heatModel(data, ctx.box, ctx.p);
    if (kind === 'field') return fieldModel(data, ctx.box);
    if (kind === 'ticks') return ticksModel(data, ctx.width, ctx.dot);
    if (kind === 'trace') return chartModel(traceSeries(data), { ...data, previous: ctx.previous, selected: ctx.selected }, 'trace');
    if (kind === 'plot') return chartModel(plotSeries(data), { ...data, previous: ctx.previous, selected: ctx.selected }, 'plot');
    return bad(`unknown kind '${kind}'`);
  } catch (e) { return bad(String(e && e.message || e)); }
}
