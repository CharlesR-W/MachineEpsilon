// Frames prototype v0.2: the job screen. The program (with its editing line and the tiles) is at
// the left, the arrays at the right. Internally a program is still { sweep, orders } blocks.
import * as fp from '../../src/engine/fp.js';
import { parseOrder, execOrder, runSheet, cloneState, tokenize, refsOf, partRect, partAt, partWords, FrameError, SHAPE_WORD, PARTS } from './frames-lang.js';
import { JOBS, jobById, decksOf, loadDeck, routinesFor, residual, judge, TOL, P } from './frames-jobs.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'frames.v0';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ } };
const UI = (saved._ui ||= { job: false, tests: false });

const q = new URLSearchParams(location.search);
const S = { job: jobById(q.get('job')) || JOBS[0], sheet: [], deck: 0, active: 0, cursor: 0, editing: null, verdict: null, run: null, playing: null, hover: null };

// ---------- state ----------
const env = () => ({ P, routines: routinesFor(S.job, saved) });
const deck = () => decksOf(S.job)[S.deck];
const kindOf = (name) => (S.job.params.find((p) => p.name === name) || {}).kind;

function setJob(job, demo) {
  S.job = job; S.deck = 0; S.active = 0; S.editing = null; S.verdict = null;
  S.sheet = demo ? structuredClone(job.reference) : structuredClone((saved[job.id] && saved[job.id].sheet) || []);
  $('bar').value = '';
  rerun(); S.cursor = lastStopOf(0, null);
  render();
}
function rerun() {
  S.run = runSheet(S.sheet, loadDeck(S.job, deck()), env());
  if (S.cursor >= S.run.stops.length) S.cursor = Math.max(0, S.run.stops.length - 1);
}
function changed() {
  S.verdict = null;
  (saved[S.job.id] ||= {}).sheet = S.sheet;
  persist(); rerun();
}
/** Index of the last stop in block b at position k (k null: the block's first position); -1 if not reached. */
function lastStopOf(b, k) {
  const st = S.run.stops; let first = null, found = -1;
  for (let i = 0; i < st.length; i++) {
    if (st[i].b !== b) continue;
    if (first === null) first = st[i].k;
    if (st[i].k === (k === null ? first : k)) found = i;
  }
  return Math.max(found, found === -1 && !st.length ? 0 : found);
}
const curStop = () => S.run.stops[S.cursor] || null;
const curK = () => { const s = curStop(); return s && s.b === S.active ? s.k : null; };

/** The state a new (or edited) step would act on: { stop } or { why }. */
function context() {
  if (!S.sheet.length) return { why: 'Add a loop first.' };
  const st = S.run.stops, b = S.active;
  let k = curK();
  const mine = st.filter((s) => s.b === b);
  if (!mine.length) return { why: 'An earlier step stops with an error, so this part of the program is never reached.' };
  if (k === null) k = mine[0].k;
  const here = mine.filter((s) => s.k === k);
  if (S.editing) {
    const before = here.find((s) => s.o === S.editing.o - 1);
    return before && !before.error ? { stop: before } : { why: 'An earlier step stops with an error at this position.' };
  }
  const last = here[here.length - 1];
  if (last.error) return { why: `Step ${last.o + 1} stops with an error at this position. Correct it first (click it).` };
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
    const res = execOrder(node, st, ctx.stop.k, env());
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
      if (n.k === 'set' && !n.target.part && !kindOf(n.target.name) && !out.has(n.target.name)) {
        out.set(n.target.name, { name: n.target.name, kind: n.expr.k === 'call' && n.expr.fn.toLowerCase() === 'argmax' ? 'row marker' : 'number', step: o + 1 });
      }
    } catch { /* unparsable */ }
  }));
  return [...out.values()];
}

