// Frames prototype v0.3: the job screen. The program (with its editing line and the tiles) is at
// the left, the arrays at the right. A program is a list of blocks (see src/frames/lang.js).
import * as fp from '../../src/engine/fp.js';
import { parseOrder, execOrder, runSheet, cloneState, tokenize, refsOf, partRect, partAt, partShape, partWords, partsOf, loopInfo, normBlock, FrameError, SHAPE_WORD, PARTS, JOINS, faultMessage } from '../../src/frames/lang.js';
import { JOBS, jobById, decksOf, loadDeck, routinesFor, envFor, measure, judge, arraysOf } from '../../src/frames/jobs.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// A fault's message begins with its place ("Step 2 of the loop over the rows of A, at row 3: …"). Where the
// page already shows the place, it shows this instead: the reason, after any tiles it happened inside.
const reason = (e) => (e.detail === undefined ? e.message : faultMessage({ detail: e.detail, trail: e.trail, where: null }));
const KEY = 'frames.v3';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ } };
const UI = (saved._ui ||= { job: true, tests: false });

const q = new URLSearchParams(location.search);
const S = { job: jobById(q.get('job')) || JOBS[0], sheet: [], deck: 0, active: 0, cursor: 0, editing: null, verdict: null, run: null, infos: [], base: null, playing: null, hover: null, drag: null };

// ---------- state ----------
const env = () => envFor(S.job, saved);
const deck = () => decksOf(S.job)[S.deck];
const param = (name) => S.job.params.find((p) => p.name === name);
const kindOf = (name) => { const p = param(name); return p && p.kind !== 'num' ? p.kind : undefined; };
const modesOf = (b) => (S.infos[b] ? S.infos[b].modes : null);

function setJob(job, demo) {
  S.job = job; S.deck = 0; S.active = 0; S.editing = null; S.verdict = null;
  const arrays = loadDeck(job, decksOf(job)[0]).arrays;
  S.sheet = structuredClone(demo ? job.reference : (saved[job.id] && saved[job.id].sheet) || []).map((b) => normBlock(b, arrays));
  $('bar').value = '';
  rerun(); S.cursor = Math.max(0, lastStopOf(0, null));
  render();
}
function rerun() {
  S.base = loadDeck(S.job, deck());
  S.infos = S.sheet.map((blk) => { if (blk.kind !== 'loop') return null; try { return loopInfo(blk, S.base.arrays); } catch { return null; } });
  S.run = runSheet(S.sheet, loadDeck(S.job, deck()), env());
  if (S.cursor >= S.run.stops.length) S.cursor = Math.max(0, S.run.stops.length - 1);
}
function changed() {
  S.verdict = null;
  (saved[S.job.id] ||= {}).sheet = S.sheet;
  persist(); rerun();
}
/** Index of the last stop in block b at its pass `pos` (null: the block's first pass); -1 if not reached. */
function lastStopOf(b, pos) {
  const st = S.run.stops; let first = null, found = -1;
  for (let i = 0; i < st.length; i++) {
    if (st[i].b !== b) continue;
    if (first === null) first = st[i].pos;
    if (st[i].pos === (pos === null ? first : pos)) found = i;
  }
  return found;
}
const curStop = () => S.run.stops[S.cursor] || null;
const curPos = () => { const s = curStop(); return s && s.b === S.active ? s.pos : null; };

/** The state a new (or edited) step would act on: { stop } or { why }. */
function context() {
  if (!S.sheet.length) return { why: 'Add a loop first.' };
  const st = S.run.stops, b = S.active;
  let pos = curPos();
  const mine = st.filter((s) => s.b === b);
  if (!mine.length) return { why: S.run.error ? 'An earlier step stops with an error, so this part of the program is never reached.' : 'This block is never reached: the loop has no positions on this test, or an earlier "stop if" ended the program.' };
  if (pos === null) pos = mine[0].pos;
  const here = mine.filter((s) => s.pos === pos);
  if (S.editing) {
    const before = here.find((s) => s.o === S.editing.o - 1);
    return before && !before.error ? { stop: before } : { why: 'An earlier step stops with an error at this position.' };
  }
  const last = here[here.length - 1];
  if (last.error) return { why: last.o < 0 ? reason(last.error) : `Step ${last.o + 1} stops with an error at this position. Correct it first (click it).` };
  return { stop: last };
}
function preview() {
  const text = $('bar').value;
  if (!text.trim()) return null;
  const ctx = context();
  if (!ctx.stop) return { error: new FrameError(ctx.why), ctx: null };
  try {
    const node = parseOrder(text);
    const st = cloneState(ctx.stop);
    const res = execOrder(node, st, ctx.stop.k, env(), modesOf(ctx.stop.b));
    return { node, res, after: st, ctx: ctx.stop };
  } catch (err) {
    if (!(err instanceof FrameError)) throw err;
    return { error: err, ctx: ctx.stop };
  }
}
/** Variables the program defines: [{ name, kind: 'number' | 'row marker', step }]. */
function variables() {
  const out = new Map();
  S.sheet.forEach((blk) => blk.orders.forEach((t, o) => {
    try {
      const n = parseOrder(t);
      if (n.k !== 'set') return;
      for (const tg of n.targets) {
        if (tg.part || tg.first || param(tg.name) || out.has(tg.name)) continue;
        out.set(tg.name, { name: tg.name, kind: n.expr.k === 'call' && n.expr.fn.toLowerCase() === 'argmax' ? 'row marker' : 'number', step: o + 1 });
      }
    } catch { /* unparsable */ }
  }));
  return [...out.values()];
}

