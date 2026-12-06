// lang.js — tokenizer, indentation parser and static checks for the EPSILON order code: a small
// Python-like, 0-indexed language with NumPy-style arrays (API.md §6; DESIGN §2, §7.14).

export const KEYWORDS = new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'break', 'continue', 'pass', 'return', 'and', 'or', 'not']);
/** Python words the order code rejects, each with what to do instead. */
export const REJECTED = Object.assign(Object.create(null), {
  def: 'the def line is given above the editor; write only the body of the routine here',
  class: 'there are no classes in the order code',
  import: 'there is nothing to import: sqrt, abs, sign, min, max, sum, len and dot are built in',
  from: 'there is nothing to import: sqrt, abs, sign, min, max, sum, len and dot are built in',
  as: "'as' is not in the order code",
  lambda: 'there are no lambdas in the order code: write the expression where it is needed',
  global: 'there are no global variables: every variable belongs to the routine that assigns it',
  nonlocal: 'there are no global variables: every variable belongs to the routine that assigns it',
  try: 'there is no try: a fault stops the deck and shows where it happened',
  except: 'there is no try or except: a fault stops the deck and shows where it happened',
  finally: 'there is no try or finally: a fault stops the deck and shows where it happened',
  raise: 'there is no raise: to stop early, write return',
  with: "'with' is not in the order code",
  assert: 'there is no assert: the acceptance test checks the result',
  del: 'there is no del: variables last until the routine returns',
  yield: 'there is no yield: a routine hands back its results with return',
  is: "there is no 'is': compare numbers with == or !=",
  True: 'there is no True: a condition is a comparison, like k < n (for an endless loop, give the while a comparison that stays true and leave with break or return)',
  False: 'there is no False: a condition is a comparison, like k < n',
  None: 'there is no None: a variable has no value until you assign one',
  async: "'async' is not in the order code",
  await: "'await' is not in the order code",
  match: "'match' is not in the order code: use if, elif and else",
});
export const BUILTINS = Object.assign(Object.create(null), {
  sqrt: { args: 1 }, abs: { args: 1 }, sign: { args: 1 }, max: { args: 2 }, min: { args: 2 },
  len: { args: 1 },
  dot: { args: 2 }, sum: { args: 1 },
});
/** Names that cannot be variables, routines, natives or parameters. */
export const RESERVED = new Set([...KEYWORDS, ...Object.keys(REJECTED), ...Object.keys(BUILTINS).filter((n) => n !== 'sum'), 'acc', 'range']);
// Iterator calls have their own grammar after 'in'.
export const ITERATORS = new Set(['range', 'enumerate', 'zip']);
export const INT_LIMIT = 1e9;

/** A compile-time error with a 1-based line and column. */
export class LangError extends Error {
  constructor(message, line, col, routine = null) {
    super(message);
    this.name = 'LangError';
    this.line = line; this.col = col; this.routine = routine;
  }
  toJSON() { return { routine: this.routine, line: this.line, col: this.col, message: this.message }; }
}

// ------------------------------------------------------------- tokenizer

const NUM_RE = /(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+|\d+/y;
const NAME_RE = /[A-Za-z_][A-Za-z0-9_]*/y;
const OPS = ['//=', '**=', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '//', '**', '@', '<', '>', '=', '+', '-', '*', '/', '%', '(', ')', '[', ']', ',', ':', '.'];
const OPEN = { '(': ')', '[': ']' };

/** Split source into logical lines: { line, indent, tokens: [{t, v, col}] }. */
export function tokenize(src) {
  const out = [];
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  // Indentation as Python measures it: a tab goes to the next multiple of 8 columns. As in Python,
  // a mixture of tabs and spaces whose meaning depends on the tab width is an error: each line must
  // compare with the open indentation levels the same way with tabs of width 8 and of width 1.
  const levels = [[0, 0]];
  const mixed = (line) => new LangError('this line mixes tabs and spaces in its indentation, so how far it is indented is unclear: indent with spaces only', line, 1);
  for (let li = 0; li < lines.length; li++) {
    const text = lines[li];
    const line = li + 1;
    let pos = 0, col = 0, narrow = 0;
    while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) {
      col = text[pos] === '\t' ? (Math.floor(col / 8) + 1) * 8 : col + 1;
      narrow++;
      pos++;
    }
    if (pos >= text.length || text[pos] === '#') continue;
    while (levels.length > 1 && col < levels[levels.length - 1][0]) levels.pop();
    const [w, n] = levels[levels.length - 1];
    if (col === w) { if (narrow !== n) throw mixed(line); }
    else if (col > w) { if (narrow <= n) throw mixed(line); levels.push([col, narrow]); }
    const indent = col;
    const tokens = [];
    const brackets = [];
    while (pos < text.length) {
      const c = text[pos];
      if (c === ' ' || c === '\t') { pos++; continue; }
      if (c === '#') break;
      const tcol = pos + 1;
      NUM_RE.lastIndex = pos;
      let m = NUM_RE.exec(text);
      if (m && m.index === pos) {
        const v = m[0];
        const after = text[pos + v.length];
        if (after !== undefined && /[A-Za-z0-9_.]/.test(after)) {
          const word = /^[A-Za-z0-9_.]+/.exec(text.slice(pos))[0];
          throw new LangError(`'${word}' is not a number the machine reads: write digits, with a '.' or an exponent for a real (2.5, 1e-3); no underscores, hex or j`, line, tcol);
        }
        tokens.push({ t: /^\d+$/.test(v) ? 'int' : 'real', v, col: tcol });
        pos += v.length;
        continue;
      }
      NAME_RE.lastIndex = pos;
      m = NAME_RE.exec(text);
      if (m && m.index === pos) {
        const v = m[0];
        tokens.push({ t: KEYWORDS.has(v) ? 'kw' : 'name', v, col: tcol });
        pos += v.length;
        continue;
      }
      const op = OPS.find((o) => text.startsWith(o, pos));
      if (op === '**' || op === '**=') throw new LangError(`there is no power operator '**': multiply instead, like x * x for x squared`, line, tcol);
      if (op) {
        if (OPEN[op]) brackets.push({ v: op, col: tcol });
        else if (op === ')' || op === ']') brackets.pop();
        tokens.push({ t: 'op', v: op, col: tcol }); pos += op.length; continue;
      }
      let msg = `unexpected character '${c}'`;
      if (c === '^') msg = `there is no power operator '^': multiply instead, like x * x for x squared`;
      else if (c === ';') msg = `put one statement on each line, without ';'`;
      else if (c === '\\') msg = `a statement must fit on one line: there is no line continuation with '\\'`;
      else if (c === '{' || c === '}') msg = `there are no dicts or sets, and blocks are marked by ':' and indentation`;
      else if (c === '&') msg = `write 'and' to join two conditions`;
      else if (c === '|') msg = `write 'or' to join two conditions`;
      else if (c === '~') msg = `there are no bitwise operators`;
      else if (c === '!') msg = `write 'not' to negate a condition, or '!=' for "not equal"`;
      else if (c === '"' || c === "'") msg = `there are no strings in the order code (and no docstrings: write a comment with #)`;
      throw new LangError(msg, line, tcol);
    }
    if (brackets.length) {
      const b = brackets[brackets.length - 1];
      throw new LangError(`'${b.v}' is not closed: a statement must fit on one line, so close it with '${OPEN[b.v]}' on this line`, line, b.col);
    }
    out.push({ line, indent, tokens, endCol: text.length + 1 });
  }
  return out;
}

// ---------------------------------------------------------------- parser

const HEADER_WORDS = new Set(['if', 'elif', 'else', 'while', 'for']);