// ---------- small renderers ----------
const SIL = { num: '•', col: '▮', row: '▬', blk: '■', mark: '⚑' };
function pic(kind, part) {
  const cells = [];
  const rows = 3, cols = kind === 'vec' ? 1 : 3;
  const rect = part ? partRect(kind, part, 1, 3) : { r0: 0, r1: 3, c0: 0, c1: cols };
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const on = rect && i >= rect.r0 && i < rect.r1 && j >= rect.c0 && j < rect.c1;
    cells.push(`<i class="${on ? 'on' : ''}${part === 'here' && on ? ' pv' : ''}"></i>`);
  }
  return `<span class="pic ${kind === 'vec' ? 'v' : 'm'}">${cells.join('')}</span>`;
}
/** A step as chips and signs. With a stop, each part also shows its present shape. */
function pretty(text, stop) {
  let toks;
  try { toks = tokenize(text); } catch { return `<span class="plain">${esc(text)}</span>`; }
  const sign = { '-': '−', '*': '×', '-=': '−=', '*=': '×=', "'": '<sup>T</sup>' };
  let out = '';
  toks.forEach((t, i) => {
    if (t.t === 'ref') {
      const [name, partRaw] = t.v.split('.');
      const part = partRaw ? PARTS.find((p) => p.toLowerCase() === partRaw.toLowerCase()) : null;
      const kind = kindOf(name);
      const called = toks[i + 1] && toks[i + 1].v === '(';
      if (kind && (part || !partRaw)) {
        let shape = '';
        if (stop && (part ? stop.k !== null : true)) {
          const r = partRect(kind, part, stop.k ?? 0, stop.arrays[name].n);
          if (r) shape = `<em>${shapeText(kind, part, r)}</em>`;
        }
        out += `<span class="chip" data-refa="${name}" data-part="${part || ''}">${pic(kind, part)}${esc(name)}${part ? '.' + part : ''}${shape}</span>`;
      } else out += `<span class="${called ? 'fn' : 'nm'}">${esc(t.v)}</span>`;
    } else if (t.t === 'num') out += `<span class="nm">${esc(t.v)}</span>`;
    else out += `<span class="sg${t.v === "'" || t.v === '(' || t.v === ')' || t.v === ',' ? ' tight' : ''}">${sign[t.v] || esc(t.v)}</span>`;
  });
  return out;
}
function shapeText(kind, part, r) {
  const t = part ? { here: 'num', left: 'row', right: 'row', above: 'col', below: 'col', hereDown: 'col' }[part] || 'blk' : kind === 'vec' ? 'col' : 'blk';
  const R = r.r1 - r.r0, C = r.c1 - r.c0;
  return t === 'num' ? SIL.num : t === 'col' ? `${SIL.col}${R}` : t === 'row' ? `${SIL.row}${C}` : `${SIL.blk}${R}×${C}`;
}
const shapeWords = (v) => (v.t === 'num' ? 'a number' : v.t === 'mark' ? 'a row marker' : v.t === 'blk' ? `a ${v.r} × ${v.c} block` : `a ${SHAPE_WORD[v.t]} of ${v.t === 'col' ? v.r : v.c}`);
const pct = (x) => (Number.isFinite(x) ? (100 * x < 0.095 ? (100 * x).toPrecision(1) : (100 * x).toFixed(1)) + '%' : 'no number');
const loopWords = (blk) => (blk.sweep === 'up' ? 'bottom-right to top-left' : 'top-left to bottom-right');