// ---------- loops in words ----------
const HOW = {
  diag: { noun: 'diagonal entry', of: 'the diagonal of', fwd: 'from the top-left corner down', back: 'from the bottom-right corner up', g: { fwd: '↘', back: '↖' } },
  rows: { noun: 'row', of: 'the rows of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
  cols: { noun: 'column', of: 'the columns of', fwd: 'left to right', back: 'right to left', g: { fwd: '→', back: '←' } },
  entries: { noun: 'entry', of: 'the entries of', fwd: 'top to bottom', back: 'bottom to top', g: { fwd: '↓', back: '↑' } },
};
const howOf = (blk) => (kindOf(blk.of) === 'vec' ? 'entries' : blk.how);
const overWords = (o) => `${HOW[howOf(o)].of} ${o.of}`;
const overKey = (o) => `${o.of}:${kindOf(o.of) === 'vec' ? 'rows' : o.how}`;
/** The loops a job offers: [{ of, how }]. Columns of the same length are cut together, so one of them stands for all. */
function loopOptions(job) {
  const out = [], seen = new Set();
  for (const p of arraysOf(job)) {
    if (p.kind === 'mat') { for (const how of ['diag', 'rows', 'cols']) if (job.loops.includes(how)) out.push({ of: p.name, how }); }
    else if (job.loops.includes('entries')) { const d = String((p.dims || ['n'])[0]); if (!seen.has(d)) { seen.add(d); out.push({ of: p.name, how: 'rows' }); } }
  }
  return out;
}
/** Where a stop is, in words: "row 2", "pass 3". */
function whereWords(blk, s) {
  if (!blk || blk.kind === 'once') return '';
  return blk.kind === 'repeat' ? `pass ${s.pos + 1}` : `${HOW[howOf(blk)].noun} ${s.k + 1}`;
}

// ---------- small renderers ----------
const SIL = { num: '•', col: '▮', row: '▬', blk: '■', mark: '⚑' };
/** A 3 × 3 (or 3 × 1) picture of a part: this is the part's label. */
function pic(kind, mode, part) {
  const arr = { r: 3, c: kind === 'vec' ? 1 : 3 };
  const rect = part ? (mode ? partRect(arr, mode, part, 1) : null) : { r0: 0, r1: 3, c0: 0, c1: arr.c };
  const cells = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < arr.c; j++) {
    const on = rect && i >= rect.r0 && i < rect.r1 && j >= rect.c0 && j < rect.c1;
    cells.push(`<i class="${on ? 'on' : ''}${on && part && i === 1 && (arr.c === 1 || j === 1 || mode === 'rows') && (mode !== 'rows' || part === 'here') && part.startsWith('here') ? ' pv' : ''}"></i>`);
  }
  return `<span class="pic ${kind === 'vec' ? 'v' : 'm'}">${cells.join('')}</span>`;
}
/** The way the block b cuts `name`, or (for tiles) the first way that has this part. */
function modeFor(name, part, b = S.active) {
  const m = modesOf(b) && modesOf(b)[name];
  if (m && (!part || partsOf(m).includes(part))) return m;
  if (!part) return null;
  return kindOf(name) === 'vec' ? 'vec' : ['both', 'rows', 'cols'].find((x) => partsOf(x).includes(part)) || null;
}
function shapeText(arr, mode, part, r) {
  const t = partShape(arr, mode, part), R = r.r1 - r.r0, C = r.c1 - r.c0;
  return t === 'num' ? SIL.num : t === 'col' ? `${SIL.col}${R}` : t === 'row' ? `${SIL.row}${C}` : `${SIL.blk}${R}×${C}`;
}
const KEYWORDS = ['stop', 'if', 'here', 'next', 'identity'];
/** A step as chips and signs. With a stop, each part also shows its present shape. */
function pretty(text, b, stop) {
  let toks;
  try { toks = tokenize(text); } catch { return `<span class="plain">${esc(text)}</span>`; }
  const sign = { '-': '−', '*': '×', '-=': '−=', '*=': '×=', '<=': '≤', '>=': '≥', "'": '<sup>T</sup>' };
  const modes = modesOf(b);
  let out = '';
  toks.forEach((t, i) => {
    if (t.t === 'ref') {
      const [name, partRaw] = t.v.split('.');
      const part = partRaw ? PARTS.find((p) => p.toLowerCase() === partRaw.toLowerCase()) : null;
      const kind = kindOf(name);
      const called = toks[i + 1] && toks[i + 1].v === '(';
      if (kind && (part || !partRaw)) {
        const mode = part ? modes && modes[name] : null;
        let shape = '';
        if (stop && stop.arrays[name] && (!part || (stop.k !== null && mode && partsOf(mode).includes(part)))) {
          shape = `<em>${shapeText(stop.arrays[name], mode, part, partRect(stop.arrays[name], mode, part, stop.k ?? 0))}</em>`;
        }
        out += `<span class="chip" data-refa="${name}" data-part="${part || ''}" data-b="${b}">${pic(kind, part ? modeFor(name, part, b) : null, part)}${esc(name)}${part ? '.' + part : ''}${shape}</span>`;
      } else out += `<span class="${called || KEYWORDS.includes(t.v) ? 'fn' : 'nm'}">${esc(t.v)}</span>`;
    } else if (t.t === 'num') out += `<span class="nm">${esc(t.v)}</span>`;
    else out += `<span class="sg${t.v === "'" || t.v === '(' || t.v === ')' || t.v === ',' ? ' tight' : ''}">${sign[t.v] || esc(t.v)}</span>`;
  });
  return out;
}
const shapeWords = (v) => (v.t === 'num' ? 'a number' : v.t === 'mark' ? 'a row marker' : v.t === 'blk' ? `a ${v.r} × ${v.c} block` : `a ${SHAPE_WORD[v.t]} of ${v.t === 'col' ? v.r : v.c}`);
const pct = (x) => (Number.isFinite(x) ? (100 * x < 0.095 ? (100 * x).toPrecision(1) : (100 * x).toFixed(1)) + '%' : 'no number');
const offWords = (value) => `${S.job.words.off} ${pct(value)} ${S.job.words.of} (allowed ${pct(S.job.tol)})`;

