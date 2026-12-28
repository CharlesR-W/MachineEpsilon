// Frames: a small formula language over the parts of arrays cut at a moving position.
// A program is a list of blocks. A block is a loop (its steps run once per position, with the arrays
// cut there), a repeat (its steps run a number of times on whole arrays), or plain (run once).
// Arithmetic is the game's decimal machine (src/engine/fp.js), so rounding and costs are real.
//
// Arrays: { name, kind: 'mat' | 'vec', r, c, dims: [rowDim, colDim], mask, d: Real[r][c], temp? }; a
// vector is r × 1. Dimensions have names ('m', 'n', 'k+1'): a loop cuts every array that has a dimension
// of the same base name as the one it runs over, at the same place. A temporary (temp: true) is an array
// a routine run made with "t = <column or matrix>"; it is not memory, and goes when the run ends.
//
// Execution (DESIGN §3, §8): execSheet and callRoutine are generators that yield once after every
// executed step, at any depth (and IDLE after an inner block that ran no step). A step that calls programs runs in two phases: the calls in a step run
// first, left to right (a call's arguments before the call); then the formula is worked out with their
// results. Steps are parsed once (cached on the text) and the per-number explanation strings are made
// only for a step that is being traced. Nothing here touches the DOM or Node-only APIs.
import * as fp from '../engine/fp.js';

// ---------- faults ----------
/**
 * A fault the player can read. `detail` is the reason, `where` the place (set by the executor:
 * { routine, depth, own, block, step, position, pass, about, at }, all 0-based, step null for a block),
 * `trail` the supplied programs and tiles it happened inside, outermost first. `message` is composed
 * from them in one place (faultMessage). kind: arithmetic | notation | cycle-cap | call-quota | disabled |
 * registers | no-operator | depth | cancelled.
 */
export class FrameError extends Error {
  constructor(detail, pos = null, kind = 'notation') {
    super(detail);
    this.detail = detail; this.pos = pos; this.kind = kind; this.where = null; this.trail = [];
  }
  compose() { this.message = faultMessage(this); return this; }
}
// "A" is the article unless a verb follows: then it is an array called A ("A is a 2 × 2 matrix").
const lowerFirst = (s) => (/^(?:A(?! (?:is|has|was|holds|keeps|cannot|does|wants|must)\b)(?!\.\w)|[A-Z][a-z]+)(?=[\s:,.]|$)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
function placeText(w) {
  let s = w.step === null || w.step === undefined
    ? `Block ${w.block + 1}${w.about ? ` (${w.about})` : ''}`
    : `Step ${w.step + 1} of ${w.about || `block ${w.block + 1}`}`;
  if (w.at) s += `, ${w.at}`;
  if (w.inner) { // a block inside a block: the inner place first, then the outer block's
    const n = w.inner;
    s = `${n.step === null || n.step === undefined ? cap(n.about) : `Step ${n.step + 1} of ${n.about}`}${n.at ? `, ${n.at}` : ''}, inside ${w.about}${w.at ? `, ${w.at}` : ''}`;
  }
  if (w.depth > 0 && w.own) s = `In ${w.routine}, ${lowerFirst(s)}`;
  return s;
}
/** The one place a fault's message is made: "Step 2 of the loop over the columns of Q, at column 3: …". */
export function faultMessage(e) {
  const parts = [];
  if (e.where) parts.push(placeText(e.where));
  const trail = e.trail || [];
  const shown = trail.length > 4 ? [...trail.slice(0, 2), null, ...trail.slice(-1)] : trail;
  for (const t of shown) parts.push(t === null ? '…' : `inside ${t.routine}${t.where ? ` (${lowerFirst(placeText(t.where))})` : ''}`);
  if (!parts.length) return e.detail;
  parts[0] = cap(parts[0]);
  return `${parts.join(': ')}: ${lowerFirst(e.detail)}`;
}
const fault = (detail, kind, pos = null) => new FrameError(detail, pos, kind);
/** The word for a sign in player messages ("division is switched off in this job"). */
export const OP_WORD = { '/': 'division', '*': 'multiplication', '+': 'addition', '-': 'subtraction' };
// "Division is switched off in this job"; a function keeps its spelling ("sqrt is switched off …"), as array names do
const disabledFault = (name, pos) => fault(`${OP_WORD[name] ? cap(OP_WORD[name]) : name} is switched off in this job`, 'disabled', pos);
/** A FrameError for anything the machine can fault with; null for an authoring bug (rethrown as is). */
function asFault(e) {
  if (e instanceof FrameError) return e;
  if (e instanceof fp.MachineFault) { const f = new FrameError(cap(e.message), null, 'arithmetic'); f.cause = e; return f; }
  return null;
}

// ---------- parts ----------
const SPAN = {
  above: (k) => [0, k], here: (k) => [k, k + 1], below: (k, n) => [k + 1, n],
  hereDown: (k, n) => [k, n], hereUp: (k) => [0, k + 1], all: (k, n) => [0, n],
  there: (k, n, k2) => [k2, k2 + 1], // the second position of a loop over pairs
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
    rightDown: ['hereDown', 'below', 'blk'], row: ['here', 'all', 'row'], col: ['all', 'here', 'col'],
  },
  rows: { above: ['above', 'all', 'blk'], here: ['here', 'all', 'row'], below: ['below', 'all', 'blk'], hereDown: ['hereDown', 'all', 'blk'], hereUp: ['hereUp', 'all', 'blk'] },
  cols: { left: ['all', 'above', 'blk'], here: ['all', 'here', 'col'], right: ['all', 'below', 'blk'], hereLeft: ['all', 'hereUp', 'blk'], hereRight: ['all', 'hereDown', 'blk'] },
  vec: { above: ['above', 'all', 'col'], here: ['here', 'all', 'num'], below: ['below', 'all', 'col'], hereDown: ['hereDown', 'all', 'col'], hereUp: ['hereUp', 'all', 'col'] },
  // a loop over the pairs (i, j), i < j, of a square matrix: here is i, there is j
  pairs: { here: ['here', 'here', 'num'], there: ['there', 'there', 'num'], cross: ['here', 'there', 'num'] },
  pairRows: { here: ['here', 'all', 'row'], there: ['there', 'all', 'row'] },
  pairCols: { here: ['all', 'here', 'col'], there: ['all', 'there', 'col'] },
  pairVec: { here: ['here', 'all', 'num'], there: ['there', 'all', 'num'] },
};
const PAIR_MODES = new Set(['pairs', 'pairRows', 'pairCols', 'pairVec']);
const WORDS = {
  both: {
    here: 'the current diagonal entry', left: 'the current row, left of the diagonal', right: 'the current row, right of the diagonal',
    above: 'the current column, above the diagonal', below: 'the current column, below the diagonal',
    aboveLeft: 'the part above and to the left', aboveRight: 'the part above and to the right',
    belowLeft: 'the part below and to the left', belowRight: 'the part below and to the right',
    hereDown: 'the current column, from the diagonal entry down', hereUp: 'the current column, from the top to the diagonal entry',
    hereLeft: 'the current row, from its start to the diagonal entry', hereRight: 'the current row, from the diagonal entry to its end',
    rightDown: 'every column right of the current one, from the current row down',
    row: 'the whole current row', col: 'the whole current column',
  },
  rows: { above: 'the rows above the current row', here: 'the current row', below: 'the rows below the current row', hereDown: 'the rows from the current row down', hereUp: 'the rows from the top to the current row' },
  cols: { left: 'the columns left of the current column', here: 'the current column', right: 'the columns right of the current column', hereLeft: 'the columns from the first to the current one', hereRight: 'the columns from the current one to the last' },
  vec: { above: 'the entries above the current entry', here: 'the current entry', below: 'the entries below the current entry', hereDown: 'the entries from the current one down', hereUp: 'the entries from the top to the current one' },
  pairs: { here: 'the diagonal entry of the first row of the pair', there: 'the diagonal entry of the second row of the pair', cross: 'the entry in the first row and the second column of the pair' },
  pairRows: { here: 'the first row of the pair', there: 'the second row of the pair' },
  pairCols: { here: 'the first column of the pair', there: 'the second column of the pair' },
  pairVec: { here: 'the first entry of the pair', there: 'the second entry of the pair' },
};
export const PARTS = [...new Set(Object.values(TABLE).flatMap((t) => Object.keys(t)))];
const PART_BY_LOWER = Object.fromEntries(PARTS.map((p) => [p.toLowerCase(), p]));
export const MODE_WORDS = {
  both: 'along its diagonal', rows: 'by rows', cols: 'by columns', vec: 'by entries',
  pairs: 'at a pair of rows and the same pair of columns', pairRows: 'by pairs of rows', pairCols: 'by pairs of columns', pairVec: 'by pairs of entries',
};
export const partsOf = (mode) => (mode ? Object.keys(TABLE[mode]) : []);
export const partWords = (mode, part) => (mode && WORDS[mode][part]) || '';
/** The joined parts and the two neighbours each is made of (for dragging across the arrays). */
export const JOINS = {
  both: { hereDown: ['here', 'below'], hereUp: ['above', 'here'], hereLeft: ['left', 'here'], hereRight: ['here', 'right'], rightDown: ['right', 'belowRight'] },
  rows: { hereDown: ['here', 'below'], hereUp: ['above', 'here'] },
  cols: { hereLeft: ['left', 'here'], hereRight: ['here', 'right'] },
  vec: { hereDown: ['here', 'below'], hereUp: ['above', 'here'] },
  pairs: {}, pairRows: {}, pairCols: {}, pairVec: {},
};
export const SHAPE_WORD = { num: 'number', col: 'column', row: 'row', blk: 'matrix' };
export const FUNCS = ['abs', 'sign', 'sqrt', 'max', 'argmax', 'first', 'swaprows', 'rotaterows', 'rotatecols', 'wide'];
const RESERVED = [...FUNCS, 'here', 'next', 'there', 'identity', 'stop', 'if'];

/**
 * Rectangle (half-open) of a part of `arr` cut in `mode` at position k; null if the mode has no such part.
 * k2 is the second position: in a loop over pairs, j (k is i); otherwise the column position, which differs
 * from k only for an array cut both ways by two nested loops (rows at k, columns at k2).
 */
export function partRect(arr, mode, part, k, k2 = k) {
  if (part === null || part === undefined) return { r0: 0, r1: arr.r, c0: 0, c1: arr.c };
  const row = mode && TABLE[mode][part];
  if (!row) return null;
  const kc = PAIR_MODES.has(mode) ? k : k2;
  const [a, b] = SPAN[row[0]](k, arr.r, k2), [c, d] = SPAN[row[1]](kc, arr.c, k2);
  const cl = (x, n) => Math.max(0, Math.min(x, n));
  return { r0: cl(a, arr.r), r1: cl(b, arr.r), c0: cl(c, arr.c), c1: cl(d, arr.c) };
}
export const partShape = (arr, mode, part) => (part ? TABLE[mode][part][2] : arr.kind === 'vec' ? 'col' : 'blk');
/** Which (unjoined) part the cell (i, j) belongs to at position k (k2: as partRect); '' if the array is not cut. */
export function partAt(arr, mode, i, j, k, k2 = k) {
  if (!mode || k === null) return '';
  if (PAIR_MODES.has(mode)) {
    const at = (x) => (x === k ? 'here' : x === k2 ? 'there' : '');
    if (mode === 'pairs') return i === k && j === k ? 'here' : i === k2 && j === k2 ? 'there' : i === k && j === k2 ? 'cross' : '';
    return at(mode === 'pairCols' ? j : i);
  }
  const v = i < k ? 'above' : i > k ? 'below' : 'here';
  if (mode === 'vec' || mode === 'rows') return v;
  const h = j < k2 ? 'left' : j > k2 ? 'right' : 'here';
  if (mode === 'cols') return h;
  if (v === 'here') return h;
  return h === 'here' ? v : v + h[0].toUpperCase() + h.slice(1);
}

// ---------- dimensions (DESIGN §4) ----------
// A dimension is a name ('n'), a number (3) or a name plus or minus a whole number ('k+1', 'k-1'); a
// temporary made from a part has an anonymous dimension, null. Arrays are linked by base name: a loop
// that runs over k cuts every array with a dimension k, k+1 or k-1 (tiles.js has the same rule).
const DIM_RE = /^([A-Za-z_]\w*)(?:([+-])(\d+))?$/;
/** The base name of a dimension ('k+1' → 'k'; a number is its own base, as in tiles.js); null when anonymous. */
export const baseDim = (d) => (d === null || d === undefined ? null : String(d).replace(/\s+/g, '').replace(/[+-]\d+$/, ''));
/** { base, off } for a named dimension ('k-1' → { base: 'k', off: -1 }), { base: null, off: n } for a number. */
export function parseDim(d) {
  if (typeof d === 'number' && Number.isInteger(d) && d >= 0) return { base: null, off: d };
  const s = String(d).replace(/\s+/g, '');
  if (/^\d+$/.test(s)) return { base: null, off: Number(s) };
  const m = DIM_RE.exec(s);
  if (!m) throw new Error(`Frames: "${d}" is not a dimension (a name, a number, or a name plus or minus a number, as in k+1)`);
  return { base: m[1], off: m[2] ? (m[2] === '-' ? -1 : 1) * Number(m[3]) : 0 };
}
/** The written form of a dimension: 'k + 1' → 'k+1', 3 → '3'. */
export const normDim = (d) => { const { base, off } = parseDim(d); return base === null ? String(off) : off ? `${base}${off > 0 ? '+' : '-'}${Math.abs(off)}` : base; };
/** The size of a dimension given the sizes of the names, or undefined when its name has none. */
function dimSize(d, D) {
  const { base, off } = parseDim(d);
  if (base === null) return off;
  return Object.hasOwn(D, base) ? D[base] + off : undefined;
}

// ---------- blocks ----------
/**
 * A block in the present form: { kind: 'loop' | 'once' | 'repeat', of, how, dir, range, times, orders }.
 * how is 'diag' | 'rows' | 'cols' | 'pairs'; a repeat whose times is null runs until its own "stop if".
 * An entry of a loop's or repeat's orders may itself be a loop or a repeat (one level deep).
 */
export function normBlock(blk, arrays) {
  if (blk.kind) return blk;
  if (blk.sweep) { // the v0.2 form
    const list = Object.values(arrays);
    const of = list.find((a) => a.kind === 'mat') || list[0];
    return { kind: 'loop', of: of.name, how: 'diag', dir: blk.sweep === 'up' ? 'back' : 'fwd', range: 'all', orders: blk.orders };
  }
  return { kind: 'once', orders: blk.orders };
}
/**
 * The cut rule, the one copy (tiles.js uses it too): how a loop of kind `how` ('diag' | 'rows' | 'cols' |
 * 'pairs') over the dimension base names `set` cuts an array of kind `kind` whose dimensions have the base
 * names d0 (rows) and d1 (columns; null for a column). isA: the array is the one looped over.
 *  - along the diagonal: by every dimension that has a looped name ('both' when both have);
 *  - over rows: by rows when the array's rows have the looped name, else by columns; over columns the
 *    mirror image (columns first), when the looped matrix has the name on both dimensions (squareA), so
 *    a square X beside a square A is cut the way the loop runs. Beside a loop over an array that does not
 *    have the name twice (Q, n × k; a column), a matrix with the name on both dimensions is still cut both
 *    ways, as before: H in Arnoldi and R in Gram–Schmidt over the columns of Q (H.hereUp, R.above);
 *  - over pairs: as along the diagonal, in the pair modes ('pairs' | 'pairRows' | 'pairCols' | 'pairVec').
 * → 'both' | 'rows' | 'cols' | 'vec' | a pair mode | null.
 */
export function cutBy(how, set, kind, d0, d1, isA, squareA = true) {
  let rows = d0 !== null && set.has(d0), cols = kind === 'mat' && d1 !== null && set.has(d1);
  if (isA && kind === 'mat') { rows = how !== 'cols'; cols = how !== 'rows'; }
  else if (!squareA && rows && cols) { /* a square beside a loop over a non-square array: both ways */ }
  else if (how === 'rows' && rows) cols = false;
  else if (how === 'cols' && cols) rows = false;
  if (how === 'pairs') return kind === 'vec' ? (rows ? 'pairVec' : null) : rows && cols ? 'pairs' : rows ? 'pairRows' : cols ? 'pairCols' : null;
  return kind === 'vec' ? (rows ? 'vec' : null) : rows && cols ? 'both' : rows ? 'rows' : cols ? 'cols' : null;
}
/** How a loop (from loopInfo) cuts array `a`. By base name (cutBy). */
function cutMode(info, a) {
  const A = info.A;
  return cutBy(info.how, info.bases, a.kind, baseDim(a.dims[0]), a.kind === 'mat' ? baseDim(a.dims[1]) : null, a === A,
    A.kind === 'mat' && baseDim(A.dims[0]) === baseDim(A.dims[1]));
}
/**
 * Positions of a loop and how it cuts each array: { N, ks, k2s, modes: { name: mode | null }, how, A, bases }
 * (k2s: for a loop over pairs, the second position beside each of ks; else null).
 * Every array with a dimension of the same base name as the looped one is cut (k+1 along with k);
 * a temporary made later in the loop is cut by the same rule (cutMode).
 */
