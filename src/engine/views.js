// views.js — the schema of job views (API.md §10.6, the reference): declarations and the data a
// view returns. Both checks return a list of problems (strings), empty when fine. The panels
// (src/ui/views.js) draw exactly what passes here: a key they do not draw is a problem, so a
// misspelt option is reported instead of being ignored.

export const VIEW_KINDS = ['spy', 'heat', 'trace', 'plot', 'ticks', 'field', 'store'];
/** Limits of what a panel draws. */
export const VIEW_LIMITS = Object.freeze({ title: 28, grid: 400, points: 200000, ticks: 2000 });
const TRACE_X = new Set(['cycles', 'steps', 'k']);
const DECL_KEYS = ['kind', 'title', 'about', 'data'];
const CHART_KEYS = ['logx', 'logy', 'floor', 'lines', 'points', 'select', 'compare', 'xlabel', 'ylabel', 'caption'];
/** Every key a view's data may carry, by kind. */
export const VIEW_KEYS = Object.freeze({
  spy: ['cells', 'base', 'threshold', 'groups', 'caption'],
  heat: ['cells', 'log', 'floor', 'max', 'caption'],
  field: ['cells', 'scale', 'caption'],
  trace: ['series', 'x', ...CHART_KEYS],
  plot: ['x', 'series', 'xlabels', ...CHART_KEYS],
  ticks: ['truth', 'marks', 'scale', 'log', 'window', 'stack', 'caption'],
});
const SERIES_KEYS = { samples: ['label', 'from', 'channel', 'faint'], own: ['label', 'y', 'x', 'faint'], plot: ['label', 'y', 'faint'] };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);
const isList = (v) => Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView));
function unknown(obj, allowed, what, probs) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) probs.push(`${what}: unknown key '${k}' (it takes ${allowed.join(', ')})`);
}

/** Problems with job.views (the declarations). */
export function validateViews(job) {
  const probs = [];
  if (job.views === undefined) return probs;
  if (!Array.isArray(job.views)) return ['job.views must be an array'];
  const titles = new Set();
  job.views.forEach((v, k) => {
    const where = `views[${k}]`;
    if (!isObj(v)) { probs.push(`${where} must be an object`); return; }
    unknown(v, DECL_KEYS, where, probs);
    if (!VIEW_KINDS.includes(v.kind)) probs.push(`${where}: kind must be one of ${VIEW_KINDS.join(', ')}, got ${v.kind}`);
    if (typeof v.title !== 'string' || !v.title.trim()) probs.push(`${where}: title must be a non-empty string`);
    else if (v.title.length > VIEW_LIMITS.title) probs.push(`${where}: title '${v.title}' is longer than ${VIEW_LIMITS.title} characters (it is the label of a tab)`);
    else if (titles.has(v.title)) probs.push(`${where}: title '${v.title}' is used twice`);
    else titles.add(v.title);
    if (v.about !== undefined && typeof v.about !== 'string') probs.push(`${where}: about must be a string`);
    if (v.kind === 'store') {
      if (!job.store) probs.push(`${where}: a store view needs a job with store`);
      if (v.data !== undefined) probs.push(`${where}: a store view has no data function (it reads run.store())`);
    } else if (typeof v.data !== 'function') probs.push(`${where}: data(test, mem, info) must be a function`);
  });
  return probs;
}

// a number may be NaN or ±Infinity: a grid draws such a cell hatched ("not a number"), a series
// treats it as a gap, the ticks leave it out and count it
const num = (v) => v === null || typeof v === 'number';
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const bool = (v) => v === undefined || typeof v === 'boolean';
const str = (v) => v === undefined || typeof v === 'string';

