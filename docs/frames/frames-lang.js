// Frames, prototype v0.3: a small formula language over the parts of arrays cut at a moving position.
// A program is a list of blocks. A block is a loop (its steps run once per position, with the arrays
// cut there), a repeat (its steps run a number of times on whole arrays), or plain (run once).
// Arithmetic is the game's decimal machine (src/engine/fp.js), so rounding and costs are real.
//
// Arrays: { name, kind: 'mat' | 'vec', r, c, dims: [rowDim, colDim], mask, d: Real[r][c] }; a vector
// is r × 1. Dimensions have names ('m', 'n'): a loop cuts every array that has the dimension it runs
// over, at the same place.
import * as fp from '../../src/engine/fp.js';

export class FrameError extends Error {
  constructor(message, pos = null) { super(message); this.pos = pos; }
}

// ---------- parts ----------
const SPAN = {
  above: (k) => [0, k], here: (k) => [k, k + 1], below: (k, n) => [k + 1, n],
  hereDown: (k, n) => [k, n], hereUp: (k) => [0, k + 1], all: (k, n) => [0, n],
};
// part → [row span, column span, shape], for each way a loop can cut an array ("mode")
const TABLE = {
  both: {
    here: ['here', 'here', 'num'], left: ['here', 'above', 'row'], right: ['here', 'below', 'row'],
    above: ['above', 'here', 'col'], below: ['below', 'here', 'col'],
    aboveLeft: ['above', 'above', 'blk'], aboveRight: ['above', 'below', 'blk'],
    belowLeft: ['below', 'above', 'blk'], belowRight: ['below', 'below', 'blk'],
    hereDown: ['hereDown', 'here', 'col'], hereUp: ['hereUp', 'here', 'col'],
    hereLeft: ['here', 'hereUp', 'row'], hereRight: ['here', 'hereDown', 'row'],
    rightDown: ['hereDown', 'below', 'blk'],
  },
  rows: { above: ['above', 'all', 'blk'], here: ['here', 'all', 'row'], below: ['below', 'all', 'blk'], hereDown: ['hereDown', 'all', 'blk'], hereUp: ['hereUp', 'all', 'blk'] },
  cols: { left: ['all', 'above', 'blk'], here: ['all', 'here', 'col'], right: ['all', 'below', 'blk'], hereLeft: ['all', 'hereUp', 'blk'], hereRight: ['all', 'hereDown', 'blk'] },
  vec: { above: ['above', 'all', 'col'], here: ['here', 'all', 'num'], below: ['below', 'all', 'col'], hereDown: ['hereDown', 'all', 'col'], hereUp: ['hereUp', 'all', 'col'] },
};
const WORDS = {
  both: {
    here: 'the current diagonal entry', left: 'the current row, left of the diagonal', right: 'the current row, right of the diagonal',
    above: 'the current column, above the diagonal', below: 'the current column, below the diagonal',
    aboveLeft: 'the block above and to the left', aboveRight: 'the block above and to the right',
    belowLeft: 'the block below and to the left', belowRight: 'the block below and to the right',
    hereDown: 'the current column, from the diagonal entry down', hereUp: 'the current column, from the top to the diagonal entry',
    hereLeft: 'the current row, from its start to the diagonal entry', hereRight: 'the current row, from the diagonal entry to its end',
    rightDown: 'every column right of the current one, from the current row down',
  },
  rows: { above: 'the rows above the current row', here: 'the current row', below: 'the rows below the current row', hereDown: 'the rows from the current row down', hereUp: 'the rows from the top to the current row' },
  cols: { left: 'the columns left of the current column', here: 'the current column', right: 'the columns right of the current column', hereLeft: 'the columns from the first to the current one', hereRight: 'the columns from the current one to the last' },
  vec: { above: 'the entries above the current entry', here: 'the current entry', below: 'the entries below the current entry', hereDown: 'the entries from the current one down', hereUp: 'the entries from the top to the current one' },
};
export const PARTS = [...new Set(Object.values(TABLE).flatMap((t) => Object.keys(t)))];
const PART_BY_LOWER = Object.fromEntries(PARTS.map((p) => [p.toLowerCase(), p]));
export const MODE_WORDS = { both: 'along its diagonal', rows: 'by rows', cols: 'by columns', vec: 'by entries' };
export const partsOf = (mode) => (mode ? Object.keys(TABLE[mode]) : []);
export const partWords = (mode, part) => (mode && WORDS[mode][part]) || '';
/** The joined parts and the two neighbours each is made of (for dragging across the arrays). */
export const JOINS = {
  both: { hereDown: ['here', 'below'], hereUp: ['above', 'here'], hereLeft: ['left', 'here'], hereRight: ['here', 'right'], rightDown: ['right', 'belowRight'] },
  rows: { hereDown: ['here', 'below'], hereUp: ['above', 'here'] },
  cols: { hereLeft: ['left', 'here'], hereRight: ['here', 'right'] },
  vec: { hereDown: ['here', 'below'], hereUp: ['above', 'here'] },
};
export const SHAPE_WORD = { num: 'number', col: 'column', row: 'row', blk: 'block' };
export const FUNCS = ['abs', 'sign', 'sqrt', 'max', 'argmax', 'first', 'swaprows', 'rotaterows', 'rotatecols'];
const RESERVED = [...FUNCS, 'here', 'next', 'identity', 'stop', 'if'];