export function loopInfo(blk, arrays) {
  const A = Object.hasOwn(arrays, blk.of) ? arrays[blk.of] : null;
  if (!A) throw new FrameError(`This loop runs over ${blk.of}, and no array has that name`);
  if (blk.how === 'pairs' && (A.kind !== 'mat' || A.r !== A.c)) throw new FrameError(`A loop over pairs runs over a square matrix, and ${blk.of} is ${A.kind === 'vec' ? `a column of ${A.r} ${A.r === 1 ? 'entry' : 'entries'}` : `${A.r} × ${A.c}`}`);
  const how = A.kind === 'vec' ? 'rows' : blk.how;
  const ds = how === 'diag' || how === 'pairs' ? [A.dims[0], A.dims[1]] : how === 'rows' ? [A.dims[0]] : [A.dims[1]];
  if (ds.some((d) => d === null)) throw new FrameError(`${blk.of} was made from a part of an array, so its size has no name and no loop can run over it`);
  const bases = new Set(ds.map(baseDim));
  const N = how === 'diag' ? Math.min(A.r, A.c) : how === 'rows' || how === 'pairs' ? A.r : A.c;
  const info = { N, ks: null, k2s: null, modes: {}, how, A, bases };
  for (const a of Object.values(arrays)) info.modes[a.name] = cutMode(info, a);
  if (how === 'pairs') { // (i, j), i < j, in the order (1,2), (1,3), …, (n−1,n); k2s holds the j beside each i
    const ks = [], k2s = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { ks.push(i); k2s.push(j); }
    if (blk.dir === 'back') { ks.reverse(); k2s.reverse(); }
    info.ks = ks; info.k2s = k2s;
    return info;
  }
  let ks = Array.from({ length: N }, (_, i) => i);
  if (blk.range === 'butFirst') ks = ks.slice(1);
  if (blk.range === 'butLast') ks = ks.slice(0, -1);
  if (blk.dir === 'back') ks.reverse();
  info.ks = ks;
  return info;
}
/** "the loop over the columns of Q" (for messages); null for a plain block. */
function aboutBlock(blk, info, st) {
  if (!blk || !blk.kind || blk.kind === 'once') return null;
  if (blk.kind === 'repeat') return 'the repeat block';
  const arr = st && Object.hasOwn(st.arrays, blk.of) ? st.arrays[blk.of] : null;
  const how = info ? info.how : blk.how;
  const what = how === 'pairs' ? 'pairs of rows' : how === 'diag' ? 'diagonal' : arr && arr.kind === 'vec' ? 'entries' : how === 'rows' ? 'rows' : 'columns';
  return `the loop over the ${what} of ${blk.of}`;
}
function atText(blk, info, st, k, pass, k2 = null) {
  if (!blk || !blk.kind) return null;
  if (blk.kind === 'repeat') return `on pass ${pass + 1}`;
  if (blk.kind !== 'loop' || k === null || k === undefined) return null;
  const arr = st && Object.hasOwn(st.arrays, blk.of) ? st.arrays[blk.of] : null;
  const how = info ? info.how : blk.how;
  if (how === 'pairs') return `at rows ${k + 1} and ${k2 + 1}`;
  const unit = how === 'diag' ? 'diagonal entry' : arr && arr.kind === 'vec' ? 'entry' : how === 'rows' ? 'row' : 'column';
  return `at ${unit} ${k + 1}`;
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

/**
 * What may stand inside wide(…), checked as the step is read: one formula, with no call of a program (its
 * steps would round to P digits, and phase 1 runs calls before the formula) and no second wide.
 */
function checkWide(args, pos) {
  if (args.length !== 1) throw new FrameError('wide takes one formula, as in r = wide(b - A * x)', pos);
  (function walk(n) {
    if (!n || n.k === 'ref' || n.k === 'num') return;
    if (n.k === 'call') {
      const fl = n.fn.toLowerCase();
      if (fl === 'wide') throw new FrameError('wide inside wide changes nothing, since the formula is already worked out with twice the digits. Write wide once, around the whole formula', n.pos);
      if (!FUNCS.includes(fl)) throw new FrameError(`${n.fn} is a program, and no program can run inside wide: work it out in a step of its own first, as in t = ${n.fn}(…), then use t inside wide`, n.pos);
      n.args.forEach(walk);
      return;
    }
    walk(n.a); walk(n.b);
  })(args[0]);
}

/** Parse one step (a fresh tree each time; the executor uses the cached parseStep). */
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
        if (t.v.toLowerCase() === 'wide') checkWide(args, [t.s, end()]);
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
  // LATER: a conditional step ("if a < b: <step>") is parsed here, beside "stop if": read the comparison
  // as below, then the rest of the step as a node of its own → { k: 'when', a, op, b, then }.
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

/**
 * Get a parsed step ready to run (idempotent; mutates the tree): `calls` lists the calls of programs
 * (not built-in functions) in the order phase 1 runs them, a call's arguments before the call; each such
 * call gets `want` (how many numbers the step takes from it: 1 in a formula, n for "a, b = f(…)", 0 for
 * a step of its own). Room for later notation (conditional steps, repeat until, nested loops) is here
 * and in runBlocks.
 */
export function prep(node) {
  if (node.calls) return node;
  const calls = [];
  const walk = (n, want) => {
    if (!n) return;
    switch (n.k) {
      case 'call':
        n.fl = n.fn.toLowerCase(); n.builtin = FUNCS.includes(n.fl);
        for (const a of n.args) walk(a, 1);
        if (!n.builtin) { n.want = want; calls.push(n); }
        return;
      case 'ref': case 'num': return;
      case 'set': {
        const many = n.targets.length > 1;
        if (many && (n.expr.k !== 'call' || FUNCS.includes(n.expr.fn.toLowerCase()))) throw new FrameError('Several results come only from a program that gives several numbers, as in c, s = givens(a, b)', n.pos);
        if (n.op !== '=') n.bin = { k: 'bin', op: n.op[0], pos: n.pos, a: n.target, b: n.expr };
        walk(n.expr, many ? n.targets.length : 1);
        return;
      }
      case 'do': walk(n.call, 0); return;
      // LATER: a conditional step walks its comparison (a, b) here, then its `then` step; its calls
      // run only when the comparison holds, so they would go in a list of their own on the node.
      default: walk(n.a, 1); walk(n.b, 1);
    }
  };
  walk(node, 1);
  node.calls = calls;
  return node;
}

const PARSED = new Map();
/** parseOrder + prep, cached on the text (a fault is cached too, and thrown afresh each time). */
export function parseStep(text) {
  let hit = PARSED.get(text);
  if (hit === undefined) {
    try { hit = prep(parseOrder(text)); } catch (e) {
      if (!(e instanceof FrameError)) throw e;
      hit = { bad: e.detail, pos: e.pos };
    }
    if (PARSED.size >= 5000) PARSED.clear();
    PARSED.set(text, hit);
  }
  if (hit.bad !== undefined) throw new FrameError(hit.bad, hit.pos);
  return hit;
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

// ---------- state ----------
export function cloneState(st) {
  const arrays = {};
  for (const [name, a] of Object.entries(st.arrays)) {
    const c = arrays[name] = { ...a, d: a.d.map((row) => row.slice()) };
    if (a.unset) c.unset = { n: a.unset.n, m: a.unset.m.slice() };
    if (a.cow) c.cow = false;
  }
  return { arrays, scal: { ...st.scal }, marks: { ...st.marks } };
}

// ---------- unset entries ----------
// An array whose entries start with nothing stored in them (a routine's private scratch; a `scratch`
// entry of the job's memory that the test does not load) has unset = { n, m }: m[i * c + j] is 1 while
// entry (i, j) has nothing stored, n counts those. Its entries hold 0 meanwhile, which is what drivers,
// checkers, supplied programs and the screen read; only a step of a program faults on reading one. An
// array without unset, or with n = 0, costs nothing to check.
const allUnset = (r, c) => ({ n: r * c, m: new Uint8Array(r * c).fill(1) });
function anyUnset(arr, rect) {
  const m = arr.unset.m, c = arr.c;
  for (let i = rect.r0; i < rect.r1; i++) for (let j = rect.c0; j < rect.c1; j++) if (m[i * c + j]) return true;
  return false;
}
/** Mark the entries of rect as stored. */
function markSet(arr, rect) {
  const u = arr.unset, c = arr.c;
  for (let i = rect.r0; i < rect.r1 && u.n; i++) for (let j = rect.c0; j < rect.c1; j++) { const q = i * c + j; if (u.m[q]) { u.m[q] = 0; u.n--; } }
}
/**
 * "Nothing has been stored in w yet", or which entries of the rectangle have nothing stored. rect may be
 * a list of rectangles (the two rows rotaterows works on): their gaps are listed together.
 */
function unsetFault(arr, label, rect, pos) {
  const miss = [], m = arr.unset.m, c = arr.c, vec = arr.kind === 'vec', rects = Array.isArray(rect) ? rect : [rect];
  let size = 0;
  for (const q of rects) {
    size += (q.r1 - q.r0) * (q.c1 - q.c0);
    for (let i = q.r0; i < q.r1; i++) for (let j = q.c0; j < q.c1; j++) if (m[i * c + j]) miss.push(vec ? `${i + 1}` : `row ${i + 1}, column ${j + 1}`);
  }
  if (miss.length === size) return new FrameError(`Nothing has been stored in ${label} yet`, pos);
  const one = miss.length === 1, sep = vec ? ', ' : '; ';
  const list = miss.length > 4 ? `${miss.slice(0, 3).join(sep)} and ${miss.length - 3} others` : one ? miss[0] : `${miss.slice(0, -1).join(sep)} and ${miss[miss.length - 1]}`;
  return new FrameError(vec ? `Entr${one ? 'y' : 'ies'} ${list} of ${arr.name} ha${one ? 's' : 've'} nothing stored in ${one ? 'it' : 'them'} yet` : `${arr.name} has nothing stored yet at ${list}`, pos);
}
/**
 * An `in` array is its caller's numbers shared until the routine first writes to it (cow: true); then it
 * gets its own copy. Every write to an array of a routine's scope goes through here first.
 */
export function ownArray(arr) {
  arr.d = arr.d.map((row) => row.slice());
  if (arr.unset) arr.unset = { n: arr.unset.n, m: arr.unset.m.slice() };
  arr.cow = false;
  return arr;
}

/**
 * Memory for one test (was jobs.js loadDeck): params as in kit.js (M, V, N), test = { inputs, dims },
 * dims = the job's default dimension sizes (job.dims; test.dims wins). A dimension may be a name, a number
 * or 'k+1' / 'k-1' (the size of k plus or minus one). Unloaded arrays are zero; an unloaded `scratch`
 * array is also unset (a step reading it before writing faults); `out` numbers are not made. Dimension
 * names are stored in their written form ('k+1').
 */
export function makeState(params, test, P, dims = null) {
  const st = { arrays: {}, scal: {}, marks: {} };
  const inputs = (test && test.inputs) || {}, D = { ...(dims || {}), ...((test && test.dims) || {}) };
  const size = (d) => {
    const n = dimSize(d, D);
    if (n === undefined) throw new Error(`No size is given for the dimension ${baseDim(d)}${baseDim(d) === String(d) ? '' : ` (in ${d})`}`);
    if (!(Number.isInteger(n) && n >= 0)) throw new Error(`The dimension ${d} comes to ${n}, which is not a size`);
    return n;
  };
  for (const q of params) {
    const given = Object.hasOwn(inputs, q.name) ? inputs[q.name] : undefined;
    if (q.kind === 'num') { if (q.role !== 'out' && given !== undefined) st.scal[q.name] = fp.fromValue(given, P); continue; }
    const qd = q.dims || (q.kind === 'vec' ? ['n'] : ['n', 'n']);
    const r = size(qd[0]), c = q.kind === 'vec' ? 1 : size(qd[1]);
    if ((q.sparse || q.hidden) && (q.kind !== 'mat' || q.mask || q.marks || (q.sparse && q.hidden))) throw new Error(`Frames: ${q.name} can be sparse or hidden only as a full matrix, and not both`);
    if (q.hidden) { // no entries in memory: the job's operator apply stands for it
      st.arrays[q.name] = { name: q.name, kind: 'mat', r, c, dims: qd.map(normDim), mask: null, hidden: true, d: [] };
      continue;
    }
    const a = st.arrays[q.name] = newArray(q, r, c, qd.map(normDim), given, P, q.role === 'scratch' && !given);
    if (q.sparse) a.sparse = patternOf(a.d, r, c);
  }
  return st;
}
/**
 * The array for parameter q, r × c, as memory (makeState) and a routine's working arrays (freshScratch)
 * both make it: a column of row markers holds a row counted from 0 in each entry, or null (no marker yet;
 * −1 when given); numbers come from `given`, else 0, and are unset when `unset` (a marker column never is:
 * null already says "no marker yet"). A half-stored symmetric q keeps its flag.
 */
function newArray(q, r, c, dims, given, P, unset) {
  if (q.marks) return { name: q.name, kind: 'vec', r, c: 1, dims, mask: null, marks: true, d: Array.from({ length: r }, (_, i) => [markIn(given ? given[i] : -1, q.name)]) };
  const zero = constOf(P).zero;
  const d = Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => (given ? fp.fromValue(q.kind === 'vec' ? given[i] : given[i][j], P) : zero)));
  const a = { name: q.name, kind: q.kind, r, c, dims, mask: q.mask || null, d };
  if (q.symmetric && q.mask) a.symmetric = true;
  if (unset && r * c) a.unset = allUnset(r, c);
  return a;
}
/** A marker as a driver or a test gives it (a row from 0; −1, null or undefined for none) → the entry stored. */
export function markIn(x, name) {
  if (x === -1 || x === null || x === undefined) return null;
  if (!Number.isInteger(x) || x < 0) throw new Error(`Frames: ${name} holds row markers (rows counted from 0, or −1 for none), and was given ${x}`);
  return x;
}

// ---------- costs, meter, env ----------
/** Cycles per operation (DESIGN §7). env.costs overrides entries ({ compare: 0 }; add/sub/mul/div also accepted). */
export const COSTS = Object.freeze({ '+': 1, '-': 1, '*': 1, '/': 4, sqrt: 8, compare: 1 });
const COST_ALIAS = { add: '+', sub: '-', mul: '*', div: '/', cmp: 'compare' };
const COST_CACHE = new WeakMap();
function costsOf(env) {
  const c = env.costs;
  if (!c) return COSTS;
  let t = COST_CACHE.get(c);
  if (!t) { t = { ...COSTS }; for (const [k, v] of Object.entries(c)) t[COST_ALIAS[k] || k] = v; COST_CACHE.set(c, t); }
  return t;
}

/**
 * One per test, shared by everyone who spends: { cycles, steps, stops, runs, calls, ceiling, quotas,
 * charge(n), count(name) }. steps = steps executed at any depth; stops = steps of the player's program
 * (numbered from 0 for the whole test); runs = top-level runs (execSheet / driver calls); idle = inner
 * blocks run that ran no step (a repeat of 0, a loop over nothing): not steps, but they count against the
 * step cap beside them, and each yields IDLE, so a run of nothing but those can still be stopped.
 */
export function makeMeter({ ceiling = Infinity, quotas = null } = {}) {
  return {
    cycles: 0, steps: 0, stops: 0, runs: 0, idle: 0, calls: {}, ceiling, quotas,
    charge(n) {
      const c = this.cycles + n;
      if (c > this.ceiling) throw fault(`Over the limit of ${this.ceiling} cycles for one test`, 'cycle-cap');
      this.cycles = c;
    },
    count(name) {
      const n = (Object.hasOwn(this.calls, name) ? this.calls[name] : 0) + 1, q = this.quotas;
      // the matrix is A in every job that limits apply, and most of them write the product A * x, never apply
      if (q && name === 'apply' && Object.hasOwn(q, name) && n > q[name]) throw fault(`At most ${q[name]} product${q[name] === 1 ? '' : 's'} with A (${q[name] === 1 ? 'a call' : 'calls'} of apply) ${q[name] === 1 ? 'is' : 'are'} allowed in one test, and this is number ${n}`, 'call-quota');
      if (q && Object.hasOwn(q, name) && n > q[name]) throw fault(`${name} may be called ${q[name]} time${q[name] === 1 ? '' : 's'} in one test, and this is call ${n}`, 'call-quota');
      this.calls[name] = n;
    },
  };
}

const READY = Symbol('frames env');
export const MAX_DEPTH = 8;
/**
 * The env of DESIGN §8 with defaults filled in. Additions to §8: `signatures` ({ name: { params, returns } }
 * of the player's routines in `program`), `returns` (names execSheet hands back), hooks.tracing(i) (does
 * the stop about to be made get explanation strings) and hooks.enter({ b, k, pass, routine, depth })
 * (arriving at a pass of a block; used by runSheet). `maxCost` becomes the meter's ceiling.
 * `registers` (null or a number): the most numbers the running program may hold at one time beyond the
 * job's memory (`held`, below); one more is the fault kind 'registers'. `dims`: sizes for the working
 * arrays of the player's own routines that their arguments leave open (the judge's job.dims and test.dims).
 */
export function makeEnv(f = {}) {
  const d = f.disabled;
  return {
    P: f.P,
    routines: f.routines || {},
    operators: f.operators || {},
    program: f.program || null,
    signatures: f.signatures || null,
    products: f.products || null,
    costs: f.costs || null,
    disabled: d instanceof Set ? d : new Set(d || []),
    offered: f.offered || null, // strict palette: not enforced yet (judge round)
    meter: f.meter || makeMeter({ ceiling: f.ceiling ?? f.maxCost ?? Infinity, quotas: f.quotas || null }),
    hooks: { stop: null, op: null, tracing: null, enter: null, call: null, ...(f.hooks || {}) },
    depth: f.depth || 0,
    routine: f.routine || 'main',
    own: f.own ?? !(f.depth > 0),
    returns: f.returns || null,
    registers: f.registers ?? null, // job.limits.registers: numbers held at one time beyond memory
    // held: what the call stack holds now against `registers` (shared by every routine of a run);
    // frame: the frame of the routine about to run (set by invoke and execSheet)
    held: f.held ?? (f.registers !== null && f.registers !== undefined ? { max: f.registers, n: 0, frames: [] } : null),
    frame: f.frame || null,
    dims: f.dims || null,
    maxCost: f.maxCost,
    judge: f.judge || null, // what an old supplied program's io sees (judge.js, native.js): kept by runSheet for kit.js written
    [READY]: true,
  };
}
const ready = (env) => (env && env[READY] ? env : makeEnv(env || {}));

// ---------- values ----------
// A value: t: 'num'|'col'|'row'|'blk'|'mark'|'ident', r × c, e: Real[] row-major, and when the step is
// traced x: text[] (how each number came about) and p: precedence[] of that text. The shape word stays
// fixed while a part shrinks: a column of one entry is still a column. origin: first row of the array
// part it was read from (argmax), -1 if it is not a part. dr, dc: the names of the dimensions the
// value spans whole (DESIGN §4: kept by elementwise operations, rows from the left and columns from the
// right of a product, swapped by '), null when anonymous; a temporary made from the value takes them.
class Val {
  constructor(t, r, c, e, x, p) { this.t = t; this.r = r; this.c = c; this.e = e; this.x = x; this.p = p; this.origin = -1; this.row = -1; this.why = ''; this.dr = null; this.dc = null; }
}
const NO_E = Object.freeze([]);
export const describe = (v) => (v.t === 'num' ? 'a number' : v.t === 'mark' ? 'a row marker' : v.t === 'ident' ? 'the identity matrix' : v.t === 'blk' ? `a ${v.r} × ${v.c} matrix` : `a ${SHAPE_WORD[v.t]} of ${v.t === 'col' ? v.r : v.c}`);
const refText = (nd) => (nd.first ? `first(${nd.name}${nd.part ? '.' + nd.part : ''})` : `${nd.name}${nd.part ? '.' + nd.part : ''}`);
const wrap = (x, p, min) => (p < min ? `(${x})` : x);
const prec = (v) => (v.m < 0 ? 0 : 3);
const getArr = (st, n) => (Object.hasOwn(st.arrays, n) ? st.arrays[n] : undefined);
const CONST = new Map();
function constOf(P) {
  let c = CONST.get(P);
  if (!c) { c = { zero: fp.fromValue(0, P), one: fp.fromInt(1, P), minus: fp.fromInt(-1, P) }; CONST.set(P, c); }
  return c;
}
function atoms(v) {
  const n = v.e.length, x = new Array(n), p = new Array(n);
  for (let i = 0; i < n; i++) { x[i] = fp.toText(v.e[i]); p[i] = prec(v.e[i]); }
  v.x = x; v.p = p;
  return v;
}
function num1(cx, r) {
  const v = new Val('num', 1, 1, [r], null, null);
  if (cx.tr) { v.x = [fp.toText(r)]; v.p = [prec(r)]; }
  return v;
}
const srcOf = (cx, nd) => (cx.text && nd.pos ? cx.text.slice(nd.pos[0], nd.pos[1]).trim() : '');

// ---------- explanation text (traced steps only) ----------
// A traced step composes at most TEXT_BUDGET characters of explanation in full (counted as each entry's
// text is made, so a chain of products cannot grow it without end). Past the budget an entry is written
// with its operands shown by their values (the rounded numbers) instead of how they came about, as in
// "0.000134 × 0.5 + 0.000134 × 0.25"; when that would be longer than ENTRY_TEXT characters, the entry
// is shown by its own value. A text is never cut inside an expression.
export const TEXT_BUDGET = 100000;
const ENTRY_TEXT = 2000;
/** Charge n characters of explanation to the step; false (nothing charged) when they do not fit. */
function room(cx, n) {
  if (n > cx.left) return false;
  cx.left -= n;
  return true;
}
/**
 * The text of one entry: build(texts, precs) over its operands (xs: texts, ps: precedences, rs: values),
 * with `extra` at least the characters build adds. p is the entry's precedence when it is built; the
 * entry's precedence is left in cx.sp (that of its value when the value is shown instead).
 */
function say(cx, xs, ps, rs, extra, build, r, p) {
  let n = extra;
  for (let i = 0; i < xs.length; i++) n += xs[i].length;
  if (room(cx, n)) { cx.sp = p; return build(xs, ps); }
  const vx = rs.map(fp.toText);
  n = extra;
  for (let i = 0; i < vx.length; i++) n += vx[i].length;
  if (n <= ENTRY_TEXT) { cx.sp = p; return build(vx, rs.map(prec)); }
  cx.sp = prec(r);
  return fp.toText(r);
}
/** say() for an entry made from one operand: v's entry i, giving value r. */
function say1(cx, v, i, extra, build, r, p) {
  return say(cx, [v.x[i]], [v.p[i]], [v.e[i]], extra, (t, q) => build(t[0], q[0]), r, p);
}

// ---------- one step ----------
// cx: the state of one routine frame, reused for its steps.
function makeCx(st, env) {
  const P = env.P;
  return {
    st, env, P, F: P <= fp.MAX_FAST_P ? fp.fast : fp.big, meter: env.meter, costs: costsOf(env),
    dis: env.disabled && env.disabled.size ? env.disabled : null, op: (env.hooks && env.hooks.op) || null,
    products: env.own ? env.products || null : null, c: constOf(P),
    k: null, modes: null, info: null, res: null, tr: false, text: '', results: null, stop: false, half: null,
    k2: null, up: null, blk: null, // the second position of a loop over pairs; the loop around this one; this loop's block
    within: null, // the kind of the outermost block the step stands in (runBlocks sets it)
    left: TEXT_BUDGET, sp: 3, // characters of explanation the traced step may still make; say()'s precedence
    // registers: this routine run's frame of env.held, when the job limits them
    reg: env.held ? env.frame : null,
  };
}
const newRes = () => ({ reads: [], writes: [], explain: {}, note: '', shape: null });

// ---------- registers ----------
// limits.registers = R is the most numbers the program holds at one time beyond the job's memory. Every
// routine run of a sheet (the player's, its helpers, tiles; not supplied programs) has a frame on
// env.held while it runs: each new named number or row marker counts 1, a temporary its entries, its
// private scratch its entries. Names there when the run starts (memory, parameters) and the routine's
// own results (`free`) count nothing. The frame is let go when the run ends.
const newFrame = (routine, free) => ({ routine, free: free || [], names: [], temps: {}, scratch: 0, scratchNames: null, n: 0 });
function pushFrame(held, fr) { held.frames.push(fr); return fr; }
function dropFrame(held, fr) {
  const i = held.frames.lastIndexOf(fr);
  if (i >= 0) { held.frames.splice(i, 1); held.n -= fr.n; }
}
/** Take k more registers for frame fr, or fault saying what would not fit (what) and what holds them now. */
function take(held, fr, k, what, advice, pos) {
  if (held.n + k <= held.max) { held.n += k; fr.n += k; return; }
  const R = held.max, used = held.n, items = [];
  if (used) {
    if (fr.scratch) items.push(`the working arrays of ${fr.routine}: ${fr.scratch}`);
    items.push(...fr.names);
    for (const t in fr.temps) if (fr.temps[t]) items.push(`${t}: ${fr.temps[t]}`);
    for (let i = held.frames.length - 1; i >= 0; i--) { const f = held.frames[i]; if (f !== fr && f.n) items.push(`${f.n} in ${f.routine}`); }
  }
  throw fault(`Not enough registers: ${what}, and this job's machine has ${R} register${R === 1 ? '' : 's'} beyond its memory${used ? `, ${used >= R ? 'all' : used} in use (${items.join(', ')})` : ''}${advice ? `. ${advice}` : ''}`, 'registers', pos);
}
/** A routine run makes a new name (a number or a row marker): it holds one more number. */
function newName(cx, name, pos) {
  const g = cx.reg;
  if (g === null || g.free.includes(name) || g.names.includes(name)) return;
  take(cx.env.held, g, 1, `${name} would be one more number`, "Reuse a name, or keep numbers in the job's memory", pos);
  g.names.push(name);
}
/** A temporary of the routine run is made or remade with `size` entries. */
function holdTemp(cx, name, size, v, pos) {
  const g = cx.reg;
  if (g === null) return;
  const was = Object.hasOwn(g.temps, name) ? g.temps[name] : 0;
  if (size > was) take(cx.env.held, g, size - was, was ? `${name} would grow to ${describe(v)}, ${size - was} more number${size - was === 1 ? '' : 's'}` : `the temporary ${name}, ${describe(v)}, would take ${size} number${size === 1 ? '' : 's'}`, "Keep the numbers in the job's memory", pos);
  else { cx.env.held.n -= was - size; g.n -= was - size; }
  g.temps[name] = size;
}
/** How the loop running now cuts arr (a temporary may be newer than the loop, or have changed size). */
function modeOf(cx, arr) {
  if (cx.modes === null) return null;
  if (arr.temp && cx.info !== null) return cutMode(cx.info, arr);
  return Object.hasOwn(cx.modes, arr.name) ? cx.modes[arr.name] : null;
}
/**
 * How the loops running now cut arr: { mode, k, k2 } (k the row position and k2 the column one; i and j
 * in a loop over pairs), or null. Inside a loop inside a loop, an array cut by one loop keeps that loop's
 * position; one cut by both (rows by one, columns by the other) is cut both ways ('both', the single
 * entry at row k, column k2); a loop over pairs cannot share an array with another loop ({ mode: null, clash }).
 */