// ---------- render ----------
/** full = false while typing: the program list and the tiles are left alone, so the caret stays put. */
function render(full = true) {
  const pv = preview();
  const base = (pv && pv.ctx) || curStop() || { ...loadDeck(S.job, deck()), b: -1, k: null, pos: 0, o: -1 };
  S.view = base;
  if (full) { renderTabs(); renderJob(); renderProgram(); renderAdds(); renderTiles(); }
  renderTests(); renderComposer(pv); renderPosition(base, pv); renderTable(base, pv); renderNums(base, pv); renderGloss(base, pv);
  // Typing always lands in the step being written: redrawing a clicked button must not drop the keyboard focus.
  if ($('slot') && document.activeElement === document.body) $('bar').focus({ preventScroll: true });
}
function renderTabs() {
  $('tabs').innerHTML = JOBS.map((j) => `<button class="tab${j === S.job ? ' on' : ''}" data-job="${j.id}"><b>${j.no}</b> ${j.title}${saved[j.id] && saved[j.id].accepted ? ' <i>✓</i>' : ''}</button>`).join('');
}
function renderJob() {
  const j = S.job;
  $('job').className = `card${UI.job ? ' open' : ''}`;
  $('job').innerHTML = `<button id="jobtoggle" title="show or hide the full description">${UI.job ? '▾' : '▸'}</button>
    <div><span class="jt"><b>${j.no}</b> ${j.title}</span> <span class="task">${esc(j.task)}</span>
    ${UI.job ? `<p><b>Passes when</b> ${esc(j.accept)}</p><p class="fresh"><b>New in this job</b> ${esc(j.fresh)}</p>` : ''}</div>`;
}
function renderTests() {
  const v = S.verdict, all = decksOf(S.job);
  const said = (r) => (!r ? '' : r.fault ? 'error' : 'off by ' + pct(r.value));
  const dots = all.map((d, i) => {
    const r = v && v.decks[i];
    return `<button class="dot${r ? (r.ok ? ' ok' : ' bad') : ''}${i === S.deck ? ' on' : ''}" data-deck="${i}" title="${esc(d.name)}${r ? ': ' + said(r) : ''}">${r ? (r.ok ? '✓' : '✗') : i + 1}</button>`;
  }).join('');
  const list = UI.tests ? `<div class="tlist">${all.map((d, i) => {
    const r = v && v.decks[i];
    return `<button class="deck${i === S.deck ? ' on' : ''}" data-deck="${i}"><span>${i + 1}. ${esc(d.name)}</span><em class="${r && !r.ok ? 'bad' : ''}">${said(r)}</em></button>`;
  }).join('')}</div>` : '';
  $('decks').innerHTML = `<div class="trow"><span class="lab">Tests</span>${dots}<span class="tname">shown: <b>${esc(deck().name)}</b></span><button id="testtoggle" class="link">${UI.tests ? 'hide list' : 'list'}</button></div>${list}`;
  const box = $('verdict');
  if (!v) { box.className = ''; box.innerHTML = ''; $('scores').innerHTML = ''; return; }
  const bad = v.decks.findIndex((d) => !d.ok);
  box.className = v.ok ? 'ok' : 'bad';
  box.innerHTML = v.ok ? `<b>Passed all ${v.decks.length} tests.</b> ${esc(S.job.earns)}`
    : bad < 0 ? `<b>Failed</b>: ${esc(v.message)}`
    : `<b>Failed</b> test “${esc(v.decks[bad].name)}”: ${v.decks[bad].fault ? esc(v.decks[bad].fault.message) : offWords(v.decks[bad].value)}. Its numbers are now shown.`;
  $('scores').innerHTML = `<span>time <b>${v.time}</b><i>cycles</i></span><span>size <b>${v.size}</b><i>steps</i></span><span>error <b class="${v.ok ? '' : 'bad'}">${Number.isFinite(v.error) ? v.error.toFixed(2) : '—'}</b><i>of allowance</i></span>`;
}
function blockHead(blk, b) {
  const x = `<span class="fill"></span><button class="x" data-delb="${b}" title="remove this whole block">×</button>`;
  if (blk.kind === 'once') return `<b>Once</b><span>not in a loop: the arrays are whole</span>${x}`;
  if (blk.kind === 'repeat') return `<b>Repeat</b><input class="times" type="number" min="1" max="1000" value="${blk.times}" data-times="${b}" title="how many times these steps run"><span>times, on whole arrays · “stop if” ends it early</span>${x}`;
  const h = HOW[howOf(blk)], opts = loopOptions(S.job);
  if (!opts.some((o) => overKey(o) === overKey(blk))) opts.push({ of: blk.of, how: blk.how });
  const over = opts.length > 1
    ? `<select data-over="${b}" title="what this loop visits">${opts.map((o) => `<option value="${overKey(o)}"${overKey(o) === overKey(blk) ? ' selected' : ''}>${overWords(o)}</option>`).join('')}</select>`
    : `<i>${overWords(blk)}</i>`;
  const dir = `<button class="turn" data-turn="${b}" title="run this loop in the other direction"><b>${h.g[blk.dir]}</b> ${h[blk.dir]} ⇄</button>`;
  const range = S.job.ranges || blk.range !== 'all'
    ? `<select data-range="${b}" title="which positions the loop visits">${[['all', `every ${h.noun}`], ['butFirst', 'all but the first'], ['butLast', 'all but the last']].map(([v, w]) => `<option value="${v}"${blk.range === v ? ' selected' : ''}>${w}</option>`).join('')}</select>` : '';
  return `<b>Loop</b><span>over</span>${over}${dir}${range}${x}`;
}
function renderProgram() {
  const comp = $('composer'), bar = $('bar');
  const had = document.activeElement === bar, sel = [bar.selectionStart, bar.selectionEnd];
  $('home').append(comp);
  const cur = curStop(), j = S.job;
  const outs = j.params.filter((p) => p.kind === 'num' && p.role === 'out').map((p) => p.name);
  const sig = `${outs.length ? outs.join(', ') + ' = ' : ''}${j.routine || j.title.toLowerCase()}(${j.params.filter((p) => !outs.includes(p.name)).map((p) => p.name).join(', ')})`;
  const head = `<div class="lab">Program <span>${esc(sig)}</span></div>`;
  const body = S.sheet.map((blk, b) => {
    const fault = S.run.error && S.run.error.at.b === b ? S.run.error : null;
    const orders = blk.orders.map((t, o) => {
      if (S.editing && S.editing.b === b && S.editing.o === o) return '<div class="slot" id="slot"></div>';
      const on = cur && cur.b === b && cur.o === o && !bar.value;
      const bad = fault && fault.at.o === o;
      const where = bad ? whereWords(blk, fault.at) : '';
      return `<div class="ord${on ? ' on' : ''}${bad ? ' bad' : ''}" data-b="${b}" data-o="${o}" title="click to edit this step"><span class="no">${o + 1}</span><span class="tx">${pretty(t, b)}</span><button class="x" data-del="${b}:${o}" title="remove this step">×</button></div>`
        + (bad ? `<div class="ordmsg">${esc(reason(fault))} (${where ? where + ', ' : ''}test “${esc(deck().name)}”)</div>` : '');
    }).join('');
    const headFault = fault && fault.at.o < 0 ? `<div class="ordmsg">${esc(reason(fault))}</div>` : '';
    const slot = b === S.active && !S.editing ? '<div class="slot" id="slot"></div>' : '';
    return `<div class="blk${b === S.active ? ' active' : ''}${blk.kind === 'loop' ? '' : ' plain'}" data-b="${b}"><div class="bhead" data-b="${b}">${blockHead(blk, b)}</div>${headFault}${orders}${slot}</div>`;
  }).join('');
  const empty = S.sheet.length ? '' : '<p class="empty">The program is empty. Add a block below. A <b>loop</b> visits the positions of an array one after another; at each one the arrays are cut into parts around that position, and each step says what one part becomes.</p>';
  $('sheet').innerHTML = head + empty + body;
  const slot = $('slot');
  // Typing always lands in the step being written: a re-render must not drop the keyboard focus.
  if (slot) { slot.append(comp); if (had || document.activeElement === document.body) { bar.focus({ preventScroll: true }); bar.setSelectionRange(sel[0], sel[1]); } }
}
function renderAdds() {
  const j = S.job, opts = loopOptions(j);
  let html = '<span>Add</span>';
  if (opts.length <= 3) html += opts.map((o, i) => `<button data-add="loop" data-i="${i}" title="a loop that visits ${overWords(o)} one after another"><b>${HOW[howOf(o)].g.fwd}</b> loop over ${overWords(o)}</button>`).join('');
  else html += `<select id="addloop" title="a loop visits the positions of an array one after another"><option value="">a loop over …</option>${opts.map((o, i) => `<option value="${i}">${HOW[howOf(o)].g.fwd} ${overWords(o)}</option>`).join('')}</select>`;
  if (j.loops.includes('repeat')) html += '<button data-add="repeat" title="steps that run a number of times, on whole arrays"><b>↻</b> repeat</button>';
  if (j.loops.includes('once')) html += '<button data-add="once" title="steps that run once, on whole arrays">steps outside a loop</button>';
  $('adds').innerHTML = html;
}
const TIPS = {
  '=': 'becomes: the part on the left is replaced by the right side',
  '-=': 'subtract the right side from what is there', '+=': 'add the right side to what is there', '/=': 'divide what is there by the right side', '*=': 'multiply what is there by the right side',
  '+': 'add: both sides must have the same shape', '-': 'subtract: both sides must have the same shape',
  '/': 'divide by a number (costs 4 cycles; + − × cost 1)', '(': 'group', ')': 'group', ',': 'separates the things a program takes, or several results',
  "'": 'transpose: a column becomes a row, a row becomes a column',
  '<=': 'at most, for “stop if”', '<': 'less than, for “stop if”', '>=': 'at least, for “stop if”', '>': 'more than, for “stop if”',
  abs: 'abs(…): the sizes of the entries, without their signs',
  sign: 'sign(number): −1 for a negative number, +1 otherwise (also for 0)',
  sqrt: 'sqrt(…): square root (costs 8 cycles)',
  max: 'max(…): the largest entry',
  argmax: 'argmax(column): which row holds the largest entry. Keep it in a variable: p = argmax(…)',
  swaprows: 'swaprows(arrays…, row, row): exchange two rows in each array listed, e.g. swaprows(A, b, here, p)',
  first: 'first(part): the first entry of a part, e.g. first(A.below) is the entry just below the diagonal',
  rotaterows: 'rotaterows(arrays…, row, row, c, s): the first row becomes c × first + s × second, the second c × second − s × first, e.g. rotaterows(H, here, next, c, s)',
  rotatecols: 'rotatecols(arrays…, column, column, c, s): the same for two columns, e.g. rotatecols(Q, here, next, c, s)',
  identity: 'identity: 1 on the diagonal, 0 elsewhere. Stored whole into a square matrix: Q = identity',
  'stop if': 'stop if a ≤ b: ends this block when the comparison holds (outside a loop: ends the program)',
};
const WORD_TILES = ['identity', 'stop if'];
/** Signs and functions met so far: this job's and every earlier job's. */
function toolsFor(job) {
  const signs = new Set(), funcs = new Set();
  for (const j of JOBS) { j.signs.forEach((s) => signs.add(s)); j.funcs.forEach((f) => funcs.add(f)); if (j === job) break; }
  if (job.loops.includes('repeat') || signs.has('stop if')) funcs.add('stop if');
  signs.delete('stop if');
  return { signs: [...signs], funcs: [...funcs] };
}
function timesTip(job) {
  const p = job.products, has = (x) => !p || p.includes(x);
  const known = [['row col', 'a row × a column is one number'], ['col row', 'a column × a row is a block'], ['blk col', 'a matrix × a column is a column'], ['row blk', 'a row × a matrix is a row']].filter(([x]) => has(x)).map(([, w]) => w);
  return `times. A number × anything scales it${known.length ? ' · ' + known.join(' · ') : ''}${p && known.length < 4 ? ' · other products are earned in later jobs' : ''}`;
}
function renderTiles() {
  const j = S.job, { signs, funcs } = toolsFor(j);
  const face = { '-': '−', '*': '×', '-=': '−=', '*=': '×=', "'": "' transpose", '<=': '≤', '>=': '≥' };
  const tile = (ins, label, tip, cls = '') => `<button class="tool ${cls}" data-ins="${esc(ins)}" data-tip="${esc(tip || '')}">${label}</button>`;
  const rts = Object.entries(routinesFor(j, saved)).reverse();
  const groups = [];
  const cmp = funcs.includes('stop if') ? ['<=', '<'] : [];
  groups.push(['Signs', ['=', ...signs, '+', '-', '*', '/', '(', ')', "'", ...(rts.length || funcs.length ? [','] : []), ...cmp].map((t) => tile(t, esc(face[t] || t), t === '*' ? timesTip(j) : TIPS[t])).join('')]);
  if (funcs.length) groups.push(['Functions', funcs.map((f) => (WORD_TILES.includes(f) ? tile(f, f, TIPS[f], 'wide') : tile(`${f}( )`, `${f}( )`, TIPS[f], 'wide'))).join('')]);
  const parts = j.parts.map((ref) => { const [name, part] = ref.split('.'); const mode = modeFor(name, part); return tile(ref, `${pic(kindOf(name), mode, part)}${ref}`, `${ref}: ${partWords(mode, part)}`, 'wide'); }).join('');
  const lines = (funcs.includes('swaprows') || funcs.includes('rotaterows') ? tile('here', 'here', 'here: the current row (or column) of the loop, for swaprows and rotaterows', 'wide') : '')
    + (funcs.includes('rotaterows') ? tile('next', 'next', 'next: the row (or column) after the current one', 'wide') : '');
  groups.push(['Parts', parts + lines + '<span class="hint">click a part on the arrays · drag across two neighbours to join them</span>']);
  const vars = variables();
  const used = new Set([...vars.map((v) => v.name), ...j.params.map((p) => p.name)]);
  const free = ['t', 's', 'm', 'r', 'v', 'w'].find((n) => !used.has(n)) || 't2';
  const given = j.params.filter((p) => p.kind === 'num').map((p) => tile(p.name, esc(p.name), p.role === 'out' ? `${p.name}: the number this program must give` : `${p.name}: a number the test gives`, 'wide')).join('');
  groups.push(['Numbers', given + vars.map((v) => tile(v.name, esc(v.name), `${v.name}: a ${v.kind}, set by step ${v.step}`, 'wide')).join('')
    + tile(`${free} =`, '+ new', `A name keeps one number (or a row marker) for later steps: ${free} = …`, 'wide ghost')]);
  if (rts.length) {
    const sigOf = (name, r) => { const outs = r.params.filter((p) => p.kind === 'num' && p.role === 'out'); return { outs, ins: r.params.filter((p) => !outs.includes(p)) }; };
    const call = (name, r) => {
      const { outs, ins } = sigOf(name, r);
      const pool = { mat: j.params.filter((p) => p.kind === 'mat'), vec: j.params.filter((p) => p.kind === 'vec'), num: [] }, n = { mat: 0, vec: 0, num: 0 };
      const body = `${name}(${ins.map((p) => (pool[p.kind][n[p.kind]++] || p).name).join(', ')})`;
      return outs.length > 1 ? `${outs.map((p) => p.name).join(', ')} = ${body}` : body;
    };
    const label = (name, r) => { const { outs, ins } = sigOf(name, r); return `${outs.length ? outs.map((p) => p.name).join(', ') + ' = ' : ''}${name}(${ins.map((p) => p.name).join(', ')})`; };
    const items = rts.map(([name, r]) => tile(call(name, r), esc(label(name, r)), `${r.does || ''} ${r.supplied ? 'Supplied with this job.' : r.mine ? `Your program from job ${r.job.no}.` : `Supplied copy: job ${r.job.no} is not solved yet.`}`, 'wide'));
    const shown = items.slice(0, 4).join(''), more = items.slice(4).join('');
    groups.push(['Programs', shown + (more ? `<details class="more"><summary>${items.length - 4} more</summary><div>${more}</div></details>` : '')]);
  }
  $('tools').innerHTML = groups.map(([name, html]) => `<div class="tgroup"><span class="glab">${name}</span><div class="titems">${html}</div></div>`).join('');
  $('toolhint').textContent = 'Point at a tile to see what it does.';
}
function renderComposer(pv) {
  const ctx = context();
  $('barlab').textContent = S.editing ? `Editing step ${S.editing.o + 1}` : 'New step';
  $('commit').textContent = S.editing ? 'Replace ⏎' : 'Add step ⏎';
  $('cancel').hidden = !S.editing && !$('bar').value;
  const box = $('pretty');
  const line = () => `<div class="line">${pretty($('bar').value, S.active, pv.ctx)}`;
  $('commit').disabled = !pv || !!pv.error;
  if (!pv) {
    const blk = S.sheet[S.active];
    box.className = 'idle';
    box.innerHTML = !ctx.stop ? esc(ctx.why)
      : blk.kind === 'loop' ? 'Say what one part becomes at this position. The same step then runs at every position of the loop.'
        : blk.kind === 'repeat' ? 'These steps run again and again, on whole arrays.'
          : 'Outside a loop the arrays are whole. For example, set a number or call a program.';
  } else if (pv.error && pv.error.pos && pv.error.pos[0] >= $('bar').value.trimEnd().length) {
    box.className = 'idle';
    box.innerHTML = `${line()} <span class="more">…</span></div><div class="msg">Unfinished: ${esc(pv.error.message.replace(/^The step stops where (.*)$/, '$1 next').replace(/ is expected next$/, ' comes next'))}.</div>`;
  } else if (pv.error) {
    box.className = 'bad';
    box.innerHTML = `${line()}</div><div class="msg">${esc(pv.error.message)}</div>`;
  } else {
    const { res } = pv;
    box.className = 'ok';
    box.innerHTML = `${line()}</div><div class="msg">${res.note ? esc(res.note) + ' · ' : res.shape ? `stores ${shapeWords(res.shape)} · ` : ''}${res.cost} cycle${res.cost === 1 ? '' : 's'} here · previewed on the arrays, not yet in the program</div>`;
  }
}
function renderPosition(base, pv) {
  const blk = S.sheet[base.b];
  const reached = (pos) => S.run.stops.some((s) => s.b === base.b && s.pos === pos);
  const strip = (labels, noun, of) => {
    if (labels.length <= 12) return labels.map((lab, i) => `<button class="pdot${i === base.pos ? ' on' : ''}" data-pos="${i}" ${reached(i) ? '' : 'disabled'} title="show ${noun} ${lab}">${lab}</button>`).join('<span class="parrow">›</span>') + `<span class="where dim">${noun} ${labels[base.pos]} of ${of}</span>`;
    return `<button class="t" data-pos="${base.pos - 1}" ${base.pos > 0 ? '' : 'disabled'}>◂</button><span class="where">${noun} <b>${labels[base.pos]}</b> of ${of}</span><button class="t" data-pos="${base.pos + 1}" ${reached(base.pos + 1) ? '' : 'disabled'}>▸</button>`;
  };
  let html = '';
  if (!S.sheet.length) html = '<span class="where">The arrays as the test gives them.</span>';
  else if (!blk) html = '';
  else if (blk.kind === 'loop' && S.infos[base.b] && base.k !== null) {
    const info = S.infos[base.b], h = HOW[howOf(blk)];
    html = `<span class="where"><b>Loop ${h.g[blk.dir]}</b></span>` + strip(info.ks.map((k) => k + 1), h.noun, info.N);
  } else if (blk.kind === 'repeat') {
    const n = Math.max(0, Math.min(blk.times | 0, 1000));
    html = '<span class="where"><b>Repeat ↻</b></span>' + strip(Array.from({ length: n }, (_, i) => i + 1), 'pass', n);
  } else html = '<span class="where"><b>Not in a loop</b> the arrays are whole</span>';
  $('pivot').innerHTML = html;
  const st = S.run.stops;
  $('pos').textContent = st.length ? `${S.cursor + 1} / ${st.length}` : '';
  $('back').disabled = $('first').disabled = pv !== null || S.cursor <= 0;
  $('fwd').disabled = $('play').disabled = pv !== null || S.cursor >= st.length - 1;
  $('play').textContent = S.playing ? '❚❚ pause' : '▶ play';
}
const cutClass = (mode, part) => (!part ? '' : part === 'here' ? (mode === 'rows' ? 'prow' : mode === 'cols' ? 'pcol' : 'phere')
  : mode === 'both' ? (['left', 'right'].includes(part) ? 'prow' : ['above', 'below'].includes(part) ? 'pcol' : 'pblk') : 'pblk');
