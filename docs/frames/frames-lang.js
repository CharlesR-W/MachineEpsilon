// Frames, prototype v0: a small formula language over the parts of a matrix around a moving pivot.
// A sheet is a list of blocks; a block is a sweep (orders run once per pivot) or plain (run once).
// Arithmetic is the game's decimal machine (src/engine/fp.js), so rounding and costs are real.
import * as fp from '../../src/engine/fp.js';

export class FrameError extends Error {
  constructor(message, pos = null) { super(message); this.pos = pos; }
}

export const PARTS = ['here', 'left', 'right', 'above', 'below', 'aboveLeft', 'aboveRight', 'belowLeft', 'belowRight', 'hereDown'];
const PART_BY_LOWER = Object.fromEntries(PARTS.map((p) => [p.toLowerCase(), p]));
export const PART_WORDS = {
  here: 'the current diagonal entry', left: 'the current row, left of the diagonal', right: 'the current row, right of the diagonal',
  above: 'the current column, above the diagonal', below: 'the current column, below the diagonal',
  aboveLeft: 'the block above and to the left', aboveRight: 'the block above and to the right',
  belowLeft: 'the block below and to the left', belowRight: 'the block below and to the right',
  hereDown: 'the current column, from the diagonal entry down',
};
const VEC_WORDS = { here: 'the entry in the current row', above: 'the entries above the current row', below: 'the entries below the current row', hereDown: 'the entries from the current row down' };
export const partWords = (kind, part) => (kind === 'vec' ? VEC_WORDS[part] : PART_WORDS[part]);
const SHAPE_OF = { here: 'num', left: 'row', right: 'row', above: 'col', below: 'col', hereDown: 'col', aboveLeft: 'blk', aboveRight: 'blk', belowLeft: 'blk', belowRight: 'blk' };
export const SHAPE_WORD = { num: 'number', col: 'column', row: 'row', blk: 'block' };
export const FUNCS = ['abs', 'sqrt', 'max', 'argmax', 'swaprows'];

/** Rectangle (half-open) of a part of an n-row array at pivot k. Vectors are n × 1. */
export function partRect(kind, part, k, n) {
  const m = kind === 'vec' ? 1 : n;
  if (part === null) return { r0: 0, r1: n, c0: 0, c1: m };
  const rows = { above: [0, k], here: [k, k + 1], below: [k + 1, n], down: [k, n] };
  if (kind === 'vec') {
    const key = part === 'hereDown' ? 'down' : part;
    if (!rows[key]) return null;
    return { r0: rows[key][0], r1: rows[key][1], c0: 0, c1: 1 };
  }
  const R = { here: 'here', left: 'here', right: 'here', above: 'above', below: 'below', hereDown: 'down', aboveLeft: 'above', aboveRight: 'above', belowLeft: 'below', belowRight: 'below' }[part];
  const C = { here: 'here', left: 'above', right: 'below', above: 'here', below: 'here', hereDown: 'here', aboveLeft: 'above', aboveRight: 'below', belowLeft: 'above', belowRight: 'below' }[part];
  return { r0: rows[R][0], r1: rows[R][1], c0: rows[C][0], c1: rows[C][1] };
}
/** Which part of an array the cell (i, j) belongs to at pivot k. */
export function partAt(kind, i, j, k) {
  const v = i < k ? 'above' : i > k ? 'below' : 'here';
  if (kind === 'vec') return v;
  const h = j < k ? 'Left' : j > k ? 'Right' : '';
  if (v === 'here') return h ? h.toLowerCase() : 'here';
  return v + h;
}

// ---------- tokens and parsing ----------
const ALIAS = { '−': '-', '×': '*', '·': '*', '÷': '/', 'ᵀ': "'", '’': "'" };
export function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const ch = ALIAS[text[i]] || text[i];
    if (/\s/.test(ch)) { i++; continue; }
    let m;
    if ((m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(i)))) { out.push({ t: 'num', v: m[0], s: i, e: i + m[0].length }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_]\w*(\.[A-Za-z]\w*)?/.exec(text.slice(i)))) { out.push({ t: 'ref', v: m[0], s: i, e: i + m[0].length }); i += m[0].length; continue; }
    const two = ch + (text[i + 1] || '');
    if (['+=', '-=', '*=', '/='].includes(two) || (ALIAS[text[i]] && text[i + 1] === '=')) { out.push({ t: 'op', v: ch + '=', s: i, e: i + 2 }); i += 2; continue; }
    if ("+-*/=(),'".includes(ch)) { out.push({ t: 'op', v: ch, s: i, e: i + 1 }); i++; continue; }
    throw new FrameError(`"${text[i]}" is not a sign this sheet uses`, [i, i + 1]);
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
  const first = expr();
  let node;
  if (peek() && peek().t === 'op' && ['=', '+=', '-=', '*=', '/='].includes(peek().v)) {
    const op = toks[p++].v;
    if (first.k !== 'ref') throw new FrameError('The left of "=" must be a part, an array or a name', first.pos);
    node = { k: 'set', target: first, op, expr: expr(), pos: [0, end()] };
  } else if (first.k === 'call') node = { k: 'do', call: first, pos: first.pos };
  else throw new FrameError('A step stores something: write a part, then "=", then what it becomes', [end(), end() + 1]);
  if (peek()) throw new FrameError(`"${peek().v}" is left over at the end`, [peek().s, peek().e]);
  node.text = text;
  return node;
}