function cutOf(cx, arr) {
  const m = modeOf(cx, arr), u = cx.up;
  const mu = u === null ? null : arr.temp ? cutMode(u.info, arr) : u.modes[arr.name] ?? null;
  if (!mu) return m ? { mode: m, k: cx.k, k2: cx.k2 ?? cx.k } : null;
  if (!m) return { mode: mu, k: u.k, k2: u.k2 ?? u.k };
  if (m === 'rows' && mu === 'cols') return { mode: 'both', k: cx.k, k2: u.k };
  if (m === 'cols' && mu === 'rows') return { mode: 'both', k: u.k, k2: cx.k };
  return { mode: null, clash: [mu, m] };
}

function rectOf(cx, arr, nd) {
  let rect;
  if (nd.part === null || nd.part === undefined) rect = { r0: 0, r1: arr.r, c0: 0, c1: arr.c };
  else {
    if (cx.k === null) throw new FrameError(`${nd.name}.${nd.part} exists only inside a loop, where the arrays are cut at the current position`, nd.pos);
    const cut = cutOf(cx, arr), mode = cut && cut.mode;
    if (!mode) {
      if (cut) throw new FrameError(`Both loops cut ${nd.name}, the outer one ${MODE_WORDS[cut.clash[0]]} and the inner one ${MODE_WORDS[cut.clash[1]]}, so ${nd.name} has no parts here. Use ${nd.name} whole`, nd.pos);
      if (arr.temp && (arr.dims[0] === null || (arr.kind === 'mat' && arr.dims[1] === null))) throw new FrameError(`${nd.name} was made from a part of an array, so its size has no name and it can be used only whole`, nd.pos);
      throw new FrameError(`This loop does not cut ${nd.name}, so ${nd.name} has no parts here. Use ${nd.name} whole`, nd.pos);
    }
    // An array shorter than the loop (Q [n, k] in a loop over the diagonal of H [k+1, k+1]) has no parts
    // at the positions past its end; that is a fault only when a step uses one.
    const k = cut.k, pair = PAIR_MODES.has(mode), kr = pair ? Math.max(k, cut.k2) : k, kc = pair ? kr : cut.k2;
    const shortRows = mode !== 'cols' && mode !== 'pairCols' && kr >= arr.r, shortCols = (mode === 'cols' || mode === 'both' || mode === 'pairs' || mode === 'pairCols') && kc >= arr.c;
    if (shortRows || shortCols) {
      const [n, w] = shortRows ? [arr.r, arr.kind === 'vec' ? 'entr' : 'row'] : [arr.c, 'column'];
      throw new FrameError(`${nd.name} has only ${n} ${w === 'entr' ? (n === 1 ? 'entry' : 'entries') : n === 1 ? w : w + 's'}, so ${nd.name}.${nd.part} does not exist at this position`, nd.pos);
    }
    rect = partRect(arr, mode, nd.part, k, cut.k2);
    if (!rect) throw new FrameError(`${nd.name} is cut ${MODE_WORDS[mode]} in this loop: its parts are ${partsOf(mode).join(', ')}`, nd.pos);
  }
  if (nd.first) {
    if (rect.r1 === rect.r0 || rect.c1 === rect.c0) throw new FrameError(`${refText(nd)}: the part is empty at this position, so it has no first entry`, nd.pos);
    rect = { r0: rect.r0, r1: rect.r0 + 1, c0: rect.c0, c1: rect.c0 + 1 };
  }
  return rect;
}
const shapeOf = (cx, arr, nd) => (nd.first ? 'num' : partShape(arr, nd.part ? cutOf(cx, arr).mode : null, nd.part));
/** The dimension names a read of arr (whole, or a part) spans whole; a cut side is anonymous. */
function nameDims(cx, v, arr, nd) {
  if (v.t === 'num') return v;
  let rAll = true, cAll = true;
  if (nd.part) { const row = TABLE[cutOf(cx, arr).mode][nd.part]; rAll = row[0] === 'all'; cAll = row[1] === 'all'; }
  if (v.t !== 'row' && rAll) v.dr = arr.dims[0] ?? null;
  if (v.t !== 'col' && cAll && arr.kind === 'mat') v.dc = arr.dims[1] ?? null;
  return v;
}
/** Does the rectangle take in entries a triangle does not store? (upper stores j ≥ i, lower j ≤ i) */
function maskBad(mask, r) {
  if (!mask || r.r1 <= r.r0 || r.c1 <= r.c0) return false;
  return mask === 'upper' ? r.c0 < r.r1 - 1 : r.c1 - 1 > r.r0;
}
const storedFault = (arr, label, verb, pos, nd = null, cx = null) => (arr.symmetric ? halfStoredFault(arr, label, verb, pos, nd, cx)
  : new FrameError(`${arr.name} stores nothing ${arr.mask === 'upper' ? 'below' : 'above'} its diagonal, so ${label} cannot be ${verb}`, pos));

// ---------- half-stored symmetric arrays ----------
// An array declared symmetric with a mask keeps one half (DESIGN: request N15). A step that stores into a
// part across its diagonal works out, charges and writes only the entries kept: cx.half says which while
// that step runs. Entries of a value that are not worked out are null (v.holes names the array whose
// half is missing); reading another symmetric array's part of the same size across the diagonal is
// allowed then, as long as the entries it lacks are ones the step does not keep.
const kept = (mask, i, j) => (mask === 'upper' ? j >= i : j <= i);
/** The part of the same numbers in a symmetric array (A.above ↔ A.left'), when the loop cuts it both ways. */
function mirrorPart(mode, part) {
  const row = mode === 'both' && part && TABLE.both[part];
  if (!row) return null;
  for (const [p, r] of Object.entries(TABLE.both)) if (r[0] === row[1] && r[1] === row[0]) return p;
  return null;
}
function halfStoredFault(arr, label, verb, pos, nd, cx) {
  const half = `${arr.name} keeps only its ${arr.mask === 'upper' ? 'upper' : 'lower'} half (it is symmetric)`;
  const mode = nd && nd.part && cx ? modeOf(cx, arr) : null, m = nd && !nd.first ? mirrorPart(mode, nd.part) : null;
  if (m && m !== nd.part) {
    const other = `${arr.name}.${m}`;
    return new FrameError(verb === 'read' ? `${half}, so ${label} cannot be read. ${other}' holds the same numbers` : `${half}, so ${label} cannot be ${verb}. Its numbers are kept in ${other}, turned`, pos);
  }
  if (verb === 'read') return new FrameError(`${half}, and ${label} reaches across its diagonal. Such a part can be read only by a step that stores into a part of ${arr.name} of the same size, which then works out the kept half alone, as in ${halfExample(arr)}`, pos);
  if (verb === 'handed to a program') {
    const lh = `the ${arr.mask === 'upper' ? 'upper' : 'lower'} half`;
    return new FrameError(`${half}, so ${label} cannot be handed to a program that wants a whole matrix. Only a program that keeps ${lh}${label === arr.name ? '' : ' of a symmetric array'} can take it`, pos);
  }
  return new FrameError(`${half}, so ${label} cannot be ${verb}`, pos);
}
const halfExample = (arr) => (arr.mask === 'upper' ? `${arr.name}.belowRight -= ${arr.name}.right' * ${arr.name}.right` : `${arr.name}.belowRight -= ${arr.name}.below * ${arr.name}.below'`);
/** The fault when a step would need an entry of a half-stored array that is not kept. */
const holeFault = (cx, name, pos) => {
  const arr = getArr(cx.st, name);
  return new FrameError(`This step needs entries of ${name} across its diagonal, and ${name} keeps only its ${arr && arr.mask === 'upper' ? 'upper' : 'lower'} half. Work out the kept half only, as in ${arr ? halfExample(arr) : `${name}.belowRight -= ${name}.below * ${name}.below'`}`, pos);
};
/** cx.half for a step storing into `tgt`: { arr, rect, R, C, keep, n } when tgt reaches across the diagonal of a half-stored array. */
function halfOf(cx, tgt) {
  const arr = getArr(cx.st, tgt.name);
  if (!arr || !arr.symmetric || tgt.first) return null;
  const rect = rectOf(cx, arr, tgt);
  if (!maskBad(arr.mask, rect)) return null;
  const R = rect.r1 - rect.r0, C = rect.c1 - rect.c0, keep = new Uint8Array(R * C);
  let n = 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) if (kept(arr.mask, rect.r0 + i, rect.c0 + j)) { keep[i * C + j] = 1; n++; }
  return n ? { arr, rect, R, C, keep, n } : null; // nothing kept: the ordinary fault
}
/** Reading a part of a symmetric array across its diagonal while cx.half is set: the kept entries, null for the rest. */
function halfRead(cx, arr, nd, rect) {
  const h = cx.half, R = rect.r1 - rect.r0, C = rect.c1 - rect.c0;
  if (R !== h.R || C !== h.C) throw storedFault(arr, refText(nd), 'read', nd.pos, nd, cx);
  const e = new Array(R * C), d = arr.d, un = arr.unset && arr.unset.n ? arr.unset.m : null;
  let gap = false; // a kept entry read with nothing stored in it yet (private scratch, say)
  for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++, q++) {
    if (kept(arr.mask, rect.r0 + i, rect.c0 + j)) { e[q] = d[rect.r0 + i][rect.c0 + j]; if (un && un[(rect.r0 + i) * arr.c + rect.c0 + j]) gap = true; }
    else if (h.keep[q]) throw holeFault(cx, arr.name, nd.pos);
    else e[q] = null;
  }
  if (gap) { // the usual unset fault, over the kept entries alone (the other half is never stored)
    const at = [];
    for (let i = rect.r0; i < rect.r1; i++) for (let j = rect.c0; j < rect.c1; j++) if (kept(arr.mask, i, j)) at.push({ r0: i, r1: i + 1, c0: j, c1: j + 1 });
    throw unsetFault(arr, refText(nd), at, nd.pos);
  }
  if (cx.res) cx.res.reads.push({ arr: nd.name, part: nd.part, rect, half: arr.mask });
  const v = nameDims(cx, new Val(shapeOf(cx, arr, nd), R, C, e, null, null), arr, nd);
  v.origin = rect.r0; v.holes = arr.name;
  if (cx.tr) { v.x = e.map((r) => (r === null ? '' : fp.toText(r))); v.p = e.map((r) => (r === null ? 3 : prec(r))); }
  return v;
}
/** Is the value worked out over the target of cx.half (its size)? Then only the kept entries are computed. */
const halfShaped = (cx, t, r, c) => cx.half && t !== 'num' && r === cx.half.R && c === cx.half.C;

// ---------- columns of row markers ----------
// A vector declared with marks: true holds a row marker in each entry (a row counted from 0) or null.
// One entry is read as a row marker (free); storing one is free; a marker is never a number.
function markOf(cx, arr, nd, rect) {
  const label = refText(nd), shape = shapeOf(cx, arr, nd);
  if (shape !== 'num') throw new FrameError(`${arr.name} holds row markers, one in each entry, and ${label} is ${describe({ t: shape, r: rect.r1 - rect.r0, c: 1 })}. Use one entry at a time, as in ${arr.name}.here`, nd.pos);
  const row = arr.d[rect.r0][0];
  if (row === null) throw new FrameError(`${label} holds no row marker yet. Store one first, as in ${arr.name}.here = argmax(abs(A.hereDown))`, nd.pos);
  if (cx.res) cx.res.reads.push({ arr: nd.name, part: nd.part, rect });
  const o = new Val('mark', 1, 1, NO_E, null, null);
  o.row = row; o.why = `kept in ${label}`; o.name = label;
  return o;
}
/** Store a row marker into one entry of a column of row markers. */
function putMark(cx, arr, tgt, v, nd) {
  const rect = rectOf(cx, arr, tgt), label = refText(tgt), shape = shapeOf(cx, arr, tgt);
  if (shape !== 'num') throw new FrameError(`${arr.name} holds row markers, one in each entry, and ${label} is ${describe({ t: shape, r: rect.r1 - rect.r0, c: 1 })}. Store into one entry at a time, as in ${arr.name}.here`, tgt.pos);
  if (v.t !== 'mark') throw new FrameError(`${arr.name} holds row markers, and the right side is ${describe(v)}. A row marker comes from argmax, from here or next, or from another marker`, nd.pos);
  if (arr.cow) ownArray(arr); // an `in` column: the routine's own copy from its first write, as for numbers
  arr.d[rect.r0][0] = v.row;
  const res = cx.res;
  if (res) {
    res.explain[`${arr.name}:${rect.r0}:0`] = `row ${v.row + 1}`;
    res.writes.push({ arr: arr.name, part: tgt.part, rect });
    res.shape = { t: 'mark', r: 1, c: 1 };
    res.note = `${label} marks row ${v.row + 1}${v.why ? ` (${v.why})` : ''}`;
  }
}

// ---------- sparse and hidden matrices ----------
// A matrix declared sparse: true keeps the pattern of the entries that were not zero when it was loaded:
// arr.sparse = { rows, cols, inP }, the pattern listed by rows and by columns ({ rp, ci, w }: row i holds
// the columns ci[rp[i]] … ci[rp[i + 1] − 1]; w the most entries of one row) and inP[i * c + j] = 1 inside
// it. Its entries are read and stored as usual, except that a store outside the pattern must be zero. A
// product with it works over the pattern alone and costs, for each entry of the result, w multiplications
// and w − 1 additions, w being its fullest row (its fullest column when it is turned or on the right): the
// price of keeping each row padded to the fullest one. Other arithmetic on it whole is refused.
// A matrix declared hidden: true has no entries in memory (d is empty): it may only multiply a column,
// which runs the job's operator apply (one call of apply, at its price), or be handed whole to a routine.
export function patternOf(d, r, c) {
  const rp = new Int32Array(r + 1), ci = [], inP = new Uint8Array(r * c), cn = new Int32Array(c);
  let w = 0, cw = 0;
  for (let i = 0; i < r; i++) {
    const row = d[i];
    for (let j = 0; j < c; j++) if (row[j].m !== 0) { ci.push(j); inP[i * c + j] = 1; cn[j]++; }
    rp[i + 1] = ci.length;
    if (rp[i + 1] - rp[i] > w) w = rp[i + 1] - rp[i];
  }
  const tp = new Int32Array(c + 1);
  for (let j = 0; j < c; j++) { tp[j + 1] = tp[j] + cn[j]; if (cn[j] > cw) cw = cn[j]; }
  const ti = new Int32Array(ci.length), at = tp.slice(0, c);
  for (let i = 0; i < r; i++) for (let k = rp[i]; k < rp[i + 1]; k++) ti[at[ci[k]]++] = i;
  return { rows: { rp, ci: Int32Array.from(ci), w }, cols: { rp: tp, ci: ti, w: cw }, inP };
}
export const sparseStoreText = (name, i, j) => `${name} is kept sparse: only the entries that were not zero when it arrived can be stored into, and row ${i + 1}, column ${j + 1} is not one of them`;
const sparseUse = (name) => `${name} is kept sparse: it can multiply a column or a matrix (as in ${name} * u or ${name}' * u), be handed whole to a program, or be copied whole (as in F = ${name}). Other arithmetic needs a copy`;
const hiddenFault = (name, why, pos) => new FrameError(`${name} is hidden: ${why}. It can only multiply a column, as in ${name} * u, or be handed whole to a program`, pos);
/** A store of x into entry (i, j) of a sparse array: zero anywhere, other numbers inside the pattern. */
function patternCheck(arr, i, j, x, pos) {
  if (x !== null && x.m !== 0 && !arr.sparse.inP[i * arr.c + j]) throw new FrameError(sparseStoreText(arr.name, i, j), pos);
}
/** The sparse or hidden array a factor names whole (A, A', either in brackets): { arr, t (turned), nd }. */
function specialOf(cx, nd) {
  let t = false;
  for (;;) { if (nd.k === 'paren') nd = nd.a; else if (nd.k === 'tr') { t = !t; nd = nd.a; } else break; }
  if (nd.k !== 'ref' || nd.part || nd.first) return null;
  const arr = getArr(cx.st, nd.name);
  return arr && (arr.sparse || arr.hidden) ? { arr, t, nd } : null;
}
/** s (sparse, as written: turned when s.t) times o when left, o times s otherwise. */
function sparseProduct(cx, nd, s, o, left) {
  const arr = s.arr, name = arr.name, S = arr.sparse;
  if (o.t === 'ident' || o.t === 'num') throw new FrameError(sparseUse(name), nd.pos);
  needArith(o, left ? nd.b : nd.a);
  if (cx.dis !== null && cx.dis.has('*')) throw disabledFault('*', nd.pos);
  const fR = s.t ? arr.c : arr.r, fC = s.t ? arr.r : arr.c, f = { t: 'blk', r: fR, c: fC };
  const a = left ? f : o, b = left ? o : f, pair = `${a.t} ${b.t}`;
  const out = { 'blk col': 'col', 'row blk': 'row', 'blk blk': 'blk' }[pair];
  if (!out) throw new FrameError(`${cap(describe(a))} times ${describe(b)} is not defined`, nd.pos);
  if (cx.products !== null && !cx.products.includes(pair)) throw productFault(cx, a, b, nd.pos);
  if (a.c !== b.r) throw new FrameError(`${cap(describe(a))} cannot multiply ${describe(b)}: ${a.c} against ${b.r} entries`, nd.pos);
  if (o.holes) throw holeFault(cx, o.holes, cx.half ? cx.half.pos : null);
  if (halfShaped(cx, out, a.r, b.c)) throw new FrameError(`${sparseUse(name)}, and a product with it cannot be stored into half of a matrix`, nd.pos);
  if (arr.unset && arr.unset.n) throw unsetFault(arr, name, { r0: 0, r1: arr.r, c0: 0, c1: arr.c }, s.nd.pos);
  // the factor's rows (left) or columns (right) as lists over the pattern; A' by rows is A by columns
  const L = left !== s.t ? S.rows : S.cols, w = L.w, R = a.r, C = b.c, n = left ? R : C, m = left ? C : R;
  const costs = cx.costs;
  if (w > 1 && cx.dis !== null && cx.dis.has('+')) throw disabledFault('+', nd.pos);
  cx.meter.charge(R * C * (w * costs['*'] + (w > 0 ? w - 1 : 0) * costs['+']));
  if (cx.res) cx.res.reads.push({ arr: name, part: null, rect: { r0: 0, r1: arr.r, c0: 0, c1: arr.c } });
  // line l of the factor (a row when left, a column otherwise) meets position q of o's column or row x
  const d = arr.d, oe = o.e, P = cx.P, mul = cx.F.mul, add = cx.F.add, hook = cx.op, zero = cx.c.zero;
  const fx = (l, q) => (L === S.rows ? d[l][q] : d[q][l]); // the matrix entry: row l of A, or column l of A
  const e = new Array(R * C), tr = cx.tr, xs = tr ? new Array(R * C) : null, ps = tr ? new Array(R * C) : null;
  for (let l = 0; l < n; l++) {
    const k0 = L.rp[l], k1 = L.rp[l + 1];
    for (let x = 0; x < m; x++) {
      const at = left ? l * C + x : x * C + l;
      let acc = null;
      for (let k = k0; k < k1; k++) {
        const q = L.ci[k], fv = fx(l, q), ov = left ? oe[q * C + x] : oe[x * fR + q];
        const u = left ? fv : ov, v = left ? ov : fv, p = mul(u, v, P);
        if (hook !== null) hook('*', u, v, p);
        if (acc === null) acc = p; else { const sm = add(acc, p, P); if (hook !== null) hook('+', acc, p, sm); acc = sm; }
      }
      e[at] = acc === null ? zero : acc;
      if (tr) {
        if (acc === null) { xs[at] = '0'; ps[at] = 3; continue; }
        const K = k1 - k0, tx = new Array(2 * K), tp = new Array(2 * K), rs = new Array(2 * K);
        for (let k = k0, z = 0; k < k1; k++, z += 2) {
          const q = L.ci[k], fv = fx(l, q), oi = left ? q * C + x : x * fR + q, fi = left ? z : z + 1, oz = left ? z + 1 : z;
          tx[fi] = fp.toText(fv); tp[fi] = prec(fv); rs[fi] = fv;
          tx[oz] = o.x[oi]; tp[oz] = o.p[oi]; rs[oz] = oe[oi];
        }
        const build = (t, w2) => { const terms = new Array(K); for (let z = 0; z < K; z++) terms[z] = `${wrap(t[2 * z], w2[2 * z], 2)} × ${wrap(t[2 * z + 1], w2[2 * z + 1], 2)}`; return terms.join(' + '); };
        xs[at] = say(cx, tx, tp, rs, 10 * K, build, e[at], K === 1 ? 2 : 1); ps[at] = cx.sp;
      }
    }
  }
  const v = new Val(out, R, C, e, xs, ps);
  const fd = s.t ? [arr.dims[1], arr.dims[0]] : arr.dims;
  if (out !== 'row') v.dr = left ? fd[0] ?? null : o.dr;
  if (out !== 'col') v.dc = left ? o.dc : fd[1] ?? null;
  return v;
}
/** A (hidden) times the column b: a call of the job's operator apply. */
function hiddenProduct(cx, nd, s, b) {
  const arr = s.arr, name = arr.name, env = cx.env;
  if (s.t) throw hiddenFault(name, 'it cannot be turned', nd.a.pos);
  if (b.t === 'ident') throw new FrameError(IDENT_USE, nd.b.pos);
  needArith(b, nd.b);
  if (b.holes) throw holeFault(cx, b.holes, cx.half ? cx.half.pos : null); // apply would be handed entries that are not stored
  if (b.t !== 'col' || b.r !== arr.c) throw hiddenFault(name, `it can only multiply a column of ${arr.c} entries, and this is ${describe(b)}`, nd.pos);
  if (cx.P !== env.P) throw hiddenFault(name, 'a product with it runs the job\'s own program apply, which wide cannot hold', nd.pos); // inside wide
  if (cx.dis !== null && cx.dis.has('*')) throw disabledFault('*', nd.pos);
  const op = env.operators && Object.hasOwn(env.operators, 'apply') ? env.operators.apply : null;
  if (!op) throw fault(`This job supplies no apply, so ${name} * … cannot be worked out`, 'no-operator', nd.pos);
  const sig = sigOf(op, 'apply'), qi = sig.all.find((q) => q.kind === 'vec' && q.role === 'in'), qo = sig.all.find((q) => q.kind === 'vec' && q.role !== 'in');
  if (!qi || !qo || sig.all.length !== 2) throw new Error(`Frames: the job's apply should take one column in and give one column out`);
  const n = arr.r, zero = cx.c.zero, xd = new Array(b.r), yd = new Array(n);
  for (let i = 0; i < b.r; i++) xd[i] = [b.e[i]];
  for (let i = 0; i < n; i++) yd[i] = [zero];
  const sub = { arrays: {}, scal: {}, marks: {} };
  sub.arrays[qi.name] = { name: qi.name, kind: 'vec', r: b.r, c: 1, dims: qi.dims.slice(), mask: null, d: xd };
  sub.arrays[qo.name] = { name: qo.name, kind: 'vec', r: n, c: 1, dims: qo.dims.slice(), mask: null, d: yd, unset: allUnset(n, 1) };
  // two arrays of their own (io.overlaps says they share nothing)
  const binds = [qi, qo].map((q) => ({ param: q.name, array: name, part: null, arr: { name: q.name }, rect: { r0: 0, r1: q === qi ? b.r : n, c0: 0, c1: 1 }, flip: false, R: q === qi ? b.r : n, C: 1, written: q === qo, byRef: false, cow: false }));
  const c0 = cx.meter.cycles, it = invoke(env, 'apply', op, sub, { name: 'apply', binds, state: cx.st, env }, null);
  while (!it.next().done);
  const y = sub.arrays[qo.name].d, e = new Array(n);
  for (let i = 0; i < n; i++) e[i] = y[i][0];
  const v = new Val('col', n, 1, e, null, null);
  v.dr = arr.dims[0] ?? null;
  if (cx.res) { const k = cx.meter.cycles - c0; cx.res.note = `apply ran for ${name} × …: ${k} cycle${k === 1 ? '' : 's'}`; }
  return cx.tr ? atoms(v) : v;
}

