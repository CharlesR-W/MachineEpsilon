// program.js — the program: one card per routine, its blocks and their steps drawn as chips, and the
// step bar where a step is built from tiles or typed. Edits never change the program in place (a running
// TestView may hold it): each one makes a copy and hands it to the screen.
import { h, toast } from '../format.js';
import {
  tokenize, PARTS, partRect, partShape, partsOf, loopWords, paletteOf, isBlock, checkStep, cutOf, previewAt,
  faultOf, routinesOf, problemsOf, initialState, testsFor, pathOf, cutsAt, isUntil, nestProblem, draftOf, needOf, countUnset, sentence, MAX_PASSES,
} from '../frames-adapter.js';
import { fillSlot, slotNear } from '../frames-adapter.js';

// ------------------------------------------------------------------ chips (ported from docs/frames/play.js)
const SIGN = { '-': '−', '*': '×', '-=': '−=', '*=': '×=', '<=': '≤', '>=': '≥', "'": 'ᵀ' };
const TIGHT = new Set(["'", '(', ')', ',']);
const KEYWORDS = ['stop', 'if', 'here', 'next', 'there', 'identity'];
const SIL = { num: '•', col: '▮', row: '▬', blk: '■' };

/** A 3 × 3 (or 3 × 1) picture of a part, its label on chips and tiles. The current position is dark. */
export function pic(kind, mode, part) {
  const c = kind === 'vec' ? 1 : 3;
  const rect = part ? (mode ? partRect({ r: 3, c }, mode, part, 1) : null) : { r0: 0, r1: 3, c0: 0, c1: c };
  const el = h('span', { class: `fr-pic ${c === 1 ? 'v' : 'm'}`, 'aria-hidden': 'true' });
  for (let i = 0; i < 3; i++) for (let j = 0; j < c; j++) {
    const on = !!rect && i >= rect.r0 && i < rect.r1 && j >= rect.c0 && j < rect.c1;
    const pv = on && !!part && i === 1 && (c === 1 || j === 1 || mode === 'rows') && (mode !== 'rows' || part === 'here') && part.startsWith('here');
    el.append(h('i', { class: on ? (pv ? 'on pv' : 'on') : '' }));
  }
  return el;
}
/** The way `modes` cuts `name`, or, when it has no such part, the first way that has it (for drawing only). */
export function modeFor(kind, modes, name, part) {
  const m = modes && modes[name];
  if (m && (!part || partsOf(m).includes(part))) return m;
  if (!part) return null;
  return kind === 'vec' ? 'vec' : ['both', 'rows', 'cols'].find((x) => partsOf(x).includes(part)) || null;
}
function shapeText(arr, mode, part, k, k2) {
  let t;
  try { t = partShape(arr, mode, part); } catch { return ''; }
  const r = partRect(arr, mode, part, k, k2);
  if (!r) return '';
  const R = r.r1 - r.r0, C = r.c1 - r.c0;
  return t === 'num' ? SIL.num : t === 'col' ? `${SIL.col}${R}` : t === 'row' ? `${SIL.row}${C}` : `${SIL.blk}${R}×${C}`;
}
/**
 * A step as chips and signs: [nodes]. ctx = { kinds: { name: 'mat' | 'vec' }, modes, calls: Set of program names }.
 * With a stop ({ arrays, cuts }: memory and how the running loops cut each array there, cutsAt(rec)) each part
 * also shows its present shape.
 */
export function stepChips(text, ctx, stop = null) {
  let toks;
  try { toks = tokenize(text); } catch { return [h('span', { class: 'fr-plain' }, text)]; }
  const nodes = toks.map((t, i) => {
    if (t.t === 'ref') {
      const [name, partRaw] = t.v.split('.');
      const part = partRaw ? PARTS.find((p) => p.toLowerCase() === partRaw.toLowerCase()) : null;
      const kind = ctx.kinds[name];
      const called = toks[i + 1] && toks[i + 1].v === '(';
      if (kind && (part || !partRaw)) {
        const mode = part ? modeFor(kind, ctx.modes, name, part) : null;
        let shape = null;
        const arr = stop?.arrays?.[name], cut = stop?.cuts?.[name];
        // every array has its own cut at a stop (a loop over pairs, a block inside a block): its mode, k and k2
        if (arr && (!part || (cut?.mode && partsOf(cut.mode).includes(part)))) {
          const s = shapeText(arr, part ? cut.mode : null, part, cut?.k ?? 0, cut?.k2 ?? cut?.k ?? null);
          if (s) shape = h('em', {}, s);
        }
        return h('span', { class: 'fr-chip', 'data-ref': name, 'data-part': part || '' }, pic(kind, mode, part), `${name}${part ? '.' + part : ''}`, shape);
      }
      return h('span', { class: called || KEYWORDS.includes(t.v) || ctx.calls?.has(t.v) ? 'fr-fn' : 'fr-nm' }, t.v);
    }
    if (t.t === 'num') return h('span', { class: 'fr-num' }, t.v);
    return h('span', { class: `fr-sg${TIGHT.has(t.v) ? ' tight' : ''}` }, SIGN[t.v] || t.v);
  });
  // Signs carry their own margins; two words in a row ("stop if norm") need a gap, or they run together
  // (the chips sit in a flex row, where a plain space would vanish).
  for (let i = 1; i < toks.length; i++) {
    if (toks[i].t !== 'op' && (toks[i - 1].t !== 'op' || toks[i - 1].v === ',')) nodes[i].classList.add('fr-g');
  }
  return nodes;
}
/** The token before which `caret` (a text offset) sits: its index in the chips, for the step bar's caret slot. */
function tokenIndexAt(text, caret) {
  try { return tokenize(text).filter((t) => t.s < caret).length; } catch { return Infinity; }
}

// ------------------------------------------------------------------ program helpers
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
const startsWith = (path, prefix) => path.length > prefix.length && prefix.every((x, i) => x === path[i]);
/**
 * The focused element of the program list, as marks to find it again after a redraw: its tag and data-*
 * attributes (sel) and the block or step it sits in (at). null outside the list, in the step bar, or for
 * an element with no marks of its own.
 */