class LineParser {
  constructor(ln) { this.ln = ln; this.toks = ln.tokens; this.i = 0; }
  peek(k = 0) { return this.toks[this.i + k]; }
  at(t, v) { const x = this.toks[this.i]; return x && x.t === t && (v === undefined || x.v === v); }
  atOp(v) { return this.at('op', v); }
  next() { return this.toks[this.i++]; }
  col() { const x = this.toks[this.i]; return x ? x.col : this.ln.endCol; }
  err(msg, col = this.col()) { throw new LangError(msg, this.ln.line, col); }
  describe(x) { return x ? `'${x.v}'` : 'the end of the line'; }
  expectOp(v, what) {
    if (!this.atOp(v)) this.err(`expected '${v}'${what ? ' ' + what : ''}, found ${this.describe(this.peek())}`);
    return this.next();
  }
  done() { return this.i >= this.toks.length; }
  /** End of a statement. `what` names the statement for the message. */
  expectEnd(what = 'statement') {
    if (this.done()) return;
    const x = this.peek();
    if (x.t === 'op' && x.v === ':' && what !== 'header') this.err(`unexpected ':' after the ${what}`);
    if (x.t === 'op' && x.v === '[') this.err(`write a matrix entry as A[i, j] (one pair of brackets, with a comma), not A[i][j]`);
    if (x.t === 'op' && x.v === '=' && what === 'condition') this.err(`'=' assigns; to compare two numbers write '=='`);
    if (x.t === 'op' && x.v === '=' && what === 'assignment') this.err(`one assignment per line: a = b = 0 is not allowed; write each '=' on a line of its own`);
    if (x.t === 'kw' && x.v === 'if') this.err(`there are no conditional expressions (a if c else b): write an if statement`);
    if (x.t === 'kw' && x.v === 'for') this.err(`put a comprehension in square brackets, as in x[:] = [v[i] for i in range(n)]`);
    this.err(`unexpected ${this.describe(x)} after the ${what}`);
  }
  /** The ':' that ends a block header, and nothing after it. */
  expectColon(word) {
    if (this.done()) this.err(`end the ${word} line with ':'`);
    if (!this.atOp(':')) this.expectEnd(word === 'else' ? "'else'" : 'condition');
    this.next();
    if (!this.done()) this.err(`put the block on the next line, indented, not after the ':'`);
  }

  // expression grammar ------------------------------------------------
  expr() { return this.orExpr(); }
  orExpr() {
    let l = this.andExpr();
    while (this.at('kw', 'or')) { const t = this.next(); l = { type: 'logic', op: 'or', left: l, right: this.andExpr(), line: this.ln.line, col: t.col }; }
    return l;
  }
  andExpr() {
    let l = this.notExpr();
    while (this.at('kw', 'and')) { const t = this.next(); l = { type: 'logic', op: 'and', left: l, right: this.notExpr(), line: this.ln.line, col: t.col }; }
    return l;
  }
  notExpr() {
    if (this.at('kw', 'not')) { const t = this.next(); return { type: 'not', expr: this.notExpr(), line: this.ln.line, col: t.col }; }
    return this.cmpExpr();
  }
  cmpExpr() {
    const l = this.sum();
    const x = this.peek();
    const isCmp = (y) => y && y.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(y.v);
    if (x && x.t === 'kw' && x.v === 'in') this.err(`there are no lists to search with 'in'; compare numbers with ==`, x.col);
    if (x && x.t === 'name' && x.v === 'is') this.err(REJECTED.is, x.col);
    if (isCmp(x)) {
      this.next();
      const r = this.sum();
      const y = this.peek();
      if (isCmp(y)) this.err(`comparisons cannot be chained; write two comparisons joined by 'and', like a < b and b < c`, y.col);
      return { type: 'cmp', op: x.v, left: l, right: r, line: this.ln.line, col: x.col };
    }
    return l;
  }
  sum() {
    let l = this.term();
    for (;;) {
      const x = this.peek();
      if (x && x.t === 'op' && (x.v === '+' || x.v === '-')) { this.next(); l = { type: 'bin', op: x.v, left: l, right: this.term(), line: this.ln.line, col: x.col }; }
      else return l;
    }
  }
  term() {
    let l = this.unary();
    for (;;) {
      const x = this.peek();
      if (x && x.t === 'op' && (x.v === '@' || x.v === '*' || x.v === '/' || x.v === '//' || x.v === '%')) { this.next(); l = { type: 'bin', op: x.v, left: l, right: this.unary(), line: this.ln.line, col: x.col }; }
      else return l;
    }
  }
  unary() {
    const x = this.peek();
    if (x && x.t === 'op' && x.v === '-') { this.next(); return { type: 'neg', expr: this.unary(), line: this.ln.line, col: x.col }; }
    if (x && x.t === 'op' && x.v === '+') { this.next(); return { type: 'pos', expr: this.unary(), line: this.ln.line, col: x.col }; }
    return this.primary();
  }
  primary() {
    const x = this.peek();
    const line = this.ln.line;
    if (!x) this.err('expected a value, found the end of the line');
    if (x.t === 'int') {
      this.next();
      const v = Number(x.v);
      if (!(v <= INT_LIMIT)) this.err(`integer ${x.v} is too large: integers must stay within ±10⁹ (1 000 000 000). Write ${x.v}.0 to make it a real`, x.col);
      return { type: 'int', value: v, text: x.v, line, col: x.col };
    }
    if (x.t === 'real') { this.next(); return { type: 'real', text: x.v, line, col: x.col }; }
    if (x.t === 'op' && x.v === '(') {
      this.next();
      let e = this.expr();
      if (this.at('kw', 'for')) e = this.comprehension(e, 'generator');
      if (this.atOp(',')) this.err(`there are no tuples: a value is one number`);
      this.expectOp(')', 'to close the parenthesis');
      return e;
    }
    if (x.t === 'op' && x.v === '[') {
      this.next();
      const value = this.atOp(']') ? null : this.expr();
      if (!value || !this.at('kw', 'for')) this.err('arrays cannot be created from a list literal: use a declared workspace, or write [expression for i in range(n)]', x.col);
      const e = this.comprehension(value, 'comp');
      this.expectOp(']', 'to close the comprehension');
      return e;
    }
    if (x.t === 'name') {
      if (x.v in REJECTED) this.err(REJECTED[x.v], x.col);
      this.next();
      if (this.atOp('(')) {
        if (x.v === 'range') this.err(`range(…) supplies a loop or comprehension: write for i in range(n): or sum(i for i in range(n))`, x.col);
        this.next();
        const args = this.args(x.v);
        return { type: 'func', name: x.v, args, line, col: x.col };
      }
      return this.reference(x);
    }
    if (x.t === 'kw') this.err(`expected a value here, found the keyword '${x.v}'`, x.col);
    this.err(`expected a value, found ${this.describe(x)}`, x.col);
  }
  args(fname) {
    const args = [];
    if (this.atOp(')')) { this.next(); return args; }
    for (;;) {
      const a = this.peek(), b = this.peek(1);
      if (a && a.t === 'name' && b && b.t === 'op' && b.v === '=') this.err(`arguments have no names here: give them in the order of the def line, as in ${fname}(…, ${a.v === 'x' ? '1' : '…'}, …)`, a.col);
      let value = this.expr();
      if (this.at('kw', 'for')) value = this.comprehension(value, 'generator');
      args.push(value);
      if (this.atOp(',')) { this.next(); continue; }
      this.expectOp(')', 'to close the argument list');
      return args;
    }
  }
  // The clause shared by a for statement and either spelling of a comprehension.
  iteration() {
    const vars = [], varCols = [];
    do {
      const v = this.peek();
      if (!v || v.t !== 'name') this.err("expected a loop variable, as in for i in range(n):");
      if (v.v in REJECTED) this.err(REJECTED[v.v], v.col);
      this.next();
      vars.push(v.v); varCols.push(v.col);
      if (!this.atOp(',')) break;
      this.next();
    } while (true);
    if (this.atOp('=')) this.err(`write for ${vars[0]} in range(n): — indices count from 0, so range(n) gives 0, 1, …, n - 1`);
    if (!this.at('kw', 'in')) this.err(`expected 'in' after the loop variable, as in for ${vars[0]} in range(n):`);
    this.next();
    const it = this.peek();
    let kind = 'vector', args;
    if (it && ITERATORS.has(it.v) && this.peek(1)?.v === '(') {
      kind = this.next().v;
      this.next();
      args = this.args(kind);
      if (kind === 'range' && (args.length < 1 || args.length > 3)) this.err('range takes one, two or three numbers: range(stop), range(start, stop) or range(start, stop, step)', it.col);
      if (kind === 'enumerate' && args.length !== 1) this.err('write enumerate(v) for one vector, with indices starting at 0', it.col);
      if (kind === 'zip' && args.length !== 2) this.err('write zip(u, v) for two vectors of equal length', it.col);
    } else args = [this.expr()];
    const pair = kind === 'enumerate' || kind === 'zip';
    if (vars.length !== (pair ? 2 : 1)) {
      const example = kind === 'enumerate' ? 'i, x in enumerate(v)' : kind === 'zip' ? 'a, b in zip(u, v)' : kind === 'range' ? 'i in range(n)' : 'x in v';
      this.err(`write for ${example}: with ${pair ? 'two names' : 'one name'}`, varCols[0]);
    }
    return { vars, varCols, iter: { kind, args } };
  }
  comprehension(value, type) {
    const { col } = this.next(); // for
    const clause = this.iteration();
    let filter = null;
    if (this.at('kw', 'if')) { this.next(); filter = this.expr(); }
    if (this.at('kw', 'for') || this.at('kw', 'if')) this.err('use one for and at most one if per comprehension; use nested loops for more clauses');
    return { type, value, ...clause, filter, line: this.ln.line, col };
  }
  reference(x) {
    const field = (name) => this.atOp('.') && this.peek(1)?.v === name;
    const transpose = field('T');
    if (transpose) { this.next(); this.next(); }
    let ref = this.atOp('[') ? this.indexTail(x)
      : x.v === 'acc' ? { type: 'acc', line: this.ln.line, col: x.col }
        : { type: 'name', name: x.v, line: this.ln.line, col: x.col };
    if (transpose) {
      if (x.v === 'acc') this.err('acc holds one number; use .T on a matrix', x.col);
      ref.transposed = true;
    }
    if (field('shape')) {
      this.next(); this.next();
      let axis = null;
      if (this.atOp('[')) {
        this.next(); axis = this.expr(); this.expectOp(']', 'after a single shape axis');
      }
      ref = { type: 'shape', array: ref, axis, line: this.ln.line, col: x.col };
    }
    if (this.atOp('.')) this.err(attributeMessage(x.v, this.peek(1)), x.col);
    return ref;
  }
  /** One position inside [...]: an index expression, or a slice with optional bounds. */
  indexPart() {
    const c = this.col();
    let lo = null;
    if (!this.atOp(':')) {
      lo = this.expr();
      if (!this.atOp(':')) return { type: 'at', expr: lo, col: c };
    }
    this.next(); // ':'
    let hi = null;
    if (!this.atOp(',') && !this.atOp(']') && !this.atOp(':')) hi = this.expr();
    if (this.atOp(':')) this.err(`a slice has no step: write v[a:b] for entries a to b - 1`);
    return lo === null && hi === null ? { type: 'all', col: c } : { type: 'range', lo, hi, col: c };
  }
  indexTail(nameTok) {
    const open = this.next();
    const parts = [];
    for (;;) {
      parts.push(this.indexPart());
      if (this.atOp(',')) { this.next(); continue; }
      this.expectOp(']', 'to close the index');
      break;
    }
    if (parts.length > 2) this.err('at most two indices are allowed: v[i] for a vector, A[i, j] for a matrix', open.col);
    if (this.atOp('[')) this.err(`write a matrix entry as A[i, j] (one pair of brackets, with a comma), not A[i][j]`);
    return { type: 'index', name: nameTok.v, parts, line: this.ln.line, col: nameTok.col };
  }
  target() {
    const x = this.peek();
    if (!x || x.t !== 'name') this.err(`expected a variable or array entry, found ${this.describe(x)}`);
    if (x.v in REJECTED) this.err(REJECTED[x.v], x.col);
    this.next();
    const ref = this.reference(x);
    if (ref.type === 'shape' || (ref.type === 'name' && ref.transposed)) this.err('assign entries, as in A.T[i, j] = value; an array keeps its declared shape', x.col);
    return ref;
  }
}