// ---------- advice a message may give ----------
/**
 * What the job behind a set of tiles offers: tiles.js tilesFor files `() => offeredOf(job, jobs)` under
 * the routines it hands out, so a message can keep to it. Worked out only when a message asks.
 */
export const OFFERS = new WeakMap();
/** What the player's own program may use here; null when not known (then nothing is held back). */
const offersOf = (cx) => (cx.env.own && OFFERS.get(cx.env.routines)?.()) || null;
const offersLoop = (cx, ...kinds) => { const o = offersOf(cx); return !o || kinds.some((x) => o.loops.kinds.includes(x)); };
const offersFunc = (cx, name) => { const o = offersOf(cx); return !o || o.funcs.includes(name); };
const byEntries = (cx) => offersLoop(cx, 'entries', 'rows', 'cols', 'diag');
/** After a column × a column or a row × a row: the products this job allows, else the way without one. */
function turnAdvice(cx) {
  const has = (pair) => cx.products === null || cx.products.includes(pair);
  const ways = [has('row col') && 'a row × a column is a number', has('col row') && 'a column × a row is a whole matrix'].filter(Boolean);
  if (ways.length) return `. Transpose one of them with ᵀ (type '): ${ways.join(', ')}`;
  return byEntries(cx) ? '. In this job, multiply them one entry at a time, in a loop' : '. In this job, multiply numbers only';
}
const productFault = (cx, a, b, pos) => new FrameError(`This job does not offer a ${SHAPE_WORD[a.t]} × a ${SHAPE_WORD[b.t]}${byEntries(cx) ? '. Write it with a loop, one entry at a time' : ''}`, pos);
/** A name read before anything is stored in it: "s holds no number yet. Give it one before the loop, for example s = 0". */
function noNumberFault(cx, name, pos) {
  const inside = cx.within === 'once' ? null : cx.within || (cx.k !== null ? 'loop' : null); // null: steps outside a loop
  const when = !inside ? 'first' : offersLoop(cx, 'once') ? `before the ${inside}` : 'in an earlier step';
  return new FrameError(`${name} holds no number yet. Give it one ${when}, for example ${name} = 0`, pos);
}

/** "here", "next" or "there" in arithmetic; the programs that take it are named only where the job offers them. */
function loneMarkFault(cx, name, pos) {
  const moves = ['swaprows', 'rotaterows'].filter((f) => offersFunc(cx, f));
  const of = (cx.blk && cx.blk.of) || Object.keys(cx.st.arrays)[0] || 'A';
  return new FrameError(`"${name}" alone ${moves.length ? `names a row or column for ${moves.join(' and ')}` : 'is not a number'}. A part is written with its array, as in ${of}.here`, pos);
}
/** An argument that is not an array or a part of one, where the program `fn` wants the array q. */
function argFault(cx, fn, q, a) {
  let t = false, n = a;
  for (;;) { if (n.k === 'paren') n = n.a; else if (n.k === 'tr') { t = !t; n = n.a; } else break; }
  const vec = q.kind === 'vec', arr = n.k === 'ref' && !n.first ? getArr(cx.st, n.name) : undefined;
  if (!arr) {
    const what = a.k === 'ref' && !a.first ? (Object.hasOwn(cx.st.scal, a.name) ? `, and ${a.name} is a number` : `, and no array is called ${a.name}`) : a.k === 'num' ? ', not a number' : ', not a formula';
    return new FrameError(`${fn} wants a ${vec ? 'column' : 'matrix'} for ${q.name}: an array or a part of one${what}`, a.pos);
  }
  const label = refText(n);
  if (!t) return new FrameError(`${fn} takes ${label} without brackets`, a.pos);
  // the transpose of a plain matrix can be stored under a new name first, where the job does not count registers
  const plain = !vec && q.role === 'in' && cx.reg === null && !arr.hidden && !arr.sparse && !arr.marks;
  const T = ['T', 'T2', 'T3'].find((x) => !getArr(cx.st, x)) || 'T4';
  if (arr.mask) return new FrameError(`${fn} cannot take a transposed array${byEntries(cx) ? `. Work with ${label}' in a loop instead` : ''}`, a.pos);
  return new FrameError(`${fn} cannot take a transposed array. Pass ${label} itself${plain ? `, or store its transpose first, as in ${T} = ${label}', and pass ${T}` : ''}`, a.pos);
}

function readRef(cx, nd) {
  const st = cx.st, arr = getArr(st, nd.name);
  if (!arr) {
    if (nd.part || nd.first) throw new FrameError(`No array is called ${nd.name}`, nd.pos);
    if (Object.hasOwn(st.scal, nd.name)) return num1(cx, st.scal[nd.name]);
    if (Object.hasOwn(st.marks, nd.name)) { // a named row marker: to be stored, or handed to swaprows
      const o = new Val('mark', 1, 1, NO_E, null, null);
      o.row = st.marks[nd.name]; o.why = `kept in ${nd.name}`; o.name = nd.name;
      return o;
    }
    if (nd.name === 'identity') return identVal(cx, cx.c.one, cx.tr ? '1' : null, 3);
    if (nd.name === 'here' || nd.name === 'next' || nd.name === 'there') throw loneMarkFault(cx, nd.name, nd.pos);
    throw noNumberFault(cx, nd.name, nd.pos);
  }
  if (nd.first && cx.dis !== null && cx.dis.has('first')) throw disabledFault('first', nd.pos);
  const rect = rectOf(cx, arr, nd);
  if (arr.marks) return markOf(cx, arr, nd, rect);
  if (arr.hidden) {
    if (nd.part || nd.first) throw hiddenFault(arr.name, 'its entries cannot be read', nd.pos);
    const h = new Val('blk', arr.r, arr.c, NO_E, null, null);
    h.hid = arr.name;
    return h;
  }
  if (maskBad(arr.mask, rect)) {
    if (arr.symmetric && cx.half && !nd.first) return halfRead(cx, arr, nd, rect);
    throw storedFault(arr, refText(nd), 'read', nd.pos, nd, cx);
  }
  if (arr.unset && arr.unset.n && anyUnset(arr, rect)) throw unsetFault(arr, refText(nd), rect, nd.pos);
  if (cx.res) cx.res.reads.push({ arr: nd.name, part: nd.part, rect });
  const { r0, r1, c0, c1 } = rect, R = r1 - r0, C = c1 - c0, e = new Array(R * C), d = arr.d;
  for (let i = r0, q = 0; i < r1; i++) { const row = d[i]; for (let j = c0; j < c1; j++) e[q++] = row[j]; }
  const v = nameDims(cx, new Val(shapeOf(cx, arr, nd), R, C, e, null, null), arr, nd);
  v.origin = r0;
  if (arr.sparse && !nd.part && !nd.first) v.sparse = arr.name; // whole: a copy may be stored, nothing else
  return cx.tr ? atoms(v) : v;
}

function needArith(v, nd) {
  if (v.hid) throw hiddenFault(v.hid, 'it cannot be used in arithmetic or copied', nd.pos);
  if (v.sparse) throw new FrameError(sparseUse(v.sparse), nd.pos);
  if (v.t === 'mark') throw new FrameError(`${v.name ? `${v.name} is a row marker. It` : 'A row marker'} names a row for swaprows, and cannot be used in arithmetic`, nd.pos);
  if (v.t === 'ident') throw new FrameError(IDENT_USE, nd.pos);
}
// identity (REQUESTS N17): a value { t: 'ident', r: 0, c: 0, e: [s] } stands for s·I, sized by what it meets.
// It may be scaled by a number (free: s is 1 or −1 times that number), stored whole, or added to or taken
// from a square block, which touches only the diagonal. Anything else is the one fault IDENT_USE.
const IDENT_USE = 'identity can be stored whole into a square matrix, as in Q = identity, or a multiple of it added to or taken from a square matrix, as in F = A - mu * identity';
function identVal(cx, s, x, p) {
  const v = new Val('ident', 0, 0, [s], null, null);
  if (cx.tr) { v.x = [x]; v.p = [p]; }
  return v;
}
/** s·identity with a block (+, −) or a number (×); every other use faults. */
function identArith(cx, nd, a, b) {
  const op = nd.op, I = a.t === 'ident' ? a : b, other = I === a ? b : a;
  if (cx.dis !== null && cx.dis.has(op)) throw disabledFault(op, nd.pos);
  if (op === '*' && other.t === 'num') { // the scale is ±1 here, or the product would need a rounding
    const s = I.e[0], one = fp.cmp(fp.abs(s), cx.c.one) === 0;
    if (!one) throw new FrameError(IDENT_USE, nd.pos);
    const neg = s.m < 0, r = neg ? fp.neg(other.e[0]) : other.e[0];
    return identVal(cx, r, cx.tr ? (neg ? `−${wrap(other.x[0], other.p[0], 3)}` : other.x[0]) : null, cx.tr ? (neg ? 0 : other.p[0]) : 3);
  }
  if ((op !== '+' && op !== '-') || other.t === 'ident') throw new FrameError(IDENT_USE, (other.t === 'ident' ? nd : I === a ? nd.a : nd.b).pos);
  if (other.t !== 'blk' || other.r !== other.c) throw new FrameError(`identity is added to or taken from a square matrix, and this is ${describe(other)}`, (other === a ? nd.a : nd.b).pos);
  const n = other.r, s = I.e[0], left = I === a, flip = left && op === '-'; // s·I − M: the other entries change sign
  // a half-stored target (as in arith): only its kept entries are worked out; the half not stored stays null
  const keep = halfShaped(cx, 'blk', n, n) ? cx.half.keep : null;
  if (keep === null && other.holes) throw holeFault(cx, other.holes, cx.half ? cx.half.pos : null);
  let m = 0; // diagonal entries worked out
  for (let i = 0; i < n; i++) if (keep === null || keep[i * n + i]) m++;
  cx.meter.charge(m * cx.costs[op]);
  const F = cx.F, P = cx.P, f = op === '+' ? F.add : F.sub, hook = cx.op, me = other.e, e = new Array(n * n);
  for (let q = 0; q < n * n; q++) {
    if (keep !== null && !keep[q]) { e[q] = null; continue; }
    if (me[q] === null) throw holeFault(cx, other.holes, cx.half ? cx.half.pos : null);
    e[q] = flip ? fp.neg(me[q]) : me[q];
  }
  for (let i = 0; i < n; i++) {
    const q = i * n + i;
    if (e[q] === null) continue;
    const x = left ? s : me[q], y = left ? me[q] : s;
    e[q] = f(x, y, P);
    if (hook !== null) hook(op, x, y, e[q]);
  }
  const o = new Val('blk', n, n, e, null, null);
  o.dr = other.dr; o.dc = other.dc;
  if (keep !== null) o.holes = cx.half.arr.name;
  if (cx.tr) {
    const [sep, ma, mb, pr] = OP_TEXT[op], x = new Array(n * n), xp = new Array(n * n);
    const build = (t, w) => `${wrap(t[0], w[0], ma)}${sep}${wrap(t[1], w[1], mb)}`;
    for (let q = 0; q < n * n; q++) {
      if (e[q] === null) { x[q] = ''; xp[q] = 3; } else if (q % (n + 1) === 0) {
        const [ta, pa, ra] = left ? [I.x[0], I.p[0], s] : [other.x[q], other.p[q], me[q]], [tb, pb, rb] = left ? [other.x[q], other.p[q], me[q]] : [I.x[0], I.p[0], s];
        x[q] = say(cx, [ta, tb], [pa, pb], [ra, rb], sep.length + 4, build, e[q], pr); xp[q] = cx.sp;
      } else if (flip) { x[q] = say1(cx, other, q, 3, (t, w) => `−${wrap(t, w, 3)}`, e[q], 0); xp[q] = cx.sp; } else { x[q] = other.x[q]; xp[q] = other.p[q]; }
    }
    o.x = x; o.p = xp;
  }
  return o;
}
const TURN = { num: 'num', col: 'row', row: 'col', blk: 'blk' };

function ev(cx, nd) {
  switch (nd.k) {
    case 'num':
      if (nd.rp !== cx.env.P) { nd.real = fp.fromString(nd.v, cx.env.P); nd.rp = cx.env.P; } // P digits, also inside wide
      return num1(cx, nd.real);
    case 'ref': return readRef(cx, nd);
    case 'paren': {
      const v = ev(cx, nd.a);
      if (!cx.tr || !v.x) return v;
      const n = v.e.length, x = new Array(n), p = new Array(n);
      for (let i = 0; i < n; i++) { if (v.e[i] === null) { x[i] = ''; p[i] = 3; continue; } x[i] = say1(cx, v, i, 2, (s, q) => wrap(s, q, 3), v.e[i], 3); p[i] = cx.sp; }
      const o = new Val(v.t, v.r, v.c, v.e, x, p);
      o.origin = v.origin; o.dr = v.dr; o.dc = v.dc;
      if (v.holes) o.holes = v.holes;
      if (v.sparse) o.sparse = v.sparse;
      return o;
    }
    case 'neg': {
      const v = ev(cx, nd.a);
      if (v.t === 'ident') return identVal(cx, fp.neg(v.e[0]), cx.tr ? `−${wrap(v.x[0], v.p[0], 3)}` : null, 0);
      needArith(v, nd);
      const n = v.e.length, e = new Array(n);
      for (let i = 0; i < n; i++) e[i] = v.e[i] === null ? null : fp.neg(v.e[i]);
      const o = new Val(v.t, v.r, v.c, e, null, null);
      o.dr = v.dr; o.dc = v.dc;
      if (v.holes) o.holes = v.holes;
      if (cx.tr) {
        o.x = new Array(n); o.p = new Array(n);
        for (let i = 0; i < n; i++) { if (e[i] === null) { o.x[i] = ''; o.p[i] = 3; continue; } o.x[i] = say1(cx, v, i, 3, (s, q) => `−${wrap(s, q, 3)}`, e[i], 0); o.p[i] = cx.sp; }
      }
      return o;
    }
    case 'tr': {
      const v = ev(cx, nd.a);
      if (v.hid) throw hiddenFault(v.hid, 'it cannot be turned', nd.pos);
      needArith(v, nd);
      const t = TURN[v.t];
      if (v.r === 1 || v.c === 1) { const o = new Val(t, v.c, v.r, v.e, v.x, v.p); o.dr = v.dc; o.dc = v.dr; if (v.holes) o.holes = v.holes; return o; } // same order row-major
      const R = v.c, C = v.r, n = R * C, e = new Array(n);
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) e[i * C + j] = v.e[j * R + i];
      const o = new Val(t, R, C, e, null, null);
      o.dr = v.dc; o.dc = v.dr;
      if (v.holes) o.holes = v.holes;
      if (cx.tr) {
        o.x = new Array(n); o.p = new Array(n);
        for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { o.x[i * C + j] = v.x[j * R + i]; o.p[i * C + j] = v.p[j * R + i]; }
      }
      return o;
    }
    case 'bin': {
      if (nd.op === '*') { // a product with a sparse or hidden matrix whole never copies its entries
        const sa = specialOf(cx, nd.a);
        if (sa) return sa.arr.hidden ? hiddenProduct(cx, nd, sa, ev(cx, nd.b)) : sparseProduct(cx, nd, sa, ev(cx, nd.b), true);
        const sb = specialOf(cx, nd.b);
        if (sb) {
          const a = ev(cx, nd.a);
          if (sb.arr.hidden) throw hiddenFault(sb.arr.name, `${describe(a)} × ${sb.arr.name} cannot be worked out`, nd.pos);
          return sparseProduct(cx, nd, sb, a, false);
        }
      }
      return binary(cx, nd, ev(cx, nd.a), ev(cx, nd.b));
    }
    case 'call': return callFn(cx, nd);
    default: throw new FrameError('This cannot be worked out', nd.pos);
  }
}

const OP_TEXT = { '+': [' + ', 1, 1, 1], '-': [' − ', 1, 2, 1], '*': [' × ', 2, 2, 2], '/': [' / ', 2, 3, 2] };
/** Elementwise a op b into t r × c; a one-number side is spread over the other. */
function arith(cx, op, a, b, t, r, c) {
  const n = r * c, ae = a.e, be = b.e, da = ae.length === 1 ? 0 : 1, db = be.length === 1 ? 0 : 1;
  const keep = halfShaped(cx, t, r, c) ? cx.half.keep : null; // half-stored target: its kept entries only
  if (keep === null && (a.holes || b.holes)) throw holeFault(cx, a.holes || b.holes, cx.half ? cx.half.pos : null);
  cx.meter.charge((keep === null ? n : cx.half.n) * cx.costs[op]);
  const F = cx.F, P = cx.P, f = op === '+' ? F.add : op === '-' ? F.sub : op === '*' ? F.mul : F.div;
  const e = new Array(n), hook = cx.op;
  if (keep !== null) for (let i = 0, ia = 0, ib = 0; i < n; i++, ia += da, ib += db) {
    if (!keep[i]) { e[i] = null; continue; }
    const x = ae[ia], y = be[ib];
    if (x === null || y === null) throw holeFault(cx, a.holes || b.holes, cx.half.pos);
    e[i] = f(x, y, P); if (hook !== null) hook(op, x, y, e[i]);
  }
  else if (hook === null) for (let i = 0, ia = 0, ib = 0; i < n; i++, ia += da, ib += db) e[i] = f(ae[ia], be[ib], P);
  else for (let i = 0, ia = 0, ib = 0; i < n; i++, ia += da, ib += db) { const v = f(ae[ia], be[ib], P); e[i] = v; hook(op, ae[ia], be[ib], v); }
  const o = new Val(t, r, c, e, null, null);
  if (t !== 'num') { // elementwise: the left side's dimension names, else the right side's
    o.dr = a.t !== 'num' && a.dr !== null ? a.dr : b.t !== 'num' ? b.dr : null;
    o.dc = a.t !== 'num' && a.dc !== null ? a.dc : b.t !== 'num' ? b.dc : null;
  }
  if (keep !== null) o.holes = cx.half.arr.name;
  if (cx.tr) {
    const [sep, ma, mb, p] = OP_TEXT[op], x = new Array(n), xp = new Array(n);
    const build = (t, q) => `${wrap(t[0], q[0], ma)}${sep}${wrap(t[1], q[1], mb)}`;
    for (let i = 0, ia = 0, ib = 0; i < n; i++, ia += da, ib += db) {
      if (e[i] === null) { x[i] = ''; xp[i] = 3; continue; }
      x[i] = say(cx, [a.x[ia], b.x[ib]], [a.p[ia], b.p[ib]], [ae[ia], be[ib]], sep.length + 4, build, e[i], p);
      xp[i] = cx.sp;
    }
    o.x = x; o.p = xp;
  }
  return o;
}
/** a (R × K) times b (K × C): each entry is K products and K − 1 additions, in order. */
function product(cx, a, b, t) {
  const R = a.r, K = a.c, C = b.c, costs = cx.costs;
  if (a.holes || b.holes) throw holeFault(cx, a.holes || b.holes, cx.half ? cx.half.pos : null);
  const keep = halfShaped(cx, t, R, C) ? cx.half.keep : null; // half-stored target: its kept entries only
  cx.meter.charge((keep === null ? R * C : cx.half.n) * (K * costs['*'] + (K > 0 ? K - 1 : 0) * costs['+']));
  const ae = a.e, be = b.e, P = cx.P, mul = cx.F.mul, add = cx.F.add, e = new Array(R * C), hook = cx.op;
  if (K === 0) { e.fill(cx.c.zero); if (keep !== null) for (let o = 0; o < R * C; o++) if (!keep[o]) e[o] = null; }
  else if (keep !== null) {
    for (let i = 0, o = 0; i < R; i++) for (let j = 0; j < C; j++, o++) {
      if (!keep[o]) { e[o] = null; continue; }
      let acc = null;
      for (let q = 0; q < K; q++) {
        const x = ae[i * K + q], y = be[q * C + j], m = mul(x, y, P);
        if (hook !== null) hook('*', x, y, m);
        if (acc === null) acc = m; else { const s = add(acc, m, P); if (hook !== null) hook('+', acc, m, s); acc = s; }
      }
      e[o] = acc;
    }
  } else if (hook === null) {
    for (let i = 0, o = 0; i < R; i++) {
      const base = i * K;
      for (let j = 0; j < C; j++) {
        let acc = mul(ae[base], be[j], P);
        for (let q = 1, bi = C + j; q < K; q++, bi += C) acc = add(acc, mul(ae[base + q], be[bi], P), P);
        e[o++] = acc;
      }
    }
  } else {
    for (let i = 0, o = 0; i < R; i++) {
      for (let j = 0; j < C; j++) {
        let acc = null;
        for (let q = 0; q < K; q++) {
          const x = ae[i * K + q], y = be[q * C + j], m = mul(x, y, P);
          hook('*', x, y, m);
          if (acc === null) acc = m; else { const s = add(acc, m, P); hook('+', acc, m, s); acc = s; }
        }
        e[o++] = acc;
      }
    }
  }
  const v = new Val(t, R, C, e, null, null);
  if (t !== 'num') { v.dr = a.dr; v.dc = b.dc; } // rows from the left, columns from the right
  if (keep !== null) v.holes = cx.half.arr.name;
  if (cx.tr) {
    const x = new Array(R * C), p = new Array(R * C);
    // operands of an entry: a's row i and b's column j, interleaved (a, b, a, b, …)
    const build = (t, w) => {
      const terms = new Array(K);
      for (let q = 0; q < K; q++) terms[q] = `${wrap(t[2 * q], w[2 * q], 2)} × ${wrap(t[2 * q + 1], w[2 * q + 1], 2)}`;
      return terms.join(' + ');
    };
    for (let i = 0, o = 0; i < R; i++) for (let j = 0; j < C; j++, o++) {
      if (e[o] === null) { x[o] = ''; p[o] = 3; continue; }
      if (K === 0) { x[o] = '0'; p[o] = 3; continue; }
      const xs = new Array(2 * K), ps = new Array(2 * K), rs = new Array(2 * K);
      for (let q = 0; q < K; q++) {
        const ia = i * K + q, ib = q * C + j;
        xs[2 * q] = a.x[ia]; ps[2 * q] = a.p[ia]; rs[2 * q] = ae[ia];
        xs[2 * q + 1] = b.x[ib]; ps[2 * q + 1] = b.p[ib]; rs[2 * q + 1] = be[ib];
      }
      x[o] = say(cx, xs, ps, rs, 10 * K, build, e[o], K === 1 ? 2 : 1); p[o] = cx.sp;
    }
    v.x = x; v.p = p;
  }
  return v;
}

function binary(cx, nd, a, b) {
  if (a.t !== 'ident') needArith(a, nd.a); // the other side first: a hidden, sparse or marker beside identity faults as itself
  if (b.t !== 'ident') needArith(b, nd.b);
  if (a.t === 'ident' || b.t === 'ident') return identArith(cx, nd, a, b);
  const op = nd.op;
  if (cx.dis !== null && cx.dis.has(op)) throw disabledFault(op, nd.pos);
  if (op === '+' || op === '-') {
    if (a.t !== b.t) throw new FrameError(op === '+' ? `${cap(describe(b))} cannot be added to ${describe(a)}` : `${cap(describe(b))} cannot be subtracted from ${describe(a)}`, nd.pos);
    if (a.r !== b.r || a.c !== b.c) throw new FrameError(`The two sides of "${op === '-' ? '−' : '+'}" differ in size: ${describe(a)} and ${describe(b)}`, nd.pos);
    return arith(cx, op, a, b, a.t, a.r, a.c);
  }
  if (op === '/') {
    if (b.t !== 'num') throw new FrameError(`Division is by a number only, and this divides by ${describe(b)}`, nd.pos);
    if (b.e[0].m === 0) throw new FrameError(nd.b.k === 'num' ? 'Division by zero' : `Division by zero: ${srcOf(cx, nd.b)} is 0`, nd.pos, 'arithmetic');
    return arith(cx, '/', a, b, a.t, a.r, a.c);
  }
  if (a.t === 'num') return arith(cx, '*', a, b, b.t, b.r, b.c);
  if (b.t === 'num') return arith(cx, '*', a, b, a.t, a.r, a.c);
  const pair = `${a.t} ${b.t}`;
  const out = { 'row col': 'num', 'col row': 'blk', 'blk col': 'col', 'row blk': 'row', 'blk blk': 'blk' }[pair];
  if (!out) {
    throw new FrameError(`${cap(describe(a))} times ${describe(b)} is not defined${a.t === b.t ? turnAdvice(cx) : ''}`, nd.pos);
  }
  if (cx.products !== null && !cx.products.includes(pair)) throw productFault(cx, a, b, nd.pos);
  if (a.c !== b.r) throw new FrameError(`${cap(describe(a))} cannot multiply ${describe(b)}: ${a.c} against ${b.r} entries`, nd.pos);
  if (a.c > 1 && cx.dis !== null && cx.dis.has('+')) throw disabledFault('+', nd.pos);
  return product(cx, a, b, out);
}

function callFn(cx, nd) {
  const fn = nd.fl || nd.fn.toLowerCase();
  if (!(nd.builtin ?? FUNCS.includes(fn))) {
    const outs = cx.results && cx.results.get(nd);
    if (!outs) throw new Error(`Frames: the result of ${nd.fn} is missing (the step was not prepared)`);
    return num1(cx, outs[0]);
  }
  if (cx.dis !== null && cx.dis.has(fn)) throw disabledFault(fn, nd.pos);
  if (fn === 'wide') return wideOf(cx, nd);
  const one = () => {
    if (nd.args.length !== 1) throw new FrameError(`${fn} takes one quantity`, nd.pos);
    const v = ev(cx, nd.args[0]); needArith(v, nd);
    return v;
  };
  const P = cx.P;
  switch (fn) {
    case 'abs': {
      const v = one(), n = v.e.length, e = new Array(n);
      for (let i = 0; i < n; i++) e[i] = v.e[i] === null ? null : fp.abs(v.e[i]);
      const o = new Val(v.t, v.r, v.c, e, null, null);
      o.origin = v.origin; o.dr = v.dr; o.dc = v.dc;
      if (v.holes) o.holes = v.holes;
      if (cx.tr) { o.x = new Array(n); o.p = new Array(n); for (let i = 0; i < n; i++) { if (e[i] === null) { o.x[i] = ''; o.p[i] = 3; continue; } o.x[i] = say1(cx, v, i, 2, (s) => `|${s}|`, e[i], 3); o.p[i] = cx.sp; } }
      return o;
    }
    case 'sign': { // as on the game's machine, zero takes the positive sign
      const v = one(), n = v.e.length, e = new Array(n);
      for (let i = 0; i < n; i++) e[i] = v.e[i] === null ? null : v.e[i].m < 0 ? cx.c.minus : cx.c.one;
      const o = new Val(v.t, v.r, v.c, e, null, null);
      o.dr = v.dr; o.dc = v.dc;
      if (v.holes) o.holes = v.holes;
      if (cx.tr) { o.x = new Array(n); o.p = new Array(n); for (let i = 0; i < n; i++) { if (e[i] === null) { o.x[i] = ''; o.p[i] = 3; continue; } o.x[i] = say1(cx, v, i, 6, (s) => `sign(${s})`, e[i], 3); o.p[i] = cx.sp; } }
      return o;
    }
    case 'sqrt': {
      const v = one(), n = v.e.length;
      let m = 0; // entries worked out (a half-stored target's missing half is not)
      for (let i = 0; i < n; i++) if (v.e[i] !== null) { m++; if (v.e[i].m < 0) throw new FrameError(`Square root of a negative number: ${srcOf(cx, nd.args[0])} is ${fp.toText(v.e[i])}`, nd.pos, 'arithmetic'); }
      cx.meter.charge(m * cx.costs.sqrt);
      const e = new Array(n), sq = cx.F.sqrt, hook = cx.op;
      for (let i = 0; i < n; i++) { if (v.e[i] === null) { e[i] = null; continue; } e[i] = sq(v.e[i], P); if (hook !== null) hook('sqrt', v.e[i], null, e[i]); }
      const o = new Val(v.t, v.r, v.c, e, null, null);
      o.dr = v.dr; o.dc = v.dc;
      if (v.holes) o.holes = v.holes;
      if (cx.tr) { o.x = new Array(n); o.p = new Array(n); for (let i = 0; i < n; i++) { if (e[i] === null) { o.x[i] = ''; o.p[i] = 3; continue; } o.x[i] = say1(cx, v, i, 3, (s, q) => `√${wrap(s, q, 3)}`, e[i], 3); o.p[i] = cx.sp; } }
      return o;
    }
    case 'max': {
      const v = one(), n = v.e.length;
      if (v.holes) throw holeFault(cx, v.holes, nd.pos);
      if (!n) throw new FrameError('max of an empty part: there is nothing to choose from', nd.pos);
      cx.meter.charge((n - 1) * cx.costs.compare);
      let best = 0;
      for (let i = 1; i < n; i++) if (fp.cmp(v.e[i], v.e[best]) > 0) best = i;
      const o = new Val('num', 1, 1, [v.e[best]], null, null);
      if (cx.tr) { o.x = [say(cx, v.x, v.p, v.e, 5 + 2 * n, (t) => `max(${t.join(', ')})`, v.e[best], 3)]; o.p = [cx.sp]; }
      return o;
    }
    case 'argmax': {
      const v = one();
      if (v.holes) throw holeFault(cx, v.holes, nd.pos);
      if (v.t !== 'col' || v.origin < 0) throw new FrameError('argmax picks a row, so it needs a column of an array, such as abs(A.hereDown)', nd.pos);
      if (!v.r) throw new FrameError('argmax of an empty part: there is nothing to choose from', nd.pos);
      cx.meter.charge((v.r - 1) * cx.costs.compare);
      let best = 0;
      for (let i = 1; i < v.r; i++) if (fp.cmp(v.e[i], v.e[best]) > 0) best = i;
      const o = new Val('mark', 1, 1, NO_E, null, null);
      o.row = v.origin + best;
      if (cx.tr) { const w = say(cx, v.x, v.p, v.e, 11 + 2 * v.r, (t) => `largest of ${t.join(', ')}`, v.e[best], 3); o.why = w.startsWith('largest of ') ? w : `largest of ${v.r} entries, ${w}`; }
      return o;
    }
    default: throw new FrameError(`${nd.fn} does not give a quantity: write it as a step of its own`, nd.pos);
  }
}

/**
 * wide(f) (REQUESTS N11): the formula f worked out keeping twice the machine's digits (2P), each entry
 * rounded once to P as wide hands it back. Numbers read in (memory, numbers written in the step) keep
 * their P digits; each operation costs what it costs outside. The tape's hook gets a fifth argument,
 * true, for the operations inside; the shadow follows them as everywhere (fp keeps it through round).
 * checkWide (parsing) has made sure f calls no program and holds no other wide.
 */
function wideOf(cx, nd) {
  const P = cx.P, W = 2 * P;
  if (W > fp.MAX_P) throw new FrameError(`wide needs twice this machine's ${P} digits, and works only on machines of at most ${fp.MAX_P / 2} digits`, nd.pos);
  const F = cx.F, hook = cx.op;
  cx.P = W; cx.F = W <= fp.MAX_FAST_P ? fp.fast : fp.big;
  if (hook !== null) cx.op = (op, a, b, r) => hook(op, a, b, r, true);
  let v;
  try { v = ev(cx, nd.args[0]); } finally { cx.P = P; cx.F = F; cx.op = hook; }
  needArith(v, nd.args[0]);
  const n = v.e.length, e = new Array(n);
  for (let i = 0; i < n; i++) e[i] = v.e[i] === null ? null : fp.round(v.e[i], P); // null: the half of a half-stored target not worked out
  const o = new Val(v.t, v.r, v.c, e, null, null);
  o.origin = v.origin; o.dr = v.dr; o.dc = v.dc;
  if (v.holes) o.holes = v.holes;
  if (cx.tr) { // the rounding shows: wide(1.234 − 0.6170 × 2.000 = -0.00600000 → -0.006000)
    o.x = new Array(n); o.p = new Array(n);
    for (let i = 0; i < n; i++) {
      if (e[i] === null) { o.x[i] = ''; o.p[i] = 3; continue; }
      const wt = fp.toText(v.e[i]), rt = fp.toText(e[i]);
      o.x[i] = say1(cx, v, i, 12 + wt.length + rt.length, (s) => `wide(${s === wt ? '' : `${s} = `}${wt} → ${rt})`, e[i], 3); o.p[i] = cx.sp;
    }
  }
  return o;
}

function identity(cx, R, C, s = cx.c.one) {
  const e = new Array(R * C);
  for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++) e[q++] = i === j ? s : cx.c.zero;
  const v = new Val('blk', R, C, e, null, null);
  return cx.tr ? atoms(v) : v;
}