/** Rectangle (half-open) of a part of `arr` cut in `mode` at position k; null if the mode has no such part. */
export function partRect(arr, mode, part, k) {
  if (part === null || part === undefined) return { r0: 0, r1: arr.r, c0: 0, c1: arr.c };
  const row = mode && TABLE[mode][part];
  if (!row) return null;
  const [a, b] = SPAN[row[0]](k, arr.r), [c, d] = SPAN[row[1]](k, arr.c);
  const cl = (x, n) => Math.max(0, Math.min(x, n));
  return { r0: cl(a, arr.r), r1: cl(b, arr.r), c0: cl(c, arr.c), c1: cl(d, arr.c) };
}
export const partShape = (arr, mode, part) => (part ? TABLE[mode][part][2] : arr.kind === 'vec' ? 'col' : 'blk');
/** Which (unjoined) part the cell (i, j) belongs to at position k; '' if the array is not cut. */
export function partAt(arr, mode, i, j, k) {
  if (!mode || k === null) return '';
  const v = i < k ? 'above' : i > k ? 'below' : 'here';
  if (mode === 'vec' || mode === 'rows') return v;
  const h = j < k ? 'left' : j > k ? 'right' : 'here';
  if (mode === 'cols') return h;
  if (v === 'here') return h;
  return h === 'here' ? v : v + h[0].toUpperCase() + h.slice(1);
}

// ---------- blocks ----------
/** A block in the present form: { kind: 'loop' | 'once' | 'repeat', of, how, dir, range, times, orders }. */
export function normBlock(blk, arrays) {
  if (blk.kind) return blk;
  if (blk.sweep) { // the v0.2 form
    const list = Object.values(arrays);
    const of = list.find((a) => a.kind === 'mat') || list[0];
    return { kind: 'loop', of: of.name, how: 'diag', dir: blk.sweep === 'up' ? 'back' : 'fwd', range: 'all', orders: blk.orders };
  }
  return { kind: 'once', orders: blk.orders };
}
/** Positions of a loop and how it cuts each array: { N, ks, modes: { name: mode | null }, how }. */
export function loopInfo(blk, arrays) {
  const A = arrays[blk.of];
  if (!A) throw new FrameError(`This loop runs over ${blk.of}, and no array has that name`);
  const how = A.kind === 'vec' ? 'rows' : blk.how;
  const set = new Set(how === 'diag' ? A.dims : how === 'rows' ? [A.dims[0]] : [A.dims[1]]);
  const N = how === 'diag' ? Math.min(A.r, A.c) : how === 'rows' ? A.r : A.c;
  const modes = {};
  for (const a of Object.values(arrays)) {
    let rows = set.has(a.dims[0]), cols = a.kind === 'mat' && set.has(a.dims[1]);
    if (a === A && a.kind === 'mat') { rows = how !== 'cols'; cols = how !== 'rows'; }
    modes[a.name] = a.kind === 'vec' ? (rows ? 'vec' : null) : rows && cols ? 'both' : rows ? 'rows' : cols ? 'cols' : null;
  }
  let ks = Array.from({ length: N }, (_, i) => i);
  if (blk.range === 'butFirst') ks = ks.slice(1);
  if (blk.range === 'butLast') ks = ks.slice(0, -1);
  if (blk.dir === 'back') ks.reverse();
  return { N, ks, modes, how };
}

// ---------- tokens and parsing ----------
const ALIAS = { '−': '-', '×': '*', '·': '*', '÷': '/', 'ᵀ': "'", '’': "'" };
const CMP = ['<', '<=', '>', '>=', '==', '='];
export function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const ch = ALIAS[text[i]] || text[i];
    if (/\s/.test(ch)) { i++; continue; }
    let m;
    if ((m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(i)))) { out.push({ t: 'num', v: m[0], s: i, e: i + m[0].length }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_]\w*(\.[A-Za-z]\w*)?/.exec(text.slice(i)))) { out.push({ t: 'ref', v: m[0], s: i, e: i + m[0].length }); i += m[0].length; continue; }
    if (ch === '≤' || ch === '≥') { out.push({ t: 'op', v: ch === '≤' ? '<=' : '>=', s: i, e: i + 1 }); i++; continue; }
    const two = ch + (text[i + 1] || '');
    if (['+=', '-=', '*=', '/=', '<=', '>=', '=='].includes(two) || (ALIAS[text[i]] && text[i + 1] === '=')) { out.push({ t: 'op', v: ch + '=', s: i, e: i + 2 }); i += 2; continue; }
    if ("+-*/=(),'<>".includes(ch)) { out.push({ t: 'op', v: ch, s: i, e: i + 1 }); i++; continue; }
    throw new FrameError(`"${text[i]}" is not a sign of this language`, [i, i + 1]);
  }
  return out;
}