/** Every part or array an order mentions, in order of appearance: { name, part, pos, write }. */
export function refsOf(node) {
  const out = [];
  (function walk(n, write) {
    if (!n) return;
    if (n.k === 'ref') out.push({ name: n.name, part: n.part, pos: n.pos, write });
    else if (n.k === 'set') { walk(n.target, true); if (n.op !== '=') out.push({ name: n.target.name, part: n.target.part, pos: n.target.pos, write: false }); walk(n.expr, false); }
    else if (n.k === 'do') walk(n.call, false);
    else if (n.k === 'call') n.args.forEach((a) => walk(a, false));
    else { walk(n.a, false); walk(n.b, false); }
  })(node, false);
  return out;
}

// ---------- values ----------
// A value is { t: 'num'|'col'|'row'|'blk'|'mark', r, c, e: [[{ v: Real, x: text, p: precedence }]] }.
// The shape word stays fixed while a part shrinks: a column of one entry is still a column.
const el = (v, x, p) => ({ v, x, p });
const atom = (v) => { const x = fp.toText(v); return el(v, x, v.m < 0 ? 0 : 3); };
const wrap = (e, min) => (e.p < min ? `(${e.x})` : e.x);
const describe = (v) => (v.t === 'num' ? 'a number' : v.t === 'mark' ? 'a row marker' : v.t === 'blk' ? `a ${v.r} × ${v.c} block` : `a ${SHAPE_WORD[v.t]} of ${v.t === 'col' ? v.r : v.c}`);
const mk = (t, r, c, f) => ({ t, r, c, e: Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j))) });

export function cloneState(st) {
  const arrays = {};
  for (const [name, a] of Object.entries(st.arrays)) arrays[name] = { ...a, d: a.d.map((row) => row.slice()) };
  return { arrays, scal: { ...st.scal }, marks: { ...st.marks } };
}