/**
 * A temporary (DESIGN §4): a column or matrix value stored with "=" into a name not yet used, or whole
 * into a temporary (which then takes the value's size). It is an array of the routine run that made it,
 * marked temp: true, with the dimension names of the value (null where the value is cut from a part).
 */
function makeTemp(cx, tgt, v, nd, old) {
  const st = cx.st, name = tgt.name;
  if (v.t === 'row') throw new FrameError(`A temporary is a column or a matrix, and this is ${describe(v)}: turn it with ' first, as in ${name} = (…)'`, nd.pos);
  if (v.t === 'ident') throw new FrameError(`identity has no size of its own: store it into a square matrix, as in Q = identity`, nd.pos);
  if (v.hid) throw hiddenFault(v.hid, 'it cannot be copied', nd.pos);
  if (!old) {
    if (Object.hasOwn(st.scal, name) || Object.hasOwn(st.marks, name)) throw new FrameError(`${name} already holds ${Object.hasOwn(st.scal, name) ? 'a number' : 'a row marker'}, so it cannot become ${describe(v)}. A temporary needs a name not yet used`, nd.pos);
  }
  holdTemp(cx, name, v.r * v.c, v, tgt.pos); // registers: a temporary holds its entries
  const vec = v.t === 'col', R = v.r, C = v.c, e = v.e, d = new Array(R);
  for (let i = 0, q = 0; i < R; i++) { const row = new Array(C); for (let j = 0; j < C; j++) row[j] = e[q++]; d[i] = row; }
  st.arrays[name] = { name, kind: vec ? 'vec' : 'mat', r: R, c: C, dims: vec ? [v.dr] : [v.dr, v.dc], mask: null, d, temp: true };
  const res = cx.res;
  if (res) {
    for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++, q++) res.explain[`${name}:${i}:${j}`] = v.x[q];
    res.writes.push({ arr: name, part: null, rect: { r0: 0, r1: R, c0: 0, c1: C } });
    res.shape = { t: v.t, r: R, c: C };
    const size = old && (old.r !== R || old.c !== C) ? `${name} now holds ${describe(v)}` : old ? '' : `${name} is a temporary: ${describe(v)}`;
    if (size) res.note = res.note ? `${res.note} · ${size}` : size;
  }
}

function assign(cx, tgt, v, nd, op) {
  const st = cx.st, res = cx.res, arr = getArr(st, tgt.name);
  if (!arr) {
    if (tgt.part || tgt.first) throw new FrameError(`No array is called ${tgt.name}`, tgt.pos);
    if (RESERVED.includes(tgt.name.toLowerCase())) throw new FrameError(`${tgt.name} is a word of the language and cannot be a variable`, tgt.pos);
    if (v.t === 'mark') {
      if (!Object.hasOwn(st.marks, tgt.name) && !Object.hasOwn(st.scal, tgt.name)) newName(cx, tgt.name, tgt.pos);
      st.marks[tgt.name] = v.row;
      if (Object.hasOwn(st.scal, tgt.name)) delete st.scal[tgt.name];
      if (res) { res.shape = { t: 'mark', r: 1, c: 1 }; res.note = `${tgt.name} marks row ${v.row + 1} (${v.why})`; }
      return;
    }
    if (v.t !== 'num') { makeTemp(cx, tgt, v, nd, null); return; }
    if (!Object.hasOwn(st.scal, tgt.name) && !Object.hasOwn(st.marks, tgt.name)) newName(cx, tgt.name, tgt.pos);
    st.scal[tgt.name] = v.e[0];
    if (Object.hasOwn(st.marks, tgt.name)) delete st.marks[tgt.name];
    if (res) {
      res.shape = { t: 'num', r: 1, c: 1 };
      const note = `${tgt.name} = ${v.x[0]}${v.p[0] < 3 ? ' = ' + fp.toText(v.e[0]) : ''}`;
      res.note = res.note && !res.note.includes(' ran: ') ? `${res.note}, ${note}` : res.note ? `${res.note} · ${note}` : note;
    }
    return;
  }
  if (arr.hidden) throw hiddenFault(arr.name, 'nothing can be stored into it', tgt.pos);
  // "=" of a column or matrix into a whole temporary makes it anew (it may change size and names).
  if (arr.temp && op === '=' && !tgt.part && !tgt.first && v.t !== 'num' && v.t !== 'ident' && v.t !== 'mark') { makeTemp(cx, tgt, v, nd, arr); return; }
  if (arr.marks) { putMark(cx, arr, tgt, v, nd); return; }
  if (v.t === 'mark') throw new FrameError(`${tgt.name} holds numbers, and ${v.name ? `${v.name} is a row marker` : 'the right side is a row marker'}. Only a name or a column of row markers can keep a row marker`, nd.pos);
  const rect = rectOf(cx, arr, tgt), half = cx.half && cx.half.arr === arr ? cx.half : null; // half: only the kept entries are written
  if (!half && maskBad(arr.mask, rect)) throw storedFault(arr, refText(tgt), 'written', tgt.pos, tgt, cx);
  const tshape = shapeOf(cx, arr, tgt);
  const { r0, c0 } = rect, R = rect.r1 - r0, C = rect.c1 - c0;
  if (v.t === 'ident') {
    if (tgt.part || tgt.first || arr.kind !== 'mat' || arr.r !== arr.c) throw new FrameError(IDENT_USE, nd.pos);
    v = identity(cx, R, C, v.e[0]);
  }
  if (v.sparse && op === '=') v.sparse = null; // a whole sparse matrix may be copied into another
  needArith(v, nd.expr || nd);
  const spread = v.t === 'num' && tshape !== 'num' && op === '=';
  if (!spread && (v.t !== tshape || v.r !== R || v.c !== C)) throw new FrameError(`${refText(tgt)} is ${describe({ t: tshape, r: R, c: C })}, and the right side is ${describe(v)}`, nd.pos);
  if (arr.sparse) for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++, q++) patternCheck(arr, r0 + i, c0 + j, v.e[spread ? 0 : q], nd.pos);
  if (arr.cow) ownArray(arr);
  const e = v.e, d = arr.d;
  if (half) {
    const keep = half.keep;
    for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++, q++) {
      if (!keep[q]) continue;
      const x = e[spread ? 0 : q];
      if (x === null) throw holeFault(cx, v.holes || arr.name, nd.pos);
      d[r0 + i][c0 + j] = x;
      if (arr.unset && arr.unset.n) markSet(arr, { r0: r0 + i, r1: r0 + i + 1, c0: c0 + j, c1: c0 + j + 1 });
      if (res) res.explain[`${tgt.name}:${r0 + i}:${c0 + j}`] = v.x[spread ? 0 : q];
    }
    if (res) { res.writes.push({ arr: tgt.name, part: tgt.part, rect, half: arr.mask }); res.shape = { t: spread ? tshape : v.t, r: R, c: C }; }
    return;
  }
  if (arr.unset && arr.unset.n) markSet(arr, rect);
  if (spread) { const x = e[0]; for (let i = 0; i < R; i++) { const row = d[r0 + i]; for (let j = 0; j < C; j++) row[c0 + j] = x; } }
  else for (let i = 0, q = 0; i < R; i++) { const row = d[r0 + i]; for (let j = 0; j < C; j++) row[c0 + j] = e[q++]; }
  if (res) {
    for (let i = 0, q = 0; i < R; i++) for (let j = 0; j < C; j++, q++) res.explain[`${tgt.name}:${r0 + i}:${c0 + j}`] = v.x[spread ? 0 : q];
    res.writes.push({ arr: tgt.name, part: tgt.part, rect });
    res.shape = { t: spread ? tshape : v.t, r: R, c: C };
  }
}

