// views.js — the schema of job views (API.md §10.6): declarations and the data a view returns.
// Both checks return a list of problems (strings), empty when fine.

export const VIEW_KINDS = ['spy', 'heat', 'trace', 'plot', 'ticks', 'field', 'store'];
const TRACE_X = new Set(['cycles', 'steps', 'k']);

/** Problems with job.views (the declarations). */
export function validateViews(job) {
  const probs = [];
  if (job.views === undefined) return probs;
  if (!Array.isArray(job.views)) return ['job.views must be an array'];
  job.views.forEach((v, k) => {
    const where = `views[${k}]`;
    if (!v || typeof v !== 'object') { probs.push(`${where} must be an object`); return; }
    if (!VIEW_KINDS.includes(v.kind)) probs.push(`${where}: kind must be one of ${VIEW_KINDS.join(', ')}, got ${v.kind}`);
    if (typeof v.title !== 'string' || !v.title) probs.push(`${where}: title must be a non-empty string`);
    if (v.kind === 'store') {
      if (!job.store) probs.push(`${where}: a store view needs a job with store`);
      if (v.data !== undefined) probs.push(`${where}: a store view has no data function (it reads run.store())`);
    } else if (typeof v.data !== 'function') probs.push(`${where}: data(test, mem, info) must be a function`);
  });
  return probs;
}

const num = (v) => v === null || (typeof v === 'number' && Number.isFinite(v));
const bool = (v) => v === undefined || typeof v === 'boolean';

function numbers(arr, what, probs) {
  if (!Array.isArray(arr)) { probs.push(`${what} must be an array`); return false; }
  for (let i = 0; i < arr.length; i++) if (!num(arr[i])) { probs.push(`${what}[${i}] must be a finite number or null, got ${arr[i]}`); return false; }
  return true;
}
function cells(c, what, probs, test = num, kind = 'a finite number or null') {
  if (!Array.isArray(c)) { probs.push(`${what} must be an array of rows`); return null; }
  let width = null;
  for (let i = 0; i < c.length; i++) {
    const row = c[i];
    if (!Array.isArray(row) && !ArrayBuffer.isView(row)) { probs.push(`${what}[${i}] must be an array`); return null; }
    if (width === null) width = row.length;
    else if (row.length !== width) { probs.push(`${what}: rows have different lengths (${width} and ${row.length})`); return null; }
    for (let j = 0; j < row.length; j++) if (!test(row[j])) { probs.push(`${what}[${i}][${j}] must be ${kind}, got ${row[j]}`); return null; }
  }
  return [c.length, width ?? 0];
}

/**
 * Problems with the value a view's data function returned. `job` (optional) lets a trace's
 * references to samples be checked.
 */