/** Run one parsed order on `st` (mutated) with the pivot at k (null outside a sweep). */
export function execOrder(node, st, k, env) {
  const P = env.P;
  const res = { cost: 0, reads: [], writes: [], explain: {}, shape: null, note: '' };
  const n = Object.values(st.arrays)[0].n;
  const charge = (c) => { res.cost += c; };
  const bop = (op, a, b) => {
    try {
      if (op === '+') { charge(1); return el(fp.add(a.v, b.v, P), `${wrap(a, 1)} + ${wrap(b, 1)}`, 1); }
      if (op === '-') { charge(1); return el(fp.sub(a.v, b.v, P), `${wrap(a, 1)} − ${wrap(b, 2)}`, 1); }
      if (op === '*') { charge(1); return el(fp.mul(a.v, b.v, P), `${wrap(a, 2)} × ${wrap(b, 2)}`, 2); }
      charge(4); return el(fp.div(a.v, b.v, P), `${wrap(a, 2)} / ${wrap(b, 3)}`, 2);
    } catch (err) { throw new FrameError(err.message === 'division by zero' ? `Division by zero: ${wrap(a, 2)} / ${wrap(b, 3)}` : err.message); }
  };
  const zero = () => atom(fp.fromValue(0, P));

  function readRef(nd) {
    const arr = st.arrays[nd.name];
    if (!arr) {
      if (nd.part) throw new FrameError(`No array is called ${nd.name}`, nd.pos);
      if (nd.name in st.scal) return mk('num', 1, 1, () => atom(st.scal[nd.name]));
      if (nd.name in st.marks) throw new FrameError(`${nd.name} is a row marker. It can be used in swaprows, not in arithmetic`, nd.pos);
      throw new FrameError(`Nothing is called ${nd.name} yet`, nd.pos);
    }
    const rect = rectOf(arr, nd);
    checkStored(arr, rect, nd, 'read');
    res.reads.push({ arr: nd.name, part: nd.part, rect });
    const t = nd.part ? SHAPE_OF[nd.part] : arr.kind === 'vec' ? 'col' : 'blk';
    const v = mk(t, rect.r1 - rect.r0, rect.c1 - rect.c0, (i, j) => atom(arr.d[rect.r0 + i][rect.c0 + j]));
    v.origin = rect.r0;
    return v;
  }
  function rectOf(arr, nd) {
    if (nd.part === null) return partRect(arr.kind, null, 0, arr.n);
    if (k === null) throw new FrameError(`${nd.name}.${nd.part} exists only inside a loop, where there is a current row`, nd.pos);
    const rect = partRect(arr.kind, nd.part, k, arr.n);
    if (!rect) throw new FrameError(`${nd.name} is a single column: its parts are above, here, below and hereDown`, nd.pos);
    return rect;
  }
  function checkStored(arr, rect, nd, verb) {
    if (!arr.mask) return;
    for (let i = rect.r0; i < rect.r1; i++) for (let j = rect.c0; j < rect.c1; j++) {
      if ((arr.mask === 'upper' && j < i) || (arr.mask === 'lower' && j > i)) {
        const where = arr.mask === 'upper' ? 'below' : 'above';
        throw new FrameError(`${nd.name} stores nothing ${where} its diagonal, so ${nd.name}${nd.part ? '.' + nd.part : ''} cannot be ${verb}`, nd.pos);
      }
    }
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
  function needArith(v, nd) { if (v.t === 'mark') throw new FrameError('A row marker cannot be used in arithmetic', nd.pos); }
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
    const out = { 'row col': 'num', 'col row': 'blk', 'blk col': 'col', 'row blk': 'row', 'blk blk': 'blk' }[`${a.t} ${b.t}`];
    if (!out) {
      const hint = a.t === b.t ? `. Turn one of them with ' : a row × a column is a number, a column × a row is a block` : '';
      throw new FrameError(`${cap(describe(a))} ${sign} ${describe(b)} is not defined${hint}`, nd.pos);
    }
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
    throw new FrameError(`${nd.fn} does not give a quantity`, nd.pos);
  }

  function store(nd) {
    const tgt = nd.target, arr = st.arrays[tgt.name];
    if (!arr) {
      if (tgt.part) throw new FrameError(`No array is called ${tgt.name}`, tgt.pos);
      if (FUNCS.includes(tgt.name.toLowerCase()) || tgt.name === 'here') throw new FrameError(`${tgt.name} is a word of the language and cannot be a variable`, tgt.pos);
      let v;
      if (nd.op === '=') v = ev(nd.expr);
      else v = binary({ op: nd.op[0], pos: nd.pos, a: tgt, b: nd.expr }, readRef(tgt), ev(nd.expr));
      if (v.t === 'mark') { st.marks[tgt.name] = v.row; delete st.scal[tgt.name]; res.shape = v; res.note = `${tgt.name} marks row ${v.row + 1} (${v.why})`; return; }
      if (v.t !== 'num') throw new FrameError(`A variable holds one number, and this is ${describe(v)}`, nd.pos);
      st.scal[tgt.name] = v.e[0][0].v; delete st.marks[tgt.name];
      res.shape = v; res.note = `${tgt.name} = ${v.e[0][0].x}${v.e[0][0].p < 3 ? ' = ' + fp.toText(v.e[0][0].v) : ''}`;
      return;
    }
    const rect = rectOf(arr, tgt);
    checkStored(arr, rect, tgt, 'written');
    const tshape = tgt.part ? SHAPE_OF[tgt.part] : arr.kind === 'vec' ? 'col' : 'blk';
    const R = rect.r1 - rect.r0, C = rect.c1 - rect.c0;
    let v;
    if (nd.op === '=') v = ev(nd.expr);
    else v = binary({ op: nd.op[0], pos: nd.pos, a: tgt, b: nd.expr }, readRef(tgt), ev(nd.expr));
    needArith(v, nd.expr);
    const name = `${tgt.name}${tgt.part ? '.' + tgt.part : ''}`;
    if (v.t === 'num' && tshape !== 'num' && nd.op === '=') v = mk(tshape, R, C, () => v.e[0][0]);
    if (v.t !== tshape) throw new FrameError(`${name} is ${describe({ t: tshape, r: R, c: C })}, and the right side is ${describe(v)}`, nd.pos);
    if (v.r !== R || v.c !== C) throw new FrameError(`${name} is ${describe({ t: tshape, r: R, c: C })}, and the right side is ${describe(v)}`, nd.pos);
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      arr.d[rect.r0 + i][rect.c0 + j] = v.e[i][j].v;
      res.explain[`${tgt.name}:${rect.r0 + i}:${rect.c0 + j}`] = v.e[i][j].x;
    }
    res.writes.push({ arr: tgt.name, part: tgt.part, rect });
    res.shape = v;
  }

  function act(nd) {
    const c = nd.call, fn = c.fn.toLowerCase();
    if (fn === 'swaprows') {
      const arrs = [], rows = [];
      for (const a of c.args) {
        if (a.k !== 'ref' || a.part) throw new FrameError('swaprows takes arrays and two rows, as in swaprows(A, b, here, p)', a.pos);
        if (st.arrays[a.name]) arrs.push(a);
        else if (a.name === 'here') { if (k === null) throw new FrameError('"here" is the current row, and exists only inside a loop', a.pos); rows.push(k); }
        else if (a.name in st.marks) rows.push(st.marks[a.name]);
        else throw new FrameError(`${a.name} is neither an array nor a row marker`, a.pos);
      }
      if (rows.length !== 2 || !arrs.length) throw new FrameError('swaprows takes arrays and two rows, as in swaprows(A, b, here, p)', c.pos);
      const [r1, r2] = rows;
      for (const a of arrs) {
        const arr = st.arrays[a.name];
        if (arr.mask) throw new FrameError(`${a.name} stores only a triangle, so its rows cannot be exchanged`, a.pos);
        if (r1 !== r2) { const t = arr.d[r1]; arr.d[r1] = arr.d[r2]; arr.d[r2] = t; }
        const m = arr.kind === 'vec' ? 1 : arr.n;
        if (r1 !== r2) res.writes.push({ arr: a.name, rect: { r0: r1, r1: r1 + 1, c0: 0, c1: m } }, { arr: a.name, rect: { r0: r2, r1: r2 + 1, c0: 0, c1: m } });
      }
      res.note = r1 === r2 ? `rows ${r1 + 1} and ${r2 + 1} are the same row: nothing moves` : `rows ${r1 + 1} and ${r2 + 1} change places`;
      return;
    }
    const routine = env.routines && env.routines[c.fn];
    if (!routine) throw new FrameError(FUNCS.includes(fn) ? `${c.fn}(…) gives a quantity: store it with "="` : `No program is called ${c.fn}`, c.pos);
    if (c.args.length !== routine.params.length) throw new FrameError(`${c.fn} takes ${routine.params.length} arrays: ${c.fn}(${routine.params.map((q) => q.name).join(', ')})`, c.pos);
    const sub = { arrays: {}, scal: {}, marks: {} };
    c.args.forEach((a, i) => {
      const q = routine.params[i];
      if (a.k !== 'ref' || a.part || !st.arrays[a.name]) throw new FrameError(`${c.fn} takes whole arrays`, a.pos);
      if (st.arrays[a.name].kind !== q.kind) throw new FrameError(`${c.fn} wants a ${q.kind === 'vec' ? 'column' : 'matrix'} for ${q.name}, and ${a.name} is not one`, a.pos);
      sub.arrays[q.name] = { ...st.arrays[a.name], mask: q.mask || null };
    });
    const run = runSheet(routine.sheet, sub, { ...env, depth: (env.depth || 0) + 1 }, { trace: false });
    if (run.error) throw new FrameError(`Inside ${c.fn}: ${run.error.message}`, c.pos);
    c.args.forEach((a, i) => {
      const q = routine.params[i];
      st.arrays[a.name].d = sub.arrays[q.name].d;
      (q.out ? res.writes : res.reads).push({ arr: a.name, part: null, rect: partRect(q.kind, null, 0, n) });
    });
    charge(run.cost);
    res.note = `${c.fn} ran: ${run.cost} cycles`;
  }

  if (node.k === 'set') store(node); else act(node);
  return res;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/**
 * Run a whole sheet on `st` (mutated). Returns { stops, cost, error }.
 * A stop is the state after one order (or when the frame arrives at a pivot, o = -1).
 */