export function parseOrder(text) {
  const toks = tokenize(text);
  if (!toks.length) throw new FrameError('A step is empty');
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  const end = () => (toks[p - 1] ? toks[p - 1].e : 0);
  const need = (v, what) => { if (!isOp(v)) throw new FrameError(what, peek() ? [peek().s, peek().e] : [end(), end() + 1]); return toks[p++]; };
  function ref(tok) {
    const [name, partRaw] = tok.v.split('.');
    let part = null;
    if (partRaw !== undefined) {
      part = PART_BY_LOWER[partRaw.toLowerCase()];
      if (!part) throw new FrameError(`"${partRaw}" is not a part. The parts are ${PARTS.join(', ')}`, [tok.s, tok.e]);
    }
    return { k: 'ref', name, part, pos: [tok.s, tok.e] };
  }
  function primary() {
    const t = peek();
    if (!t) throw new FrameError('The step stops where a number or a part is expected', [end(), end() + 1]);
    if (t.t === 'num') { p++; return { k: 'num', v: t.v, pos: [t.s, t.e] }; }
    if (t.t === 'ref') {
      p++;
      if (isOp('(') && !t.v.includes('.')) {
        p++;
        const args = [];
        if (!isOp(')')) { do { args.push(expr()); } while (isOp(',') && ++p); }
        need(')', 'A ")" is missing');
        if (t.v.toLowerCase() === 'first') {
          if (args.length !== 1 || args[0].k !== 'ref' || args[0].first) throw new FrameError('first takes one part or array, as in first(A.below)', [t.s, end()]);
          return { ...args[0], first: true, pos: [t.s, end()] };
        }
        return { k: 'call', fn: t.v, args, pos: [t.s, end()] };
      }
      return ref(t);
    }
    if (isOp('(')) { p++; const e = expr(); need(')', 'A ")" is missing'); return { k: 'paren', a: e, pos: [t.s, end()] }; }
    throw new FrameError(`"${t.v}" cannot start a quantity`, [t.s, t.e]);
  }
  function postfix() {
    let e = primary();
    while (isOp("'")) { p++; e = { k: 'tr', a: e, pos: [e.pos[0], end()] }; }
    return e;
  }
  function unary() {
    if (isOp('-')) { const t = toks[p++]; const a = unary(); return { k: 'neg', a, pos: [t.s, a.pos[1]] }; }
    return postfix();
  }
  function term() {
    let e = unary();
    while (isOp('*') || isOp('/')) { const op = toks[p++].v; const b = unary(); e = { k: 'bin', op, a: e, b, pos: [e.pos[0], b.pos[1]] }; }
    return e;
  }
  function expr() {
    let e = term();
    while (isOp('+') || isOp('-')) { const op = toks[p++].v; const b = term(); e = { k: 'bin', op, a: e, b, pos: [e.pos[0], b.pos[1]] }; }
    return e;
  }
  let node;
  if (toks[0].t === 'ref' && toks[0].v === 'stop') {
    p = 1;
    if (!peek() || peek().t !== 'ref' || peek().v !== 'if') throw new FrameError('Write "stop if", then a comparison, as in stop if s <= 0.001', [end(), end() + 1]);
    p++;
    const a = expr();
    if (!peek() || peek().t !== 'op' || !CMP.includes(peek().v)) throw new FrameError('A comparison is expected here: one of <, <=, >, >=, =', peek() ? [peek().s, peek().e] : [end(), end() + 1]);
    const op = toks[p++].v;
    node = { k: 'stop', a, op: op === '==' ? '=' : op, b: expr(), pos: [0, end()] };
  } else {
    const firsts = [expr()];
    while (isOp(',')) { p++; firsts.push(expr()); }
    if (peek() && peek().t === 'op' && ['=', '+=', '-=', '*=', '/='].includes(peek().v)) {
      const op = toks[p++].v;
      for (const f of firsts) if (f.k !== 'ref') throw new FrameError('The left of "=" must be a part, an array or a name', f.pos);
      if (firsts.length > 1 && op !== '=') throw new FrameError(`Several results are stored with "=", not "${op}"`, [firsts[0].pos[0], end()]);
      node = { k: 'set', target: firsts[0], targets: firsts, op, expr: expr(), pos: [0, end()] };
    } else if (firsts.length === 1 && firsts[0].k === 'call') node = { k: 'do', call: firsts[0], pos: firsts[0].pos };
    else throw new FrameError('A step stores something: write a part, then "=", then what it becomes', [end(), end() + 1]);
  }
  if (peek()) throw new FrameError(`"${peek().v}" is left over at the end`, [peek().s, peek().e]);
  node.text = text;
  return node;
}

/** Every part or array a step mentions, in order of appearance: { name, part, first, pos, write }. */
export function refsOf(node) {
  const out = [];
  const push = (n, write) => out.push({ name: n.name, part: n.part, first: !!n.first, pos: n.pos, write });
  (function walk(n, write) {
    if (!n) return;
    if (n.k === 'ref') push(n, write);
    else if (n.k === 'set') { n.targets.forEach((t) => push(t, true)); if (n.op !== '=') push(n.target, false); walk(n.expr, false); }
    else if (n.k === 'do') walk(n.call, false);
    else if (n.k === 'call') n.args.forEach((a) => walk(a, false));
    else { walk(n.a, false); walk(n.b, false); }
  })(node, false);
  return out;
}

// ---------- values ----------
// A value is { t: 'num'|'col'|'row'|'blk'|'mark'|'ident', r, c, e: [[{ v: Real, x: text, p: precedence }]] }.
// The shape word stays fixed while a part shrinks: a column of one entry is still a column.
const el = (v, x, p) => ({ v, x, p });
const atom = (v) => { const x = fp.toText(v); return el(v, x, v.m < 0 ? 0 : 3); };
const wrap = (e, min) => (e.p < min ? `(${e.x})` : e.x);
export const describe = (v) => (v.t === 'num' ? 'a number' : v.t === 'mark' ? 'a row marker' : v.t === 'ident' ? 'the identity matrix' : v.t === 'blk' ? `a ${v.r} × ${v.c} block` : `a ${SHAPE_WORD[v.t]} of ${v.t === 'col' ? v.r : v.c}`);
const mk = (t, r, c, f) => ({ t, r, c, e: Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j))) });
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const refText = (nd) => (nd.first ? `first(${nd.name}${nd.part ? '.' + nd.part : ''})` : `${nd.name}${nd.part ? '.' + nd.part : ''}`);

export function cloneState(st) {
  const arrays = {};
  for (const [name, a] of Object.entries(st.arrays)) arrays[name] = { ...a, d: a.d.map((row) => row.slice()) };
  return { arrays, scal: { ...st.scal }, marks: { ...st.marks } };
}