function store(cx, nd) {
  if (nd.targets.length > 1) {
    const outs = cx.results.get(nd.expr);
    nd.targets.forEach((t, i) => assign(cx, t, num1(cx, outs[i]), nd, '='));
    return;
  }
  const tgt = nd.target, h = halfOf(cx, tgt), ta = getArr(cx.st, tgt.name);
  if (ta && ta.hidden) throw hiddenFault(ta.name, 'nothing can be stored into it', tgt.pos);
  if (h) { h.pos = nd.pos; cx.half = h; }
  try {
    if (nd.op === '=') { assign(cx, tgt, loopMark(cx, nd) || ev(cx, nd.expr), nd, '='); return; }
    const bin = nd.bin || { k: 'bin', op: nd.op[0], pos: nd.pos, a: tgt, b: nd.expr };
    assign(cx, tgt, binary(cx, bin, readRef(cx, tgt), ev(cx, nd.expr)), nd, nd.op);
  } finally { if (h) cx.half = null; }
}
/** "p.here = here" (or next) into a column of row markers: the loop's current (following) row as a marker. */
function loopMark(cx, nd) {
  const x = nd.expr;
  if (x.k !== 'ref' || x.part || x.first || (x.name !== 'here' && x.name !== 'next') || getArr(cx.st, x.name)) return null;
  const arr = getArr(cx.st, nd.target.name);
  if (!arr || !arr.marks) return null;
  if (cx.k === null) throw new FrameError(`"${x.name}" is the ${x.name === 'here' ? 'current' : 'following'} row of a loop, and exists only inside one`, x.pos);
  const o = new Val('mark', 1, 1, NO_E, null, null);
  o.row = x.name === 'here' ? cx.k : cx.k + 1; o.why = `the ${x.name === 'here' ? 'current' : 'following'} row of the loop`;
  return o;
}

/** The two rows (or columns) and the leading arrays of swaprows / rotaterows / rotatecols. */
function lineArgs(cx, c, count, what, example) {
  const st = cx.st, arrs = [], lines = [];
  const fail = () => new FrameError(`${c.fn} takes arrays, then two ${what}s${count > 2 ? ', then two numbers' : ''}, as in ${example}`, c.pos);
  let i = 0;
  for (; i < c.args.length; i++) {
    const a = c.args[i], ma = a.k === 'ref' && (a.part || a.first) ? getArr(st, a.name) : undefined;
    if (ma && ma.marks) { // p.here: the row kept in one entry of a column of row markers
      if (a.first && cx.dis !== null && cx.dis.has('first')) throw disabledFault('first', a.pos);
      lines.push(markOf(cx, ma, a, rectOf(cx, ma, a)).row);
      if (lines.length === 2) { i++; break; }
      continue;
    }
    if (a.k !== 'ref' || a.part || a.first) break;
    if (getArr(st, a.name)) { if (lines.length) throw fail(); arrs.push(a); }
    else if (a.name === 'there') { // the second row of a loop over pairs
      if (cx.k2 === null) throw new FrameError(`"there" is the second ${what} of a loop over pairs, and exists only inside one`, a.pos);
      lines.push(cx.k2);
    } else if (a.name === 'here' || a.name === 'next') {
      if (cx.k === null) throw new FrameError(`"${a.name}" is the ${a.name === 'here' ? 'current' : 'following'} ${what} of a loop, and exists only inside one`, a.pos);
      if (a.name === 'next' && cx.k2 !== null) throw new FrameError(`"next" has no meaning in a loop over pairs: its two ${what}s are here and there`, a.pos);
      lines.push(a.name === 'here' ? cx.k : cx.k + 1);
    } else if (Object.hasOwn(st.marks, a.name)) lines.push(st.marks[a.name]);
    else if (lines.length < 2) throw new FrameError(`${a.name} is neither an array nor a ${what} marker`, a.pos);
    else break;
    if (lines.length === 2) { i++; break; }
  }
  const rest = c.args.slice(i);
  if (lines.length !== 2 || !arrs.length || rest.length !== count - 2) throw fail();
  return { arrs, lines, rest };
}
function act(cx, nd) {
  const c = nd.call, fn = c.fl || c.fn.toLowerCase(), st = cx.st, res = cx.res;
  if (!(c.builtin ?? FUNCS.includes(fn))) return; // a program run in phase 1; it gives no number (checked there)
  if (cx.dis !== null && cx.dis.has(fn)) throw disabledFault(fn, c.pos);
  if (fn === 'swaprows') {
    const { arrs, lines: [r1, r2] } = lineArgs(cx, c, 2, 'row', 'swaprows(A, b, here, p)');
    for (const a of arrs) {
      const arr = st.arrays[a.name];
      if (arr.hidden) throw hiddenFault(a.name, 'its rows cannot be exchanged', a.pos);
      if (arr.sparse) throw new FrameError(`${a.name} is kept sparse, so its rows cannot be exchanged. Exchange the rows of a copy`, a.pos);
      if (arr.mask) throw new FrameError(`${a.name} stores only a triangle, so its rows cannot be exchanged`, a.pos);
      if (Math.max(r1, r2) >= arr.r) throw new FrameError(`${a.name} has no row ${Math.max(r1, r2) + 1}`, a.pos);
    }
    for (const a of arrs) {
      const arr = st.arrays[a.name];
      if (arr.cow && r1 !== r2) ownArray(arr);
      if (r1 !== r2) { const t = arr.d[r1]; arr.d[r1] = arr.d[r2]; arr.d[r2] = t; }
      if (r1 !== r2 && arr.unset && arr.unset.n) { const m = arr.unset.m, c = arr.c; for (let j = 0; j < c; j++) { const t = m[r1 * c + j]; m[r1 * c + j] = m[r2 * c + j]; m[r2 * c + j] = t; } }
      if (res && r1 !== r2) res.writes.push({ arr: a.name, rect: { r0: r1, r1: r1 + 1, c0: 0, c1: arr.c } }, { arr: a.name, rect: { r0: r2, r1: r2 + 1, c0: 0, c1: arr.c } });
    }
    if (res) res.note = r1 === r2 ? `rows ${r1 + 1} and ${r2 + 1} are the same row: nothing moves` : `rows ${r1 + 1} and ${r2 + 1} change places`;
    return;
  }
  if (fn === 'rotaterows' || fn === 'rotatecols') {
    const byRow = fn === 'rotaterows', what = byRow ? 'row' : 'column';
    const { arrs, lines: [i1, i2], rest } = lineArgs(cx, c, 4, what, `${fn}(H, here, next, c, s)`);
    const [cv, sv] = rest.map((a) => { const v = ev(cx, a); if (v.t !== 'num') throw new FrameError(`${fn} wants a number here, and this is ${describe(v)}`, a.pos); return v; });
    if (i1 === i2) throw new FrameError(`${fn} needs two different ${what}s`, c.pos);
    let across = 0;
    for (const a of arrs) {
      const arr = st.arrays[a.name];
      if (arr.hidden) throw hiddenFault(a.name, `its ${what}s cannot be rotated`, a.pos);
      if (arr.marks) throw new FrameError(`${a.name} holds row markers, so its ${what}s cannot be rotated${byRow ? '. Exchange them with swaprows' : ''}`, a.pos);
      if (arr.sparse) throw new FrameError(`${a.name} is kept sparse, so its ${what}s cannot be rotated. Rotate the ${what}s of a copy`, a.pos);
      if (arr.mask) throw new FrameError(`${a.name} stores only a triangle, so its ${what}s cannot be rotated`, a.pos);
      if (!byRow && arr.kind === 'vec') throw new FrameError(`${a.name} is a single column: rotatecols needs a matrix`, a.pos);
      if (Math.max(i1, i2) >= (byRow ? arr.r : arr.c)) throw new FrameError(`${a.name} has no ${what} ${Math.max(i1, i2) + 1}`, a.pos);
      if (arr.unset && arr.unset.n) { // every gap in the two lines is named, not only the first line's
        const line = (i) => (byRow ? { r0: i, r1: i + 1, c0: 0, c1: arr.c } : { r0: 0, r1: arr.r, c0: i, c1: i + 1 });
        const gaps = [i1, i2].filter((i) => anyUnset(arr, line(i))).sort((x, y) => x - y);
        if (gaps.length) throw unsetFault(arr, gaps.length === 2 ? `${what}s ${gaps[0] + 1} and ${gaps[1] + 1} of ${a.name}` : `${what} ${gaps[0] + 1} of ${a.name}`, gaps.map(line), a.pos);
      }
      across += byRow ? arr.c : arr.r;
    }
    const costs = cx.costs, P = cx.P, mul = cx.F.mul, add = cx.F.add, sub = cx.F.sub, hook = cx.op;
    cx.meter.charge(across * (4 * costs['*'] + costs['+'] + costs['-']));
    const cr = cv.e[0], sr = sv.e[0];
    let ct = '', st_ = '';
    if (res) { // c and s as written, or by their values when that text would pass the step's budget
      const whole = room(cx, 2 * across * (cv.x[0].length + sv.x[0].length + 60));
      ct = whole ? wrap(cv.x[0], cv.p[0], 2) : wrap(fp.toText(cr), prec(cr), 2);
      st_ = whole ? wrap(sv.x[0], sv.p[0], 2) : wrap(fp.toText(sr), prec(sr), 2);
    }
    for (const a of arrs) {
      const arr = st.arrays[a.name], n = byRow ? arr.c : arr.r, d = (arr.cow ? ownArray(arr) : arr).d;
      for (let j = 0; j < n; j++) {
        const p1 = byRow ? i1 : j, q1 = byRow ? j : i1, p2 = byRow ? i2 : j, q2 = byRow ? j : i2;
        const x = d[p1][q1], y = d[p2][q2];
        const cx_ = mul(cr, x, P), sy = mul(sr, y, P), n1 = add(cx_, sy, P);
        const cy = mul(cr, y, P), sx = mul(sr, x, P), n2 = sub(cy, sx, P);
        if (hook !== null) { hook('*', cr, x, cx_); hook('*', sr, y, sy); hook('+', cx_, sy, n1); hook('*', cr, y, cy); hook('*', sr, x, sx); hook('-', cy, sx, n2); }
        d[p1][q1] = n1; d[p2][q2] = n2;
        if (res) {
          const xt = fp.toText(x), yt = fp.toText(y), xp = prec(x), yp = prec(y);
          res.explain[`${a.name}:${p1}:${q1}`] = `${ct} × ${wrap(xt, xp, 2)} + ${st_} × ${wrap(yt, yp, 2)}`;
          res.explain[`${a.name}:${p2}:${q2}`] = `${ct} × ${wrap(yt, yp, 2)} − ${st_} × ${wrap(xt, xp, 2)}`;
        }
      }
      if (res) {
        const rect = (i) => (byRow ? { r0: i, r1: i + 1, c0: 0, c1: arr.c } : { r0: 0, r1: arr.r, c0: i, c1: i + 1 });
        res.writes.push({ arr: a.name, rect: rect(i1) }, { arr: a.name, rect: rect(i2) });
      }
    }
    if (res) res.note = `${what}s ${i1 + 1} and ${i2 + 1} are rotated: the first becomes c × first + s × second, the second c × second − s × first`;
    return;
  }
  throw new FrameError(`${c.fn}(…) gives a quantity: store it with "="`, c.pos);
}

function stopIf(cx, nd) {
  const a = ev(cx, nd.a), b = ev(cx, nd.b);
  for (const [v, side] of [[a, nd.a], [b, nd.b]]) {
    if (v.t === 'mark') throw new FrameError(`${v.name ? `${v.name} is a row marker. It` : 'A row marker'} names a row for swaprows, and cannot be compared`, side.pos);
    if (v.t === 'ident') throw new FrameError(IDENT_USE, side.pos);
    if (v.hid) throw hiddenFault(v.hid, 'it cannot be compared', side.pos);
    if (v.t !== 'num') throw new FrameError(`A comparison is between two numbers, and this is ${describe(v)}`, side.pos);
  }
  cx.meter.charge(cx.costs.compare);
  const s = fp.cmp(a.e[0], b.e[0]);
  cx.stop = nd.op === '<' ? s < 0 : nd.op === '<=' ? s <= 0 : nd.op === '>' ? s > 0 : nd.op === '>=' ? s >= 0 : s === 0;
  if (cx.res) {
    const sign = { '<=': '≤', '>=': '≥' }[nd.op] || nd.op;
    cx.res.note = `${fp.toText(a.e[0])} ${sign} ${fp.toText(b.e[0])} is ${cx.stop ? 'true: this block ends here' : 'false: the block goes on'}`;
  }
}

/** Phase 2 of a step: the formula, with the results phase 1 left in cx.results. */
function runStep(cx, node) {
  if (node.k === 'set') store(cx, node);
  else if (node.k === 'stop') stopIf(cx, node);
  else act(cx, node);
}

// ---------- calls ----------
const SIGS = new WeakMap();
function normParam(q) {
  const kind = q.kind === 'vector' ? 'vec' : q.kind === 'matrix' ? 'mat' : q.kind;
  const p = { name: q.name, kind, role: q.role || q.mode || (q.out ? 'out' : 'in'), dims: (q.dims || q.shape || (kind === 'vec' ? ['n'] : ['n', 'n'])).map(normDim), mask: q.mask || null };
  if (q.marks) p.marks = true; // a column of row markers
  if (q.symmetric && q.mask) p.symmetric = true; // half-stored symmetric
  if (q.tall) p.tall = true; // its first dimension is "at least": the routine sees the top rows (bindArray)
  if (q.sparse) p.sparse = true; // for the screen (sizeText); the array handed over keeps its own pattern
  if (q.hidden) p.hidden = true; // for the screen: the routine only multiplies it by columns
  return p;
}
/**
 * How big a parameter must be, for the screen: 'n or more rows, n columns', 'n or more entries', 'k+1
 * entries', 'n rows, n columns, kept sparse', 'n rows, n columns, hidden (only multiplied by columns)'.
 */
function sizeText(q) {
  if (q.kind === 'num') return 'a number';
  const [d0, d1] = q.dims.map(normDim), more = q.tall ? ' or more' : '';
  const how = q.sparse ? ', kept sparse' : q.hidden ? ', hidden (only multiplied by columns)' : '';
  return q.kind === 'vec' ? `${d0}${more} entries` : `${d0}${more} rows, ${d1} columns${how}`;
}
/**
 * Binding order: a tall parameter whose first dimension it does not settle itself (b of backsolve, not U)
 * after the others, so that what they settle tells how much of it to use.
 */
const later = (q) => !!q.tall && !q.dims.slice(1).some((d) => baseDim(d) === baseDim(q.dims[0]));
const bindOrder = (qs) => (qs.some(later) ? [...qs.keys()].sort((a, b) => later(qs[a]) - later(qs[b])) : qs.keys());
/**
 * What a record takes and gives. With `returns` (DESIGN §2): every param is passed and the returns are
 * the routine's own numbers, starting at 0 (so "m += 1" works). Without (the prototype form): the `out`
 * numbers among the params are the results, and must be set. `scratch` params are the routine's own
 * working arrays, made afresh for each call and not passed: ins are the params a call lists, all every
 * param (a driver's named ctx.call may lend memory's scratch), text the short form "lam = dominant(A, v)".
 */
function sigOf(rec, name) {
  let s = SIGS.get(rec);
  if (s) return s;
  const params = (rec.params || []).map(normParam);
  const isOut = (q) => q.kind === 'num' && q.role === 'out';
  // returns naming `out` numbers among the params (tiles.js records of prototype jobs) is the prototype form
  const legacy = !Array.isArray(rec.returns) || rec.returns.some((r) => params.some((q) => q.name === String(r) && isOut(q)));
  const all = legacy ? params.filter((q) => !isOut(q)) : params;
  const scratch = all.filter((q) => q.role === 'scratch' && q.kind !== 'num');
  const ins = scratch.length ? all.filter((q) => !scratch.includes(q)) : all;
  const rets = !Array.isArray(rec.returns) ? params.filter(isOut).map((q) => q.name) : rec.returns.map(String);
  s = { ins, all, scratch, rets, legacy, text: `${rets.length ? rets.join(', ') + ' = ' : ''}${name}(${ins.map((q) => q.name).join(', ')})`,
    sizes: Object.fromEntries(all.map((q) => [q.name, sizeText(q)])) };
  SIGS.set(rec, s);
  return s;
}
/**
 * What a record takes and gives (sigOf): { ins, all, scratch, rets, legacy, text, sizes }, for tiles.js and
 * the screen; sizes: { U: 'n or more rows, n columns', b: 'n or more entries', x: 'n entries' }.
 */
export const signatureOf = (rec, name) => sigOf(rec, name);
/**
 * The fault for a call listing the wrong number of things: "dominant takes 2 things here: A, v". A call
 * listing every parameter, working arrays too (the old call form), is told why: "… Its working arrays
 * w, r are its own and are not passed".
 */
function takesFault(fn, sig, count, pos) {
  const n = sig.ins.length, ws = sig.scratch.map((q) => q.name);
  const why = ws.length && count === sig.all.length
    ? `. Its working ${ws.length === 1 ? `array ${ws[0]} is` : `arrays ${ws.join(', ')} are`} its own and ${ws.length === 1 ? 'is' : 'are'} not passed` : '';
  return new FrameError(`${fn} takes ${n ? `${n} thing${n === 1 ? '' : 's'} here: ${sig.ins.map((q) => q.name).join(', ')}` : 'nothing here'}${why}`, pos);
}
const OWN = new WeakMap();
function ownRecord(env, name, pos) {
  let m = OWN.get(env.program);
  if (!m) OWN.set(env.program, (m = new Map()));
  let rec = m.get(name);
  if (!rec || rec.sheet !== env.program[name]) {
    const sig = (env.signatures && Object.hasOwn(env.signatures, name) && env.signatures[name]) || (Object.hasOwn(env.routines, name) && env.routines[name]);
    if (!sig) throw new FrameError(`${name} is written in this program, but this job does not say what it takes`, pos);
    rec = { name, params: sig.params, returns: sig.returns, sheet: env.program[name], own: true };
    m.set(name, rec);
  }
  return rec;
}
/** The record a name calls here: the player's own routines first, then env.routines, then env.operators. */
function resolve(env, name, pos) {
  if (env.disabled.size && env.disabled.has(name)) throw disabledFault(name, pos);
  let rec;
  if (env.own && env.program && Object.hasOwn(env.program, name)) rec = ownRecord(env, name, pos);
  else if (Object.hasOwn(env.routines, name)) rec = env.routines[name];
  else if (env.operators && Object.hasOwn(env.operators, name)) rec = env.operators[name];
  else throw new FrameError(`No program is called ${name}`, pos);
  if (rec.operator && !rec.own) { // taken from the job being run, wherever the call is made
    const op = env.operators && Object.hasOwn(env.operators, name) ? env.operators[name] : null;
    if (!op) throw fault(env.own ? `This job supplies no ${name}` : `This job supplies no ${name} for ${env.routine} to use`, 'no-operator', pos);
    rec = op;
  }
  // the job's apply for its hidden matrix (tiles.js sealedOf) runs only for a product such as A * x
  if (rec.sealed) throw fault(`${rec.sealed} is hidden, so ${name} cannot be called by name: it is how the job works out ${rec.sealed} * x. Write ${rec.sealed} * x instead, as in w = ${rec.sealed} * x`, 'notation', pos);
  return rec;
}
function checkWant(c, sig) {
  const n = sig.rets.length, w = c.want, names = sig.rets.join(', ');
  if (w === 1 && n !== 1) throw new FrameError(n ? `${c.fn} gives ${n} numbers: store them with "${names} = ${c.fn}(…)"` : `${c.fn} gives no number: write it as a step of its own, for example ${c.fn}(${sig.ins.map((q) => q.name).join(', ')})`, c.pos);
  if (w === 0 && n) throw new FrameError(`${c.fn} gives ${n} number${n === 1 ? '' : 's'}: store ${n === 1 ? 'it' : 'them'} with "${names} = ${c.fn}(…)"`, c.pos);
  if (w > 1 && n !== w) throw new FrameError(`${c.fn} gives ${n} number${n === 1 ? '' : 's'}${n ? ` (${names})` : ''}, and ${w} names are on the left`, c.pos);
}

/**
 * Bind one array parameter to (a part of) a caller's array. A whole array handed to a parameter the
 * program writes is shared (same numbers, the parameter's own name and dimension names); a part is a
 * copy, written back after the call unless `in`. A whole array handed to an `in` parameter is the
 * routine's own copy, made lazily: it shares the caller's numbers (cow) until the routine first writes
 * to it (ownArray). Unset entries stay unset in the parameter.
 */