export function runSheet(sheet, st, env, { trace = true } = {}) {
  const n = Object.values(st.arrays)[0].n;
  const stops = [];
  let cost = 0, error = null;
  if ((env.depth || 0) > 6) return { stops, cost, error: new FrameError('Programs call each other without end') };
  const snap = (extra) => { if (trace) stops.push({ ...cloneState(st), cost, ...extra }); };
  outer:
  for (let b = 0; b < sheet.length; b++) {
    const blk = sheet[b];
    const ks = blk.sweep ? Array.from({ length: n }, (_, i) => (blk.sweep === 'up' ? n - 1 - i : i)) : [null];
    for (const k of ks) {
      snap({ b, k, o: -1 });
      for (let o = 0; o < blk.orders.length; o++) {
        try {
          const node = parseOrder(blk.orders[o]);
          const res = execOrder(node, st, k, env);
          cost += res.cost;
          snap({ b, k, o, ...res, cost, costDelta: res.cost });
        } catch (err) {
          if (!(err instanceof FrameError)) throw err;
          error = err; error.at = { b, k, o };
          snap({ b, k, o, error: err, reads: [], writes: [], explain: {} });
          break outer;
        }
      }
    }
  }
  return { stops, cost, error, state: st };
}

export const sheetSize = (sheet) => sheet.reduce((s, blk) => s + blk.orders.length + (blk.sweep ? 1 : 0), 0);