function attributeMessage(name, after) {
  const attr = after && after.t === 'name' ? after.v : '';
  if (['np', 'numpy', 'math', 'scipy', 'la', 'linalg'].includes(name)) {
    if (['sqrt', 'abs', 'sign', 'dot', 'max', 'min', 'sum'].includes(attr)) return `there are no modules: ${attr} is built in, so write ${attr}(…)`;
    if (['zeros', 'ones', 'empty', 'array', 'zeros_like', 'copy', 'eye', 'identity', 'arange'].includes(attr)) return `arrays cannot be created here: the arrays you may use are the ones in the def line, including its scratch arrays`;
    return `there are no modules or imports: the built-in functions are sqrt, abs, sign, min, max, sum, len and dot`;
  }
  if (['sum', 'max', 'min', 'dot'].includes(attr)) return `write ${attr}(${name}${attr === 'dot' ? ', v' : ''}) to call the built-in function`;
  if (attr === 'size') return `use len(${name}) for its length or number of rows, or ${name}.shape[1] for its number of columns`;
  if (attr === 'T') return `write the transpose on the matrix name, as in ${name}.T[i, j]`;
  return `there are no attributes or methods ('${name}.${attr || '…'}'): use .T on a matrix or .shape[axis] on an array`;
}

/** Source text of a run of tokens, spaced the way the manual writes code. */
export function tokensText(toks) {
  let out = '';
  for (const t of toks) {
    const v = t.v;
    if (!out) out = v;
    else if (v === ',') out += ',';
    else if (v === ']' || v === ')' || v === ':' || out.endsWith('[') || out.endsWith('(') || out.endsWith(':')) out += v;
    else if ((v === '[' || v === '(') && /[A-Za-z0-9_]$/.test(out)) out += v;
    else out += ' ' + v;
  }
  return out;
}

/** Split tokens at commas outside brackets. */
function splitTop(toks) {
  const parts = [[]];
  let depth = 0;
  for (const t of toks) {
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) depth++;
    else if (t.t === 'op' && (t.v === ')' || t.v === ']')) depth--;
    if (t.t === 'op' && t.v === ',' && depth === 0) { parts.push([]); continue; }
    parts[parts.length - 1].push(t);
  }
  return parts;
}
const sameTokens = (a, b) => a.length === b.length && a.every((t, k) => t.t === b[k].t && t.v === b[k].v);

const OLD_END_WORDS = new Set(['end', 'endif', 'endfor', 'endwhile', 'next', 'done', 'fi', 'wend']);
const DECL_WORDS = new Set(['let', 'var', 'int', 'real', 'float', 'double', 'integer', 'local', 'dim']);
const ASSIGN_OPS = ['=', '+=', '-=', '*=', '/=', '//=', '%='];

/**
 * Parse a routine body into an AST: an array of statements.
 * Statement nodes: assign, swap, unpack, call (with targets), for, foreach, while, if, break, continue, pass,
 * return (and expr, only with opts.allowExpr, for the immediate line).
 */