function numbers(arr, what, probs, max = VIEW_LIMITS.points) {
  if (!isList(arr)) { probs.push(`${what} must be an array`); return false; }
  if (arr.length > max) { probs.push(`${what} has ${arr.length} entries; a panel draws at most ${max}`); return false; }
  for (let i = 0; i < arr.length; i++) if (!num(arr[i])) { probs.push(`${what}[${i}] must be a number or null, got ${arr[i]}`); return false; }
  return true;
}
function cells(c, what, probs, test = num, kind = 'a number or null') {
  if (!Array.isArray(c)) { probs.push(`${what} must be an array of rows`); return null; }
  if (c.length > VIEW_LIMITS.grid) { probs.push(`${what} has ${c.length} rows; a panel draws at most ${VIEW_LIMITS.grid} × ${VIEW_LIMITS.grid}`); return null; }
  let width = null;
  for (let i = 0; i < c.length; i++) {
    const row = c[i];
    if (!isList(row)) { probs.push(`${what}[${i}] must be an array`); return null; }
    if (width === null) {
      width = row.length;
      if (width > VIEW_LIMITS.grid) { probs.push(`${what} has ${width} columns; a panel draws at most ${VIEW_LIMITS.grid} × ${VIEW_LIMITS.grid}`); return null; }
    } else if (row.length !== width) { probs.push(`${what}: rows have different lengths (${width} and ${row.length})`); return null; }
    for (let j = 0; j < row.length; j++) if (!test(row[j])) { probs.push(`${what}[${i}][${j}] must be ${kind}, got ${row[j]}`); return null; }
  }
  return [c.length, width ?? 0];
}
/** The options trace and plot share. */
function chart(data, probs, flag, positive) {
  for (const k of ['logx', 'logy', 'points', 'select', 'compare']) flag(k);
  positive('floor');
  for (const k of ['xlabel', 'ylabel']) if (!str(data[k])) probs.push(`${k} must be a string`);
  if (data.lines !== undefined) {
    if (!Array.isArray(data.lines)) probs.push('lines must be an array');
    else data.lines.forEach((l, i) => {
      if (!isObj(l) || !fin(l.y)) { probs.push(`lines[${i}].y must be a finite number`); return; }
      unknown(l, ['y', 'label'], `lines[${i}]`, probs);
      if (!str(l.label)) probs.push(`lines[${i}].label must be a string`);
    });
  }
}
function label(se, w, probs) {
  if (typeof se.label !== 'string' || !se.label) probs.push(`${w}.label must be a non-empty string`);
  if (!bool(se.faint)) probs.push(`${w}.faint must be true or false`);
}

/**
 * Problems with the value a view's data function returned. `job` (optional) lets a trace's
 * references to samples be checked.
 */