/**
 * Run one parsed step on `st` (mutated). k is the loop's position (null outside a loop) and modes
 * says how the loop cuts each array (from loopInfo).
 */
export function execOrder(node, st, k, env, modes = null) {
  const P = env.P;
  const res = { cost: 0, reads: [], writes: [], explain: {}, shape: null, note: '' };
  const charge = (c) => { res.cost += c; };
  const bop = (op, a, b) => {
    try {
      if (op === '+') { charge(1); return el(fp.add(a.v, b.v, P), `${wrap(a, 1)} + ${wrap(b, 1)}`, 1); }
      if (op === '-') { charge(1); return el(fp.sub(a.v, b.v, P), `${wrap(a, 1)} − ${wrap(b, 2)}`, 1); }
      if (op === '*') { charge(1); return el(fp.mul(a.v, b.v, P), `${wrap(a, 2)} × ${wrap(b, 2)}`, 2); }
      charge(4); return el(fp.div(a.v, b.v, P), `${wrap(a, 2)} / ${wrap(b, 3)}`, 2);
    } catch (err) { throw new FrameError(err.message === 'division by zero' ? `Division by zero: ${wrap(a, 2)} / ${wrap(b, 3)}` : cap(err.message)); }
  };
  const zero = () => atom(fp.fromValue(0, P));

  function rectOf(arr, nd) {
    let rect;
    if (nd.part === null) rect = partRect(arr, null, null, 0);
    else {
      if (k === null) throw new FrameError(`${nd.name}.${nd.part} exists only inside a loop, where the arrays are cut at the current position`, nd.pos);
      const mode = modes && modes[nd.name];
      if (!mode) throw new FrameError(`This loop does not cut ${nd.name}, so ${nd.name} has no parts here. Use ${nd.name} whole`, nd.pos);
      rect = partRect(arr, mode, nd.part, k);
      if (!rect) throw new FrameError(`${nd.name} is cut ${MODE_WORDS[mode]} in this loop: its parts are ${partsOf(mode).join(', ')}`, nd.pos);
    }
    if (nd.first) {
      if (rect.r1 === rect.r0 || rect.c1 === rect.c0) throw new FrameError(`${refText(nd)}: the part is empty at this position, so it has no first entry`, nd.pos);
      rect = { r0: rect.r0, r1: rect.r0 + 1, c0: rect.c0, c1: rect.c0 + 1 };
    }
    return rect;
  }
  const shapeOf = (arr, nd) => (nd.first ? 'num' : partShape(arr, modes && modes[nd.name], nd.part));
  function checkStored(arr, rect, nd, verb) {
    if (!arr.mask) return;
    for (let i = rect.r0; i < rect.r1; i++) for (let j = rect.c0; j < rect.c1; j++) {
      if ((arr.mask === 'upper' && j < i) || (arr.mask === 'lower' && j > i)) {
        const where = arr.mask === 'upper' ? 'below' : 'above';
        throw new FrameError(`${nd.name} stores nothing ${where} its diagonal, so ${refText(nd)} cannot be ${verb}`, nd.pos);
      }
    }
  }
  function readRef(nd) {
    const arr = st.arrays[nd.name];
    if (!arr) {
      if (nd.part || nd.first) throw new FrameError(`No array is called ${nd.name}`, nd.pos);
      if (nd.name in st.scal) return mk('num', 1, 1, () => atom(st.scal[nd.name]));
      if (nd.name in st.marks) throw new FrameError(`${nd.name} is a row marker. It names a row for swaprows, and cannot be used in arithmetic`, nd.pos);
      if (nd.name === 'identity') return { t: 'ident', r: 0, c: 0, e: [] };
      if (nd.name === 'here' || nd.name === 'next') throw new FrameError(`"${nd.name}" alone names a row or column for swaprows and rotaterows. A part is written with its array, as in A.here`, nd.pos);
      throw new FrameError(`Nothing is called ${nd.name} yet`, nd.pos);
    }
    const rect = rectOf(arr, nd);
    checkStored(arr, rect, nd, 'read');
    res.reads.push({ arr: nd.name, part: nd.part, rect });
    const v = mk(shapeOf(arr, nd), rect.r1 - rect.r0, rect.c1 - rect.c0, (i, j) => atom(arr.d[rect.r0 + i][rect.c0 + j]));
    v.origin = rect.r0;
    return v;
  }

  function ev(nd) {
    switch (nd.k) {
      case 'num': return mk('num', 1, 1, () => atom(fp.fromString(nd.v, P)));
      case 'ref': return readRef(nd);
      case 'paren': { const v = ev(nd.a); return { ...v, e: v.e.map((row) => row.map((x) => el(x.v, x.p < 3 ? `(${x.x})` : x.x, 3))) }; }
      case 'neg': { const v = ev(nd.a); needArith(v, nd); return { ...v, origin: undefined, e: v.e.map((row) => row.map((x) => el(fp.neg(x.v), `−${wrap(x, 3)}`, 0))) }; }
      case 'tr': {
        const v = ev(nd.a); needArith(v, nd);
        const t = { num: 'num', col: 'row', row: 'col', blk: 'blk' }[v.t];
        return mk(t, v.c, v.r, (i, j) => v.e[j][i]);
      }
      case 'bin': return binary(nd, ev(nd.a), ev(nd.b));
      case 'call': return call(nd);
      default: throw new FrameError('This cannot be worked out', nd.pos);
    }
  }
  function needArith(v, nd) {
    if (v.t === 'mark') throw new FrameError('A row marker cannot be used in arithmetic', nd.pos);
    if (v.t === 'ident') throw new FrameError('identity can only be stored whole into a square matrix, as in Q = identity', nd.pos);
  }
  function binary(nd, a, b) {
    needArith(a, nd.a); needArith(b, nd.b);
    const op = nd.op, sign = { '+': 'added to', '-': 'subtracted from', '*': 'times', '/': 'divided by' }[op];
    if (op === '+' || op === '-') {
      if (a.t !== b.t) throw new FrameError(op === '+' ? `${cap(describe(b))} cannot be added to ${describe(a)}` : `${cap(describe(b))} cannot be subtracted from ${describe(a)}`, nd.pos);
      if (a.r !== b.r || a.c !== b.c) throw new FrameError(`The two sides of "${op === '-' ? '−' : '+'}" differ in size: ${describe(a)} and ${describe(b)}`, nd.pos);
      return mk(a.t, a.r, a.c, (i, j) => bop(op, a.e[i][j], b.e[i][j]));
    }
    if (op === '/') {
      if (b.t !== 'num') throw new FrameError(`Division is by a number only, and this divides by ${describe(b)}`, nd.pos);
      return mk(a.t, a.r, a.c, (i, j) => bop('/', a.e[i][j], b.e[0][0]));
    }
    if (a.t === 'num') return mk(b.t, b.r, b.c, (i, j) => bop('*', a.e[0][0], b.e[i][j]));
    if (b.t === 'num') return mk(a.t, a.r, a.c, (i, j) => bop('*', a.e[i][j], b.e[0][0]));
    const pair = `${a.t} ${b.t}`;
    const out = { 'row col': 'num', 'col row': 'blk', 'blk col': 'col', 'row blk': 'row', 'blk blk': 'blk' }[pair];
    if (!out) {
      const hint = a.t === b.t ? `. Turn one of them with ' : a row × a column is a number, a column × a row is a block` : '';
      throw new FrameError(`${cap(describe(a))} ${sign} ${describe(b)} is not defined${hint}`, nd.pos);
    }
    if (env.products && !env.depth && !env.products.includes(pair)) throw new FrameError(`A ${SHAPE_WORD[a.t]} × a ${SHAPE_WORD[b.t]} is not a sign of this job yet. Write it with a loop, one entry at a time`, nd.pos);
    if (a.c !== b.r) throw new FrameError(`${cap(describe(a))} cannot multiply ${describe(b)}: ${a.c} against ${b.r} entries`, nd.pos);
    return mk(out, a.r, b.c, (i, j) => {
      let acc = null;
      for (let q = 0; q < a.c; q++) { const t = bop('*', a.e[i][q], b.e[q][j]); acc = acc ? bop('+', acc, t) : t; }
      return acc || zero();
    });
  }
  function call(nd) {
    const fn = nd.fn.toLowerCase();
    const one = () => { if (nd.args.length !== 1) throw new FrameError(`${fn} takes one quantity`, nd.pos); const v = ev(nd.args[0]); needArith(v, nd); return v; };
    if (fn === 'abs') { const v = one(); return { ...v, e: v.e.map((row) => row.map((x) => el(fp.abs(x.v), `|${x.x}|`, 3))) }; }
    if (fn === 'sign') {
      const v = one();
      // As on the game's machine, zero takes the positive sign.
      return mk(v.t, v.r, v.c, (i, j) => {
        const x = v.e[i][j];
        return el(fp.fromInt(fp.cmp(x.v, fp.ZERO) < 0 ? -1 : 1, P), `sign(${x.x})`, 3);
      });
    }
    if (fn === 'sqrt') {
      const v = one();
      return { ...v, origin: undefined, e: v.e.map((row) => row.map((x) => { charge(8); try { return el(fp.sqrt(x.v, P), `√${wrap(x, 3)}`, 3); } catch (err) { throw new FrameError(`Square root of a negative number: √${wrap(x, 3)}`, nd.pos); } })) };
    }
    if (fn === 'max') {
      const v = one(); const all = v.e.flat();
      if (!all.length) throw new FrameError('max of an empty part: there is nothing to choose from', nd.pos);
      let best = all[0]; for (const x of all) if (fp.cmp(x.v, best.v) > 0) best = x;
      return mk('num', 1, 1, () => el(best.v, `max(${all.map((x) => x.x).join(', ')})`, 3));
    }
    if (fn === 'argmax') {
      const v = one();
      if (v.t !== 'col' || v.origin === undefined) throw new FrameError('argmax picks a row, so it needs a column of an array, such as abs(A.hereDown)', nd.pos);
      if (!v.r) throw new FrameError('argmax of an empty part: there is nothing to choose from', nd.pos);
      let best = 0; for (let i = 1; i < v.r; i++) if (fp.cmp(v.e[i][0].v, v.e[best][0].v) > 0) best = i;
      return { t: 'mark', row: v.origin + best, r: 1, c: 1, e: [[null]], why: `largest of ${v.e.map((row) => row[0].x).join(', ')}` };
    }
    if (FUNCS.includes(fn)) throw new FrameError(`${nd.fn} does not give a quantity: write it as a step of its own`, nd.pos);
    const outs = routine(nd);
    if (outs.length !== 1) throw new FrameError(outs.length ? `${nd.fn} gives ${outs.length} numbers: store them with "${outs.map((o) => o.name).join(', ')} = ${nd.fn}(…)"` : `${nd.fn} gives no number: write it as a step of its own`, nd.pos);
    return mk('num', 1, 1, () => atom(outs[0].v));
  }

  /** Call one of the earlier programs. Arrays and parts are passed by reference; returns its number results. */
  function routine(c) {
    const rt = env.routines && env.routines[c.fn];
    if (!rt) throw new FrameError(`No program is called ${c.fn}`, c.pos);
    const isOut = (q) => q.kind === 'num' && q.role === 'out';
    const ins = rt.params.filter((q) => !isOut(q)), outs = rt.params.filter(isOut);
    const sig = `${outs.length ? outs.map((q) => q.name).join(', ') + ' = ' : ''}${c.fn}(${ins.map((q) => q.name).join(', ')})`;
    if (c.args.length !== ins.length) throw new FrameError(`${c.fn} takes ${ins.length} thing${ins.length === 1 ? '' : 's'}: ${sig}`, c.pos);
    const sub = { arrays: {}, scal: {}, marks: {} }, binds = [], lens = {};
    ins.forEach((q, i) => {
      const a = c.args[i];
      if (q.kind === 'num') {
        const v = ev(a);
        if (v.t !== 'num') throw new FrameError(`${c.fn} wants a number for ${q.name}, and this is ${describe(v)}`, a.pos);
        sub.scal[q.name] = v.e[0][0].v;
        return;
      }
      const want = q.kind === 'vec' ? 'column' : 'matrix';
      if (a.k !== 'ref' || a.first || !st.arrays[a.name]) throw new FrameError(`${c.fn} wants a ${want} (an array or a part of one) for ${q.name}`, a.pos);
      const arr = st.arrays[a.name], rect = rectOf(arr, a), shape = shapeOf(arr, a);
      const ok = q.kind === 'vec' ? shape === 'col' || shape === 'row' : shape === 'blk';
      if (!ok) throw new FrameError(`${c.fn} wants a ${want} for ${q.name}, and ${refText(a)} is a ${SHAPE_WORD[shape]}`, a.pos);
      // A triangle keeps its rule when handed over whole to a program that expects one; otherwise only stored entries may be handed over.
      const sameMask = !a.part && (q.mask || null) === arr.mask;
      if (arr.mask && !sameMask) checkStored(arr, rect, a, 'handed to a program');
      const flip = shape === 'row';
      const R = flip ? rect.c1 - rect.c0 : rect.r1 - rect.r0, C = flip ? 1 : rect.c1 - rect.c0;
      const dims = q.dims || (q.kind === 'vec' ? ['n'] : ['n', 'n']);
      [R, C].slice(0, dims.length).forEach((len, d) => {
        if (dims[d] in lens && lens[dims[d]].len !== len) throw new FrameError(`${c.fn} wants ${lens[dims[d]].name} and ${q.name} to agree in size: ${lens[dims[d]].len} against ${len}`, a.pos);
        lens[dims[d]] = { len, name: q.name };
      });
      sub.arrays[q.name] = { name: q.name, kind: q.kind, r: R, c: C, dims, mask: q.mask || null, d: Array.from({ length: R }, (_, x) => Array.from({ length: C }, (_, y) => (flip ? arr.d[rect.r0][rect.c0 + x] : arr.d[rect.r0 + x][rect.c0 + y]))) };
      binds.push({ a, arr, rect, q, flip, R, C });
    });
    let cost;
    const inner = { ...env, depth: (env.depth || 0) + 1 };
    // An earned tile keeps its own supplied helpers, even in a later job.
    if (rt.job?.natives) inner.routines = { ...env.routines, ...rt.job.natives };
    if (rt.native) {
      try { cost = rt.native(sub, inner); } catch (err) { throw new FrameError(`Inside ${c.fn}: ${err.message}`, c.pos); }
    } else {
      const run = runSheet(rt.sheet, sub, inner, { trace: false });
      if (run.error) throw new FrameError(`Inside ${c.fn}: ${run.error.message}`, c.pos);
      cost = run.cost;
    }
    for (const { a, arr, rect, q, flip, R, C } of binds) {
      const d = sub.arrays[q.name].d;
      const written = q.role ? q.role !== 'in' : !!q.out;
      // What a program only reads is handed over as a copy: whatever it does to it stays inside.
      if (written) for (let x = 0; x < R; x++) for (let y = 0; y < C; y++) { if (flip) arr.d[rect.r0][rect.c0 + x] = d[x][0]; else arr.d[rect.r0 + x][rect.c0 + y] = d[x][y]; }
      (written ? res.writes : res.reads).push({ arr: a.name, part: a.part, rect });
    }
    charge(cost);
    res.note = `${c.fn} ran: ${cost} cycle${cost === 1 ? '' : 's'}`;
    return outs.map((q) => {
      if (!(q.name in sub.scal)) throw new FrameError(`Inside ${c.fn}: ${q.name} is never set`, c.pos);
      return { name: q.name, v: sub.scal[q.name] };
    });
  }

  function assign(tgt, v, nd, op = '=') {
    const arr = st.arrays[tgt.name];
    if (!arr) {
      if (tgt.part || tgt.first) throw new FrameError(`No array is called ${tgt.name}`, tgt.pos);
      if (RESERVED.includes(tgt.name.toLowerCase())) throw new FrameError(`${tgt.name} is a word of the language and cannot be a variable`, tgt.pos);
      if (v.t === 'mark') { st.marks[tgt.name] = v.row; delete st.scal[tgt.name]; res.shape = v; res.note = `${tgt.name} marks row ${v.row + 1} (${v.why})`; return; }
      if (v.t !== 'num') throw new FrameError(`A variable holds one number, and this is ${describe(v)}`, nd.pos);
      st.scal[tgt.name] = v.e[0][0].v; delete st.marks[tgt.name];
      res.shape = v;
      const note = `${tgt.name} = ${v.e[0][0].x}${v.e[0][0].p < 3 ? ' = ' + fp.toText(v.e[0][0].v) : ''}`;
      res.note = res.note && !res.note.includes(' ran: ') ? `${res.note}, ${note}` : res.note ? `${res.note} · ${note}` : note;
      return;
    }
    const rect = rectOf(arr, tgt);
    checkStored(arr, rect, tgt, 'written');
    const tshape = shapeOf(arr, tgt);
    const R = rect.r1 - rect.r0, C = rect.c1 - rect.c0;
    const name = refText(tgt);
    if (v.t === 'ident') {
      if (tgt.part || tgt.first || arr.kind !== 'mat' || arr.r !== arr.c) throw new FrameError('identity can only be stored whole into a square matrix, as in Q = identity', nd.pos);
      v = mk('blk', R, C, (i, j) => atom(fp.fromValue(i === j ? 1 : 0, P)));
    }
    needArith(v, nd.expr || nd);
    if (v.t === 'num' && tshape !== 'num' && op === '=') v = mk(tshape, R, C, () => v.e[0][0]);
    if (v.t !== tshape || v.r !== R || v.c !== C) throw new FrameError(`${name} is ${describe({ t: tshape, r: R, c: C })}, and the right side is ${describe(v)}`, nd.pos);
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      arr.d[rect.r0 + i][rect.c0 + j] = v.e[i][j].v;
      res.explain[`${tgt.name}:${rect.r0 + i}:${rect.c0 + j}`] = v.e[i][j].x;
    }
    res.writes.push({ arr: tgt.name, part: tgt.part, rect });
    res.shape = v;
  }
  function store(nd) {
    if (nd.targets.length > 1) {
      if (nd.expr.k !== 'call' || FUNCS.includes(nd.expr.fn.toLowerCase())) throw new FrameError('Several results come only from a program that gives several numbers, as in c, s = givens(a, b)', nd.pos);
      const outs = routine(nd.expr);
      if (outs.length !== nd.targets.length) throw new FrameError(`${nd.expr.fn} gives ${outs.length} number${outs.length === 1 ? '' : 's'} (${outs.map((o) => o.name).join(', ')}), and ${nd.targets.length} names are on the left`, nd.pos);
      nd.targets.forEach((t, i) => assign(t, mk('num', 1, 1, () => atom(outs[i].v)), nd));
      return;
    }
    const tgt = nd.target;
    const v = nd.op === '=' ? ev(nd.expr) : binary({ op: nd.op[0], pos: nd.pos, a: tgt, b: nd.expr }, readRef(tgt), ev(nd.expr));
    assign(tgt, v, nd, nd.op);
  }

  /** The two rows (or columns) and the leading arrays of swaprows / rotaterows / rotatecols. */
  function lineArgs(c, count, what, example) {
    const arrs = [], lines = [];
    const fail = () => new FrameError(`${c.fn} takes arrays, then two ${what}s${count > 2 ? ', then two numbers' : ''}, as in ${example}`, c.pos);
    let i = 0;
    for (; i < c.args.length; i++) {
      const a = c.args[i];
      if (a.k !== 'ref' || a.part || a.first) break;
      if (st.arrays[a.name]) { if (lines.length) throw fail(); arrs.push(a); }
      else if (a.name === 'here' || a.name === 'next') {
        if (k === null) throw new FrameError(`"${a.name}" is the ${a.name === 'here' ? 'current' : 'following'} ${what} of a loop, and exists only inside one`, a.pos);
        lines.push(a.name === 'here' ? k : k + 1);
      } else if (a.name in st.marks) lines.push(st.marks[a.name]);
      else if (lines.length < 2) throw new FrameError(`${a.name} is neither an array nor a ${what} marker`, a.pos);
      else break;
      if (lines.length === 2) { i++; break; }
    }
    const rest = c.args.slice(i);
    if (lines.length !== 2 || !arrs.length || rest.length !== count - 2) throw fail();
    return { arrs, lines, rest };
  }
  function act(nd) {
    const c = nd.call, fn = c.fn.toLowerCase();
    if (fn === 'swaprows') {
      const { arrs, lines: [r1, r2] } = lineArgs(c, 2, 'row', 'swaprows(A, b, here, p)');
      for (const a of arrs) {
        const arr = st.arrays[a.name];
        if (arr.mask) throw new FrameError(`${a.name} stores only a triangle, so its rows cannot be exchanged`, a.pos);
        if (Math.max(r1, r2) >= arr.r) throw new FrameError(`${a.name} has no row ${Math.max(r1, r2) + 1}`, a.pos);
        if (r1 !== r2) { const t = arr.d[r1]; arr.d[r1] = arr.d[r2]; arr.d[r2] = t; }
        if (r1 !== r2) res.writes.push({ arr: a.name, rect: { r0: r1, r1: r1 + 1, c0: 0, c1: arr.c } }, { arr: a.name, rect: { r0: r2, r1: r2 + 1, c0: 0, c1: arr.c } });
      }
      res.note = r1 === r2 ? `rows ${r1 + 1} and ${r2 + 1} are the same row: nothing moves` : `rows ${r1 + 1} and ${r2 + 1} change places`;
      return;
    }
    if (fn === 'rotaterows' || fn === 'rotatecols') {
      const byRow = fn === 'rotaterows', what = byRow ? 'row' : 'column';
      const { arrs, lines: [i1, i2], rest } = lineArgs(c, 4, what, `${fn}(H, here, next, c, s)`);
      const [cv, sv] = rest.map((a) => { const v = ev(a); if (v.t !== 'num') throw new FrameError(`${fn} wants a number here, and this is ${describe(v)}`, a.pos); return v.e[0][0]; });
      if (i1 === i2) throw new FrameError(`${fn} needs two different ${what}s`, c.pos);
      for (const a of arrs) {
        const arr = st.arrays[a.name];
        if (arr.mask) throw new FrameError(`${a.name} stores only a triangle, so its ${what}s cannot be rotated`, a.pos);
        const len = byRow ? arr.r : arr.c, across = byRow ? arr.c : arr.r;
        if (!byRow && arr.kind === 'vec') throw new FrameError(`${a.name} is a single column: rotatecols needs a matrix`, a.pos);
        if (Math.max(i1, i2) >= len) throw new FrameError(`${a.name} has no ${what} ${Math.max(i1, i2) + 1}`, a.pos);
        for (let j = 0; j < across; j++) {
          const at = (i) => (byRow ? [i, j] : [j, i]);
          const [p1, q1] = at(i1), [p2, q2] = at(i2);
          const x = atom(arr.d[p1][q1]), y = atom(arr.d[p2][q2]);
          const n1 = bop('+', bop('*', cv, x), bop('*', sv, y)), n2 = bop('-', bop('*', cv, y), bop('*', sv, x));
          arr.d[p1][q1] = n1.v; arr.d[p2][q2] = n2.v;
          res.explain[`${a.name}:${p1}:${q1}`] = n1.x; res.explain[`${a.name}:${p2}:${q2}`] = n2.x;
        }
        const rect = (i) => (byRow ? { r0: i, r1: i + 1, c0: 0, c1: arr.c } : { r0: 0, r1: arr.r, c0: i, c1: i + 1 });
        res.writes.push({ arr: a.name, rect: rect(i1) }, { arr: a.name, rect: rect(i2) });
      }
      res.note = `${what}s ${i1 + 1} and ${i2 + 1} are rotated: the first becomes c × first + s × second, the second c × second − s × first`;
      return;
    }
    if (FUNCS.includes(fn)) throw new FrameError(`${c.fn}(…) gives a quantity: store it with "="`, c.pos);
    const outs = routine(c);
    if (outs.length) throw new FrameError(`${c.fn} gives ${outs.length} number${outs.length === 1 ? '' : 's'}: store ${outs.length === 1 ? 'it' : 'them'} with "${outs.map((o) => o.name).join(', ')} = ${c.fn}(…)"`, c.pos);
  }
  function stopIf(nd) {
    const a = ev(nd.a), b = ev(nd.b);
    for (const [v, side] of [[a, nd.a], [b, nd.b]]) if (v.t !== 'num') throw new FrameError(`A comparison is between two numbers, and this is ${describe(v)}`, side.pos);
    const s = fp.cmp(a.e[0][0].v, b.e[0][0].v);
    res.stop = { '<': s < 0, '<=': s <= 0, '>': s > 0, '>=': s >= 0, '=': s === 0 }[nd.op];
    const sign = { '<=': '≤', '>=': '≥' }[nd.op] || nd.op;
    res.note = `${fp.toText(a.e[0][0].v)} ${sign} ${fp.toText(b.e[0][0].v)} is ${res.stop ? 'true: this block ends here' : 'false: the block goes on'}`;
  }

  if (node.k === 'set') store(node); else if (node.k === 'stop') stopIf(node); else act(node);
  return res;
}