function bindArray(name, q, arr, rect, shape, whole, label, part, pos, sub, binds, lens) {
  const want = q.kind === 'vec' ? 'column' : 'matrix';
  const ok = q.kind === 'vec' ? shape === 'col' || shape === 'row' : shape === 'blk';
  if (!ok) throw new FrameError(`${name} wants a ${want} for ${q.name}, and ${label} is a ${SHAPE_WORD[shape]}`, pos);
  if (arr.hidden && !whole) throw hiddenFault(label, 'its entries cannot be read, so no part of it can be handed over', pos);
  if (arr.hidden && q.role !== 'in') throw hiddenFault(arr.name, `${name} may store into ${q.name}, and nothing can be stored into it`, pos);
  if (!!q.marks !== !!arr.marks) throw new FrameError(q.marks ? `${name} wants a column of row markers for ${q.name}, and ${label} holds numbers` : `${name} wants numbers for ${q.name}, and ${label} holds row markers`, pos);
  // A triangle keeps its rule when handed over whole to a program that expects one; otherwise only stored entries may be handed over.
  const sameMask = whole && (q.mask || null) === arr.mask;
  // A block on the diagonal of a half-stored array is itself symmetric: it may go to a program that keeps the same half.
  const sameHalf = arr.symmetric && q.symmetric && q.mask === arr.mask && rect.r0 === rect.c0 && rect.r1 === rect.c1;
  const flip = shape === 'row';
  let R = flip ? rect.c1 - rect.c0 : rect.r1 - rect.r0;
  const C = flip ? 1 : rect.c1 - rect.c0;
  const dims = q.dims;
  const sizes = q.kind === 'vec' ? [R] : [R, C];
  // Solve the dimension names from the sizes handed over (k from Q [n, k], then H [k+1, k+1] must agree).
  // A tall parameter's first dimension is settled last, as "at least" (below).
  for (let x = q.tall ? 1 : 0; x < sizes.length && x < dims.length; x++) {
    const dn = dims[x], len = sizes[x], { base, off } = parseDim(dn);
    const axis = x ? 'columns' : q.kind === 'vec' ? 'entries' : 'rows';
    if (base === null) {
      if (off !== len) throw new FrameError(`${name} wants ${q.name} to have ${off} ${axis}, and ${label} has ${len}`, pos);
      continue;
    }
    const val = len - off;
    if (Object.hasOwn(lens, base)) {
      const was = lens[base];
      if (was.val === val) continue;
      if (!off && !was.off) throw new FrameError(`${name} wants ${was.name} and ${q.name} to agree in size: ${was.len} against ${len}`, pos);
      throw new FrameError(`${name} wants ${q.name} to have ${normDim(dn)} ${axis}; ${was.name} makes ${base} ${was.val}, so that is ${was.val + off}, and ${label} has ${len}`, pos);
    }
    if (val < 0) throw new FrameError(`${name} wants ${q.name} to have ${normDim(dn)} ${axis}, and ${label} has only ${len}`, pos);
    lens[base] = { val, len, off, name: q.name };
  }
  // tall (backsolve's U and b): at least as many rows (entries) as the first dimension says. The routine
  // sees the top rows (first entries) only: no copy when it only reads them, no cycles either way.
  let narrowed = false;
  if (q.tall) {
    const { base, off } = parseDim(dims[0]), axis = q.kind === 'vec' ? 'entries' : 'rows';
    let need;
    if (base === null) need = off;
    else if (Object.hasOwn(lens, base)) need = lens[base].val + off;
    else { // nothing else settles it: all of it
      if (R - off < 0) throw new FrameError(`${name} wants ${q.name} to have ${normDim(dims[0])} ${axis}, and ${label} has only ${R}`, pos);
      need = R; lens[base] = { val: R - off, len: R, off, name: q.name };
    }
    if (R < need) {
      const was = base === null ? null : lens[base];
      if (q.kind === 'mat' && normDim(dims[0]) === normDim(dims[1])) throw new FrameError(`${name} wants ${q.name} to have at least as many rows as columns: ${label} has ${R} rows and ${C} columns`, pos);
      throw new FrameError(`${name} wants ${q.name} to have at least ${need} ${axis}${was ? `; ${was.name} makes ${base} ${was.val}${off ? `, so that is ${need}` : ''}` : ''}, and ${label} has ${R}`, pos);
    }
    if (R > need) {
      narrowed = true;
      rect = flip ? { ...rect, c1: rect.c0 + need } : { ...rect, r1: rect.r0 + need };
      R = need;
    }
  }
  if (arr.mask && !sameMask && !sameHalf && maskBad(arr.mask, rect)) throw storedFault(arr, label, 'handed to a program', pos); // a tall one: its top square only
  const written = q.role !== 'in', byRef = whole && written && !flip && !narrowed, cow = whole && !written && !flip;
  let d, unset = null;
  if (byRef || cow) {
    if (byRef && arr.cow) ownArray(arr); // the caller's own `in` copy, about to be written through
    d = arr.d; unset = arr.unset || null;
    if (narrowed) { // the top rows: the caller's rows themselves (a first write copies them, as for any `in`)
      d = d.slice(0, R);
      unset = unset && unset.n && anyUnset(arr, rect) ? { n: 0, m: unset.m.slice(0, R * C) } : null;
      if (unset) for (const u of unset.m) unset.n += u;
    }
  } else {
    d = new Array(R);
    for (let x = 0; x < R; x++) {
      const row = new Array(C);
      if (flip) row[0] = arr.d[rect.r0][rect.c0 + x];
      else { const src = arr.d[rect.r0 + x]; for (let y = 0; y < C; y++) row[y] = src[rect.c0 + y]; }
      d[x] = row;
    }
    if (arr.unset && arr.unset.n && anyUnset(arr, rect)) {
      const m = arr.unset.m, ac = arr.c;
      unset = { n: 0, m: new Uint8Array(R * C) };
      for (let x = 0; x < R; x++) for (let y = 0; y < C; y++) {
        if (m[flip ? rect.r0 * ac + rect.c0 + x : (rect.r0 + x) * ac + rect.c0 + y]) { unset.m[x * C + y] = 1; unset.n++; }
      }
    }
  }
  const p = sub.arrays[q.name] = { name: q.name, kind: q.kind, r: R, c: C, dims: dims.slice(), mask: q.mask || null, d };
  if (q.marks) p.marks = true;
  if (q.symmetric && q.mask) p.symmetric = true;
  if (whole && arr.hidden) p.hidden = true;
  if (whole && arr.sparse && !flip) p.sparse = arr.sparse;
  if (unset) p.unset = unset;
  if (cow) p.cow = true;
  binds.push({ param: q.name, array: arr.name, part, arr, rect, flip, R, C, written, byRef, cow });
}
/**
 * After binding: an `in` parameter sharing its numbers with a parameter the routine writes through (the
 * same array handed twice, as in lowersolve(A, x, x)) takes its own copy now, so that it keeps the
 * numbers the call was given.
 */
function unalias(binds, sub) {
  for (const b of binds) {
    if (!b.cow) continue;
    const p = sub.arrays[b.param];
    if (binds.some((w) => w.byRef && (sub.arrays[w.param].d === p.d || w.arr === b.arr))) ownArray(p); // (a tall one shares rows, not d)
  }
}
/** Write back what a program wrote into copied parts; note reads and writes for a traced step. */
function copyOut(binds, sub, res) {
  for (const b of binds) {
    if (b.written && !b.byRef) {
      const p = sub.arrays[b.param], d = p.d, { arr, rect, flip, R, C } = b;
      if (arr.sparse) for (let x = 0; x < R; x++) for (let y = 0; y < C; y++) patternCheck(arr, flip ? rect.r0 : rect.r0 + x, flip ? rect.c0 + x : rect.c0 + y, d[x][y], b.pos ?? null);
      if (arr.cow) ownArray(arr);
      for (let x = 0; x < R; x++) {
        if (flip) arr.d[rect.r0][rect.c0 + x] = d[x][0];
        else { const dst = arr.d[rect.r0 + x], src = d[x]; for (let y = 0; y < C; y++) dst[rect.c0 + y] = src[y]; }
      }
      // what the routine stored is now stored in the caller's array (entries it never set stay unset)
      if (arr.unset && arr.unset.n) {
        const m = arr.unset.m, ac = arr.c, pm = p.unset && p.unset.n ? p.unset.m : null;
        for (let x = 0; x < R; x++) for (let y = 0; y < C; y++) {
          const at = flip ? rect.r0 * ac + rect.c0 + x : (rect.r0 + x) * ac + rect.c0 + y;
          if (m[at] && !(pm && pm[x * C + y])) { m[at] = 0; arr.unset.n--; }
        }
      }
    }
    if (res) (b.written ? res.writes : res.reads).push({ arr: b.array, part: b.part, rect: b.rect });
  }
}
const MERGED = new WeakMap();
function merged(a, b) {
  let m = MERGED.get(a);
  if (!m) MERGED.set(a, (m = new WeakMap()));
  let r = m.get(b);
  if (!r) m.set(b, (r = { ...a, ...b }));
  return r;
}
function innerEnv(env, name, rec, depth) {
  let routines = env.routines;
  if (!rec.own) {
    // A tile runs in its own job's world (tiles.js gives record.inner()); a prototype record keeps its
    // job's supplied helpers (an earned tile can still call them in a later job).
    if (typeof rec.inner === 'function') routines = rec.inner() || {};
    else if (rec.job && rec.job.natives) routines = merged(env.routines, rec.job.natives);
  }
  // returns: the called routine's own results (free names under env.registers), not its caller's
  return { ...env, depth, routine: name, own: !!rec.own, routines, returns: sigOf(rec, name).rets, frame: null };
}
/**
 * The routine's private working arrays, made afresh in sub: unset, sized from the dimension names its
 * arguments settled (lens), then from the defaults of the tile's own job (the running job's, for the
 * player's own routines). A working array already bound (lent by a driver) is left alone. Returns
 * { total: entries made, names }.
 */
function freshScratch(env, name, rec, sub, lens) {
  const qs = sigOf(rec, name).scratch, D = rec.own ? env.dims : rec.job && rec.job.dims;
  let total = 0;
  const names = [];
  for (const q of qs) {
    if (Object.hasOwn(sub.arrays, q.name)) continue;
    const size = (dn) => {
      const { base, off } = parseDim(dn);
      if (base === null) return off;
      const v = Object.hasOwn(lens, base) ? lens[base].val : D && Object.hasOwn(D, base) ? Number(D[base]) : undefined;
      // the fault reads "inside far: …" (invoke), so the routine is not named again here
      if (v === undefined) throw new FrameError(`The working array ${q.name} needs a size for ${base}, and nothing in the call settles it`);
      if (!(Number.isInteger(v + off) && v + off >= 0)) throw new FrameError(`The working array ${q.name} would have ${normDim(dn)} = ${v + off} ${q.kind === 'vec' ? 'entries' : 'rows or columns'}, which is not a size`);
      return v + off;
    };
    const r = size(q.dims[0]), c = q.kind === 'vec' ? 1 : size(q.dims[1]);
    sub.arrays[q.name] = newArray(q, r, c, q.dims.slice(), null, env.P, true); // markers, symmetric: as in memory
    total += r * c;
    names.push(q.name);
  }
  return { total, names };
}
/**
 * Run a called record to completion (yield* for a sheet). Faults inside a tile or supplied program get a
 * trail entry. lens (the sizes the arguments settled) is given when the call is in the short form: the
 * routine's working arrays are then made afresh. A sheet holds registers in a frame of its own while it runs.
 */
function* invoke(env, name, rec, sub, info, lens = null) {
  const depth = (env.depth || 0) + 1;
  if (depth > MAX_DEPTH) throw fault('Programs call each other without end', 'depth');
  env.meter.count(name);
  const inner = innerEnv(env, name, rec, depth);
  const held = rec.sheet ? env.held : null;
  if (!rec.sheet) { inner.held = null; inner.registers = null; } // supplied programs hold no registers
  let fr = null, early = true; // early: making the working arrays, before the routine's first step
  try {
    const made = lens && sigOf(rec, name).scratch.length ? freshScratch(env, name, rec, sub, lens) : null;
    if (held) {
      fr = newFrame(name, inner.returns);
      if (made && made.total) {
        const n = made.total, ws = made.names.length === 1 ? `the working array ${made.names[0]}` : `the working arrays ${made.names.join(', ')}`;
        take(held, fr, n, `${ws} would take ${n} number${n === 1 ? '' : 's'}`, held.n ? `Hold fewer numbers of your own when you call ${name}` : '', null);
        fr.scratch = n; fr.scratchNames = made.names;
      }
      inner.frame = pushFrame(held, fr);
    }
    early = false;
    if (rec.sheet) yield* runBlocks(rec.sheet, sub, inner);
    else if (typeof rec.native === 'function') {
      // a program in the Frames form may write sub's numbers directly: its `in` arrays are copied now
      // (an adapted old one writes through native.js, which copies on its first write)
      if (!rec.adapted) for (const k in sub.arrays) if (sub.arrays[k].cow) ownArray(sub.arrays[k]);
      let cost;
      try { cost = rec.native(sub, inner, info); } catch (e) {
        if (e instanceof FrameError || e instanceof fp.MachineFault || e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || e instanceof RangeError) throw e;
        throw fault(e && e.message ? e.message : String(e), (e && e.kind) || 'arithmetic');
      }
      env.meter.charge(Number(cost) || 0);
      // a supplied program sets what it may write: its out, inout and working arrays count as stored
      // (it writes numbers directly, so which entries it set is not known)
      for (const q of sigOf(rec, name).all) {
        const a = q.role !== 'in' && sub.arrays[q.name];
        if (a && a.unset && a.unset.n) { a.unset.m.fill(0); a.unset.n = 0; }
      }
    } else if (typeof rec.run === 'function') throw new Error(`Frames: ${name} is a supplied program in the old game's form ({ run(io) }); judge.js must adapt it`);
    else throw new FrameError(`${name} has no program to run yet`);
  } catch (e) {
    // a fault in one of the player's own routines is placed by its own steps; one in making its working
    // arrays reads "inside f: …", as for a tile
    const f = rec.own && !early ? null : asFault(e);
    if (!f) throw e;
    f.trail.unshift({ routine: name, where: f.where });
    f.where = null;
    throw f.compose();
  } finally {
    if (fr) dropFrame(held, fr);
  }
}
/**
 * A call as it is about to run (env.hooks.call): its record and a copy of what it was handed (the numbers
 * themselves are shared: they never change), so that it can run again on its own (openedCall).
 */
function heldCall(env, name, rec, sub, lens) {
  const arrays = {};
  for (const [k, a] of Object.entries(sub.arrays)) {
    arrays[k] = { ...a, d: a.d.map((row) => row.slice()), cow: false };
    if (a.unset) arrays[k].unset = { n: a.unset.n, m: a.unset.m.slice() };
  }
  return { name, rec, env, lens: lens && { ...lens }, sub: { arrays, scal: { ...sub.scal }, marks: { ...sub.marks } } };
}
/**
 * A held call (heldCall) as a run of its own: { gen, state, env }, the called sheet run as the top-level
 * program on a fresh copy of what it was handed, with the same machine digits, costs, switched-off
 * operations and job operators, its working arrays made afresh, a new meter (cycles from zero, no ceiling,
 * no call quotas) and no register limit. Its steps are stops (numbered from 0); its results are
 * env.returns. null for a supplied program (it has no steps to show).
 */
export function openedCall(call) {
  const { name, rec, env } = call;
  if (!rec.sheet) return null;
  const sig = sigOf(rec, name), inner = innerEnv(env, name, rec, 0);
  const state = { arrays: {}, scal: { ...call.sub.scal }, marks: { ...call.sub.marks } };
  for (const [k, a] of Object.entries(call.sub.arrays)) {
    state.arrays[k] = { ...a, d: a.d.map((row) => row.slice()) };
    if (a.unset) state.arrays[k].unset = { n: a.unset.n, m: a.unset.m.slice() };
  }
  const e = makeEnv({
    P: env.P, routines: inner.routines, operators: env.operators, costs: env.costs, disabled: env.disabled,
    program: rec.own ? env.program : null, signatures: rec.own ? env.signatures : null, dims: rec.own ? env.dims : rec.job && rec.job.dims,
    routine: name, own: true, returns: sig.rets,
  });
  if (env.judge) e.judge = env.judge;
  function* gen() {
    if (call.lens && sig.scratch.length) freshScratch(e, name, rec, state, call.lens);
    return yield* execSheet(rec.sheet, state, e);
  }
  return { gen: gen(), state, env: e };
}
function results(sig, sub, name) {
  return sig.rets.map((r) => {
    if (!Object.hasOwn(sub.scal, r)) throw new FrameError(`${name} never sets ${r}`);
    return sub.scal[r];
  });
}

/** Phase 1 of a step: its calls, in order; their numbers go to cx.results. */
function* callPhase(cx, node) {
  const env = cx.env, st = cx.st;
  for (const c of node.calls) {
    const rec = resolve(env, c.fn, c.pos), sig = sigOf(rec, c.fn);
    checkWant(c, sig);
    const qs = sig.ins; // working arrays are the routine's own (made afresh in invoke), never passed
    if (c.args.length !== qs.length) throw takesFault(c.fn, sig, c.args.length, c.pos);
    const sub = { arrays: {}, scal: {}, marks: {} }, binds = [], lens = {};
    for (const i of bindOrder(qs)) {
      const q = qs[i], a = c.args[i];
      if (q.kind === 'num') {
        const v = ev(cx, a);
        if (v.t !== 'num') throw new FrameError(`${c.fn} wants a number for ${q.name}, and this is ${describe(v)}`, a.pos);
        sub.scal[q.name] = v.e[0];
        continue;
      }
      const arr = a.k === 'ref' && !a.first ? getArr(st, a.name) : undefined;
      if (!arr) throw argFault(cx, c.fn, q, a);
      bindArray(c.fn, q, arr, rectOf(cx, arr, a), shapeOf(cx, arr, a), !a.part, refText(a), a.part, a.pos, sub, binds, lens);
    }
    if (!sig.legacy) for (const r of sig.rets) sub.scal[r] = cx.c.zero;
    unalias(binds, sub);
    if (env.own && env.hooks.call) { // run.js openCall: this call, as it is about to run, for a run of its own
      const keep = env.hooks.call(cx.meter.stops, node.calls.indexOf(c), c.fn);
      if (keep) keep(heldCall(env, c.fn, rec, sub, lens));
    }
    const c0 = cx.meter.cycles;
    yield* invoke(env, c.fn, rec, sub, { name: c.fn, binds, state: st, env }, lens);
    copyOut(binds, sub, cx.res);
    cx.results.set(c, results(sig, sub, c.fn));
    if (cx.res) { const n = cx.meter.cycles - c0; cx.res.note = `${c.fn} ran: ${n} cycle${n === 1 ? '' : 's'}`; }
  }
}

// up (a step of a block inside a block): the outer block's place { b, o, k, k2, pass, blk, info }; the
// place then names both levels ("Step 2 of the loop over the entries of w, at entry 3, inside …").
function placeError(e, env, st, b, o, k, pass, blk, info, up = null, k2 = null) {
  const f = asFault(e);
  if (!f) return e;
  if (!env.depth && !f.top) f.top = { routine: env.routine, ...(up ? coords(up, b, o === null ? -1 : o, k, k2, pass) : { b, k, pos: pass, o: o === null ? -1 : o, ...(k2 === null ? {} : { k2 }) }) };
  if (!f.where) {
    const here = { step: o, position: k, pass, about: aboutBlock(blk, info, st), at: atText(blk, info, st, k, pass, k2) };
    f.where = up
      ? { routine: env.routine, depth: env.depth || 0, own: !!env.own, block: up.b, step: up.o, position: up.k, pass: up.pass, about: aboutBlock(up.blk, up.info, st), at: atText(up.blk, up.info, st, up.k, up.pass, up.k2), inner: here }
      : { routine: env.routine, depth: env.depth || 0, own: !!env.own, block: b, ...here };
    f.compose();
  }
  return f;
}
/**
 * Where a stop is: the outermost block's b, o, k, pass (and pos, the same as pass); inside a block inside a
 * block, o is that inner block's place among the outer steps and inner: { o, k, pass } is the place in it.
 * A loop over pairs adds k2 (its second position) beside its k.
 */
function coords(up, b, o, k, k2, pass) {
  if (!up) return k2 === null ? { b, o, k, pos: pass, pass } : { b, o, k, k2, pos: pass, pass };
  const r = { b: up.b, o: up.o, k: up.k, pos: up.pass, pass: up.pass, inner: k2 === null ? { o, k, pass } : { o, k, k2, pass } };
  if (up.k2 !== null) r.k2 = up.k2;
  return r;
}
/**
 * A fault about shapes in a step that uses a part of a matrix cut in a way the player may not expect gets
 * the reason added ("…, because the loop over the diagonal of A cuts M along both its dimensions …").
 */
const SHAPE_FAULT = /\b(?:a number|an? (?:row|column) of \d+|a \d+ × \d+ matrix|is a (?:number|row|column|matrix))\b/;
function cutHint(e, cx, text) {
  if (!(e instanceof FrameError) || e.where || e.hinted || e.kind !== 'notation' || cx.k === null || !SHAPE_FAULT.test(e.detail)) return e;
  let node;
  try { node = parseStep(text); } catch { return e; }
  for (const r of refsOf(node)) {
    const arr = r.part ? getArr(cx.st, r.name) : null;
    if (!arr || arr.kind !== 'mat') continue;
    const cut = cutOf(cx, arr), mode = cut && cut.mode, M = r.name;
    if (mode !== 'both' && mode !== 'rows' && mode !== 'cols') continue;
    const byUp = cx.up !== null && !modeOf(cx, arr), L = byUp ? cx.up : cx;
    const about = aboutBlock(L.blk, L.info, cx.st);
    const nested = mode === 'both' && cx.up !== null && !byUp && modeOf(cx, arr) !== 'both';
    const why = nested ? `the two loops cut ${M} both ways, the rows by one and the columns by the other: ${M}.here is the single entry where they meet`
      : mode === 'both' ? `${about} cuts ${M} by rows and by columns: ${M}.row is its whole current row, ${M}.col its whole current column`
      : mode === 'rows' ? `${about} cuts ${M} by rows: ${M}.here is its current row`
      : `${about} cuts ${M} by columns: ${M}.here is its current column`;
    e.detail += /\. [A-Z]/.test(e.detail) ? `. ${cap(why)}` : `, because ${why}`; // after a piece of advice, a sentence of its own
    e.hinted = true;
    break;
  }
  return e;
}