export function parse(src, opts = {}) {
  const lines = tokenize(src);
  let i = 0;
  function parseBlock(indent, depth) {
    const stmts = [];
    while (i < lines.length) {
      const ln = lines[i];
      if (ln.indent < indent) break;
      if (ln.indent > indent) throw new LangError('unexpected indentation: indent a line only when it belongs to the if, elif, else, while or for line above it (that line ends with \':\')', ln.line, ln.indent + 1);
      stmts.push(parseStatement(ln, indent, depth));
    }
    return stmts;
  }
  function parseBody(header, indent, depth) {
    const nxt = lines[i];
    if (!nxt || nxt.indent <= indent) {
      throw new LangError(`expected an indented block after this ${header.word} line: indent the lines that belong to it (write pass for none)`, header.line, header.col);
    }
    return parseBlock(nxt.indent, depth + 1);
  }
  /** After a for or while block: Python's for … else is not supported. */
  function noLoopElse(indent, word) {
    const ln = lines[i];
    if (ln && ln.indent === indent && ln.tokens[0].t === 'kw' && ln.tokens[0].v === 'else') {
      throw new LangError(`${word} … else is not in the order code: use a variable to remember whether the loop ended early`, ln.line, ln.tokens[0].col);
    }
  }
  function parseStatement(ln, indent, depth) {
    const p = new LineParser(ln);
    const first = p.peek();
    const line = ln.line, col = first.col;
    i++;
    if (first.t === 'kw' && first.v === 'not' && opts.allowExpr) { const e = p.expr(); p.expectEnd('expression'); return { type: 'expr', expr: e, line, col }; }
    if (first.t === 'kw') {
      switch (first.v) {
        case 'for': {
          p.next();
          const clause = p.iteration();
          p.expectColon('for');
          const body = parseBody({ word: "'for'", line, col }, indent, depth);
          noLoopElse(indent, 'for');
          if (clause.iter.kind !== 'range') return { type: 'foreach', ...clause, body, line, col };
          const args = clause.iter.args;
          const [from, to, step] = args.length === 1 ? [null, args[0], null] : [args[0], args[1], args[2] ?? null];
          return { type: 'for', var: clause.vars[0], varCol: clause.varCols[0], from, to, step, body, line, col };
        }
        case 'while': {
          p.next();
          const cond = p.expr();
          p.expectColon('while');
          const body = parseBody({ word: "'while'", line, col }, indent, depth);
          noLoopElse(indent, 'while');
          return { type: 'while', cond, body, line, col };
        }
        case 'if': {
          p.next();
          const cond = p.expr();
          p.expectColon('if');
          const branches = [{ cond, body: parseBody({ word: "'if'", line, col }, indent, depth), line, col }];
          let elseBody = null, elseLine = null;
          while (i < lines.length && lines[i].indent === indent && lines[i].tokens[0].t === 'kw' && (lines[i].tokens[0].v === 'elif' || lines[i].tokens[0].v === 'else')) {
            const el = lines[i];
            const q = new LineParser(el);
            const w = q.next();
            i++;
            if (w.v === 'elif') {
              const c2 = q.expr();
              q.expectColon('elif');
              branches.push({ cond: c2, body: parseBody({ word: "'elif'", line: el.line, col: w.col }, indent, depth), line: el.line, col: w.col });
            } else {
              if (q.at('kw', 'if')) q.err(`write elif instead of else if`, w.col);
              q.expectColon('else');
              elseLine = el.line;
              elseBody = parseBody({ word: "'else'", line: el.line, col: w.col }, indent, depth);
              break;
            }
          }
          return { type: 'if', branches, elseBody, elseLine, line, col };
        }
        case 'elif': p.err(`'elif' without a matching 'if': line it up with an if above it`, col); break;
        case 'else': p.err(`'else' without a matching 'if': line it up with an if above it`, col); break;
        case 'break': case 'continue': case 'pass': p.next(); p.expectEnd(`'${first.v}'`); return { type: first.v, line, col };
        case 'return': {
          p.next();
          const values = [];
          if (!p.done()) {
            for (;;) {
              values.push(p.expr());
              if (p.atOp(',')) { p.next(); continue; }
              break;
            }
            p.expectEnd('return');
          }
          return { type: 'return', values, line, col };
        }
        case 'in': case 'and': case 'or': case 'not': default: p.err(`a statement cannot start with '${first.v}'`, col);
      }
    }
    if (first.t === 'name') {
      if (first.v in REJECTED) p.err(REJECTED[first.v], col);
      const second = p.peek(1);
      // the old order code, written from memory
      if (first.v === 'swap' && second && second.t === 'name') p.err(`write a swap as a, b = b, a`, col);
      if (OLD_END_WORDS.has(first.v) && ln.tokens.length === 1 && !opts.allowExpr) p.err(`blocks end by indentation; remove '${first.v}'`, col);
      if (DECL_WORDS.has(first.v) && second && second.t === 'name') p.err(`variables need no declaration: remove '${first.v}' and assign a value, as in ${second.v} = 0`, col);
      if (first.v === 'print') p.err(`there is no print: memory shows every variable and array as the program runs`, col);
      return parseSimple(p, ln, line, col);
    }
    if (opts.allowExpr) { const e = p.expr(); p.expectEnd('expression'); return { type: 'expr', expr: e, line, col }; }
    if (first.t === 'op' && first.v === '[') p.err(`arrays cannot be created here: the arrays you may use are the ones in the def line, including its scratch arrays`, col);
    p.err(`a statement must start with a name or a keyword, found ${p.describe(first)}`, col);
  }
  /** Assignment, swap, call or (immediate line) expression; the line starts with a name. */
  function parseSimple(p, ln, line, col) {
    const toks = ln.tokens;
    // find a top-level assignment operator
    let depth = 0, at = -1;
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (t.t === 'op' && (t.v === '(' || t.v === '[')) depth++;
      else if (t.t === 'op' && (t.v === ')' || t.v === ']')) depth--;
      else if (depth === 0 && t.t === 'op' && ASSIGN_OPS.includes(t.v)) { at = k; break; }
    }
    if (at < 0) {
      // a call statement, or (immediate line) an expression
      const nm = toks[0], br = toks[1];
      if (nm.t === 'name' && br && br.t === 'op' && br.v === '(' && (!(nm.v in BUILTINS) || (nm.v === 'sum' && !opts.allowExpr)) && nm.v !== 'range') {
        p.next(); p.next();
        const args = p.args(nm.v);
        if (!p.done() && !opts.allowExpr) {
          const x = p.peek();
          if (x.t === 'op' && x.v === '==') p.err(`use '=' to assign; '==' is only for comparisons in an if, elif or while`);
          p.err(`a call stands alone on its line: write t = ${nm.v}(…) and then use t`);
        }
        if (p.done()) return { type: 'call', name: nm.v, args, targets: [], line, col };
        p.i = 0;
      }
      if (opts.allowExpr) { const e = p.expr(); p.expectEnd('expression'); return { type: 'expr', expr: e, line, col }; }
      // not a statement: say why
      const target = p.target();
      const op = p.peek();
      if (op && op.t === 'op' && op.v === '==') p.err(`use '=' to assign; '==' is only for comparisons in an if, elif or while`);
      const op2 = p.peek(1);
      if (op && op.t === 'op' && (op.v === '+' || op.v === '-') && op2 && op2.t === 'op' && op2.v === op.v) p.err(`there is no '${op.v}${op.v}': write ${tokensText(toks.slice(0, p.i))} ${op.v}= 1`);
      if (nm.t === 'name' && nm.v in BUILTINS && br && br.v === '(') p.err(`'${nm.v}' is a built-in function: use its value, as in y = ${nm.v}(…)`, col);
      if (op && op.t === 'op' && op.v === ',') p.err(`two targets need '=': write a, b = b, a to swap, or c, s = f(…) for a routine's results`);
      p.err(`expected '=' after ${target.type === 'index' ? 'the array entry' : `'${target.name || 'acc'}'`}, found ${p.describe(op)}`);
    }
    const opTok = toks[at];
    if (opTok.v === '//=' || opTok.v === '%=') {
      const lhs = tokensText(toks.slice(0, at));
      p.err(`there is no '${opTok.v}': write ${lhs} = ${lhs} ${opTok.v.slice(0, -1)} …`, opTok.col);
    }
    const lhsParts = splitTop(toks.slice(0, at));
    if (lhsParts.some((x) => x.length === 0)) p.err(`expected a target before ','`);
    const targets = [];
    for (const part of lhsParts) {
      const q = new LineParser({ ...ln, tokens: part });
      targets.push(q.target());
      if (!q.done()) q.expectEnd('target');
    }
    p.i = at + 1;
    if (p.done()) p.err(`expected a value after '${opTok.v}'`);
    const rhsStart = p.i;
    const exprs = [];
    for (;;) {
      exprs.push(p.expr());
      if (p.atOp(',')) { p.next(); continue; }
      break;
    }
    p.expectEnd('assignment');
    const single = exprs.length === 1 ? exprs[0] : null;
    // a call with results: the right side is exactly a call of a routine (not a built-in)
    if (single && single.type === 'func' && (!(single.name in BUILTINS) || (single.name === 'sum' && targets.length > 1))) {
      if (opTok.v !== '=') p.err(`a routine call stands alone on its line: write t = ${single.name}(…), then ${tokensText(toks.slice(0, at))} ${opTok.v} t`, single.col);
      return { type: 'call', name: single.name, args: single.args, targets, line, col, callCol: single.col };
    }
    if (targets.length > 1 && opTok.v === '=' && single?.type === 'shape' && !single.axis) return { type: 'unpack', targets, expr: single, line, col };
    if (targets.length === 1 && exprs.length === 1) return { type: 'assign', target: targets[0], op: opTok.v, expr: single, line, col };
    if (targets.length === 2 && exprs.length === 2 && opTok.v === '=') {
      const rhs = splitTop(toks.slice(rhsStart));
      if (sameTokens(rhs[0], lhsParts[1]) && sameTokens(rhs[1], lhsParts[0])) return { type: 'swap', a: targets[0], b: targets[1], line, col };
    }
    if (targets.length === 1) p.err(`there are no tuples: a variable holds one number`, toks[rhsStart].col);
    p.err(`write one assignment per line (use a, b = b, a to swap, rows, cols = A.shape, or c, s = f(…) for a routine's results)`, col);
  }
  const base = lines.length ? lines[0].indent : 0;
  const body = parseBlock(base, 0);
  if (i < lines.length) {
    const ln = lines[i];
    throw new LangError('this line is indented less than the first line of the routine; line up the top-level statements with the first line', ln.line, ln.indent + 1);
  }
  return body;
}