function renderTable(base, pv) {
  const shown = pv && pv.after ? pv.after : base;
  const reads = pv ? (pv.res ? pv.res.reads : []) : base.reads || [];
  const writes = pv ? (pv.res ? pv.res.writes : []) : base.writes || [];
  const inside = (list, name, i, j) => list.some((r) => r.arr === name && i >= r.rect.r0 && i < r.rect.r1 && j >= r.rect.c0 && j < r.rect.c1);
  const k = base.k, modes = k === null ? null : modesOf(base.b);
  const params = arraysOf(S.job);
  // Cell size from what has to fit.
  const cols = params.reduce((s, p) => s + base.arrays[p.name].c, 0), rows = Math.max(...params.map((p) => base.arrays[p.name].r));
  const availW = ($('table').clientWidth || 760) - 30 - 34 * params.length, availH = Math.max(220, ($('table').clientHeight || 420) - 70);
  const w = Math.max(36, Math.min(100, Math.floor(availW / cols) - 2)), h = Math.max(22, Math.min(50, Math.floor(availH / rows) - 2));
  const f = Math.min(w >= 80 ? 16 : w >= 70 ? 14.5 : w >= 58 ? 13 : w >= 46 ? 12 : 10.5, h >= 40 ? 16 : h >= 32 ? 13 : 11.5);
  // The longest number shown has to fit its cell (a monospace digit is about 0.61 of the font size wide).
  let longest = 1;
  for (const p of params) for (const st of [base, shown]) for (const row of st.arrays[p.name].d) for (const v of row) longest = Math.max(longest, fp.toText(v).length);
  const fit = Math.max(8.5, Math.min(f, (w * (5 / 6) - 3) / (0.61 * longest)));
  $('table').style.cssText = `--cell-w:${w}px;--cell-h:${h}px;--cell-f:${fit}px;--gap:${w >= 60 ? 9 : 6}px`;
  // FLAME-style partition: a gap on each side of the current row and the current column.
  const track = (len, size, split) => { const t = []; for (let i = 0; i < len; i++) { if (split && i === k && i > 0) t.push('var(--gap)'); t.push(size); if (split && i === k && i < len - 1) t.push('var(--gap)'); } return t.join(' '); };
  const at = (i, split) => (!split ? i + 1 : i + 1 + (i >= k && k > 0 ? 1 : 0) + (i > k ? 1 : 0));
  $('table').className = pv && pv.res ? 'previewing' : '';
  $('table').innerHTML = params.map((p) => {
    const arr = shown.arrays[p.name], old = base.arrays[p.name], mode = modes && modes[p.name];
    const splitR = !!mode && mode !== 'cols' && k < arr.r, splitC = (mode === 'both' || mode === 'cols') && k < arr.c;
    let cells = '';
    for (let i = 0; i < arr.r; i++) for (let j = 0; j < arr.c; j++) {
      const unst = (p.mask === 'upper' && j < i) || (p.mask === 'lower' && j > i);
      const part = partAt(arr, mode, i, j, k);
      const cls = ['cell'];
      if (unst) cls.push('unst');
      if (part) cls.push(cutClass(mode, part));
      const wr = inside(writes, p.name, i, j), rd = inside(reads, p.name, i, j);
      if (wr) cls.push('wr'); else if (rd) cls.push('rd');
      const txt = unst ? '' : fp.toText(arr.d[i][j]);
      const was = pv && wr && !unst && fp.toText(old.d[i][j]) !== txt ? `<s>${fp.toText(old.d[i][j])}</s>` : '';
      const pin = j === 0 && p === params[0] ? Object.entries(shown.marks || {}).filter(([, row]) => row === i).map(([name]) => `<div class="pin">${esc(name)} ▸</div>`).join('') : '';
      cells += `<div class="${cls.join(' ')}" style="grid-row:${at(i, splitR)};grid-column:${at(j, splitC)}" data-a="${p.name}" data-i="${i}" data-j="${j}" data-part="${part}">${pin}${was}<span>${txt}</span></div>`;
    }
    const sub = p.mask === 'upper' ? 'upper triangle stored' : p.mask === 'lower' ? 'lower triangle stored' : p.role === 'out' ? 'answer' : p.role === 'scratch' ? 'working space' : '';
    return `<div class="arr ${p.kind}"><div class="aname"><b>${p.name}</b></div>
      <div class="grid" style="grid-template-columns:${track(arr.c, 'var(--cell-w)', splitC)};grid-template-rows:${track(arr.r, 'var(--cell-h)', splitR)}">${cells}</div>
      <div class="anote">${sub}</div></div>`;
  }).join('<div class="between"></div>');
  $('table').innerHTML = `<div class="arrs">${$('table').innerHTML}</div>`;
}
/** The numbers the program holds: the ones the job names, then the player's own, then row markers. */
function renderNums(base, pv) {
  const shown = pv && pv.after ? pv.after : base;
  const item = (name, v, note, cls = '') => `<button class="num ${cls}" data-num="${esc(name)}" title="${esc(note)} · click to use it"><b>${esc(name)}</b> ${v}</button>`;
  const txt = (v) => (v ? fp.toText(v) : '<i>not set</i>');
  const diff = (name) => (pv && pv.after && String(shown.scal[name] && fp.toText(shown.scal[name])) !== String(base.scal[name] && fp.toText(base.scal[name])) ? 'wr' : '');
  const items = [];
  for (const p of S.job.params) if (p.kind === 'num') items.push(item(p.name, txt(shown.scal[p.name]), p.role === 'out' ? 'the answer goes here' : 'given by the test', `${p.role === 'out' ? 'out ' : ''}${diff(p.name)}`));
  for (const [name, v] of Object.entries(shown.scal)) if (!param(name)) items.push(item(name, txt(v), 'a number your program keeps', diff(name)));
  for (const [name, row] of Object.entries(shown.marks || {})) items.push(item(name, `▸ row ${row + 1}`, 'a row marker'));
  $('nums').innerHTML = items.length ? `<span class="lab">Numbers</span>${items.join('')}` : '';
}
function renderGloss(base, pv) {
  const g = $('gloss');
  if (S.hover) { g.className = 'hover'; g.innerHTML = S.hover; return; }
  if (pv) { g.className = ''; g.innerHTML = pv.res ? '<span class="key wr"></span> would be written <span class="key rd"></span> read · point at a written entry to see its arithmetic' : ''; return; }
  const blk = S.sheet[base.b];
  if (base.error) { const where = whereWords(blk, base); g.className = 'fault'; g.innerHTML = `<b>Error</b>${base.o >= 0 ? ` in step ${base.o + 1}` : ''}${where ? `, ${where}` : ''}: ${esc(reason(base.error))}`; return; }
  g.className = '';
  if (!blk) { g.innerHTML = 'Point at any entry to see which part it belongs to.'; return; }
  const last = S.cursor === S.run.stops.length - 1 && !S.run.error;
  let html = base.o < 0 ? (blk.orders.length ? (blk.kind === 'loop' ? 'The loop arrives at this position. No step has run here yet.' : 'No step of this block has run yet.') : (blk.kind === 'loop' ? 'An empty loop. Point at the arrays to see the parts, then write its first step.' : 'Nothing here yet. Write a step.'))
    : `After step ${base.o + 1}: ${pretty(blk.orders[base.o], base.b)} <span class="dim">· ${base.costDelta} cycle${base.costDelta === 1 ? '' : 's'}${base.note ? ' · ' + esc(base.note) : ''}</span>`;
  if (last && S.run.stops.length) {
    const r = measure(S.job, deck(), base);
    html += `<div class="end ${r <= S.job.tol ? 'ok' : 'bad'}">End of the program on this test: ${S.job.words.off} <b>${pct(r)}</b> ${S.job.words.of} (allowed ${pct(S.job.tol)}) · ${S.run.cost} cycles</div>`;
  }
  g.innerHTML = html;
}

