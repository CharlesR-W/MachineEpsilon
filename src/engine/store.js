// store.js — the drum: the memory cost model of docs/expansion/track-10.md §2 (API.md §10.7).
//
// Every array of job memory is laid out in lines of `words` cells, each array and each matrix row
// starting a fresh line. A store of `lines` lines, fully associative and least-recently-used, holds
// the lines in fast memory; a touch of an absent line is a miss and costs `miss` cycles at once.
// The VM calls touch() from its read and write sites (never from natives or the immediate line,
// where vm.mem is null); the runner opens and closes per-call records and evicts on ctx.load.

const LAST_MAX = 2000;

function lineOf(d, k, words) {
  return d.isMatrix
    ? d.base + Math.floor(k / d.cols) * d.perRow + Math.floor((k % d.cols) / words)
    : d.base + Math.floor(k / words);
}

/** Mark this line most recently used. Return the evicted line, if any. */
function visitLine(resident, line, capacity) {
  resident.delete(line);
  resident.set(line, true);
  if (resident.size <= capacity) return null;
  const oldest = resident.keys().next().value;
  resident.delete(oldest);
  return oldest;
}

export class Store {
  /**
   * cfg: { lines, words, miss }; vm: the deck's VM (misses add to vm.cycles); bufs: the memory
   * Buffers in declaration order; sink: optional test-only callback for every touch.
   */
  constructor(cfg, vm, bufs, sink = null) {
    this.lines = cfg.lines; this.words = cfg.words; this.miss = cfg.miss;
    this.vm = vm;
    this.sink = sink;
    this.layout = [];
    let base = 0;
    for (const b of bufs) {
      const isMatrix = b.kind === 'matrix';
      const perRow = Math.ceil((isMatrix ? b.cols : b.rows) / this.words);
      const count = isMatrix ? b.rows * perRow : perRow;
      const stats = { touches: 0, hits: 0, misses: 0 };
      b.drum = { base, perRow, isMatrix, cols: b.cols, stats, name: b.name };
      this.layout.push({ name: b.name, kind: b.kind, rows: b.rows, cols: isMatrix ? b.cols : 1, base, perRow, lines: count, buf: b });
      base += count;
    }
    this.totalLines = base;
    this.resident = new Map();               // line id -> true; insertion order = recency (oldest first)
    this.fetches = new Int32Array(base);
    this.touches = 0; this.hits = 0; this.misses = 0; this.evictions = 0;
    this.calls = [];                         // per driver-level call records
    this.cur = null;
    this.last = [];                          // touches of the statement just executed (tracing only)
    this.lastStatement = -1;
  }

  /** One read or write of cell k of buffer b. */
  touch(b, k, write) {
    const d = b.drum;
    if (!d) return; // not job memory (cannot happen for valid jobs)
    const line = lineOf(d, k, this.words);
    const res = this.resident;
    const hit = res.has(line);
    const evicted = visitLine(res, line, this.lines);
    this.touches++; d.stats.touches++;
    if (hit) {
      this.hits++; d.stats.hits++;
    } else {
      this.misses++; d.stats.misses++;
      this.fetches[line]++;
      if (evicted !== null) this.evictions++;
      this.vm.cycles += this.miss;
    }
    const c = this.cur;
    if (c !== null) {
      c.touches++;
      if (hit) c.hits++;
      else { c.misses++; c.byArray[d.name] = (c.byArray[d.name] || 0) + 1; }
    }
    if (this.vm.tracing) {
      if (this.lastStatement !== this.vm.statements) { this.last = []; this.lastStatement = this.vm.statements; }
      if (this.last.length < LAST_MAX) this.last.push({ array: d.name, index: k, line, write, hit, evicted });
    }
    if (this.sink !== null) this.sink({ array: d.name, index: k, line, write, hit, evicted });
  }

  /** Private LRU for a paused statement's preview. Only costs are needed to check caps. */
  previewCost() {
    const resident = new Map(this.resident);
    return (b, k) => {
      if (!b.drum) return 0;
      const line = lineOf(b.drum, k, this.words);
      const cost = resident.has(line) ? 0 : this.miss;
      visitLine(resident, line, this.lines);
      return cost;
    };
  }

  /** ctx.load(name): every line of that array leaves the store, free; the others keep their order. */
  evictArray(name) {
    const L = this.layout.find((x) => x.name === name);
    if (!L) return;
    for (let id = L.base; id < L.base + L.lines; id++) this.resident.delete(id);
  }

  openCall(routine) {
    this.cur = { routine, touches: 0, hits: 0, misses: 0, byArray: {}, state: 'running' };
    this.calls.push(this.cur);
  }
  closeCall(state) {
    if (this.cur === null) return;
    this.cur.state = state;
    this.cur = null;
  }

  byArray() {
    const out = {};
    for (const L of this.layout) out[L.name] = { ...L.buf.drum.stats };
    return out;
  }
  /** Detached telemetry for the store panel (API §10.7). */
  snapshot() {
    return {
      lines: this.lines, words: this.words, miss: this.miss,
      layout: this.layout.map(({ buf, ...rest }) => rest),
      totalLines: this.totalLines,
      resident: [...this.resident.keys()],
      fetches: Int32Array.from(this.fetches),
      touches: this.touches, hits: this.hits, misses: this.misses, evictions: this.evictions,
      drumCycles: this.misses * this.miss,
      byArray: this.byArray(),
      calls: this.calls.map((c) => ({ ...c, byArray: { ...c.byArray } })),
      last: this.vm.tracing ? (this.lastStatement === this.vm.statements ? this.last.map((t) => ({ ...t })) : []) : null,
    };
  }
  /** What the deck result keeps after Verify. */
  summary() {
    const s = this.snapshot();
    return { touches: s.touches, hits: s.hits, misses: s.misses, evictions: s.evictions, drumCycles: s.drumCycles, byArray: s.byArray, calls: s.calls };
  }
}