/**
 * Run a whole program on `st` (mutated). Returns { stops, cost, error, state }.
 * A stop is the state after one step (or on arriving at a position, o = -1), with
 * b (block), pos (which pass of the block, from 0), k (the loop's position, null outside loops).
 */
export function runSheet(sheet, st, env, { trace = true } = {}) {
  const stops = [];
  let cost = 0, error = null;
  if ((env.depth || 0) > 6) return { stops, cost, error: new FrameError('Programs call each other without end') };
  const limit = env.maxCost ?? Infinity;
  const snap = (extra) => { if (trace) stops.push({ ...cloneState(st), cost, ...extra }); };
  outer:
  for (let b = 0; b < sheet.length; b++) {
    let blk, info = null;
    try {
      blk = normBlock(sheet[b], st.arrays);
      if (blk.kind === 'loop') info = loopInfo(blk, st.arrays);
    } catch (err) {
      if (!(err instanceof FrameError)) throw err;
      error = err; error.at = { b, k: null, pos: 0, o: -1 };
      snap({ b, k: null, pos: 0, o: -1, error: err, reads: [], writes: [], explain: {} });
      break;
    }
    const ks = blk.kind === 'loop' ? info.ks : Array.from({ length: blk.kind === 'repeat' ? Math.max(0, Math.min(blk.times | 0, 1000)) : 1 }, () => null);
    let stopped = false; // a "stop if" that holds ends this block (a plain block: the whole program)
    for (let pos = 0; pos < ks.length && !stopped; pos++) {
      const k = ks[pos];
      snap({ b, k, pos, o: -1 });
      for (let o = 0; o < blk.orders.length && !stopped; o++) {
        try {
          const node = parseOrder(blk.orders[o]);
          const res = execOrder(node, st, k, env, info && info.modes);
          cost += res.cost;
          if (cost > limit) throw new FrameError(`Over the limit of ${limit} cycles for one test`);
          snap({ b, k, pos, o, ...res, cost, costDelta: res.cost });
          if (res.stop) stopped = true;
        } catch (err) {
          if (!(err instanceof FrameError)) throw err;
          error = err; error.at = { b, k, pos, o };
          snap({ b, k, pos, o, error: err, reads: [], writes: [], explain: {} });
          break outer;
        }
      }
    }
    if (stopped && blk.kind === 'once') break;
  }
  return { stops, cost, error, state: st };
}

export const sheetSize = (sheet) => sheet.reduce((s, blk) => s + blk.orders.length + (blk.kind ? (blk.kind === 'once' ? 0 : 1) : blk.sweep ? 1 : 0), 0);