// ---------- highlighting (no re-render) ----------
function lightPart(name, part, cls, b = S.view && S.view.b) {
  const base = S.view; if (!base || !base.arrays[name]) return;
  let r;
  if (part) {
    const mode = b === base.b && base.k !== null && modesOf(b) ? modesOf(b)[name] : null;
    if (!mode) return;
    r = partRect(base.arrays[name], mode, part, base.k);
  } else r = partRect(base.arrays[name], null, null, 0);
  if (!r) return;
  document.querySelectorAll(`#table .cell[data-a="${name}"]`).forEach((c) => {
    const i = +c.dataset.i, j = +c.dataset.j;
    if (i >= r.r0 && i < r.r1 && j >= r.c0 && j < r.c1) c.classList.add(cls);
  });
}
const unlight = () => document.querySelectorAll('#table .hv, #table .hw').forEach((c) => c.classList.remove('hv', 'hw'));
function setHover(html) { S.hover = html; renderGloss(S.view, preview()); }
/** The joined part made of two neighbouring parts, if there is one. */
const joinOf = (mode, a, b) => { const hit = Object.entries((mode && JOINS[mode]) || {}).find(([, p]) => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)); return hit ? hit[0] : null; };

// ---------- actions ----------
function insert(text) {
  if (!S.sheet.length) return;
  const bar = $('bar');
  const a = bar.selectionStart ?? bar.value.length, b = bar.selectionEnd ?? a;
  let before = bar.value.slice(0, a); const after = bar.value.slice(b);
  if (text === ')' || text === "'" || text === ',') before = before.replace(/\s+$/, '');
  const tight = text === ')' || text === "'" || text === ',';
  const lead = !before || /[\s(]$/.test(before) || tight ? '' : ' ';
  const callish = /\( \)$/.test(text);
  const ins = lead + (callish ? text.replace('( )', '(') : text) + (text === '(' || callish ? '' : ' ');
  bar.value = before + ins + after.replace(/^\s+/, '');
  const pos = (before + ins).length;
  bar.focus(); bar.setSelectionRange(pos, pos);
  render(false);
}
function commit() {
  const pv = preview();
  if (!pv || pv.error) return;
  const text = $('bar').value.trim().replace(/\s+/g, ' ');
  const pos = pv.ctx.pos;
  if (S.editing) S.sheet[S.editing.b].orders[S.editing.o] = text; else S.sheet[S.active].orders.push(text);
  const o = S.editing ? S.editing.o : S.sheet[S.active].orders.length - 1;
  S.editing = null; $('bar').value = '';
  changed();
  const i = S.run.stops.findIndex((s) => s.b === S.active && s.pos === pos && s.o === o);
  S.cursor = i >= 0 ? i : S.run.stops.length - 1;
  render();
}
function cancel() { S.editing = null; $('bar').value = ''; render(); }
function addBlock(blk) {
  S.sheet.push({ orders: [], ...blk });
  S.active = S.sheet.length - 1; S.editing = null; $('bar').value = '';
  changed(); S.cursor = Math.max(0, lastStopOf(S.active, null)); render(); $('bar').focus();
}
const addLoop = (o, dir = 'fwd') => addBlock({ kind: 'loop', of: o.of, how: o.how, dir, range: 'all' });
/** After a change to block b's heading: run again and show that block. */
function reshaped(b) { S.active = b; S.editing = null; changed(); S.cursor = Math.max(0, lastStopOf(b, null)); render(); }
function goto(i) { S.cursor = Math.max(0, Math.min(S.run.stops.length - 1, i)); const s = curStop(); if (s) S.active = s.b; render(); }
function play() {
  if (S.playing) { clearInterval(S.playing); S.playing = null; render(); return; }
  if (S.cursor >= S.run.stops.length - 1) S.cursor = 0;
  S.playing = setInterval(() => { if (S.cursor >= S.run.stops.length - 1) { clearInterval(S.playing); S.playing = null; render(); } else goto(S.cursor + 1); }, 650);
  render();
}
function runAll() {
  if (!S.sheet.length) return;
  S.verdict = judge(S.job, S.sheet, saved);
  if (S.verdict.ok) { (saved[S.job.id] ||= {}).accepted = structuredClone(S.sheet); persist(); }
  else {
    const bad = S.verdict.decks.findIndex((d) => !d.ok);
    if (bad >= 0) S.deck = bad; // every test can pass and the job still fail (its size or total time)
    rerun(); S.cursor = Math.max(0, S.run.stops.length - 1); const s = curStop(); if (s) S.active = s.b;
  }
  render();
}

// ---------- events ----------
$('bar').addEventListener('input', () => render(false));
$('bar').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') cancel(); });
$('commit').addEventListener('click', commit);
$('cancel').addEventListener('click', cancel);
$('tools').addEventListener('click', (e) => { const b = e.target.closest('[data-ins]'); if (b) insert(b.dataset.ins); });
$('tools').addEventListener('mouseover', (e) => { const b = e.target.closest('[data-tip]'); if (b) $('toolhint').textContent = b.dataset.tip; });
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-job]'); if (b) setJob(jobById(b.dataset.job)); });
$('job').addEventListener('click', () => { UI.job = !UI.job; persist(); renderJob(); });
$('decks').addEventListener('click', (e) => {
  if (e.target.id === 'testtoggle') { UI.tests = !UI.tests; persist(); renderTests(); return; }
  const b = e.target.closest('[data-deck]'); if (!b) return;
  S.deck = +b.dataset.deck; rerun(); S.cursor = S.run.stops.length ? Math.max(0, lastStopOf(S.active, null)) : 0; render();
});
// The arrays stay in view while the program scrolls: the right column fills what is visible below its top edge.
const fitRight = () => { const top = Math.max(8, $('right').parentElement.getBoundingClientRect().top + 10); document.documentElement.style.setProperty('--right-h', `${Math.max(420, window.innerHeight - top - 14)}px`); };
addEventListener('scroll', fitRight, { passive: true }); addEventListener('resize', fitRight); new ResizeObserver(fitRight).observe($('job')); fitRight();
$('nums').addEventListener('click', (e) => { const b = e.target.closest('[data-num]'); if (b) insert(b.dataset.num); });
$('table').addEventListener('mousedown', (e) => { const c = e.target.closest('.cell'); S.drag = c ? { a: c.dataset.a, part: c.dataset.part } : null; });
document.addEventListener('mouseup', (e) => {
  const d = S.drag; S.drag = null;
  const c = e.target.closest && e.target.closest('#table .cell');
  if (!c || !d) return;
  if (!S.sheet.length) { setHover('Add a loop first, at the left: the parts exist only inside a loop.'); return; }
  const name = c.dataset.a, mode = modesOf(S.view.b) && modesOf(S.view.b)[name];
  let part = c.dataset.part;
  if (d.a === name && d.part && part && d.part !== part) {
    const j = joinOf(mode, d.part, part);
    if (!j) { setHover(`${name}.${d.part} and ${name}.${part} are not neighbours that make one part. The joined parts here are ${Object.keys(JOINS[mode] || {}).map((x) => `${name}.${x}`).join(', ')}.`); return; }
    part = j;
  } else if (e.shiftKey && part) part = joinOf(mode, 'here', part === 'here' ? 'below' : part) || part;
  insert(part ? `${name}.${part}` : name);
});
$('table').addEventListener('mouseover', (e) => {
  const c = e.target.closest('.cell'); if (!c) return;
  unlight();
  const name = c.dataset.a, i = +c.dataset.i, j = +c.dataset.j, kind = kindOf(name), arr = S.view.arrays[name];
  const mode = modesOf(S.view.b) && modesOf(S.view.b)[name];
  let part = c.dataset.part, joined = false;
  if (S.drag && S.drag.a === name && S.drag.part && part && S.drag.part !== part) { const jn = joinOf(mode, S.drag.part, part); if (jn) { part = jn; joined = true; } }
  const pv = preview(), src = pv && pv.res ? pv.res : S.view;
  const why = src && src.explain && src.explain[`${name}:${i}:${j}`];
  const where = kind === 'vec' ? `${name}, row ${i + 1}` : `${name}, row ${i + 1}, column ${j + 1}`;
  let html = '';
  if (part) {
    lightPart(name, part, 'hv');
    const r = partRect(arr, mode, part, S.view.k);
    const empty = r.r1 === r.r0 || r.c1 === r.c0;
    html = `<span class="chip">${pic(kind, mode, part)}${name}.${part}<em>${shapeText(arr, mode, part, r)}</em></span> ${partWords(mode, part)}${empty ? ' (empty at this position)' : ''} <span class="dim">· ${joined ? 'release to use it' : 'click to use it'}</span>`;
  } else {
    lightPart(name, null, 'hv');
    html = `<span class="chip">${pic(kind, null, null)}${name}</span> the whole ${kind === 'vec' ? 'column' : 'matrix'}${S.view.k !== null ? ' · this loop does not cut it' : ''}`;
  }
  if (why !== undefined && !S.drag) {
    const v = (pv && pv.after ? pv.after : S.view).arrays[name].d[i][j];
    const txt = fp.toText(v);
    html = `<b>${where}</b> ${pv ? 'would become' : 'became'} <span class="calc">${esc(why)}${why === txt ? '' : ` = <b>${txt}</b>`}</span>${Math.abs(v.s - fp.toNumber(v)) > 1e-12 * Math.abs(v.s) ? ` <span class="dim">· without any rounding so far: ${Number(v.s.toPrecision(6))}</span>` : ''}`;
  }
  setHover(html);
});
$('table').addEventListener('mouseleave', () => { unlight(); setHover(null); });
document.addEventListener('mouseover', (e) => {
  const c = e.target.closest('[data-refa]'); if (!c || c.closest('#gloss')) return;
  unlight(); lightPart(c.dataset.refa, c.dataset.part || null, 'hv', c.dataset.b === undefined ? undefined : +c.dataset.b);
});
document.addEventListener('mouseout', (e) => { if (e.target.closest && e.target.closest('[data-refa]') && !e.target.closest('#table')) unlight(); });
$('sheet').addEventListener('mouseover', (e) => {
  const o = e.target.closest('.ord'); if (!o || e.target.closest('[data-refa]')) return;
  unlight();
  try { for (const r of refsOf(parseOrder(S.sheet[+o.dataset.b].orders[+o.dataset.o]))) lightPart(r.name, r.part, r.write ? 'hw' : 'hv', +o.dataset.b); } catch { /* unparsable */ }
});
$('sheet').addEventListener('mouseleave', unlight);
$('sheet').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.over !== undefined) { const b = +t.dataset.over, [of, how] = t.value.split(':'); Object.assign(S.sheet[b], { of, how }); reshaped(b); }
  else if (t.dataset.range !== undefined) { const b = +t.dataset.range; S.sheet[b].range = t.value; reshaped(b); }
  else if (t.dataset.times !== undefined) { const b = +t.dataset.times; S.sheet[b].times = Math.max(1, Math.min(1000, Math.round(+t.value) || 1)); reshaped(b); }
});
$('sheet').addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('#composer') || t.closest('select, input')) return;
  if (t.dataset.del) { const [b, o] = t.dataset.del.split(':').map(Number); S.sheet[b].orders.splice(o, 1); S.editing = null; const pos = curPos(); changed(); S.cursor = Math.max(0, lastStopOf(S.active, pos)); render(); return; }
  if (t.dataset.delb) { S.sheet.splice(+t.dataset.delb, 1); S.active = Math.max(0, Math.min(S.active, S.sheet.length - 1)); S.editing = null; changed(); S.cursor = Math.max(0, lastStopOf(S.active, null)); render(); return; }
  const turn = t.closest('[data-turn]');
  if (turn) { const b = +turn.dataset.turn, blk = S.sheet[b]; blk.dir = blk.dir === 'back' ? 'fwd' : 'back'; reshaped(b); return; }
  const o = t.closest('.ord');
  if (o) {
    const b = +o.dataset.b, i = +o.dataset.o;
    if (S.active !== b) { S.active = b; S.cursor = Math.max(0, lastStopOf(b, null)); }
    S.editing = { b, o: i }; $('bar').value = S.sheet[b].orders[i]; render(); $('bar').focus(); return;
  }
  const h = t.closest('.blk');
  if (h) { S.active = +h.dataset.b; S.editing = null; $('bar').value = ''; const at = lastStopOf(S.active, null); if (at >= 0) S.cursor = at; render(); }
});
$('adds').addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]'); if (!b) return;
  if (b.dataset.add === 'loop') addLoop(loopOptions(S.job)[+b.dataset.i]);
  else if (b.dataset.add === 'repeat') addBlock({ kind: 'repeat', times: 2 });
  else addBlock({ kind: 'once' });
});
$('adds').addEventListener('change', (e) => { if (e.target.id === 'addloop' && e.target.value !== '') addLoop(loopOptions(S.job)[+e.target.value]); });
$('pivot').addEventListener('click', (e) => { const b = e.target.closest('[data-pos]'); if (b) { const i = lastStopOf(S.view.b, +b.dataset.pos); if (i >= 0) { S.cursor = i; render(); } } });
$('first').addEventListener('click', () => goto(0));
$('back').addEventListener('click', () => goto(S.cursor - 1));
$('fwd').addEventListener('click', () => goto(S.cursor + 1));
$('play').addEventListener('click', play);
$('run').addEventListener('click', runAll);
$('demo').addEventListener('click', () => { setJob(S.job, true); changed(); render(); });
$('clear').addEventListener('click', () => { S.sheet = []; S.active = 0; S.editing = null; $('bar').value = ''; changed(); S.cursor = 0; render(); });
window.addEventListener('resize', () => render(false));

window.frames = { S, insert, commit, runAll, setJob, goto, addBlock, addLoop, loopOptions };
setJob(S.job, q.has('demo'));