// --------------------------------------------------------- static checks

/** A return that ends the routine at top level and gives only names: it is the routine's ending. */
function isFinalReturn(s) {
  return s && s.type === 'return' && s.values.every((v) => v.type === 'name' || v.type === 'acc');
}
/** The final return of a body (API §6.9), or null. */
export function finalReturn(stmts) {
  let k = stmts.length - 1;
  while (k >= 0 && stmts[k].type === 'pass') k--;
  return k >= 0 && isFinalReturn(stmts[k]) ? stmts[k] : null;
}

/**
 * Count statements (SIZE): every statement node, each 'elif' branch; 'else' lines, 'pass' and the
 * final return (API §6.9) are not counted.
 */
export function countStatements(stmts, top = true) {
  let n = 0;
  const fin = top ? finalReturn(stmts) : null;
  for (const s of stmts) {
    if (s.type === 'pass' || s === fin) continue;
    n += 1;
    if (s.type === 'for' || s.type === 'foreach' || s.type === 'while') n += countStatements(s.body, false);
    else if (s.type === 'if') {
      n += s.branches.length - 1;
      for (const b of s.branches) n += countStatements(b.body, false);
      if (s.elseBody) n += countStatements(s.elseBody, false);
    }
  }
  return n;
}

/** Symbols in a param shape entry: 'n', 'n-1', 'n+2', 3. Returns {sym, off} or {sym: null, off: k}. */
export function parseShapeEntry(x) {
  if (typeof x === 'number') return { sym: null, off: x };
  const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?:([+-])\s*(\d+))?\s*$/.exec(String(x));
  if (!m) {
    if (/^\s*\d+\s*$/.test(String(x))) return { sym: null, off: Number(x) };
    throw new Error(`bad shape entry '${x}' (use a number, a dimension name, or name±k)`);
  }
  return { sym: m[1], off: m[2] ? (m[2] === '-' ? -Number(m[3]) : Number(m[3])) : 0 };
}

function unknownRoutine(n, callables) {
  const names = [...callables.keys()];
  if (!names.length) return `unknown routine '${n}'; this job does not let you call any routines`;
  const m = closestName(n, names);
  return `unknown routine '${n}'${m ? `; did you mean '${m}'?` : ''}. This job may call ${names.join(', ')}`;
}