function focusKey(el, root) {
  if (!el || el === document.body || !root.contains(el) || el.closest('.fr-composer')) return null;
  const own = [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  if (!own) return null;
  const o = el.parentElement?.closest('.fr-block, .fr-step');
  return { sel: el.tagName.toLowerCase() + own, at: o ? `[data-routine="${CSS.escape(o.dataset.routine)}"][data-path="${o.dataset.path}"]` : null };
}
/** The block at `bpath` ([top index, inner index, …]) of a routine's sheet. */
export function blockAt(program, routine, bpath) {
  let blk = program[routine]?.[bpath[0]];
  for (const i of bpath.slice(1)) blk = blk?.orders?.[i];
  return isBlock(blk) ? blk : null;
}
/**
 * Where `path` is after a change to the list at `parent` (a block path; [] is the routine's own list):
 * entries i and j swapped, or entry i removed (j null). null: the path was in what was removed.
 */
function shift(path, parent, i, j) {
  if (!startsWith(path, parent)) return path;
  const k = path[parent.length], out = [...path];
  if (j === null) { if (k === i) return null; if (k > i) out[parent.length] = k - 1; }
  else if (k === i) out[parent.length] = j;
  else if (k === j) out[parent.length] = i;
  return out;
}
// What a block still needs (adapter needOf) is said quietly on the block itself. While a block is being
// filled in the live view runs a draft (draftOf), so nothing else on the screen faults; Run all still
// judges the program as it is.
/** How two loops, one inside the other, cut each array between them (lang.js cutOf): null where they clash. */
function mergeModes(outer, inner) {
  if (!outer || !inner) return outer || inner || null;
  const out = {};
  for (const n of new Set([...Object.keys(outer), ...Object.keys(inner)])) {
    const o = outer[n], m = inner[n];
    const k = !o || !m ? o || m : (o === 'rows' && m === 'cols') || (o === 'cols' && m === 'rows') ? 'both' : null;
    if (k) out[n] = k;
  }
  return out;
}
const unfinishedWords = (m) => `Unfinished: ${m.replace(/^The step stops where (.*)$/, '$1 next').replace(/ is expected next$/, ' comes next')}.`;

/** Spacing for a tile's text put into typed text at the caret: [new text, caret]. */
export function insertAt(value, a, b, text) {
  let before = value.slice(0, a);
  const after = value.slice(b);
  const tight = text === ')' || text === "'" || text === ',';
  if (tight) before = before.replace(/\s+$/, '');
  const lead = !before || /[\s(]$/.test(before) || tight ? '' : ' ';
  const callish = /\( ?\)$/.test(text);
  const ins = lead + (callish ? text.replace(/\( ?\)$/, '(') : text) + (text === '(' || callish ? '' : ' ');
  const out = before + ins + after.replace(/^\s+/, '');
  return [out, (before + ins).length];
}

export class ProgramView {
  /** screen: the FramesScreen (program, job, arrays, testIndex, setProgram, saved()). */
  constructor(screen) {
    this.s = screen;
    this.job = screen.job;
    this.pal = paletteOf(this.job);
    this.routines = routinesOf(this.job);
    this.state0 = initialState(this.job, testsFor(this.job)[0]);
    this.kinds = Object.fromEntries([...this.job.params, ...this.routines.flatMap((r) => r.params)]
      .filter((p) => p.kind === 'mat' || p.kind === 'vec').map((p) => [p.name, p.kind]));
    this.sel = null;      // { routine, path } of the selected step
    this.comp = null;     // the open step bar: { routine, block: bpath, at, edit }
    this.stop = null;     // { routine, path, pos } of the step at the shown stop
    this.fault = null;    // { routine, path, text } the shown test's run stopped at
    this.calls = new Set();
    this.pv = null;       // the running preview's abort flag
    this.el = h('div', { class: 'fr-program' });
    this.buildComposer();
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('change', (e) => this.onChange(e));
    this.el.addEventListener('keydown', (e) => this.onKey(e));
    this.el.addEventListener('mouseover', (e) => this.onHover(e));
    this.el.addEventListener('mouseleave', () => this.s.arrays.highlight(null));
  }

  get program() { return this.s.program; }
  modesOf(blk) { try { return cutOf(blk, this.state0)?.modes || null; } catch { return null; } }
  /** How the loops at `bpath` cut the arrays: a block inside a loop also has the outer loop's cut. */
  modesAt(routine, bpath) {
    if (!bpath || !bpath.length) return null;
    const outer = this.modesOf(blockAt(this.program, routine, bpath.slice(0, 1)));
    return bpath.length === 1 ? outer : mergeModes(outer, this.modesOf(blockAt(this.program, routine, bpath)));
  }
  ctx(routine, bpath) { return { kinds: this.kinds, modes: bpath ? this.modesAt(routine, bpath) : null, calls: this.calls }; }
  /** The block tiles of one routine (each sees its own arrays). */
  tilesOf(routine) { return this.pal.routines?.[routine] || this.pal.blocks; }

  // ---------------------------------------------------------------- drawing
  render() {
    const had = document.activeElement === this.input, caret = [this.input.selectionStart, this.input.selectionEnd];
    const fk = focusKey(document.activeElement, this.el);
    this.calls = new Set(this.s.tiles().map((t) => t.name));
    this.problems = this.pal.strict ? problemsOf(this.job, this.program) : [];
    this.el.replaceChildren(...this.routines.map((r, i) => this.routineCard(r, i)));
    if (had && this.comp) { this.input.focus({ preventScroll: true }); this.input.setSelectionRange(caret[0], caret[1]); }
    // a redraw (a run's fault arriving, say) keeps focus on the same button or step, found again by its marks
    else if (fk) [...this.el.querySelectorAll(fk.sel)].find((x) => { const o = x.parentElement?.closest('.fr-block, .fr-step'); return fk.at ? !!o?.matches(fk.at) : !o; })?.focus({ preventScroll: true });
  }
  routineCard(r, index) {
    const sheet = this.program[r.name] || [];
    const card = h('section', { class: 'card fr-routine', 'data-routine': r.name, 'aria-label': `Program ${r.signature}` },
      h('header', { class: 'fr-rhead' }, h('span', { class: 'fr-lab' }, 'Program'), h('code', { class: 'fr-sig' }, r.signature)));
    if (index === 0 && this.notice) card.append(this.notice);
    // a fault with no place in the program (a step limit met between steps) is the sheet's as a whole
    if (this.fault && !this.fault.path.length && (this.fault.routine ?? this.routines[0].name) === r.name) card.append(h('div', { class: 'fr-stepmsg fr-sheetmsg', 'data-fault': '' }, this.fault.text));
    sheet.forEach((blk, b) => card.append(this.insertEl(r.name, b), this.blockEl(r.name, blk, [b])));
    const tiles = this.blockTiles(r.name, null);
    if (!sheet.length) card.append(h('div', { class: 'fr-empty' }, h('p', {}, 'Start with a block.'), tiles));
    else card.append(h('div', { class: 'fr-addblock' }, h('span', { class: 'fr-lab' }, 'Add a block'), tiles));
    return card;
  }
  /**
   * The tiles that add a block: to the routine (parent null) or inside the block at `parent`. Inside, only
   * what the engine takes there: one level deep, in a loop or a repeat, and no loop over a dimension the
   * outer loop already runs over (nestProblem). null when nothing fits.
   */
  blockTiles(routine, parent, at = null) {
    const list = this.tilesOf(routine);
    let fits = list.map((b, i) => [b, i]);
    if (parent) {
      const holder = blockAt(this.program, routine, parent), nest = this.pal.nest;
      if (!nest || parent.length >= 1 + nest.depth || !holder || !nest.holders.includes(holder.kind)) return null;
      fits = fits.filter(([b]) => b.inner && !nestProblem(this.job, holder, b.block, routine));
    }
    if (!fits.length) return null;
    return h('div', { class: `fr-btiles${parent ? ' inner' : ''}` }, parent ? h('span', { class: 'fr-lab' }, 'or a block inside') : null, fits.map(([b, i]) => h('button', {
      class: `fr-btile k-${b.block.kind}`, 'data-add-block': i, 'data-routine': routine, 'data-parent': parent ? parent.join(',') : '', 'data-at': at ?? null, title: b.tip,
    }, h('b', { 'aria-hidden': 'true' }, b.glyph), b.label)));
  }
  blockEl(routine, blk, bpath) {
    const kind = blk.kind || 'once';
    const box = h('div', { class: `fr-block k-${kind}`, 'data-routine': routine, 'data-path': bpath.join(',') });
    box.append(this.blockHead(routine, blk, bpath));
    const c = this.comp && this.comp.routine === routine && same(this.comp.block, bpath) ? this.comp : null;
    const need = needOf(blk);
    // what the block still needs, quietly (not while the step bar is open in it: that is the answer)
    if (need && (!c || !need[1])) box.append(h('div', { class: 'fr-need', 'data-need': '' }, need[0]));   // a missing count is not answered by the bar
    const prob = this.problemAt(routine, bpath);
    if (prob) box.append(h('div', { class: 'fr-stepmsg' }, prob));
    const flt = this.fault && this.fault.routine === routine && same(this.fault.path, bpath) ? this.fault : null;
    if (flt && !(need?.[1] && flt.reason.startsWith(need[1]))) box.append(h('div', { class: 'fr-stepmsg', 'data-fault': '' }, flt.text));
    const body = h('div', { class: 'fr-bbody' });
    const ctx = this.ctx(routine, bpath), orders = blk.orders || [];
    orders.forEach((t, i) => {
      if (c && c.at === i && !c.edit) body.append(this.compEl);
      if (c && c.edit && c.at === i) { body.append(this.compEl); return; }
      if (isBlock(t)) body.append(this.blockEl(routine, t, [...bpath, i]));
      else body.append(...this.stepEl(routine, t, [...bpath, i], ctx));
    });
    if (c && c.at >= orders.length) body.append(this.compEl);
    if (!orders.length && !c && kind === 'loop') body.append(h('div', { class: 'fr-hint' }, 'Say what one part becomes. The step then runs at every position.'));
    const add = h('div', { class: 'fr-addrow' });
    if (!c || c.edit) add.append(h('button', { class: 'fr-addstep', 'data-add-step': '', title: 'Add a step at the end of this block' }, '+ step'));
    if (this.pal.nesting) add.append(this.blockTiles(routine, bpath) || '');
    body.append(add);
    box.append(body);
    return box;
  }
  blockHead(routine, blk, bpath) {
    const head = h('div', { class: 'fr-bhead' });
    const rm = h('button', { class: 'fr-x', 'data-remove-block': '', title: 'Remove this block and its steps', 'aria-label': 'Remove this block' }, '×');
    if (blk.kind === 'loop') {
      const w = loopWords(this.job, blk);
      head.append(h('b', { class: 'fr-glyph', 'aria-hidden': 'true' }, w.glyph), h('span', { class: 'fr-bwords' }, `loop over ${w.over}`),
        h('button', { class: 'fr-dir', 'data-dir': '', title: 'Run this loop the other way' }, w.dir, h('span', { 'aria-hidden': 'true' }, ' ⇄')));
      // a loop over pairs visits every pair: it has no range to pick
      if (blk.how !== 'pairs' && (this.pal.ranges || (blk.range && blk.range !== 'all'))) {
        const sel = h('select', { class: 'fr-range', 'data-range': '', title: 'Which positions the loop visits', 'aria-label': 'Which positions' },
          [['all', `every ${w.noun}`], ['butFirst', 'all but the first'], ['butLast', 'all but the last']].map(([v, t]) => h('option', { value: v, selected: (blk.range || 'all') === v }, t)));
        head.append(sel);
      }
    } else if (blk.kind === 'repeat') {
      const until = isUntil(blk);
      // "times" or "until" where the routine offers a repeat until (or this block already is one)
      const both = until || this.tilesOf(routine).some((b) => isUntil(b.block));
      head.append(h('b', { class: 'fr-glyph', 'aria-hidden': 'true' }, until ? '⟳' : '↻'), h('span', { class: 'fr-bwords' }, 'repeat'));
      if (!until) head.append(h('input', { class: 'fr-times', type: 'number', min: 0, max: MAX_PASSES, step: 1, value: countUnset(blk) ? '' : blk.times, placeholder: countUnset(blk) ? 'count' : null, 'data-times': '', 'aria-label': 'How many times', title: `How many times these steps run: a whole number from 0 to ${MAX_PASSES}` }));
      if (both) {
        head.append(h('select', { class: 'fr-rmode', 'data-until': '', 'aria-label': 'Repeat a number of times, or until a stop if holds', title: 'A number of times, or until one of its stop if steps holds' },
          h('option', { value: 'times', selected: !until }, 'times'), h('option', { value: 'until', selected: until }, 'until stop if')));
      } else head.append(h('span', { class: 'fr-bwords dim' }, 'times'));
    } else {
      head.append(h('b', { class: 'fr-glyph', 'aria-hidden': 'true' }, '·'), h('span', { class: 'fr-bwords' }, 'steps outside a loop'), h('span', { class: 'fr-bwords dim' }, 'whole arrays'));
    }
    head.append(h('span', { class: 'sp' }), rm);
    // up and down among the entries of its list (the routine's blocks, or the steps of the block it is in)
    const parent = bpath.slice(0, -1), n = (parent.length ? blockAt(this.program, routine, parent)?.orders : this.program[routine])?.length ?? 1, i = bpath.at(-1);
    if (n > 1) {
      const mv = (dir, glyph, off) => h('button', { class: 'fr-ic', 'data-move-block': dir, disabled: off, title: `Move this block ${dir}`, 'aria-label': `Move this block ${dir}` }, glyph);
      head.classList.add('mv');
      head.append(h('span', { class: 'fr-mvs' }, mv('up', '↑', i === 0), mv('down', '↓', i >= n - 1)));
    }
    return head;
  }
  /** The place for a new block before block `at` of a routine: a small button, or the block tiles once it is pressed. */
  insertEl(routine, at) {
    const open = this.ins && this.ins.routine === routine && this.ins.at === at;
    if (!open) return h('button', { class: 'fr-ins', 'data-insert-block': at, 'data-routine': routine, title: 'Put a new block here, before the next one' }, '+ block here');
    return h('div', { class: 'fr-insopen' }, h('span', { class: 'fr-lab' }, 'New block here'), this.blockTiles(routine, null, at),
      h('button', { class: 'fr-x', 'data-insert-cancel': '', title: 'Put no block here', 'aria-label': 'Put no block here' }, '×'));
  }
  /** The strict check's word on the block or step at `path` ([b], [b, o] or [b, o, inner step]). */
  problemAt(routine, path) {
    const [b, o = null, i = null] = path;
    const p = this.problems.find((x) => x.routine === routine && x.block === b && (x.step ?? null) === o && (x.inner ?? null) === i);
    return p ? p.message : null;
  }
  stepEl(routine, text, path, ctx) {
    const sel = this.sel && this.sel.routine === routine && same(this.sel.path, path);
    const on = this.stop && this.stop.routine === routine && same(this.stop.path, path);
    const fault = this.fault && this.fault.routine === routine && same(this.fault.path, path) ? this.fault.text : null;
    const prob = this.problemAt(routine, path);
    const row = h('div', {
      class: `fr-step${sel ? ' sel' : ''}${on ? ' on' : ''}${fault || prob ? ' bad' : ''}`, 'data-routine': routine, 'data-path': path.join(','),
      tabindex: 0, role: 'button', 'aria-pressed': sel ? 'true' : 'false', title: sel ? '' : 'Select this step',
    }, h('span', { class: 'fr-no' }, path[path.length - 1] + 1), h('span', { class: 'fr-tx' }, stepChips(text, ctx)));
    if (sel) {
      // small icon buttons, so the selected step's chips keep the width they had
      const tool = (hook, glyph, label, key, off = false) => h('button', { class: 'fr-ic', [hook[0]]: hook[1], disabled: off, title: `${label}${key ? ` (${key})` : ''}`, 'aria-label': label }, glyph);
      const at = path.at(-1), n = blockAt(this.program, routine, path.slice(0, -1))?.orders.length ?? 1;   // a step moves within its block
      row.append(h('span', { class: 'fr-tools' },
        tool(['data-edit', ''], '✎', 'Change this step', 'Enter'),
        tool(['data-move', 'up'], '↑', 'Move up', 'Alt+↑', at === 0),
        tool(['data-move', 'down'], '↓', 'Move down', 'Alt+↓', at >= n - 1),
        tool(['data-delete', ''], '✕', 'Delete this step', 'Delete')));
    }
    const out = [row];
    for (const m of [prob, fault]) if (m) out.push(h('div', { class: 'fr-stepmsg', 'data-fault': m === fault ? '' : null }, m));
    return out;
  }

  // ---------------------------------------------------------------- the copies notice (another tab)
  setNotice(el) { this.notice = el; this.render(); }

  // ---------------------------------------------------------------- marks from the run
  /** The arrays view moved to another stop. Marks the step being run there without redrawing. */
  setStop(frame) {
    const rec = frame?.rec;
    // a step that faults before it runs has no place on its record (path [null]): its fault has it
    const pl = rec && (rec.b === null || rec.b === undefined) ? frame.fault?.place : null;
    this.stop = !rec ? null : pl ? { routine: pl.routine ?? rec.routine, path: pl.path, pos: pl.pass, inner: pl.inner?.pass ?? null }
      : rec.b === null || rec.b === undefined ? null
        : { routine: rec.routine, path: pathOf(rec), pos: rec.pos ?? null, inner: rec.inner?.pass ?? null };
    for (const el of this.el.querySelectorAll('.fr-step.on, .fr-block.on')) el.classList.remove('on');
    if (!this.stop || !this.stop.routine) return;
    // a step, or a block inside a block whose arrival is the stop (it ran no step of its own yet)
    const at = `[data-routine="${CSS.escape(this.stop.routine)}"][data-path="${this.stop.path.join(',')}"]`;
    (this.el.querySelector(`.fr-step${at}`) || this.el.querySelector(`.fr-block${at}`))?.classList.add('on');
  }
  /**
   * The shown test's run stopped with a fault (a FrameError from the TestView) or ran through (null). The
   * fault is shown at its step, or on its block, or (no place in the program) on the routine's card.
   */
  setFault(f) {
    const F = f ? faultOf(f) : null, pl = F?.place;   // its path reaches a step inside a block inside a block
    // no place (a step limit met between steps): the sheet as a whole says it, with the routine if it has one
    const next = !F ? null : pl ? { routine: pl.routine, path: pl.path, reason: F.reason, text: sentence(F.short) }
      : { routine: f.where?.routine ?? null, path: [], reason: F.reason, text: sentence(F.message) };
    if (JSON.stringify(next) === JSON.stringify(this.fault)) return;
    this.fault = next;
    this.render();
  }

  // ---------------------------------------------------------------- editing
  edit(fn) {
    const p = structuredClone(this.program);
    if (fn(p) === false) return;
    this.s.setProgram(p);
    // the step bar's block changed under it (a head, a move): the arrays read it again at once, not at the next run
    if (this.comp) this.s.arrays.updateCompose({ program: this.program, routine: this.comp.routine, path: this.comp.block });
  }
  pathFrom(el) { return el.dataset.path ? el.dataset.path.split(',').map(Number) : []; }
  onClick(e) {
    const t = e.target;
    if (t.closest('.fr-composer')) return;
    const block = t.closest('.fr-block'), routine = block?.dataset.routine, bpath = block ? this.pathFrom(block) : null;
    const step = t.closest('.fr-step');
    const add = t.closest('[data-add-block]');
    if (add) {
      const r = add.dataset.routine, parent = add.dataset.parent ? add.dataset.parent.split(',').map(Number) : null;
      this.addBlock(r, parent, +add.dataset.addBlock, add.dataset.at === undefined ? null : +add.dataset.at);
      return;
    }
    const ins = t.closest('[data-insert-block]');
    if (ins) { this.ins = { routine: ins.dataset.routine, at: +ins.dataset.insertBlock }; this.render(); this.el.querySelector('.fr-insopen .fr-btile')?.focus(); return; }
    if (t.closest('[data-insert-cancel]')) { const at = this.ins; this.ins = null; this.render(); if (at) this.el.querySelector(`.fr-ins[data-routine="${CSS.escape(at.routine)}"][data-insert-block="${at.at}"]`)?.focus(); return; }
    const mb = t.closest('[data-move-block]');
    if (mb && block) { this.moveBlock(routine, bpath, mb.dataset.moveBlock === 'up' ? -1 : 1); return; }
    if (t.closest('[data-take-copy], [data-keep-mine]')) return;   // the screen's notice handles these
    if (t.closest('[data-edit]') && step) { this.openEdit(step.dataset.routine, this.pathFrom(step)); return; }
    if (t.closest('[data-delete]') && step) { this.removeStep(step.dataset.routine, this.pathFrom(step)); return; }
    const mv = t.closest('[data-move]');
    if (mv && step) { this.move(step.dataset.routine, this.pathFrom(step), mv.dataset.move === 'up' ? -1 : 1); return; }
    if (t.closest('[data-dir]') && block) { this.edit((p) => { const b = blockAt(p, routine, bpath); b.dir = b.dir === 'back' ? 'fwd' : 'back'; }); return; }
    if (t.closest('[data-remove-block]') && block) { this.removeBlock(routine, bpath); return; }
    if (t.closest('[data-add-step]') && block) { const b = blockAt(this.program, routine, bpath); this.open(routine, bpath, b.orders.length, false, ''); return; }
    if (step) this.select(step.dataset.routine, this.pathFrom(step));
  }
  onChange(e) {
    const t = e.target, block = t.closest('.fr-block');
    if (!block) return;
    const routine = block.dataset.routine, bpath = this.pathFrom(block);
    if (t.dataset.range !== undefined) this.edit((p) => { blockAt(p, routine, bpath).range = t.value; });
    else if (t.dataset.times !== undefined) {
      // a whole number from 0 to MAX_PASSES (the engine's rule); a cleared box keeps the count it had
      // (a count not yet given stays empty until one is)
      const v = Math.round(+t.value), b0 = blockAt(this.program, routine, bpath), unset = countUnset(b0);
      if ((t.value === '' || !Number.isFinite(v)) && unset) { t.value = ''; return; }
      const n = t.value === '' || !Number.isFinite(v) ? b0.times : Math.max(0, Math.min(MAX_PASSES, v));
      if (String(n) !== t.value) t.value = n;
      if (n !== b0.times || unset) this.edit((p) => { const b = blockAt(p, routine, bpath); b.times = n; delete b.unset; });
    } else if (t.dataset.until !== undefined) this.edit((p) => { const b = blockAt(p, routine, bpath); if (t.value === 'until') { b.times = null; delete b.unset; } else Object.assign(b, { times: 0, unset: true }); });
  }
  onKey(e) {
    const step = e.target.closest?.('.fr-step');
    if (!step || e.target !== step) return;
    const routine = step.dataset.routine, path = this.pathFrom(step);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); this.select(routine, path, false); this.move(routine, path, e.key === 'ArrowUp' ? -1 : 1); }
    else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === ' ') {
      e.preventDefault();
      if (this.sel && this.sel.routine === routine && same(this.sel.path, path) && e.key === 'Enter') this.openEdit(routine, path);
      else this.select(routine, path);
    } else if (e.key === 'Delete' && !e.altKey && !e.ctrlKey) { e.preventDefault(); this.removeStep(routine, path); }
  }
  onHover(e) {
    const step = e.target.closest('.fr-step');
    if (step === this.hovered) return;
    this.hovered = step;
    if (!step) { this.s.arrays.highlight(null); return; }
    const blk = blockAt(this.program, step.dataset.routine, this.pathFrom(step).slice(0, -1));
    const text = blk?.orders?.[this.pathFrom(step).at(-1)];
    const c = typeof text === 'string' ? checkStep(text) : null;
    this.s.arrays.highlight(c?.ok ? c.refs.map((r) => ({ name: r.name, part: r.part ?? null, write: !!r.write })) : null);
  }
  focusStep(routine, path) {
    this.el.querySelector(`.fr-step[data-routine="${CSS.escape(routine)}"][data-path="${path.join(',')}"]`)?.focus({ preventScroll: false });
  }
  select(routine, path, go = true) {
    this.sel = { routine, path };
    this.render();
    this.focusStep(routine, path);
    if (go) this.s.arrays.goTo({ routine, path, pos: null });
    this.s.palette.render();
  }
  move(routine, path, by) {
    const bpath = path.slice(0, -1), i = path.at(-1), j = i + by;
    const blk = blockAt(this.program, routine, bpath);
    if (!blk || j < 0 || j >= blk.orders.length) return;
    this.sel = { routine, path: [...bpath, j] };
    this.follow(routine, bpath, i, j);
    this.edit((p) => { const o = blockAt(p, routine, bpath).orders; [o[i], o[j]] = [o[j], o[i]]; });
    if (this.comp) this.onText();
    this.focusStep(routine, this.sel.path);
  }
  removeStep(routine, path) {
    const bpath = path.slice(0, -1), i = path.at(-1);
    const n = blockAt(this.program, routine, bpath)?.orders.length ?? 0;
    this.sel = n > 1 ? { routine, path: [...bpath, Math.min(i, n - 2)] } : null;
    this.follow(routine, bpath, i);
    this.edit((p) => { blockAt(p, routine, bpath).orders.splice(i, 1); });
    if (this.comp) this.onText();
    // focus stays where typing or the next key does something: the next step, else the open bar, else the block's "+ step"
    if (this.sel) this.focusStep(routine, this.sel.path);
    else if (this.comp) this.input.focus({ preventScroll: true });
    else this.el.querySelector(`.fr-block[data-routine="${CSS.escape(routine)}"][data-path="${bpath.join(',')}"] [data-add-step]`)?.focus();
  }
  removeBlock(routine, bpath) {
    const blk = blockAt(this.program, routine, bpath);
    const go = () => {
      this.follow(routine, bpath.slice(0, -1), bpath.at(-1));
      this.sel = null;
      this.edit((p) => {
        if (bpath.length === 1) p[routine].splice(bpath[0], 1);
        else blockAt(p, routine, bpath.slice(0, -1)).orders.splice(bpath.at(-1), 1);
      });
      if (this.comp) this.onText();
    };
    if (blk && blk.orders.length) this.s.app.confirm('Remove this block?', `<p>Its ${blk.orders.length === 1 ? 'step goes' : `${blk.orders.length} steps go`} with it.</p>`, 'Remove the block', go);
    else go();
  }
  /** Run all met a repeat with no count yet ({ routine, path }, adapter unsetCount): point at its count. */
  askCount({ routine, path }) {
    const box = this.el.querySelector(`.fr-block[data-routine="${CSS.escape(routine)}"][data-path="${path.join(',')}"] > .fr-bhead [data-times]`);
    box?.focus(); box?.scrollIntoView({ block: 'nearest' });
    toast('Say how many times the repeat runs first.');
  }
  /** Move the block at `bpath` one place up (by −1) or down (+1) in its list; the bar, the selection and focus go with it. */
  moveBlock(routine, bpath, by) {
    const parent = bpath.slice(0, -1), i = bpath.at(-1), j = i + by;
    const list = parent.length ? blockAt(this.program, routine, parent)?.orders : this.program[routine];
    if (!list || j < 0 || j >= list.length) return;
    if (this.sel?.routine === routine) { const sp = shift(this.sel.path, parent, i, j); this.sel = sp && { routine, path: sp }; }
    this.follow(routine, parent, i, j);
    this.edit((p) => { const o = parent.length ? blockAt(p, routine, parent).orders : p[routine]; [o[i], o[j]] = [o[j], o[i]]; });
    if (this.comp) this.onText();
    const head = this.el.querySelector(`.fr-block[data-routine="${CSS.escape(routine)}"][data-path="${[...parent, j].join(',')}"] > .fr-bhead`);
    const btn = head?.querySelector(`[data-move-block="${by < 0 ? 'up' : 'down'}"]`);
    (btn && !btn.disabled ? btn : head?.querySelector('[data-move-block]:not([disabled])'))?.focus();
  }
  addBlock(routine, parent, index, at = null) {
    const tpl = this.tilesOf(routine)[index];
    if (!tpl) return;
    let bpath;
    this.ins = null;
    // a block put before others: what is selected keeps to its own step
    if (at !== null && !parent && this.sel?.routine === routine && this.sel.path[0] >= at) this.sel = { routine, path: [this.sel.path[0] + 1, ...this.sel.path.slice(1)] };
    this.edit((p) => {
      const blk = structuredClone(tpl.block);
      // a repeat says how many times only once the player does (adapter countUnset): it opens with an empty count
      if (blk.kind === 'repeat' && Number.isInteger(blk.times)) Object.assign(blk, { times: 0, unset: true });
      if (parent) { const o = blockAt(p, routine, parent).orders; o.push(blk); bpath = [...parent, o.length - 1]; }
      else if (at !== null && at < p[routine].length) { p[routine].splice(at, 0, blk); bpath = [at]; }
      else { p[routine].push(blk); bpath = [p[routine].length - 1]; }
    });
    this.open(routine, bpath, 0, false, '');
  }
  /**
   * A step or block moved or went (see shift()). The open step bar keeps to its own target: the step it
   * replaces, or its place in its block. If that is gone the bar closes, and says so.
   */
  follow(routine, parent, i, j = null) {
    const c = this.comp;
    if (!c || c.routine !== routine) return;
    if (c.edit) {
      const p = shift([...c.block, c.at], parent, i, j);
      if (!p) { this.lost('That step was removed.'); return; }
      c.block = p.slice(0, -1); c.at = p.at(-1);
    } else {
      const b = shift(c.block, parent, i, j);
      if (!b) { this.lost('That block was removed.'); return; }
      c.block = b;
      if (j === null && same(b, parent) && c.at > i) c.at--;
    }
    this.barLab.textContent = c.edit ? `Step ${c.at + 1}` : 'New step';
  }
  /** Is the open bar's target still there in the program as it now is? (edit: the very step it opened on) */
  targetHolds(c = this.comp) {
    const blk = c && blockAt(this.program, c.routine, c.block);
    return !!blk && (c.edit ? blk.orders[c.at] === c.orig : c.at <= blk.orders.length);
  }
  lost(words) {
    this.close(false);
    this.input.value = '';
    toast(words);
  }
  /** Gently point at the block tiles (a tile was clicked with no block to put a step in). */
  pulseBlocks() {
    for (const el of this.el.querySelectorAll('.fr-btiles')) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
    this.el.querySelector('.fr-btile')?.focus();
  }

  // ---------------------------------------------------------------- the step bar
  /**
   * The step bar. Its hero is the build area: the step as chips, ending in a caret slot where the next tile
   * lands, and ⌫ to take the last piece off. The text input under it is the second way in (typing); it
   * holds the step's text and keeps keyboard focus, so the chips are always drawn from it.
   */
  buildComposer() {
    this.input = h('input', { class: 'fr-bar', type: 'text', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'data-step-input': '', 'aria-label': 'Step, as text', placeholder: 'or type the step' });
    this.barLab = h('span', { class: 'fr-lab' });
    this.addBtn = h('button', { class: 'btn sm primary', 'data-commit': '', title: 'Add the step (Enter)' }, 'Add');
    this.chipLine = h('div', { class: 'fr-chipline', 'aria-hidden': 'true' });
    this.back = h('button', { class: 'fr-ic fr-back', 'data-backspace': '', title: 'Take off the last piece', 'aria-label': 'Take off the last piece' }, '⌫');
    this.build = h('div', { class: 'fr-build', 'data-build': '' }, this.chipLine, this.back);
    this.msg = h('div', { class: 'fr-barmsg', 'aria-live': 'polite' });
    this.compEl = h('div', { class: 'fr-composer' },
      h('div', { class: 'fr-barhead' }, this.barLab, h('span', { class: 'sp' }), h('button', { class: 'fr-x', 'data-cancel': '', title: 'Close the step bar (Esc)', 'aria-label': 'Close the step bar' }, '×')),
      h('div', { class: 'fr-barrow' }, this.build, this.addBtn), this.input, this.msg);
    this.input.addEventListener('input', () => this.onText());
    // the caret slot follows the input's caret
    for (const ev of ['keyup', 'click', 'select']) this.input.addEventListener(ev, () => this.drawChips());
    this.input.addEventListener('focus', () => this.build.classList.add('focus'));
    this.input.addEventListener('blur', () => this.build.classList.remove('focus'));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); this.commit(); }   // Ctrl+Enter runs the tests
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
    });
    // pressing in the build area must not take focus from the input
    this.build.addEventListener('mousedown', (e) => { e.preventDefault(); });
    this.build.addEventListener('click', (e) => {
      if (e.target.closest('[data-backspace]')) { this.backspace(); return; }
      this.input.focus();
      this.input.setSelectionRange(this.input.value.length, this.input.value.length);
      this.drawChips();
    });
    this.addBtn.addEventListener('click', () => this.commit());
    this.compEl.querySelector('[data-cancel]').addEventListener('click', () => this.close());
  }
  /** ⌫: take the last piece (token) off the step. */
  backspace() {
    const text = this.input.value;
    let toks;
    try { toks = tokenize(text); } catch { toks = null; }
    const last = toks?.at(-1);
    this.input.value = last ? text.slice(0, last.s).trimEnd() : text.slice(0, -1);
    this.input.focus({ preventScroll: true });
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    this.onText();
  }
  /** The block the palette offers parts for: the step bar's, else the selected step's, else the last one. */
  contextBlock() {
    if (this.comp) return { routine: this.comp.routine, bpath: this.comp.block, blk: blockAt(this.program, this.comp.routine, this.comp.block) };
    if (this.sel) { const bp = this.sel.path.slice(0, -1), b = blockAt(this.program, this.sel.routine, bp); if (b) return { routine: this.sel.routine, bpath: bp, blk: b }; }
    const last = this.lastBlock();
    return last ? { routine: last.routine, bpath: last.bpath, blk: blockAt(this.program, last.routine, last.bpath) } : { routine: this.routines[0].name, bpath: null, blk: null };
  }
  lastBlock() {
    const order = this.sel ? [this.sel.routine, ...this.routines.map((r) => r.name)] : this.routines.map((r) => r.name);
    for (const r of order) { const sheet = this.program[r] || []; if (sheet.length) return { routine: r, bpath: [sheet.length - 1] }; }
    return null;
  }
  open(routine, bpath, at, edit, text) {
    this.abortPreview();
    this.comp = { routine, block: bpath, at, edit, orig: edit ? text : null };
    this.input.value = text;
    this.barLab.textContent = edit ? `Step ${at + 1}` : 'New step';
    this.addBtn.textContent = edit ? 'Replace' : 'Add';
    this.render();
    this.input.focus({ preventScroll: true });
    this.input.setSelectionRange(text.length, text.length);
    this.compEl.scrollIntoView({ block: 'nearest' });
    const blk = blockAt(this.program, routine, bpath);
    this.s.arrays.setCompose({ block: blk, program: this.program, pos: this.posIn(routine, bpath), routine, path: bpath });
    this.s.palette.render();
    this.onText();
  }
  openEdit(routine, path) {
    const blk = blockAt(this.program, routine, path.slice(0, -1));
    const text = blk?.orders[path.at(-1)];
    if (typeof text !== 'string') return;
    this.sel = { routine, path };
    this.open(routine, path.slice(0, -1), path.at(-1), true, text);
  }
  close(redraw = true) {
    if (!this.comp) return;
    const was = this.comp;
    this.comp = null;
    this.abortPreview();
    this.s.arrays.setCompose(null);
    this.s.arrays.setPreview(null);
    if (!redraw) return;
    this.render();
    this.s.palette.render();
    if (was.edit) this.focusStep(was.routine, [...was.block, was.at]);
    else this.el.querySelector(`.fr-block[data-routine="${CSS.escape(was.routine)}"][data-path="${was.block.join(',')}"] [data-add-step]`)?.focus();
  }
  /** The loop position the step bar previews at: the shown stop's when it is in that block. */
  posIn(routine, bpath) {
    const st = this.stop;
    return st && st.routine === routine && startsWith(st.path, bpath) ? st.pos : null;
  }
  /**
   * Where the step bar previews: { pos, innerPos }, the positions the arrays view shows the block at (the
   * shown stop's, or one the player picked there), else the shown stop's when it is in that block.
   */
  placeIn(routine, bpath) {
    const at = this.s.arrays.composeAt?.() || null, st = this.stop;
    const inStop = st && st.routine === routine && startsWith(st.path, bpath);
    return {
      pos: at?.pos ?? (inStop ? st.pos : null),
      innerPos: bpath.length > 1 ? at?.innerPos ?? (inStop ? st.inner ?? null : null) : null,
    };
  }
  /** Put a tile's text (or a part picked on the arrays) at the caret. False when there is no block for it. */
  insert(text) {
    if (!this.comp) {
      const last = this.lastBlock();
      if (!last) return false;
      const blk = blockAt(this.program, last.routine, last.bpath);
      this.open(last.routine, last.bpath, blk.orders.length, false, '');
    }
    const inp = this.input;
    const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
    // a call's empty argument ‹x› is filled by the next name or part clicked (adapter fillSlot); a call put in has its first slot selected
    const filled = fillSlot(inp.value, a, b, text), [value, caret] = filled || insertAt(inp.value, a, b, text);
    inp.value = value;
    inp.focus({ preventScroll: true });
    inp.setSelectionRange(...((!filled && text.includes('‹') && slotNear(value, Math.max(0, caret - text.length - 2))) || [caret, caret]));
    this.onText();
    return true;
  }
  candidate(text) {
    const c = this.comp, p = structuredClone(this.program), blk = blockAt(p, c.routine, c.block);
    if (c.edit) blk.orders[c.at] = text; else blk.orders.splice(c.at, 0, text);
    return p;
  }
  /** Draw the step in the build area (stop: the memory the step meets, for the parts' present shapes). */
  drawChips(stop = this.chipStop) {
    if (!this.comp) return;
    const text = this.input.value, c = this.comp;
    this.chipStop = stop;
    const caret = h('i', { class: 'fr-caret' });
    if (!text.trim()) { this.chipLine.replaceChildren(h('span', { class: 'fr-buildhint' }, 'Pick tiles, or parts on the arrays'), caret); this.back.hidden = true; return; }
    const nodes = stepChips(text, this.ctx(c.routine, c.block), stop);
    const at = document.activeElement === this.input ? this.input.selectionEnd ?? text.length : text.length;
    nodes.splice(Math.min(nodes.length, tokenIndexAt(text, at)), 0, caret);
    this.chipLine.replaceChildren(...nodes);
    this.back.hidden = false;
  }
  say(kind, text) {
    this.msg.dataset.state = kind; this.msg.textContent = text;
    if (text && this.comp) this.compEl.scrollIntoView({ block: 'nearest' });   // the message may push the bar under the tiles' tray
  }
  onText() {
    if (!this.comp) return;
    const text = this.input.value, c = this.comp;
    this.drawChips(null);
    this.abortPreview();
    this.s.arrays.setPreview(null);
    if (!text.trim()) { this.say('idle', ''); return; }
    const chk = checkStep(text);
    if (!chk.ok) { this.say(chk.unfinished ? 'unfinished' : 'bad', chk.unfinished ? unfinishedWords(chk.message) : chk.message); return; }
    this.say('ok', '✓');
    const flag = { aborted: false };
    this.pv = flag;
    this.pvTimer = setTimeout(() => this.preview(text, flag), 150);
  }
  abortPreview() { clearTimeout(this.pvTimer); if (this.pv) this.pv.aborted = true; this.pv = null; }
  async preview(text, flag) {
    const c = this.comp;
    if (!c || flag.aborted) return;
    if (!this.targetHolds(c)) return;
    const place = { routine: c.routine, path: [...c.block, c.at], ...this.placeIn(c.routine, c.block) };
    let p;
    try {
      // the draft: an empty block elsewhere (or this one's until, still without its stop) must not stop the preview
      const prog = draftOf(this.candidate(text)), opts = { saved: this.s.saved(), signal: flag };
      p = await previewAt(this.job, prog, this.s.testIndex, place, opts);
      // the run never reaches the step at the shown position (a stop ended the loop first): show its first visit
      if (p && p.missing && (place.pos !== null || place.innerPos !== null) && !flag.aborted) p = await previewAt(this.job, prog, this.s.testIndex, { ...place, pos: null, innerPos: null }, opts);
    } catch (e) { console.warn('Frames: preview failed', e); return; }
    if (!p || flag.aborted || this.comp !== c) return;
    if (p.frame) {
      this.s.arrays.setPreview(p);
      // with the memory the step meets, each part on the chips shows its present shape
      this.drawChips({ arrays: p.before?.arrays, cuts: cutsAt(p.frame.rec) });
      const rec = p.frame.rec;
      this.say('ok', `✓${rec?.cost ? ` · time ${rec.cost}` : ''}`);   // TIME, as the top bar calls cycles
    } else if (p.fault) {
      this.s.arrays.setPreview(null);
      const pl = p.info?.place;   // the step being typed faults (also inside an inner block), or an earlier one stops the run
      const here = !!pl && pl.routine === c.routine && same(pl.path, place.path);
      this.say('bad', here ? sentence(p.info.short) : `An earlier step stops: ${sentence(p.info?.message ?? p.fault.message).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}`);
    }
  }
  commit() {
    const c = this.comp;
    if (!c) return;
    const text = this.input.value.trim().replace(/\s+/g, ' ');
    const chk = text ? checkStep(text) : { ok: false, message: 'Type a step first, or pick tiles.' };
    if (!chk.ok) { this.say(chk.unfinished ? 'unfinished' : 'bad', chk.unfinished ? unfinishedWords(chk.message) : chk.message); this.input.focus(); return; }
    // last guard: never write over a step the bar was not opened on
    if (!this.targetHolds(c)) { this.lost(c.edit ? 'That step was removed.' : 'That block was removed.'); this.render(); return; }
    const path = [...c.block, c.at];
    if (c.edit) {
      this.comp = null;
      this.abortPreview();
      this.s.arrays.setCompose(null); this.s.arrays.setPreview(null);
      this.sel = { routine: c.routine, path };
      this.edit((p) => { blockAt(p, c.routine, c.block).orders[c.at] = text; });
      this.s.palette.render();
      this.focusStep(c.routine, path);
      return;
    }
    this.comp = { ...c, at: c.at + 1 };
    this.input.value = '';
    this.abortPreview();
    this.s.arrays.setPreview(null);
    this.edit((p) => { blockAt(p, c.routine, c.block).orders.splice(c.at, 0, text); });
    this.input.focus({ preventScroll: true });
    this.compEl.scrollIntoView({ block: 'nearest' });
    this.onText();
  }
  /**
   * The program was replaced from outside (another slot, another tab, a loaded save, cleared): forget what
   * pointed into the old one. An open step bar always closes: the same text at the same place in another
   * slot is not the step it was opened on, and its draft must never be written there.
   */
  reset() {
    if (this.comp) { this.close(false); this.input.value = ''; }
    this.sel = null; this.fault = null;
  }
  destroy() { this.abortPreview(); }
}