export function checkViewData(kind, data, job = null) {
  const probs = [];
  if (kind === 'store') return probs;
  if (!VIEW_KEYS[kind]) return [`unknown view kind '${kind}'`];
  if (!isObj(data)) return [`data must return an object, got ${data === null ? 'null' : Array.isArray(data) ? 'an array' : typeof data}`];
  unknown(data, VIEW_KEYS[kind], `a ${kind} view`, probs);
  const flag = (k) => { if (!bool(data[k])) probs.push(`${k} must be true or false`); };
  const positive = (k) => { if (data[k] !== undefined && !(fin(data[k]) && data[k] > 0)) probs.push(`${k} must be a finite number > 0`); };
  if (!str(data.caption)) probs.push('caption must be a string');
  switch (kind) {
    case 'spy': {
      const sh = cells(data.cells, 'cells', probs);
      if (data.base !== undefined) {
        const bs = cells(data.base, 'base', probs, (v) => typeof v === 'boolean', 'true or false');
        if (sh && bs && (sh[0] !== bs[0] || (sh[0] && sh[1] !== bs[1]))) probs.push(`base must have the shape of cells (${sh[0]} × ${sh[1]}), got ${bs[0]} × ${bs[1]}`);
      }
      if (data.threshold !== undefined && !(fin(data.threshold) && data.threshold >= 0 && data.threshold < 1)) probs.push('threshold must be a number from 0 up to, not including, 1');
      if (data.groups !== undefined) {
        const g = data.groups;
        if (!isList(g) || Array.prototype.some.call(g, (v) => !Number.isInteger(v) || v < 0)) probs.push('groups must be an array of whole numbers ≥ 0, one for each column');
        else if (sh && sh[0] && g.length !== sh[1]) probs.push(`groups has ${g.length} entries and cells ${sh[1]} columns`);
      }
      break;
    }
    case 'heat': cells(data.cells, 'cells', probs); flag('log'); positive('floor'); positive('max'); break;
    case 'field': cells(data.cells, 'cells', probs); positive('scale'); break;
    case 'trace': {
      chart(data, probs, flag, positive);
      const x = data.x;
      const s = job && job.samples;
      const watched = s ? [...(s.at || []), ...(s.before || [])] : [];
      if (x !== undefined && !TRACE_X.has(x)) {
        if (!isObj(x) || typeof x.calls !== 'string') probs.push(`x must be 'cycles', 'steps', 'k' or { calls: name }`);
        else if (job && s && !watched.includes(x.calls)) probs.push(`x: { calls: '${x.calls}' } must name one of samples.at or samples.before`);
      }
      if (!Array.isArray(data.series) || !data.series.length) { probs.push('series must be an array of at least one series'); break; }
      data.series.forEach((se, i) => {
        const w = `series[${i}]`;
        if (!isObj(se)) { probs.push(`${w} must be an object`); return; }
        label(se, w, probs);
        if (se.from !== undefined) {
          unknown(se, SERIES_KEYS.samples, w, probs);
          if (se.from !== 'samples') { probs.push(`${w}.from must be 'samples' (a series of its own gives y, and x if it likes)`); return; }
          if (job && !s) { probs.push(`${w}: from 'samples' needs a job with samples`); return; }
          if (se.channel !== undefined && typeof se.channel !== 'string') probs.push(`${w}.channel must be the name of a channel`);
          else if (s && se.channel !== undefined && !(s.channels || ['value']).includes(se.channel)) probs.push(`${w}.channel '${se.channel}' is not one of samples.channels`);
          return;
        }
        unknown(se, SERIES_KEYS.own, w, probs);
        if (!numbers(se.y, `${w}.y`, probs)) return;
        if (se.x !== undefined && numbers(se.x, `${w}.x`, probs) && se.x.length !== se.y.length) probs.push(`${w}: x has ${se.x.length} entries and y ${se.y.length}`);
      });
      break;
    }
    case 'plot': {
      chart(data, probs, flag, positive);
      const okX = numbers(data.x, 'x', probs);
      if (data.xlabels !== undefined) {
        if (!Array.isArray(data.xlabels) || data.xlabels.some((v) => typeof v !== 'string')) probs.push('xlabels must be an array of strings');
        else if (okX && data.xlabels.length !== data.x.length) probs.push(`xlabels has ${data.xlabels.length} entries and x ${data.x.length}`);
      }
      if (!Array.isArray(data.series) || !data.series.length) { probs.push('series must be an array of at least one series'); break; }
      data.series.forEach((se, i) => {
        const w = `series[${i}]`;
        if (!isObj(se)) { probs.push(`${w} must be an object`); return; }
        label(se, w, probs);
        unknown(se, SERIES_KEYS.plot, w, probs);
        if (numbers(se.y, `${w}.y`, probs) && okX && se.y.length !== data.x.length) probs.push(`${w}: y has ${se.y.length} entries and x ${data.x.length}`);
      });
      break;
    }
    case 'ticks': {
      numbers(data.truth, 'truth', probs, VIEW_LIMITS.ticks);
      numbers(data.marks, 'marks', probs, VIEW_LIMITS.ticks);
      positive('scale');
      flag('log'); flag('stack');
      if (data.window !== undefined) {
        const w = data.window;
        if (!Array.isArray(w) || w.length !== 2 || !w.every(fin) || !(w[0] < w[1])) probs.push('window must be [lo, hi] with finite lo < hi');
        else if (data.log === true && !(w[0] > 0)) probs.push('on a log axis, window must have lo > 0');
      }
      break;
    }
    default:
  }
  return probs;
}

/**
 * A trace's series resolved against sample points (API §10.6): each `from: 'samples'` series
 * gains `x` and `y` arrays; others keep theirs (x defaults to 0, 1, 2, …).
 */
export function resolveTrace(data, samples, job) {
  const chans = (job.samples && job.samples.channels) || ['value'];
  const xOf = (pt) => {
    const x = data.x ?? 'cycles';
    if (x === 'cycles') return pt.cycles;
    if (x === 'steps') return pt.steps;
    if (x === 'k') return pt.k;
    return pt.calls[x.calls] ?? null;
  };
  return {
    ...data,
    series: data.series.map((se) => {
      if (se.from === 'samples') {
        const c = chans.indexOf(se.channel ?? chans[0]);
        const pts = samples ? samples.points : [];
        return { ...se, x: pts.map(xOf), y: pts.map((pt) => pt.y[c] ?? null) };
      }
      return { ...se, x: se.x ?? Array.from(se.y, (_, i) => i) };
    }),
  };
}