/** The closest name to n in names: same letters in another case, or one edit away (two for longer names). */
export function closestName(n, names) {
  let best = null, bestD = Infinity;
  const lim = n.length <= 1 ? 0 : n.length <= 3 ? 1 : 2;
  for (const c of new Set(names)) {
    if (c === n) continue;
    const d = c.toLowerCase() === n.toLowerCase() ? 0 : editDistance(n, c);
    if (d <= lim && d < bestD) { best = c; bestD = d; }
  }
  return best;
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const results = (params) => params.filter((p) => p.kind === 'scalar' && p.mode === 'out');
export { results as routineResults };
const list = (names) => names.join(', ');

/**
 * Static analysis of a routine body.
 * env: {
 *   name, params: [{name, kind, type, shape, mode, mask}],
 *   features: Set, disabled: Set,
 *   callables: Map name -> { params } (routines and natives this routine may call),
 *   extraArrays?: Map name -> {kind, type, mode}  (immediate line at memory level)
 *   extraScalars?: Set (names that exist as variables, immediate line)
 *   extraDims?: names, immediate?: bool
 * }
 * Annotates expression nodes with .shape ('s' scalar, 'v' vector, 'm' matrix, 'b' boolean) and
 * marks the final return (.final). Returns { errors: LangError[], locals, dims, calls }.
 */
const DIVIDER_DISABLED = `'/' is disabled in this job: the machine has no divider (whole-number // and % still work)`;

export function analyze(body, env) {
  const errors = [];
  const routine = env.name;
  const E = (msg, node, col) => { errors.push(new LangError(msg, node.line, col ?? node.col, routine)); };
  const arrays = new Map();
  const inScalars = new Map();
  const dims = new Set();
  const res = results(env.params);
  for (const p of env.params) {
    if (p.kind === 'scalar') { if (p.mode !== 'out') inScalars.set(p.name, p); }
    else arrays.set(p.name, p);
    for (const s of (p.shape || [])) { const se = parseShapeEntry(s); if (se.sym) dims.add(se.sym); }
  }
  if (env.extraArrays) for (const [k, v] of env.extraArrays) arrays.set(k, v);
  if (env.extraDims) for (const d of env.extraDims) dims.add(d);
  const features = env.features || new Set();
  const disabled = env.disabled || new Set();
  let scoped = new Set(); // comprehension binders never become routine locals
  const assigned = new Set([...inScalars.keys()]);
  if (env.extraScalars) for (const s of env.extraScalars) assigned.add(s);
  const calls = new Set();

  // pass 1: collect assigned scalar names
  const isVarName = (n) => !arrays.has(n) && !dims.has(n) && !RESERVED.has(n) && !env.callables.has(n);
  function collect(stmts) {
    for (const s of stmts) {
      // 'sum' was a legal routine name before the built-in existed. A declared routine
      // still takes precedence on its own statement, including when called from Try.
      if ((s.type === 'assign' && s.op === '=' || s.type === 'expr') && s.expr.type === 'func' &&
          s.expr.name === 'sum' && (routine === 'sum' || env.callables.has('sum'))) {
        Object.assign(s, { type: 'call', name: 'sum', targets: s.target ? [s.target] : [], args: s.expr.args, callCol: s.expr.col });
      }
      if (s.type === 'assign' && s.target.type === 'name' && isVarName(s.target.name)) assigned.add(s.target.name);
      else if (s.type === 'for') { if (isVarName(s.var)) assigned.add(s.var); collect(s.body); }
      else if (s.type === 'foreach') { for (const name of s.vars) if (isVarName(name)) assigned.add(name); collect(s.body); }
      else if (s.type === 'while') collect(s.body);
      else if (s.type === 'if') { for (const b of s.branches) collect(b.body); if (s.elseBody) collect(s.elseBody); }
      else if (s.type === 'swap') { for (const t of [s.a, s.b]) if (t.type === 'name' && isVarName(t.name)) assigned.add(t.name); }
      else if (s.type === 'call' || s.type === 'unpack') { for (const t of s.targets) if (t.type === 'name' && isVarName(t.name)) assigned.add(t.name); }
    }
  }
  collect(body);

  const known = () => [...arrays.keys(), ...dims, ...assigned];
  function didYouMean(n) {
    const m = closestName(n, known());
    return m ? `; did you mean '${m}'?` : '';
  }

  function nameKind(n, node) {
    if (arrays.has(n)) return arrays.get(n).kind === 'matrix' ? 'm' : 'v';
    if (scoped.has(n) || dims.has(n) || assigned.has(n)) return 's';
    if (n in BUILTINS) { E(`'${n}' is a built-in function; call it like ${n}(x)`, node); return 's'; }
    if (n === 'range') { E(`use range(…) in a loop or comprehension, as in for i in range(n):`, node); return 's'; }
    if (env.callables.has(n)) { E(`'${n}' is a routine; call it on a line of its own`, node); return 's'; }
    if (res.some((r) => r.name === n)) {
      E(`'${n}' has no value: nothing in this routine assigns to it. ${n} is the routine's result, so compute it in a variable, as in ${n} = 0, and hand it back with return ${n}`, node);
      return 's';
    }
    const hint = didYouMean(n);
    E(`unknown name '${n}': it is not a parameter or a dimension, and no line of this routine assigns to it${hint || `. Assign it first, as in ${n} = 0`}`, node);
    return 's';
  }

  // shape of an array reference (bare name or index node) when used as an array or element
  function indexShape(node, asArg) {
    const a = arrays.get(node.name);
    if (!a) {
      if (scoped.has(node.name) || dims.has(node.name) || assigned.has(node.name)) E(`'${node.name}' is a single number, not an array, so it takes no index`, node);
      else {
        const m = closestName(node.name, [...arrays.keys()]);
        E(`unknown array '${node.name}'${m ? `; did you mean '${m}'?` : '; your routine can use only the arrays in its def line'}`, node);
      }
      return 's';
    }
    if (node.transposed && a.kind !== 'matrix') E(`only a matrix has a transpose; read the vector as ${node.name}[i]`, node);
    const want = a.kind === 'matrix' ? 2 : 1;
    if (node.parts.length !== want) {
      if (a.kind === 'matrix') E(`'${node.name}' is a matrix: write ${node.name}[i, j] for one entry, or ${node.name}[i, :] for row i`, node);
      else E(`'${node.name}' is a vector; index it like ${node.name}[i]`, node);
      return 's';
    }
    let ranges = 0;
    for (const part of node.parts) {
      if (part.type === 'at') {
        expect(part.expr, 's', 'an index');
      } else {
        ranges++;
        if (part.type === 'range') { if (part.lo) expect(part.lo, 's', 'a slice bound'); if (part.hi) expect(part.hi, 's', 'a slice bound'); }
      }
    }
    if (ranges === 0) return 's';
    if (ranges === 1) return 'v';
    if (!asArg) E(`a sub-matrix like ${node.name}[a:b, c:d] can only be passed to a routine`, node);
    return 'm';
  }

  function expect(node, want, what) {
    const got = expr(node);
    if (got === want) return got;
    if (want === 's') {
      if (got === 'b') E(`a comparison cannot be used as ${what}`, node);
      else if (got === 'v') E(`a vector cannot be used as ${what}`, node);
      else if (got === 'm') E(`a matrix cannot be used as ${what}`, node);
    } else if (want === 'b') {
      if (got === 's') E(`a condition must be a comparison: write it out, like if x != 0: or while k < n:`, node);
      else E(`a condition must be a comparison, like x > 0`, node);
    }
    return got;
  }

  function checkBinder(n, node, col) {
    if (arrays.has(n)) E(`'${n}' is an array and cannot be a loop variable`, node, col);
    else if (dims.has(n)) E(`'${n}' is a dimension (an array size) and cannot be a loop variable; use another name, like i`, node, col);
    else if (n === 'acc') E(`'acc' cannot be a loop variable`, node, col);
    else if (RESERVED.has(n)) E(`'${n}' is a built-in name and cannot be a loop variable`, node, col);
    else if (env.callables.has(n)) E(`'${n}' is a routine and cannot be a loop variable`, node, col);
  }

  function checkIteratorEnabled(kind, node) {
    if (ITERATORS.has(kind) && disabled.has(kind)) E(`'${kind}' is disabled in this job; use a while loop and index the vector directly`, node);
  }
  function checkIteration(node) {
    const { vars, varCols, iter } = node;
    checkIteratorEnabled(iter.kind, node);
    vars.forEach((n, i) => checkBinder(n, node, varCols[i]));
    if (new Set(vars).size !== vars.length) E('use a separate name for each loop variable, as in for a, b in zip(u, v):', node);
    for (const a of iter.args) {
      if (iter.kind === 'range') expect(a, 's', 'a range bound');
      else {
        const sh = expr(a, true);
        if (sh !== 'v' || (a.type !== 'name' && a.type !== 'index')) E('iterate over a vector or a vector slice, as in for x in v: or for x in A[i, :]:', a);
      }
    }
  }

  function shapeRank(node) {
    const sh = expr(node.array, true);
    if (sh !== 'm' && sh !== 'v') E('read .shape on an array, as in rows, cols = A.shape or n = v.shape[0]', node);
    return sh === 'm' ? 2 : 1;
  }
  function expr(node, asArg = false) {
    let sh;
    switch (node.type) {
      case 'int': case 'real': sh = 's'; break;
      case 'acc':
        if (!features.has('acc')) E(`the accumulator 'acc' is not available in this job`, node);
        sh = 's'; break;
      case 'name': {
        sh = nameKind(node.name, node);
        if (node.transposed && sh !== 'm') E(`only a matrix has a transpose; use ${node.name} without .T`, node);
        if (sh === 'm' && !asArg) E(`'${node.name}' is a matrix; use one entry, like ${node.name}[i, j]`, node);
        break;
      }
      case 'index': sh = indexShape(node, asArg); break;
      case 'shape':
        shapeRank(node);
        if (node.axis) expect(node.axis, 's', 'a shape axis');
        else E('use one size, as in A.shape[0], or unpack the shape with rows, cols = A.shape', node);
        sh = 's'; break;
      case 'generator':
        E('use a generator inside sum, max or min, as in sum(x for x in v)', node);
        sh = 's'; break;
      case 'comp':
        comprehension(node);
        sh = 'v'; break;
      case 'neg': case 'pos': {
        const s = expr(node.expr);
        if (s === 'b') E(`'${node.type === 'neg' ? '-' : '+'}' cannot be applied to a comparison`, node);
        if (s === 'm') E(`a matrix cannot be used in arithmetic`, node);
        sh = s === 'v' ? 'v' : 's';
        break;
      }
      case 'bin': {
        if (node.op === '/' && disabled.has('/')) E(DIVIDER_DISABLED, node);
        if (node.op === '@') {
          const l = expr(node.left, true), r = expr(node.right, true);
          if (disabled.has('dot')) E("'dot' is disabled in this job, including @; write the product loop", node);
          if ((l !== 'm' && l !== 'v') || r !== 'v') E('write u @ v for a dot product or A @ v for a matrix times a vector; use a loop for other products', node);
          sh = l === 'm' ? 'v' : 's';
          break;
        }
        const l = expr(node.left), r = expr(node.right);
        if (l === 'b' || r === 'b') { E(`a comparison cannot be used in arithmetic`, node); sh = 's'; break; }
        if (l === 'm' || r === 'm') { E(`a matrix cannot be used in arithmetic; pass it to a routine`, node); sh = 's'; break; }
        if (l === 's' && r === 's') sh = 's';
        else {
          sh = 'v';
          if (node.op === '+' || node.op === '-') {
            if (l !== r) E(`cannot ${node.op === '+' ? 'add' : 'subtract'} a vector and a number: write a loop over the entries, like w[i] = ${l === 'v' ? `v[i] ${node.op} s` : `s ${node.op} v[i]`}${l === 'v' ? ` (or v[:] ${node.op}= s to change v itself)` : ''}`, node);
          } else if (node.op === '*') {
            if (l === 'v' && r === 'v') E(`there is no element-by-element product of vectors; for the sum of products use dot(u, v)`, node);
          } else if (node.op === '/') {
            if (r === 'v') E(`cannot divide by a vector`, node);
          } else E(`'${node.op}' takes two whole numbers, not vectors`, node);
        }
        break;
      }
      case 'cmp':
        expect(node.left, 's', 'a comparison operand');
        expect(node.right, 's', 'a comparison operand');
        sh = 'b'; break;
      case 'logic':
        expect(node.left, 'b', 'a condition'); expect(node.right, 'b', 'a condition');
        sh = 'b'; break;
      case 'not': expect(node.expr, 'b', 'a condition'); sh = 'b'; break;
      case 'func': {
        const b = env.callables.has(node.name) || (node.name === 'sum' && routine === 'sum') ? null : BUILTINS[node.name];
        if (!b) {
          if (node.name === routine) E('a routine cannot call itself; use a loop instead', node);
          else if (env.callables.has(node.name)) E(`call ${node.name} on a line of its own: write t = ${node.name}(…), then use t`, node);
          else if (arrays.has(node.name)) E(`use square brackets to index an array: ${node.name}[${arrays.get(node.name).kind === 'matrix' ? 'i, j' : 'i'}]`, node);
          else E(unknownFunction(node), node);
          node.args.forEach((a) => expr(a, true));
          sh = 's'; break;
        }
        if (disabled.has(node.name)) E(`'${node.name}' is disabled in this job; compute it another way`, node);
        const reducer = ['sum', 'max', 'min'].includes(node.name) && node.args.length === 1;
        if (!reducer && node.args.length !== b.args) {
          if (node.name === 'max' || node.name === 'min') E(`${node.name} takes 2 arguments for numbers, or 1 vector or generator`, node);
          else E(`${node.name} takes ${b.args} argument${b.args > 1 ? 's' : ''}, not ${node.args.length}`, node);
          node.args.forEach((a) => expr(a, true));
          sh = 's'; break;
        }
        if (reducer) {
          const a = node.args[0];
          if (a.type === 'generator') { comprehension(a); a.shape = 'v'; }
          else if (expr(a, true) !== 'v') E(`give ${node.name} a vector or generator, as in ${node.name}(v) or ${node.name}(x for x in v)`, a);
        } else if (node.name === 'dot') {
          for (const a of node.args) {
            const s = expr(a, true);
            if (s !== 'v') E(`dot takes two vectors, like dot(x, y) or dot(A[i, :], x)`, a);
          }
        } else if (node.name === 'len') {
          const a = node.args[0];
          if (a.type !== 'name' && a.type !== 'index') { E(`len takes an array or a slice, like len(x) or len(A[0, :])`, a); expr(a); }
          else {
            const s = expr(a, true);
            if (s === 'm' && a.type === 'index') E(`len takes a vector or a matrix's name: len(A) is its number of rows`, a);
            else if (s !== 'v' && s !== 'm') E(`len takes an array or a slice, like len(x); ${a.type === 'name' ? `'${a.name}' is a number` : 'this is one entry'}`, a);
          }
        } else for (const a of node.args) expect(a, 's', `an argument of ${node.name}`);
        sh = 's'; break;
      }
      default: E(`unexpected ${node.type}`, node); sh = 's';
    }
    node.shape = sh;
    return sh;
  }

  function comprehension(node) {
    checkIteration(node);
    const parent = scoped;
    scoped = new Set([...scoped, ...node.vars]);
    if (node.filter) expect(node.filter, 'b', 'a comprehension filter');
    expect(node.value, 's', 'a comprehension entry');
    scoped = parent;
  }

  // targets: returns 's' (scalar variable or element), 'v' (slice or whole vector), 'acc', 'm'
  function target(t, how = '=') {
    if (t.type === 'acc') {
      if (!features.has('acc')) E(`the accumulator 'acc' is not available in this job`, t);
      t.shape = 's';
      return 'acc';
    }
    if (t.type === 'name') {
      const n = t.name;
      if (arrays.has(n)) {
        const a = arrays.get(n);
        if (a.mode === 'in') { E(`'${n}' is read-only: it is an input (an 'in' parameter), so this routine cannot change it`, t); t.shape = a.kind === 'matrix' ? 'm' : 'v'; return t.shape; }
        if (a.kind === 'matrix') {
          E(`'${n}' is a matrix: assign its entries one at a time, like ${n}[i, j] = …`, t);
          t.shape = 'm'; return 'm';
        }
        if (how === '=' || how === 'swap' || how === 'call') {
          if (how === 'call') E(`a routine's results go into variables, not arrays: write t = …, then ${n}[i] = t`, t);
          else if (how === '=') E(`'${n}' is an array: to store into every entry write ${n}[:] = … (writing ${n} = … would not change the array)`, t);
        }
        t.shape = 'v'; return 'v';
      }
      if (dims.has(n)) E(`'${n}' is a dimension (an array size) and is already given: your routine can read it but cannot assign to it. Use another name for a variable of your own`, t);
      else if (n in BUILTINS && RESERVED.has(n)) E(`'${n}' is a built-in function and cannot be assigned`, t);
      else if (n === 'range') E(`'range' supplies the indices in a loop or comprehension; use another name`, t);
      else if (env.callables.has(n)) E(`'${n}' is a routine and cannot be assigned`, t);
      t.shape = 's';
      return 's';
    }
    const sh = indexShape(t, false);
    const a = arrays.get(t.name);
    if (a && a.mode === 'in') E(`'${t.name}' is read-only: it is an input (an 'in' parameter), so this routine cannot change it`, t);
    if (how === 'call') E(`a routine's results go into variables: write t = …, then ${tokensTextOf(t)} = t`, t);
    t.shape = sh;
    return sh;
  }
  const tokensTextOf = (t) => (t.type === 'index' ? `${t.name}[…]` : t.name);

  let returnsWithValues = 0;
  function stmts(list, inLoop) {
    for (const s of list) stmt(s, inLoop);
  }
  function stmt(s, inLoop) {
    switch (s.type) {
      case 'assign': {
        if (s.op === '/=' && disabled.has('/')) E(DIVIDER_DISABLED, s);
        const t = target(s.target, s.op);
        if (t === 'acc') { s.acc = true; expect(s.expr, 's', 'the value for acc'); break; }
        if (t === 'm') { expr(s.expr, true); break; }
        const r = expr(s.expr, true);
        if (r === 'b') E(`a comparison cannot be stored; use it directly in an if, elif or while`, s.expr);
        else if (r === 'm') E(s.expr.type === 'index' ? `a sub-matrix like ${s.expr.name}[a:b, c:d] can only be passed to a routine; copy entries one at a time, or one row at a time with slices` : `a matrix cannot be assigned; copy its entries one at a time`, s.expr);
        else if (t === 's' && r === 'v') {
          if (s.target.type === 'name' && (s.expr.type === 'name' || s.expr.type === 'index')) E(`a variable holds one number, not an array; to copy into another array write z[:] = ${s.expr.type === 'name' ? s.expr.name : `${s.expr.name}[…]`}`, s.expr);
          else if (s.expr.type === 'comp') E('a comprehension makes a temporary vector; store it in a declared slice with x[:] = […] or reduce it with sum(…)', s.expr);
          else E(`a vector cannot be stored in a single number${!disabled.has('dot') ? '; for the sum of products use dot(u, v)' : ''}`, s.expr);
        }
        else if (t === 'v' && r === 'v' && (s.op === '*=' || s.op === '/=')) E(`vectors cannot be multiplied or divided element by element`, s);
        if (t === 'v') s.vector = true;
        break;
      }
      case 'for': {
        checkIteratorEnabled('range', s);
        checkBinder(s.var, s, s.varCol);
        for (const a of [s.from, s.to, s.step]) if (a) expect(a, 's', 'a range bound');
        stmts(s.body, true);
        break;
      }
      case 'foreach': checkIteration(s); stmts(s.body, true); break;
      case 'unpack': {
        const rank = shapeRank(s.expr);
        if (s.targets.length !== rank) E(`this shape has ${rank} size${rank === 1 ? '' : 's'}; ${rank === 1 ? 'use n = v.shape[0]' : 'write rows, cols = A.shape'}`, s);
        for (const t of s.targets) {
          if (t.type !== 'name' || target(t) !== 's') E('unpack the shape into scalar names, as in rows, cols = A.shape', t);
        }
        break;
      }
      case 'while': expect(s.cond, 'b', 'a condition'); stmts(s.body, true); break;
      case 'if':
        for (const b of s.branches) { expect(b.cond, 'b', 'a condition'); stmts(b.body, inLoop); }
        if (s.elseBody) stmts(s.elseBody, inLoop);
        break;
      case 'swap': {
        const a = target(s.a, 'swap'), b = target(s.b, 'swap');
        if (a === 'acc' || b === 'acc') E(`'acc' cannot be swapped`, s);
        else if (a !== b) E(`cannot swap a ${a === 'v' ? 'vector' : 'number'} with a ${b === 'v' ? 'vector' : 'number'}`, s);
        else if (a === 'v' && (s.a.type === 'name' || s.b.type === 'name')) {
          const sl = (t) => (t.type === 'name' ? `${t.name}[:]` : tokensTextOf(t));
          E(`to exchange the contents of two vectors write ${sl(s.a)}, ${sl(s.b)} = ${sl(s.b)}, ${sl(s.a)} (in Python, swapping bare names would only swap the names)`, s);
        }
        if (a === 'v' || b === 'v') s.vector = true;
        break;
      }
      case 'break': case 'continue':
        if (!inLoop) E(`'${s.type}' is only allowed inside a loop${s.type === 'break' ? "; to leave the routine early, write 'return'" : ''}`, s);
        break;
      case 'pass': break;
      case 'return': {
        if (s.values.length) returnsWithValues++;
        const names = res.map((r) => r.name);
        if (!res.length && s.values.length) {
          const outs = env.params.filter((p) => p.kind !== 'scalar' && (p.mode === 'out' || p.mode === 'inout')).map((p) => p.name);
          E(`${routine} returns nothing${outs.length ? `: its results are written into ${list(outs)}` : ''}. Write 'return' alone to leave early`, s, s.values[0].col);
        } else if (res.length && !s.values.length) E(`${routine} returns ${list(names)}: write return ${list(names)}`, s);
        else if (res.length && s.values.length !== res.length) E(`${routine} returns ${res.length} value${res.length > 1 ? 's' : ''} (${list(names)}), not ${s.values.length}: write return ${list(names)}`, s);
        for (const v of s.values) {
          const sh = expr(v);
          if (sh === 'v' || sh === 'm') E(`a result is one number; arrays are written in place, not returned`, v);
          else if (sh === 'b') E(`a comparison cannot be returned`, v);
        }
        break;
      }
      case 'call': {
        calls.add(s.name);
        const at = s.callCol ?? s.col;
        if (s.name === routine) { E(`a routine cannot call itself; use a loop instead`, s, at); break; }
        const c = env.callables.get(s.name);
        if (!c) {
          if (s.name in BUILTINS) E(`'${s.name}' is a built-in function: use its value, as in y = ${s.name}(…)`, s, at);
          else if (s.name === 'div' || s.name === 'mod') E(`there is no ${s.name}(a, b): write a ${s.name === 'div' ? '//' : '%'} b`, s, at);
          else if (arrays.has(s.name)) E(`use square brackets to index an array: ${s.name}[${arrays.get(s.name).kind === 'matrix' ? 'i, j' : 'i'}]`, s, at);
          else if (s.targets.length) E(unknownFunction({ name: s.name, args: s.args }), s, at);
          else E(unknownRoutine(s.name, env.callables), s, at);
          s.args.forEach((a) => expr(a, true));
          s.targets.forEach((t) => target(t, 'call'));
          break;
        }
        const params = c.params.filter((p) => !(p.kind === 'scalar' && p.mode === 'out'));
        const outs = results(c.params);
        if (s.args.length !== params.length) {
          E(`${s.name} takes ${params.length} argument${params.length === 1 ? '' : 's'} (${list(params.map((p) => p.name))}), not ${s.args.length}`, s, at);
          s.args.forEach((a) => expr(a, true));
        } else {
          params.forEach((p, k) => {
            const a = s.args[k];
            if (p.kind === 'scalar') { expect(a, 's', `argument '${p.name}'`); return; }
            if (a.type !== 'name' && a.type !== 'index') { E(`argument '${p.name}' of ${s.name} must be an array or a slice; store a temporary vector in a declared workspace first`, a); expr(a); return; }
            const sh = expr(a, true);
            const want = p.kind === 'matrix' ? 'm' : 'v';
            if (sh !== want) { E(`argument '${p.name}' of ${s.name} must be a ${p.kind}`, a); return; }
            const src = arrays.get(a.name);
            if (src && src.mode === 'in' && p.mode !== 'in') E(`'${a.name}' is read-only here, but ${s.name} may write to its '${p.name}'`, a);
          });
        }
        if (outs.length !== s.targets.length) {
          const names = list(outs.map((o) => o.name));
          if (!outs.length) E(`${s.name} returns nothing (it writes into its arrays): call it on its own, as ${s.name}(…)`, s);
          else if (!s.targets.length) E(`${s.name} returns ${names}: keep ${outs.length > 1 ? 'them' : 'it'}, as in ${names} = ${s.name}(…)`, s);
          else E(`${s.name} returns ${outs.length} value${outs.length > 1 ? 's' : ''} (${names}), so write ${outs.length} name${outs.length > 1 ? 's' : ''} before '=', as in ${names} = ${s.name}(…)`, s);
        }
        s.targets.forEach((t) => {
          if (t.type === 'acc' || (t.type === 'name' && t.name === 'acc')) { E(`'acc' cannot receive a routine's result; write t = ${s.name}(…), then acc = t`, t); return; }
          target(t, 'call');
        });
        break;
      }
      case 'expr': {
        if (s.expr.type === 'shape' && !s.expr.axis) {
          shapeRank(s.expr);
          s.expr.shape = 'tuple'; // a shape can be displayed directly in Try
          break;
        }
        const r = expr(s.expr, true);
        s.expr.shape = r;
        if (r === 'm') E(`a matrix cannot be shown whole; look at it in memory, or show one row, like A[0, :]`, s.expr);
        break;
      }
      default: E(`unexpected statement ${s.type}`, s);
    }
  }
  function unknownFunction(node) {
    const n = node.name;
    const avail = Object.keys(BUILTINS).filter((b) => !disabled.has(b));
    const fl = avail.join(', ');
    if (n === 'div') return `there is no div(a, b): write a // b`;
    if (n === 'mod') return `there is no mod(a, b): write a % b`;
    if (n === 'pow') return `there is no power function: multiply instead, like x * x`;
    if (n === 'print') return `there is no print: memory shows every variable and array as the program runs`;
    if (n === 'int' || n === 'float' || n === 'round') return `there is no ${n}(): an integer becomes a real by itself when it meets a real, and a real never becomes an integer`;
    if (n === 'enumerate') return 'write for i, x in enumerate(v): or use enumerate(v) in a comprehension';
    if (n === 'zip') return 'write for a, b in zip(u, v): or use zip(u, v) in a comprehension';
    if (n === 'reversed' || n === 'sorted' || n === 'list') return `there is no ${n}(): loop with for i in range(…): and index the arrays with i`;
    if (n === 'range') return `use range(…) in a loop or comprehension, as in for i in range(n):`;
    const m = closestName(n, avail);
    return `unknown function '${n}'${m ? `; did you mean '${m}'?` : ''}; the functions are ${fl}`;
  }

  stmts(body, false);
  const fin = env.immediate ? null : finalReturn(body);
  if (fin) fin.final = true;
  if (res.length && !returnsWithValues && !env.immediate) {
    const names = list(res.map((r) => r.name));
    const last = body.length ? body[body.length - 1] : { line: 1, col: 1 };
    E(`${routine} must hand back ${names}: end it with return ${names}`, last, 1);
  }

  const locals = [...assigned].filter((n) => !inScalars.has(n) && !dims.has(n) && !(env.extraScalars && env.extraScalars.has(n)));
  return { errors, locals, dims: [...dims], calls };
}