/** Copies of the temporaries of a scope, for a traced stop (null when there are none). */
function tempsOf(st) {
  let out = null;
  for (const name in st.arrays) {
    const a = st.arrays[name];
    if (a.temp) (out || (out = {}))[name] = { ...a, d: a.d.map((row) => row.slice()) };
  }
  return out;
}
/** Drop the temporaries a routine run made on memory (they belong to that run). */
export function dropTemps(st) {
  for (const name of Object.keys(st.arrays)) if (st.arrays[name].temp) delete st.arrays[name];
}

/**
 * The blocks of one sheet on scope `st`. Yields after every step: the stop's number for a step of the
 * player's program, -1 for a step of a tile or supplied sheet.
 */
// ---------- blocks inside blocks, repeat until ----------
/** The most passes a repeat without a count makes before it faults (kind 'runaway'); also the largest count. */
export const MAX_PASSES = 1000000;
/** What the run yields for an inner block that ran no step (meter.idle): no step, no stop; Run does not count it. */
export const IDLE = -2;
/** An entry of a block's orders that is itself a block (a loop or a repeat inside a loop or a repeat). */
const isBlock = (x) => x !== null && typeof x === 'object' && Array.isArray(x.orders);
/** Does a list of steps hold a "stop if" of its own (not one inside a block in it)? */
const ownStop = (orders) => orders.some((x) => { if (typeof x !== 'string') return false; try { return parseStep(x).k === 'stop'; } catch { return false; } });
/** What is wrong with one block on its own (its count, its range), or null. */
function blockFault(blk) {
  // an empty block does no work and counts no steps: a repeat of them inside a repeat would run on unseen
  if (!(blk.orders || []).length) return `This ${blk.kind === 'repeat' ? 'repeat' : blk.kind === 'loop' || blk.sweep ? 'loop' : 'block'} has no steps. Give it a step, or take it out`;
  if (blk.kind === 'repeat') {
    const t = blk.times;
    if (t === null || t === undefined) { if (!ownStop(blk.orders || [])) return 'This repeat has no count and no stop if, so it would never end'; }
    else if (!(Number.isInteger(t) && t >= 0 && t <= MAX_PASSES)) return `A repeat runs a whole number of times, from 0 to ${MAX_PASSES}, and this one says ${t}`;
  }
  if (blk.kind === 'loop' && blk.how === 'pairs' && blk.range && blk.range !== 'all') return 'A loop over pairs runs over every pair, so it cannot skip its first or last position';
  return null;
}
/**
 * How a sheet's blocks are put together, checked before anything runs: [detail, b, o] for the first fault
 * (o: the place among the outer steps of the block inside a block at fault, else null), or null.
 */
function sheetFault(sheet) {
  for (let b = 0; b < sheet.length; b++) {
    const blk = sheet[b], orders = blk.orders || [], kind = blk.kind || (blk.sweep ? 'loop' : 'once');
    const bad = blockFault(blk);
    if (bad) return [bad, b, null];
    for (let o = 0; o < orders.length; o++) {
      const x = orders[o];
      if (!isBlock(x)) continue;
      if (kind === 'once') return ['Only a loop or a repeat can hold another block, and these are steps outside a loop', b, o];
      if (x.kind !== 'loop' && x.kind !== 'repeat') return ['Only a loop or a repeat can go inside a block', b, o];
      if (x.orders.some(isBlock)) return ['Blocks go one inside another, not three deep', b, o];
      const inner = blockFault(x);
      if (inner) return [inner, b, o];
    }
  }
  return null;
}
function refuse([detail, b, o], env, st, sheet) {
  let blk = sheet[b];
  try { blk = normBlock(blk, st.arrays); } catch { /* the place then names the block by its number */ }
  const f = new FrameError(detail);
  if (!env.depth) f.top = { routine: env.routine, b, k: null, pos: 0, o: o === null ? -1 : o };
  f.where = { routine: env.routine, depth: env.depth || 0, own: !!env.own, block: b, step: o, position: null, pass: 0, about: aboutBlock(blk, null, st), at: null };
  return f.compose();
}
/** A loop inside a loop runs over dimensions the outer one does not: else the two would cut the same arrays. */
function nestFault(outer, info, st, pairs) {
  const shared = [...info.bases].filter((d) => outer.info.bases.has(d));
  if (!shared.length) return;
  const over = aboutBlock(outer.blk, outer.info, st).replace(/^the loop /, '');
  throw new FrameError(`The outer loop already runs ${over}, so a loop inside it cannot run over the same number of positions again: loop over an array of a different size${outer.info.how === 'pairs' || !pairs ? '' : ', or use a loop over pairs'}`);
}
/**
 * A kind of block the job switches off (job.disabled: 'nesting', 'pairs', 'until'), faulting where it is
 * reached, as a switched-off sign does: in the player's program and inside the tiles it calls.
 */
const BLOCK_OFF = { nesting: 'A block inside a block', pairs: 'A loop over pairs', until: 'A repeat until' };
function blockOff(dis, key) {
  if (key !== null && dis.has(key)) throw fault(`${BLOCK_OFF[key]} is switched off in this job`, 'disabled');
}
/** Point cx at a loop frame L = { blk, info, modes, k, k2, up } (null: no loop runs). */
function setCut(cx, L) {
  if (L === null) { cx.k = null; cx.k2 = null; cx.modes = null; cx.info = null; cx.up = null; cx.blk = null; return; }
  cx.k = L.k; cx.k2 = L.k2; cx.modes = L.modes; cx.info = L.info; cx.up = L.up; cx.blk = L.blk;
}
/** How the loops running now cut each array, for a traced stop: { name: { mode, k, k2 } }. */
function cutsOf(cx) {
  const out = {};
  for (const name in cx.st.arrays) { const c = cutOf(cx, cx.st.arrays[name]); if (c && c.mode) out[name] = { mode: c.mode, k: c.k, k2: c.k2 }; }
  return out;
}

/**
 * The blocks of one sheet on scope `st`. Yields after every step: the stop's number for a step of the
 * player's program, -1 for a step of a tile or supplied sheet. A block inside a block runs here too, as
 * runBlocks([that block], …, up) with up the outer block's place and its cx (so registers and the outer
 * loop's cut are shared); it runs whole on each outer pass, and its "stop if" ends only itself.
 */
function* runBlocks(sheet, st, env, up = null) {
  const meter = env.meter, hooks = env.hooks, own = !!env.own, cx = up ? up.cx : makeCx(st, env);
  if (!up) { const bad = sheetFault(sheet); if (bad) throw refuse(bad, env, st, sheet); }
  const outer = up ? up.L : null; // the loop this block is inside, if any
  for (let b = 0; b < sheet.length; b++) {
    let blk, info = null;
    try {
      blk = normBlock(sheet[b], st.arrays);
      if (blk.kind === 'loop') info = loopInfo(blk, st.arrays);
      if (info && outer) nestFault(outer, info, st, offersLoop(cx, 'pairs'));
      if (cx.dis !== null) blockOff(cx.dis, blk.kind === 'loop' && blk.how === 'pairs' ? 'pairs' : blk.kind === 'repeat' && (blk.times === null || blk.times === undefined) ? 'until' : null);
    } catch (e) { throw placeError(e, env, st, b, null, null, 0, sheet[b], null, up); }
    const orders = blk.orders || [];
    const until = blk.kind === 'repeat' && (blk.times === null || blk.times === undefined); // ends by its own stop if
    const n = info ? info.ks.length : blk.kind === 'repeat' ? (until ? MAX_PASSES : blk.times) : 1;
    let stopped = false; // a "stop if" that holds ends this block (a plain block: the whole sheet)
    for (let pass = 0; pass < n && !stopped; pass++) {
      const k = info ? info.ks[pass] : null, k2 = info && info.k2s ? info.k2s[pass] : null;
      const L = info ? { blk, info, modes: info.modes, k, k2, up: outer } : outer;
      if (own && hooks.enter) hooks.enter({ ...coords(up, b, -1, k, k2, pass), routine: env.routine, depth: env.depth });
      for (let o = 0; o < orders.length; o++) {
        if (isBlock(orders[o])) {
          if (cx.dis !== null) try { blockOff(cx.dis, 'nesting'); } catch (e) { throw placeError(e, env, st, b, o, k, pass, blk, info, up, k2); }
          const s0 = meter.steps;
          yield* runBlocks([orders[o]], st, env, { cx, b, o, k, k2, pass, blk, info, L });
          // it ran no step (0 passes): metered all the same, else repeat(1000000, repeat(0, …)) runs unseen.
          // Every other dispatch is tied to a step: an inner block holds no block, and a pass of it a step
          if (meter.steps === s0) { meter.idle++; yield IDLE; }
          continue;
        }
        const traced = own && !!hooks.stop && (!hooks.tracing || hooks.tracing(meter.stops));
        const c0 = meter.cycles;
        setCut(cx, L); cx.within = (up ? up.blk : blk).kind;
        cx.res = traced ? newRes() : null; cx.tr = traced; cx.stop = false; cx.results = null; cx.left = TEXT_BUDGET;
        try {
          const node = parseStep(orders[o]);
          cx.text = node.text;
          // LATER: a conditional step works out its comparison first and skips both phases when it fails.
          if (node.calls.length) { cx.results = new Map(); yield* callPhase(cx, node); }
          runStep(cx, node);
        } catch (e) { throw placeError(cutHint(e, cx, orders[o]), env, st, b, o, k, pass, blk, info, up, k2); }
        meter.steps++;
        if (own) {
          const i = meter.stops++;
          if (hooks.stop) {
            const r = cx.res || newRes();
            hooks.stop({
              i, routine: env.routine, depth: env.depth, call: meter.runs - 1, ...coords(up, b, o, k, k2, pass),
              cycles: meter.cycles, cost: meter.cycles - c0, note: r.note, explain: r.explain, reads: r.reads,
              writes: r.writes, shape: r.shape, stop: cx.stop, numbers: traced ? { ...st.scal } : null,
              temps: traced ? tempsOf(st) : null, changes: null, cuts: traced && cx.k !== null ? cutsOf(cx) : null,
            });
          }
          yield i;
        } else yield -1;
        if (cx.stop) { stopped = true; break; }
      }
    }
    if (until && !stopped) throw placeError(new FrameError(`This repeat has run ${MAX_PASSES} times without stopping`, null, 'runaway'), env, st, b, null, null, MAX_PASSES - 1, blk, null, up);
    if (stopped && blk.kind === 'once') break;
  }
}

// ---------- the shared interface (DESIGN §8) ----------
/**
 * Run a sheet (or a program { name: sheet }: the routine env.routine, else 'main', else the first) on
 * `state`. Yields once after every step at any depth (≥ 0: a stop of the player's program; -1: a step
 * inside a tile). Returns { returns: the numbers named by env.returns }. The temporaries the run made
 * on `state` are dropped when it ends (after a fault they stay, marked temp: true).
 */
export function* execSheet(sheet, state, env) {
  env = ready(env);
  if (!Array.isArray(sheet)) {
    const names = Object.keys(sheet);
    const name = Object.hasOwn(sheet, env.routine) ? env.routine : Object.hasOwn(sheet, 'main') ? 'main' : names[0];
    env = { ...env, program: env.program || sheet, routine: name };
    sheet = sheet[name];
  }
  if (!env.depth) env.meter.runs++;
  if (env.held && !env.frame) { // registers: the run's own frame (memory and env.returns are free)
    const held = env.held, fr = pushFrame(held, newFrame(env.routine, env.returns));
    try { yield* runBlocks(sheet, state, { ...env, frame: fr }); } finally { dropFrame(held, fr); }
  } else yield* runBlocks(sheet, state, env);
  dropTemps(state); // a fault leaves them in place, marked temp: true, for the screen to show
  return { returns: env.returns ? env.returns.map((n) => state.scal[n]) : [] };
}

/** ctx.view(name, rows, cols) as a rectangle and shape (API.md §2.5): per axis an index, [lo, hi) or null. */
function viewOf(st, v) {
  const arr = getArr(st, v.name);
  if (!arr) throw new Error(`Frames: no array is called ${v.name}`);
  const axis = (sel, n, what) => {
    if (sel === null || sel === undefined) return [0, n, false];
    const [lo, hi, one] = typeof sel === 'number' ? [sel, sel + 1, true] : [sel[0], sel[1], false];
    if (!(Number.isInteger(lo) && Number.isInteger(hi) && lo >= 0 && hi <= n && lo <= hi)) throw new Error(`Frames: the view of ${v.name} reaches outside its ${what}`);
    return [lo, hi, one];
  };
  const [r0, r1, ri] = axis(v.rows, arr.r, 'rows');
  const [c0, c1, ci] = arr.kind === 'vec' ? [0, 1, false] : axis(v.cols, arr.c, 'columns');
  const shape = ri && ci ? 'num' : ri ? 'row' : ci ? 'col' : arr.kind === 'vec' ? 'col' : 'blk';
  return { arr, rect: { r0, r1, c0, c1 }, shape, label: `a part of ${v.name}` };
}
function inValue(b, P, name, q) {
  if (b instanceof fp.Real) return b;
  if (typeof b === 'number') {
    if (!Number.isFinite(b)) throw new Error(`Frames: ${name} gets ${b} for ${q}, which is not a finite number`);
    return fp.fromValue(b, P);
  }
  if (typeof b === 'string') {
    try { return fp.fromString(b, P); } catch { throw new Error(`Frames: ${name} gets "${b}" for ${q}, which is not a number`); }
  }
  throw new Error(`Frames: ${name} gets ${typeof b} for ${q}, and wants a number`);
}

/**
 * What a driver's ctx.call and a step's call both use (API.md §2.5, §10). `bindings`:
 *  - an object (or nothing): param → memory name, or a view { name, rows, cols } for an array; for an
 *    `in` number a memory name, a number, a decimal string or a Real. Unbound params use the memory
 *    entry of the same name. The results are stored in memory (bindings[result] or the result's name).
 *  - an array: one entry per parameter in order; for a number a value (a string is always a value).
 *    Nothing is stored.
 * Returns { returns: Real[] } in the order of the signature (the judge turns them into JS numbers).
 * Authoring mistakes (unknown memory names, wrong counts, bad values) throw a plain Error before
 * anything is counted.
 */
export function* callRoutine(name, bindings, state, env) {
  env = ready(env);
  const rec = resolve(env, name, null), sig = sigOf(rec, name), P = env.P;
  const positional = Array.isArray(bindings), named = !positional && bindings ? bindings : {};
  // Working arrays: made afresh, except, by name, one the bindings name or memory has (the job's main
  // routine works in its memory's scratch, which the screen shows). A positional list never has them.
  const lent = positional || !sig.scratch.length ? [] : sig.scratch.filter((q) => Object.hasOwn(named, q.name) || getArr(state, q.name));
  const qs = lent.length ? sig.all.filter((q) => !sig.scratch.includes(q) || lent.includes(q)) : sig.ins;
  if (positional && bindings.length !== qs.length) throw new Error(`Frames: ${name} takes ${sig.ins.length} argument${sig.ins.length === 1 ? '' : 's'} (${sig.text}), and the call gives ${bindings.length}${bindings.length === sig.all.length && sig.scratch.length ? `: its working arrays (${sig.scratch.map((q) => q.name).join(', ')}) are its own, not passed` : ''}`);
  const sub = { arrays: {}, scal: {}, marks: {} }, binds = [], lens = {};
  for (const i of bindOrder(qs)) {
    const q = qs[i], b = positional ? bindings[i] : Object.hasOwn(named, q.name) ? named[q.name] : q.name;
    if (q.kind === 'num') {
      if (!positional && typeof b === 'string') {
        if (Object.hasOwn(state.scal, b)) { sub.scal[q.name] = state.scal[b]; continue; }
        if (!Object.hasOwn(named, q.name)) throw new Error(`Frames: ${name} needs ${q.name}, and memory has no number of that name`);
      }
      sub.scal[q.name] = inValue(b, P, name, q.name);
      continue;
    }
    let arr, rect, shape, label, whole;
    if (typeof b === 'string') {
      arr = getArr(state, b);
      if (!arr) throw new Error(`Frames: ${name} needs an array for ${q.name}, and memory has none called ${b}`);
      rect = { r0: 0, r1: arr.r, c0: 0, c1: arr.c }; shape = arr.kind === 'vec' ? 'col' : 'blk'; label = b; whole = true;
    } else if (b && typeof b === 'object' && typeof b.name === 'string') ({ arr, rect, shape, label } = viewOf(state, b)), (whole = false);
    else throw new Error(`Frames: ${name} needs an array or a view for ${q.name}`);
    bindArray(name, q, arr, rect, shape, whole, label, null, null, sub, binds, lens);
  }
  if (!sig.legacy) for (const r of sig.rets) sub.scal[r] = constOf(P).zero;
  unalias(binds, sub);
  if (!env.depth) env.meter.runs++;
  yield* invoke(env, name, rec, sub, { name, binds, state, env }, lens);
  copyOut(binds, sub, null);
  const out = results(sig, sub, name);
  if (!positional) sig.rets.forEach((r, i) => { state.scal[Object.hasOwn(named, r) && typeof named[r] === 'string' ? named[r] : r] = out[i]; });
  return { returns: out };
}

// ---------- compatibility ----------
/**
 * Run one parsed step on `st` (mutated), traced, at once. k is the loop's position (null outside a loop)
 * and modes says how the loop cuts each array (from loopInfo). → { cost, reads, writes, explain, shape, note, stop? }
 */
export function execOrder(node, st, k, env, modes = null) {
  prep(node);
  const meter = makeMeter();
  const e = makeEnv({ ...env, meter, hooks: null, own: env.own ?? !(env.depth > 0) });
  const cx = makeCx(st, e);
  cx.k = k; cx.modes = modes; cx.res = newRes(); cx.tr = true; cx.text = node.text || '';
  try {
    if (node.calls.length) { cx.results = new Map(); const g = callPhase(cx, node); while (!g.next().done); }
    runStep(cx, node);
  } catch (err) { throw asFault(err) || err; }
  const r = cx.res, out = { cost: meter.cycles, reads: r.reads, writes: r.writes, explain: r.explain, shape: r.shape, note: r.note };
  if (node.k === 'stop') out.stop = cx.stop;
  return out;
}

export const STOP_LIMIT = 4000;
/**
 * Run a whole program on `st` (mutated), synchronously. Returns { stops, cost, error, state, truncated }.
 * A stop is the state after one step (or on arriving at a position, o = -1), with b (block), pos (which
 * pass of the block, from 0), k (the loop's position, null outside loops); at most STOP_LIMIT are kept.
 * The meter comes from env.meter, else a new one with env.maxCost as its ceiling.
 */
export function runSheet(sheet, st, env = {}, { trace = true } = {}) {
  const stops = [];
  let error = null, truncated = false;
  const meter = env.meter || makeMeter({ ceiling: env.maxCost ?? Infinity });
  const c0 = meter.cycles, cost = () => meter.cycles - c0;
  const room = () => (stops.length < STOP_LIMIT ? true : ((truncated = true), false));
  const hooks = trace ? {
    // a stop inside a block inside a block keeps the outer b, k, pos, o and adds inner: { o, k, pass } (o -1 on arriving)
    enter: (p) => { if (!p.depth && room()) stops.push({ ...cloneState(st), cost: cost(), b: p.b, k: p.k, pos: p.pass, o: p.o ?? -1, ...(p.k2 === undefined ? {} : { k2: p.k2 }), ...(p.inner ? { inner: p.inner } : {}) }); },
    stop: (r) => {
      if (r.depth || !room()) return;
      stops.push({ ...cloneState(st), b: r.b, k: r.k, pos: r.pass, o: r.o, ...(r.k2 === undefined ? {} : { k2: r.k2 }), ...(r.inner ? { inner: r.inner } : {}), reads: r.reads, writes: r.writes, explain: r.explain, note: r.note, shape: r.shape, stop: r.stop, cost: cost(), costDelta: r.cost });
    },
    tracing: () => stops.length < STOP_LIMIT,
  } : null;
  const e = makeEnv({ ...env, meter, hooks });
  try {
    const g = execSheet(sheet, st, e);
    while (!g.next().done);
  } catch (err) {
    const f = asFault(err);
    if (!f) throw err;
    error = f;
    error.at = f.top || { b: 0, k: null, pos: 0, o: -1 };
    if (trace) stops.push({ ...cloneState(st), cost: cost(), ...error.at, error, reads: [], writes: [], explain: {} });
  }
  return { stops, cost: cost(), error, state: st, truncated };
}

/** Steps of a sheet (a loop or repeat counts one more for its header, a block inside a block too); a program sums its routines. */
const blockSize = (blk) => blk.orders.reduce((s, x) => s + (isBlock(x) ? blockSize(x) : 1), 0) + (blk.kind ? (blk.kind === 'once' ? 0 : 1) : blk.sweep ? 1 : 0);
export const sheetSize = (sheet) => (Array.isArray(sheet)
  ? sheet.reduce((s, blk) => s + blockSize(blk), 0)
  : Object.values(sheet).reduce((s, sh) => s + sheetSize(sh), 0));