// ---------- render ----------
/** full = false while typing: the program list and the tiles are left alone, so the caret stays put. */
function render(full = true) {
  const pv = preview();
  const base = (pv && pv.ctx) || curStop() || { ...loadDeck(S.job, deck()), b: -1, k: null, o: -1 };
  S.view = base;
  if (full) { renderTabs(); renderJob(); renderProgram(); renderTiles(); }
  renderTests(); renderComposer(pv); renderPosition(base, pv); renderTable(base, pv); renderGloss(base, pv);
}
function renderTabs() {
  $('tabs').innerHTML = JOBS.map((j) => `<button class="tab${j === S.job ? ' on' : ''}" data-job="${j.id}"><b>${j.no}</b> ${j.title}${saved[j.id] && saved[j.id].accepted ? ' <i>✓</i>' : ''}</button>`).join('');
}
function renderJob() {
  const j = S.job;
  $('job').className = `card${UI.job ? ' open' : ''}`;
  $('job').innerHTML = `<button id="jobtoggle" title="show or hide the full description">${UI.job ? '▾' : '▸'}</button>
    <div><span class="jt"><b>${j.no}</b> ${j.title}</span> <span class="task">${esc(j.task)}</span>
    ${UI.job ? `<p><b>Passes when</b> on every test each equation is off by at most 3% of the size of its terms.</p><p class="fresh"><b>New in this job</b> ${esc(j.fresh)}</p>` : ''}</div>`;
}
function renderTests() {
  const v = S.verdict, all = decksOf(S.job);
  const dots = all.map((d, i) => {
    const r = v && v.decks[i];
    return `<button class="dot${r ? (r.ok ? ' ok' : ' bad') : ''}${i === S.deck ? ' on' : ''}" data-deck="${i}" title="${esc(d.name)}${r ? (r.fault ? ': error' : ': off by ' + pct(r.residual)) : ''}">${r ? (r.ok ? '✓' : '✗') : i + 1}</button>`;
  }).join('');
  const list = UI.tests ? `<div class="tlist">${all.map((d, i) => {
    const r = v && v.decks[i];
    return `<button class="deck${i === S.deck ? ' on' : ''}" data-deck="${i}"><span>${i + 1}. ${esc(d.name)}</span><em class="${r && !r.ok ? 'bad' : ''}">${!r ? '' : r.fault ? 'error' : 'off by ' + pct(r.residual)}</em></button>`;
  }).join('')}</div>` : '';
  $('decks').innerHTML = `<div class="trow"><span class="lab">Tests</span>${dots}<span class="tname">shown: <b>${esc(deck().name)}</b></span><button id="testtoggle" class="link">${UI.tests ? 'hide list' : 'list'}</button></div>${list}`;
  const box = $('verdict');
  if (!v) { box.className = ''; box.innerHTML = ''; $('scores').innerHTML = ''; return; }
  const bad = v.decks.findIndex((d) => !d.ok);
  box.className = v.ok ? 'ok' : 'bad';
  box.innerHTML = v.ok ? `<b>Passed all ${v.decks.length} tests.</b> ${S.job.routine} is now a tile in later jobs.`
    : `<b>Failed</b> test “${esc(v.decks[bad].name)}”: ${v.decks[bad].fault ? esc(v.decks[bad].fault.message) : `the worst equation is off by ${pct(v.decks[bad].residual)} (allowed 3%)`}. Its numbers are now shown.`;
  $('scores').innerHTML = `<span>time <b>${v.time}</b><i>cycles</i></span><span>size <b>${v.size}</b><i>steps</i></span><span>error <b class="${v.ok ? '' : 'bad'}">${Number.isFinite(v.error) ? v.error.toFixed(2) : '—'}</b><i>of allowance</i></span>`;
}
function renderProgram() {
  const comp = $('composer'), bar = $('bar');
  const had = document.activeElement === bar, sel = [bar.selectionStart, bar.selectionEnd];
  $('home').append(comp);
  const cur = curStop();
  const head = `<div class="lab">Program <span>${S.job.routine}(${S.job.params.map((p) => p.name).join(', ')})</span></div>`;
  const body = S.sheet.map((blk, b) => {
    const fault = S.run.error && S.run.error.at.b === b ? S.run.error : null;
    const orders = blk.orders.map((t, o) => {
      if (S.editing && S.editing.b === b && S.editing.o === o) return '<div class="slot" id="slot"></div>';
      const on = cur && cur.b === b && cur.o === o && !bar.value;
      const bad = fault && fault.at.o === o;
      return `<div class="ord${on ? ' on' : ''}${bad ? ' bad' : ''}" data-b="${b}" data-o="${o}" title="click to edit this step"><span class="no">${o + 1}</span><span class="tx">${pretty(t)}</span><button class="x" data-del="${b}:${o}" title="remove this step">×</button></div>`
        + (bad ? `<div class="ordmsg">${esc(fault.message)}${fault.at.k !== null ? ` (row ${fault.at.k + 1}, test “${esc(deck().name)}”)` : ''}</div>` : '');
    }).join('');
    const title = blk.sweep ? `<b>Loop ${blk.sweep === 'up' ? '↖' : '↘'}</b> <span>along the diagonal, ${loopWords(blk)}</span>` : '<b>Once</b> <span>not in a loop: the arrays are whole</span>';
    const slot = b === S.active && !S.editing ? '<div class="slot" id="slot"></div>' : '';
    return `<div class="blk${b === S.active ? ' active' : ''}${blk.sweep ? '' : ' plain'}" data-b="${b}"><div class="bhead" data-b="${b}">${title}${blk.sweep ? `<button class="turn" data-turn="${b}" title="run this loop in the other direction">reverse</button>` : ''}<button class="x" data-delb="${b}" title="remove this whole block">×</button></div>${orders}${slot}</div>`;
  }).join('');
  const empty = S.sheet.length ? '' : '<p class="empty">The program is empty. Most programs here are one <b>loop along the diagonal</b>: at each diagonal entry the arrays are cut into parts (here, left, right, above, below), and each step says what one part becomes. Start by choosing the direction of the loop.</p>';
  $('sheet').innerHTML = head + empty + body;
  const slot = $('slot');
  if (slot) { slot.append(comp); slot.scrollIntoView({ block: 'nearest' }); if (had) { bar.focus(); bar.setSelectionRange(sel[0], sel[1]); } }
}
const TIPS = {
  '=': 'becomes: the part on the left is replaced by the right side',
  '-=': 'subtract the right side from what is there',
  '+': 'add: both sides must have the same shape', '-': 'subtract: both sides must have the same shape',
  '*': 'times. A number × anything scales it · a row × a column is one number · a column × a row is a block',
  '/': 'divide by a number (costs 4 cycles; + − × cost 1)', '(': 'group', ')': 'group',
  "'": 'transpose: a column becomes a row, a row becomes a column',
  abs: 'abs(…): the sizes of the entries, without their signs',
  sqrt: 'sqrt(…): square root (costs 8 cycles)',
  max: 'max(…): the largest entry',
  argmax: 'argmax(column): which row holds the largest entry. Keep it in a variable: p = argmax(…)',
  swaprows: 'swaprows(arrays…, row, row): exchange two rows in each array listed, e.g. swaprows(A, b, here, p)',
};
function renderTiles() {
  const j = S.job;
  const face = { '-': '−', '*': '×', '-=': '−=', "'": "' transpose" };
  const tile = (ins, label, tip, cls = '') => `<button class="tool ${cls}" data-ins="${esc(ins)}" data-tip="${esc(tip)}">${label}</button>`;
  const groups = [];
  groups.push(['Signs', ['=', ...j.signs, '+', '-', '*', '/', '(', ')', "'"].map((t) => tile(t, esc(face[t] || t), TIPS[t])).join('')]);
  if (j.funcs.length) groups.push(['Functions', j.funcs.map((f) => tile(`${f}( )`, `${f}( )`, TIPS[f], 'wide')).join('')]);
  const parts = j.parts.map((ref) => { const [name, part] = ref.split('.'); return tile(ref, `${pic(kindOf(name), part)}${ref}`, `${ref}: ${partWords(kindOf(name), part)}`, 'wide'); }).join('');
  groups.push(['Parts', parts + (j.funcs.includes('swaprows') ? tile('here', 'here', 'here: the current row of the loop, for swaprows', 'wide') : '') + '<span class="hint">click any part on the arrays at the right</span>']);
  const vars = variables();
  const used = new Set([...vars.map((v) => v.name), ...j.params.map((p) => p.name)]);
  const free = ['t', 's', 'm', 'r', 'v', 'w'].find((n) => !used.has(n)) || 't2';
  groups.push(['Variables', vars.map((v) => tile(v.name, esc(v.name), `${v.name}: a ${v.kind}, set by step ${v.step}`, 'wide')).join('')
    + tile(`${free} =`, '+ new', `A variable keeps one number (or a row marker) for later steps: ${free} = …`, 'wide ghost')]);
  const rts = Object.entries(routinesFor(j, saved)).reverse();
  if (rts.length) {
    const call = (name, r) => { const pool = { mat: j.params.filter((p) => p.kind === 'mat'), vec: j.params.filter((p) => p.kind === 'vec') }; const n = { mat: 0, vec: 0 }; return `${name}(${r.params.map((p) => (pool[p.kind][n[p.kind]++] || p).name).join(', ')})`; };
    const items = rts.map(([name, r]) => tile(call(name, r), `${name}(${r.params.map((p) => p.name).join(', ')})`, `${r.job.does} ${r.mine ? `Your program from job ${r.job.no}.` : `Supplied copy: job ${r.job.no} is not solved yet.`}`, 'wide'));
    const shown = items.slice(0, 4).join(''), more = items.slice(4).join('');
    groups.push(['Your programs', shown + (more ? `<details class="more"><summary>${items.length - 4} more</summary><div>${more}</div></details>` : '')]);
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
  const line = () => `<div class="line">${pretty($('bar').value, pv.ctx)}`;
  $('commit').disabled = !pv || !!pv.error;
  if (!pv) {
    box.className = 'idle';
    box.innerHTML = ctx.stop ? (ctx.stop.k === null ? 'Outside a loop the arrays are whole. For example, call one of your programs.' : 'Say what one part becomes at this position. The same step then runs at every position of the loop.') : esc(ctx.why);
  } else if (pv.error && pv.error.pos && pv.error.pos[0] >= $('bar').value.trimEnd().length) {
    box.className = 'idle';
    box.innerHTML = `${line()} <span class="more">…</span></div><div class="msg">Unfinished: a number or a part comes next.</div>`;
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
  let html = '';
  if (!S.sheet.length) html = `<span class="where">The arrays as the test gives them.</span>`;
  else if (!blk) html = '';
  else if (blk.sweep) {
    const n = base.arrays[S.job.params[0].name].n;
    const order = Array.from({ length: n }, (_, i) => (blk.sweep === 'up' ? n - 1 - i : i));
    html = `<span class="where"><b>Loop ${blk.sweep === 'up' ? '↖' : '↘'}</b> position</span>` + order.map((k, i) => {
      const reached = S.run.stops.some((s) => s.b === base.b && s.k === k);
      return `<button class="pdot${k === base.k ? ' on' : ''}" data-k="${k}" ${reached ? '' : 'disabled'} title="show the loop at row ${k + 1}">${i + 1}</button>`;
    }).join('<span class="parrow">›</span>') + `<span class="where dim">row ${base.k + 1} of ${n}</span>`;
  } else html = `<span class="where"><b>Not in a loop</b> the arrays are whole</span>`;
  $('pivot').innerHTML = html;
  const st = S.run.stops;
  $('pos').textContent = st.length ? `${S.cursor + 1} / ${st.length}` : '';
  $('back').disabled = $('first').disabled = pv !== null || S.cursor <= 0;
  $('fwd').disabled = $('play').disabled = pv !== null || S.cursor >= st.length - 1;
  $('play').textContent = S.playing ? '❚❚ pause' : '▶ play';
}
function renderTable(base, pv) {
  const shown = pv && pv.after ? pv.after : base;
  const reads = pv ? (pv.res ? pv.res.reads : []) : base.reads || [];
  const writes = pv ? (pv.res ? pv.res.writes : []) : base.writes || [];
  const inside = (list, name, i, j) => list.some((r) => r.arr === name && i >= r.rect.r0 && i < r.rect.r1 && j >= r.rect.c0 && j < r.rect.c1);
  const n = base.arrays[S.job.params[0].name].n;
  const k = base.k;
  // FLAME-style partition: a gap on each side of the current row and the current column.
  const track = (len, size, split) => { const t = []; for (let i = 0; i < len; i++) { if (split && i === k && i > 0) t.push('var(--gap)'); t.push(size); if (split && i === k && i < len - 1) t.push('var(--gap)'); } return t.join(' '); };
  const at = (i) => (k === null ? i + 1 : i + 1 + (i >= k && k > 0 ? 1 : 0) + (i > k ? 1 : 0));
  $('table').className = `n${n}${pv && pv.res ? ' previewing' : ''}`;
  $('table').innerHTML = S.job.params.map((p) => {
    const arr = shown.arrays[p.name], old = base.arrays[p.name];
    const m = p.kind === 'vec' ? 1 : n;
    let cells = '';
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const unst = (p.mask === 'upper' && j < i) || (p.mask === 'lower' && j > i);
      const part = k === null ? '' : partAt(p.kind, i, j, k);
      const cls = ['cell'];
      if (unst) cls.push('unst');
      if (part) cls.push(['left', 'right'].includes(part) ? 'prow' : ['above', 'below'].includes(part) ? 'pcol' : part === 'here' ? 'phere' : 'pblk');
      const w = inside(writes, p.name, i, j), r = inside(reads, p.name, i, j);
      if (w) cls.push('wr'); else if (r) cls.push('rd');
      const txt = unst ? '' : fp.toText(arr.d[i][j]);
      const was = pv && w && !unst && fp.toText(old.d[i][j]) !== txt ? `<s>${fp.toText(old.d[i][j])}</s>` : '';
      const pin = p.kind === 'mat' && j === 0 ? Object.entries(shown.marks || {}).filter(([, row]) => row === i).map(([name]) => `<div class="pin">${esc(name)} ▸</div>`).join('') : '';
      cells += `<div class="${cls.join(' ')}" style="grid-row:${at(i)};grid-column:${p.kind === 'vec' ? 1 : at(j)}" data-a="${p.name}" data-i="${i}" data-j="${j}" data-part="${part}">${pin}${was}<span>${txt}</span></div>`;
    }
    const sub = p.mask === 'upper' ? 'upper triangle stored' : p.mask === 'lower' ? 'lower triangle stored' : p.out ? 'the answer goes here' : '';
    return `<div class="arr ${p.kind}"><div class="aname"><b>${p.name}</b> <span>${sub}</span></div>
      <div class="grid" style="grid-template-columns:${track(m, 'var(--cell-w)', p.kind === 'mat' && k !== null)};grid-template-rows:${track(n, 'var(--cell-h)', k !== null)}">${cells}</div></div>`;
  }).join('<div class="between"></div>');
}
function renderGloss(base, pv) {
  const g = $('gloss');
  if (S.hover) { g.className = 'hover'; g.innerHTML = S.hover; return; }
  if (pv) { g.className = ''; g.innerHTML = pv.res ? '<span class="key wr"></span> would be written <span class="key rd"></span> read · point at a written entry to see its arithmetic' : ''; return; }
  const blk = S.sheet[base.b];
  if (base.error) { g.className = 'fault'; g.innerHTML = `<b>Error</b> in step ${base.o + 1}${base.k !== null ? `, row ${base.k + 1}` : ''}: ${esc(base.error.message)}`; return; }
  g.className = '';
  if (!blk) { g.innerHTML = 'Point at any entry to see which part it belongs to.'; return; }
  const last = S.cursor === S.run.stops.length - 1 && !S.run.error;
  let html = base.o < 0 ? (blk.orders.length ? 'The loop arrives at this position. No step has run here yet.' : (blk.sweep ? 'An empty loop. Point at the arrays to see the parts, then write its first step.' : 'Nothing here yet. Write a step.'))
    : `After step ${base.o + 1}: ${pretty(blk.orders[base.o])} <span class="dim">· ${base.costDelta} cycle${base.costDelta === 1 ? '' : 's'}${base.note ? ' · ' + esc(base.note) : ''}</span>`;
  if (last && S.run.stops.length) {
    const r = residual(S.job, deck(), base);
    html += `<div class="end ${r <= TOL ? 'ok' : 'bad'}">End of the program on this test: the worst equation is off by <b>${pct(r)}</b> of its terms (allowed 3%) · ${S.run.cost} cycles</div>`;
  }
  g.innerHTML = html;
}

// ---------- highlighting (no re-render) ----------
function lightPart(name, part, cls) {
  const base = S.view; if (!base) return;
  const kind = kindOf(name); if (!kind) return;
  if (part && base.k === null) return;
  const r = partRect(kind, part || null, base.k ?? 0, base.arrays[name].n); if (!r) return;
  document.querySelectorAll(`#table .cell[data-a="${name}"]`).forEach((c) => {
    const i = +c.dataset.i, j = +c.dataset.j;
    if (i >= r.r0 && i < r.r1 && j >= r.c0 && j < r.c1) c.classList.add(cls);
  });
}
const unlight = () => document.querySelectorAll('#table .hv, #table .hw').forEach((c) => c.classList.remove('hv', 'hw'));
function setHover(html) { S.hover = html; renderGloss(S.view, preview()); }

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
  const k = pv.ctx.k;
  if (S.editing) S.sheet[S.editing.b].orders[S.editing.o] = text; else S.sheet[S.active].orders.push(text);
  const o = S.editing ? S.editing.o : S.sheet[S.active].orders.length - 1;
  S.editing = null; $('bar').value = '';
  changed();
  const i = S.run.stops.findIndex((s) => s.b === S.active && s.k === k && s.o === o);
  S.cursor = i >= 0 ? i : S.run.stops.length - 1;
  render();
}
function cancel() { S.editing = null; $('bar').value = ''; render(); }
function addBlock(sweep) {
  S.sheet.push({ sweep, orders: [] });
  S.active = S.sheet.length - 1; S.editing = null; $('bar').value = '';
  changed(); S.cursor = Math.max(0, lastStopOf(S.active, null)); render(); $('bar').focus();
}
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
    S.deck = S.verdict.decks.findIndex((d) => !d.ok);
    rerun(); S.cursor = S.run.stops.length - 1; const s = curStop(); if (s) S.active = s.b;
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
$('table').addEventListener('click', (e) => {
  const c = e.target.closest('.cell'); if (!c) return;
  if (!S.sheet.length) { setHover('Add a loop first, at the left: the parts exist only inside a loop.'); return; }
  let part = c.dataset.part;
  if (e.shiftKey && (part === 'here' || part === 'below')) part = 'hereDown';
  insert(part ? `${c.dataset.a}.${part}` : c.dataset.a);
});
$('table').addEventListener('mouseover', (e) => {
  const c = e.target.closest('.cell'); if (!c) return;
  unlight();
  const name = c.dataset.a, part = c.dataset.part, i = +c.dataset.i, j = +c.dataset.j, kind = kindOf(name);
  const pv = preview(), src = pv && pv.res ? pv.res : S.view;
  const why = src && src.explain && src.explain[`${name}:${i}:${j}`];
  const where = kind === 'vec' ? `${name}, row ${i + 1}` : `${name}, row ${i + 1}, column ${j + 1}`;
  let html = '';
  if (part) {
    lightPart(name, part, 'hv');
    const r = partRect(kind, part, S.view.k, S.view.arrays[name].n);
    const empty = r.r1 === r.r0 || r.c1 === r.c0;
    html = `<span class="chip">${pic(kind, part)}${name}.${part}<em>${shapeText(kind, part, r)}</em></span> ${partWords(kind, part)}${empty ? ' (empty at this position)' : ''} <span class="dim">· click to use it</span>`;
  } else { lightPart(name, null, 'hv'); html = `<span class="chip">${pic(kind, null)}${name}</span> the whole ${kind === 'vec' ? 'column' : 'matrix'}`; }
  if (why !== undefined) {
    const arr = (pv && pv.after ? pv.after : S.view).arrays[name], v = arr.d[i][j];
    const txt = fp.toText(v);
    html = `<b>${where}</b> ${pv ? 'would become' : 'became'} <span class="calc">${esc(why)}${why === txt ? '' : ` = <b>${txt}</b>`}</span>${Math.abs(v.s - fp.toNumber(v)) > 1e-12 * Math.abs(v.s) ? ` <span class="dim">· without any rounding so far: ${Number(v.s.toPrecision(6))}</span>` : ''}`;
  }
  setHover(html);
});
$('table').addEventListener('mouseleave', () => { unlight(); setHover(null); });
document.addEventListener('mouseover', (e) => {
  const c = e.target.closest('[data-refa]'); if (!c || c.closest('#gloss')) return;
  unlight(); lightPart(c.dataset.refa, c.dataset.part || null, 'hv');
});
document.addEventListener('mouseout', (e) => { if (e.target.closest && e.target.closest('[data-refa]') && !e.target.closest('#table')) unlight(); });
$('sheet').addEventListener('mouseover', (e) => {
  const o = e.target.closest('.ord'); if (!o || e.target.closest('[data-refa]')) return;
  unlight();
  try { for (const r of refsOf(parseOrder(S.sheet[+o.dataset.b].orders[+o.dataset.o]))) lightPart(r.name, r.part, r.write ? 'hw' : 'hv'); } catch { /* unparsable */ }
});
$('sheet').addEventListener('mouseleave', unlight);
$('sheet').addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('#composer')) return;
  if (t.dataset.del) { const [b, o] = t.dataset.del.split(':').map(Number); S.sheet[b].orders.splice(o, 1); S.editing = null; const k = curK(); changed(); S.cursor = Math.max(0, lastStopOf(S.active, k)); render(); return; }
  if (t.dataset.delb) { S.sheet.splice(+t.dataset.delb, 1); S.active = Math.max(0, Math.min(S.active, S.sheet.length - 1)); S.editing = null; changed(); S.cursor = Math.max(0, lastStopOf(S.active, null)); render(); return; }
  if (t.dataset.turn) { const blk = S.sheet[+t.dataset.turn]; blk.sweep = blk.sweep === 'up' ? 'down' : 'up'; S.active = +t.dataset.turn; changed(); S.cursor = Math.max(0, lastStopOf(S.active, null)); render(); return; }
  const o = t.closest('.ord');
  if (o) {
    const b = +o.dataset.b, i = +o.dataset.o;
    if (S.active !== b) { S.active = b; S.cursor = Math.max(0, lastStopOf(b, null)); }
    S.editing = { b, o: i }; $('bar').value = S.sheet[b].orders[i]; render(); $('bar').focus(); return;
  }
  const h = t.closest('.blk');
  if (h) { S.active = +h.dataset.b; S.editing = null; $('bar').value = ''; const at = lastStopOf(S.active, null); if (at >= 0) S.cursor = at; render(); }
});
$('adddown').addEventListener('click', () => addBlock('down'));
$('addup').addEventListener('click', () => addBlock('up'));
$('addonce').addEventListener('click', () => addBlock(null));
$('pivot').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) { const i = lastStopOf(S.view.b, +b.dataset.k); if (i >= 0) { S.cursor = i; render(); } } });
$('first').addEventListener('click', () => goto(0));
$('back').addEventListener('click', () => goto(S.cursor - 1));
$('fwd').addEventListener('click', () => goto(S.cursor + 1));
$('play').addEventListener('click', play);
$('run').addEventListener('click', runAll);
$('demo').addEventListener('click', () => { setJob(S.job, true); changed(); render(); });
$('clear').addEventListener('click', () => { S.sheet = []; S.active = 0; S.editing = null; $('bar').value = ''; changed(); S.cursor = 0; render(); });

window.frames = { S, insert, commit, runAll, setJob, goto, addBlock };
setJob(S.job, q.has('demo'));