export function checkViewData(kind, data, job = null) {
  const probs = [];
  if (kind === 'store') return probs;
  if (!data || typeof data !== 'object') return [`data must return an object, got ${data === null ? 'null' : typeof data}`];
  const flag = (k) => { if (!bool(data[k])) probs.push(`${k} must be true or false`); };
  switch (kind) {
    case 'spy': {
      const sh = cells(data.cells, 'cells', probs);
      if (data.base !== undefined) {
        const bs = cells(data.base, 'base', probs, (v) => typeof v === 'boolean', 'true or false');
        if (sh && bs && (sh[0] !== bs[0] || (sh[0] && sh[1] !== bs[1]))) probs.push(`base must have the shape of cells (${sh[0]} × ${sh[1]}), got ${bs[0]} × ${bs[1]}`);
      }
      if (data.threshold !== undefined && !(typeof data.threshold === 'number' && Number.isFinite(data.threshold) && data.threshold >= 0)) probs.push(`threshold must be a finite number ≥ 0`);
      break;
    }
    case 'heat': cells(data.cells, 'cells', probs); flag('log'); break;
    case 'field': cells(data.cells, 'cells', probs); break;
    case 'trace': {
      if (!Array.isArray(data.series)) { probs.push('series must be an array'); break; }
      const s = job && job.samples;
      const watched = s ? [...(s.at || []), ...(s.before || [])] : [];
      data.series.forEach((se, i) => {
        const w = `series[${i}]`;
        if (!se || typeof se !== 'object') { probs.push(`${w} must be an object`); return; }
        if (typeof se.label !== 'string') probs.push(`${w}.label must be a string`);
        if (se.from !== undefined) {
          if (se.from !== 'samples') { probs.push(`${w}.from must be 'samples'`); return; }
          if (job && !s) { probs.push(`${w}: from 'samples' needs a job with samples`); return; }
          if (s && se.channel !== undefined && !(s.channels || ['value']).includes(se.channel)) probs.push(`${w}.channel '${se.channel}' is not one of samples.channels`);
          return;
        }
        if (!numbers(se.y, `${w}.y`, probs)) return;
        if (se.x !== undefined && numbers(se.x, `${w}.x`, probs) && se.x.length !== se.y.length) probs.push(`${w}: x has ${se.x.length} entries and y ${se.y.length}`);
      });
      const x = data.x;
      if (x !== undefined && !TRACE_X.has(x)) {
        if (!x || typeof x !== 'object' || typeof x.calls !== 'string') probs.push(`x must be 'cycles', 'steps', 'k' or { calls: name }`);
        else if (job && s && !watched.includes(x.calls)) probs.push(`x: { calls: '${x.calls}' } must name one of samples.at or samples.before`);
      }
      flag('logy');
      break;
    }
    case 'plot': {
      const okX = numbers(data.x, 'x', probs);
      if (!Array.isArray(data.series)) { probs.push('series must be an array'); break; }
      data.series.forEach((se, i) => {
        if (!se || typeof se !== 'object') { probs.push(`series[${i}] must be an object`); return; }
        if (typeof se.label !== 'string') probs.push(`series[${i}].label must be a string`);
        if (numbers(se.y, `series[${i}].y`, probs) && okX && se.y.length !== data.x.length) probs.push(`series[${i}]: y has ${se.y.length} entries and x ${data.x.length}`);
      });
      for (const k of ['logx', 'logy', 'points']) flag(k);
      if (data.lines !== undefined) {
        if (!Array.isArray(data.lines)) probs.push('lines must be an array');
        else data.lines.forEach((l, i) => {
          if (!l || typeof l.y !== 'number' || !Number.isFinite(l.y)) probs.push(`lines[${i}].y must be a finite number`);
          else if (l.label !== undefined && typeof l.label !== 'string') probs.push(`lines[${i}].label must be a string`);
        });
      }
      if (data.xlabels !== undefined) {
        if (!Array.isArray(data.xlabels) || data.xlabels.some((s) => typeof s !== 'string')) probs.push('xlabels must be an array of strings');
        else if (okX && data.xlabels.length !== data.x.length) probs.push(`xlabels has ${data.xlabels.length} entries and x ${data.x.length}`);
      }
      if (data.floor !== undefined && !(typeof data.floor === 'number' && Number.isFinite(data.floor) && data.floor > 0)) probs.push('floor must be a finite number > 0');
      break;
    }
    case 'ticks': {
      numbers(data.truth, 'truth', probs);
      numbers(data.marks, 'marks', probs);
      if (data.scale !== undefined && !(typeof data.scale === 'number' && Number.isFinite(data.scale) && data.scale > 0)) probs.push('scale must be a finite number > 0');
      if (data.window !== undefined) {
        const w = data.window;
        if (!Array.isArray(w) || w.length !== 2 || !w.every((v) => typeof v === 'number' && Number.isFinite(v)) || !(w[0] < w[1])) probs.push('window must be [lo, hi] with finite lo < hi');
      }
      flag('log'); flag('stack');
      break;
    }
    default: probs.push(`unknown view kind '${kind}'`);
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
      return { ...se, x: se.x ?? se.y.map((_, i) => i) };
    }),
  };
}
