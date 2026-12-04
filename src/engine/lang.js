// lang.js — tokenizer, indentation parser and static checks for the EPSILON
// order code (DESIGN §2.3–2.6, §7.8).

export const KEYWORDS = new Set(['for', 'to', 'downto', 'while', 'if', 'else', 'swap', 'break', 'return', 'and', 'or', 'not']);
export const BUILTINS = {
  sqrt: { args: 1 }, abs: { args: 1 }, sign: { args: 1 }, max: { args: 2 }, min: { args: 2 },
  div: { args: 2 }, mod: { args: 2 },
  dot: { args: 2, feature: 'vector' },
};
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
const OPS = ['+=', '-=', '*=', '/=', '==', '!=', '<=', '>=', '<', '>', '=', '+', '-', '*', '/', '(', ')', '[', ']', ',', ':'];

/** Split source into logical lines: { line, indent, tokens: [{t, v, col}] }. */
export function tokenize(src) {
  const out = [];
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  for (let li = 0; li < lines.length; li++) {
    const text = lines[li];
    const line = li + 1;
    let pos = 0, col = 0;
    while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) {
      col = text[pos] === '\t' ? (Math.floor(col / 4) + 1) * 4 : col + 1;
      pos++;
    }
    if (pos >= text.length || text[pos] === '#') continue;
    const indent = col;
    const tokens = [];
    while (pos < text.length) {
      const c = text[pos];
      if (c === ' ' || c === '\t') { pos++; continue; }
      if (c === '#') break;
      const tcol = pos + 1;
      NUM_RE.lastIndex = pos;
      let m = NUM_RE.exec(text);
      if (m && m.index === pos) {
        const v = m[0];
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
      if (text.startsWith('**', pos)) throw new LangError(`there is no power operator '**'; multiply instead, like x * x for x squared`, line, tcol);
      const op = OPS.find((o) => text.startsWith(o, pos));
      if (op) { tokens.push({ t: 'op', v: op, col: tcol }); pos += op.length; continue; }
      if (c === '^') throw new LangError(`there is no power operator '^'; multiply instead, like x * x for x squared`, line, tcol);
      let hint = '';
      if (c === ';') hint = ': put one statement on each line';
      else if (c === '{' || c === '}') hint = ': blocks are marked by indentation alone';
      else if (c === '&') hint = `: write 'and' to join two conditions`;
      else if (c === '|') hint = `: write 'or' to join two conditions`;
      else if (c === '!') hint = `: write 'not' to negate a condition, or '!=' for "not equal"`;
      else if (c === '"' || c === "'") hint = ': the order code has no text strings';
      else if (c === '%') hint = ': for a remainder use mod(a, b)';
      throw new LangError(`unexpected character '${c}'${hint}`, line, tcol);
    }
    out.push({ line, indent, tokens, endCol: text.length + 1 });
  }
  return out;
}

// ---------------------------------------------------------------- parser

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
  expectEnd(what = 'statement') {
    if (this.done()) return;
    const x = this.peek();
    if (x.t === 'op' && x.v === ':') this.err(`remove the ':'; the block is the indented lines below`);
    if (x.t === 'op' && x.v === '[') this.err(`write a matrix entry as A[i, j] (one pair of brackets, with a comma), not A[i][j]`);
    if (x.t === 'op' && x.v === '=' && what === 'condition') this.err(`'=' assigns; to compare two numbers write '=='`);
    if (x.t === 'op' && x.v === '=' && what === 'call') this.err(`a routine call cannot be assigned to; results come back through its out parameters`);
    if (x.t === 'name' && (x.v === 'then' || x.v === 'do') && (what === 'condition' || what === 'loop header')) this.err(`remove '${x.v}'; the block is the indented lines below`);
    if (x.t === 'name' && (x.v === 'step' || x.v === 'by') && what === 'loop header') this.err(`a for loop counts up by 1 ('to') or down by 1 ('downto'); for other steps, use a while loop with your own counter`);
    if (x.t === 'op' && x.v === '=' && what === 'assignment') this.err(`one assignment per line: write each '=' on a line of its own`);
    this.err(`unexpected ${this.describe(x)} after the ${what}`);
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
    if (x && x.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(x.v)) {
      this.next();
      const r = this.sum();
      const y = this.peek();
      if (y && y.t === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(y.v)) this.err(`comparisons cannot be chained; write two comparisons joined by 'and', like a < b and b < c`, y.col);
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
      if (x && x.t === 'op' && (x.v === '*' || x.v === '/')) { this.next(); l = { type: 'bin', op: x.v, left: l, right: this.unary(), line: this.ln.line, col: x.col }; }
      else return l;
    }
  }
  unary() {
    const x = this.peek();
    if (x && x.t === 'op' && x.v === '-') { this.next(); return { type: 'neg', expr: this.unary(), line: this.ln.line, col: x.col }; }
    if (x && x.t === 'op' && x.v === '+') { this.next(); return this.unary(); }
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
      const e = this.expr();
      this.expectOp(')', 'to close the parenthesis');
      return e;
    }
    if (x.t === 'name') {
      this.next();
      if (this.atOp('(')) {
        this.next();
        const args = this.args();
        return { type: 'func', name: x.v, args, line, col: x.col };
      }
      if (this.atOp('[')) return this.indexTail(x);
      if (x.v === 'acc') return { type: 'acc', line, col: x.col };
      return { type: 'name', name: x.v, line, col: x.col };
    }
    if (x.t === 'kw') this.err(`expected a value here, found the keyword '${x.v}'`, x.col);
    this.err(`expected a value, found ${this.describe(x)}`, x.col);
  }
  args() {
    const args = [];
    if (this.atOp(')')) { this.next(); return args; }
    for (;;) {
      args.push(this.expr());
      if (this.atOp(',')) { this.next(); continue; }
      this.expectOp(')', 'to close the argument list');
      return args;
    }
  }
  indexTail(nameTok) {
    const open = this.next();
    const parts = [];
    for (;;) {
      const c = this.col();
      if (this.atOp(':')) {
        this.next();
        parts.push({ type: 'all', col: c });
      } else {
        const lo = this.expr();
        if (this.atOp(':')) {
          this.next();
          if (this.atOp(',') || this.atOp(']')) this.err(`a slice needs both ends, like v[a:b]; write ':' alone for the whole range, like A[i, :]`);
          parts.push({ type: 'range', lo, hi: this.expr(), col: c });
        } else parts.push({ type: 'at', expr: lo, col: c });
      }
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
    if (!x || x.t !== 'name') this.err(`expected a variable or array element, found ${this.describe(x)}`);
    this.next();
    if (this.atOp('[')) return this.indexTail(x);
    if (x.v === 'acc') return { type: 'acc', line: this.ln.line, col: x.col };
    return { type: 'name', name: x.v, line: this.ln.line, col: x.col };
  }
}

/** Source text of a run of tokens, spaced the way the manual writes code. */
function tokensText(toks) {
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

/** 'return <value>': say where the value should go instead, using the routine's out scalars. */
function returnValueMessage(s, scalarParams) {
  const outs = [...scalarParams.values()].filter((q) => q.mode !== 'in').map((q) => q.name);
  const v = s.value.type === 'name' ? s.value.name : null;
  if (v && outs.includes(v)) return `return takes no value: ${v} is an out parameter, so its value is handed back when the routine ends. Remove '${s.valueText}' after return (write 'return' alone to leave early)`;
  if (outs.length === 1) return `return takes no value: a routine hands back results through its out parameters. Write ${outs[0]} = ${s.valueText} instead, then 'return' alone if the routine must stop here`;
  return `return takes no value: a routine hands back results through its out parameters. Assign the result to an out parameter instead`;
}

const DECL_WORDS = new Set(['let', 'var', 'int', 'real', 'float', 'double', 'integer', 'local', 'dim']);
const END_WORDS = new Set(['end', 'endif', 'endfor', 'endwhile', 'next', 'done', 'fi', 'wend']);

/** Message for Python-style 'for i in …', suggesting the order code form with the line's own names. */
function forInMessage(v, rest) {
  // for i in range(X): one argument X, balanced parentheses, then the end of the line (or a ':')
  if (rest.length >= 4 && rest[0].t === 'name' && rest[0].v === 'range' && rest[1].t === 'op' && rest[1].v === '(') {
    let depth = 0, end = -1;
    for (let k = 1; k < rest.length; k++) {
      const t = rest[k];
      if (t.t === 'op' && t.v === '(') depth++;
      else if (t.t === 'op' && t.v === ')') { depth--; if (depth === 0) { end = k; break; } }
      else if (t.t === 'op' && t.v === ',' && depth === 1) break;
    }
    const tail = end > 0 ? rest.slice(end + 1) : null;
    if (end > 2 && tail && (tail.length === 0 || (tail.length === 1 && tail[0].v === ':'))) {
      const arg = rest.slice(2, end).map((t) => t.v).join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
      return `the order code has no 'in' or range; arrays count from 1, so to visit ${arg} entries write 'for ${v} = 1 to ${arg}'`;
    }
  }
  return `the order code has no 'in'; write 'for ${v} = a to b', as in for ${v} = 1 to n`;
}

/**
 * Parse a routine body into an AST: an array of statements.
 * Statement nodes: assign, for, while, if, swap, break, return, call
 * (and expr, only with opts.allowExpr, for the immediate line).
 */
export function parse(src, opts = {}) {
  const lines = tokenize(src);
  let i = 0;
  function parseBlock(indent, depth) {
    const stmts = [];
    while (i < lines.length) {
      const ln = lines[i];
      if (ln.indent < indent) break;
      if (ln.indent > indent) throw new LangError('unexpected indentation: indent a line only when it belongs to the for, while, if or else above it', ln.line, ln.indent + 1);
      stmts.push(parseStatement(ln, indent, depth));
    }
    return stmts;
  }
  function parseBody(header, indent, depth) {
    const nxt = lines[i];
    if (!nxt || nxt.indent <= indent) {
      throw new LangError(`expected an indented block after this ${header.word}: indent the lines that belong to it`, header.line, header.col);
    }
    return parseBlock(nxt.indent, depth + 1);
  }
  function parseStatement(ln, indent, depth) {
    const p = new LineParser(ln);
    const first = p.peek();
    const line = ln.line, col = first.col;
    i++;
    if (first.t === 'kw') {
      switch (first.v) {
        case 'for': {
          p.next();
          const v = p.peek();
          if (!v || v.t !== 'name') p.err(`expected the loop variable after 'for', as in for i = 1 to n`);
          p.next();
          if (p.at('name', 'in')) p.err(forInMessage(v.v, ln.tokens.slice(p.i + 1)));
          p.expectOp('=', `after the loop variable, as in for ${v.v} = 1 to n`);
          const from = p.expr();
          let down;
          if (p.at('kw', 'to')) down = false;
          else if (p.at('kw', 'downto')) down = true;
          else p.err(`expected 'to' or 'downto', found ${p.describe(p.peek())}; write for ${v.v} = 1 to n, or for ${v.v} = n downto 1`);
          p.next();
          const to = p.expr();
          p.expectEnd('loop header');
          const body = parseBody({ word: "'for'", line, col }, indent, depth);
          return { type: 'for', var: v.v, varCol: v.col, from, to, down, body, line, col };
        }
        case 'while': {
          p.next();
          const cond = p.expr();
          p.expectEnd('condition');
          return { type: 'while', cond, body: parseBody({ word: "'while'", line, col }, indent, depth), line, col };
        }
        case 'if': {
          p.next();
          const cond = p.expr();
          p.expectEnd('condition');
          const branches = [{ cond, body: parseBody({ word: "'if'", line, col }, indent, depth), line, col }];
          let elseBody = null, elseLine = null;
          while (i < lines.length && lines[i].indent === indent && lines[i].tokens[0].t === 'kw' && lines[i].tokens[0].v === 'else') {
            const el = lines[i];
            const q = new LineParser(el);
            q.next();
            i++;
            if (q.at('kw', 'if')) {
              const ic = q.next().col;
              const c2 = q.expr();
              q.expectEnd('condition');
              branches.push({ cond: c2, body: parseBody({ word: "'else if'", line: el.line, col: ic }, indent, depth), line: el.line, col: el.tokens[0].col });
            } else {
              q.expectEnd("'else'");
              elseLine = el.line;
              elseBody = parseBody({ word: "'else'", line: el.line, col: el.tokens[0].col }, indent, depth);
              break;
            }
          }
          return { type: 'if', branches, elseBody, elseLine, line, col };
        }
        case 'else':
          p.err(`'else' without a matching 'if': indent it to match an if above it`, col);
          break;
        case 'swap': {
          p.next();
          const a = p.target();
          p.expectOp(',', 'between the two things to swap, as in swap x[i], x[j]');
          const b = p.target();
          p.expectEnd();
          return { type: 'swap', a, b, line, col };
        }
        case 'break': p.next(); p.expectEnd(); return { type: 'break', line, col };
        case 'return': {
          p.next();
          if (!p.done()) {
            // 'return <value>' is not allowed; keep it so analyze can name the out parameter in its message
            const start = p.i;
            const value = p.expr();
            const valueText = tokensText(ln.tokens.slice(start, p.i));
            p.expectEnd();
            return { type: 'return', value, valueText, line, col };
          }
          return { type: 'return', line, col };
        }
        default: p.err(`a statement cannot start with '${first.v}'`, col);
      }
    }
    if (first.t === 'name') {
      if (first.v === 'elif') p.err(`write 'else if' instead of 'elif'`, col);
      if (END_WORDS.has(first.v) && ln.tokens.length === 1 && !opts.allowExpr) p.err(`blocks end by indentation; remove '${first.v}'`, col);
      if (first.v === 'def' || first.v === 'function' || first.v === 'routine') p.err(`the job declares the routine and its heading; write only the body here`, col);
      const second = p.peek(1);
      if (DECL_WORDS.has(first.v) && second && second.t === 'name') p.err(`variables need no declaration: remove '${first.v}' and assign a value, as in ${second.v} = 0`, col);
      if (second && second.t === 'op' && second.v === '(') {
        // routine call statement, or (immediate only) an expression statement
        // on the immediate line, a built-in name is an expression unless the job declares a routine of that name
        if (opts.allowExpr && first.v in BUILTINS && !(opts.routines && opts.routines.has(first.v))) {
          const e = p.expr(); p.expectEnd('expression');
          return { type: 'expr', expr: e, line, col };
        }
        p.next(); p.next();
        const args = p.args();
        p.expectEnd('call');
        return { type: 'call', name: first.v, args, line, col };
      }
      if (opts.allowExpr) {
        // assignment if an assignment operator follows the target; otherwise an expression
        const save = p.i;
        let isAssign = false;
        try { p.target(); isAssign = p.atOp('=') || p.atOp('+=') || p.atOp('-=') || p.atOp('*=') || p.atOp('/='); } catch { isAssign = false; }
        p.i = save;
        if (!isAssign) { const e = p.expr(); p.expectEnd('expression'); return { type: 'expr', expr: e, line, col }; }
      }
      const target = p.target();
      const op = p.peek();
      if (!op || op.t !== 'op' || !['=', '+=', '-=', '*=', '/='].includes(op.v)) {
        if (op && op.t === 'op' && op.v === '==') p.err(`use '=' to assign; '==' is only for comparisons in an if or while`);
        const op2 = p.peek(1);
        if (op && op.t === 'op' && (op.v === '+' || op.v === '-') && op2 && op2.t === 'op' && op2.v === op.v) p.err(`there is no '${op.v}${op.v}'; write ${tokensText(ln.tokens.slice(0, p.i))} ${op.v}= 1`);
        p.err(`expected '=' after ${target.type === 'index' ? 'the array entry' : `'${target.name || 'acc'}'`}, found ${p.describe(op)}`);
      }
      p.next();
      const expr = p.expr();
      p.expectEnd('assignment');
      return { type: 'assign', target, op: op.v, expr, line, col };
    }
    if (opts.allowExpr) { const e = p.expr(); p.expectEnd('expression'); return { type: 'expr', expr: e, line, col }; }
    p.err(`a statement must start with a name or a keyword, found ${p.describe(first)}`, col);
  }
  if (lines.length && lines[0].indent > 0) {
    // allow the whole body to be indented uniformly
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

/** Count statements (SIZE): every statement node, each 'else if' branch; 'else' lines are not counted. */
export function countStatements(stmts) {
  let n = 0;
  for (const s of stmts) {
    n += 1;
    if (s.type === 'for' || s.type === 'while') n += countStatements(s.body);
    else if (s.type === 'if') {
      n += s.branches.length - 1;
      for (const b of s.branches) n += countStatements(b.body);
      if (s.elseBody) n += countStatements(s.elseBody);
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

/**
 * Static analysis of a routine body.
 * env: {
 *   name, params: [{name, kind, type, shape, mode, mask}],
 *   features: Set, disabled: Set,
 *   callables: Map name -> { params } (routines and natives this routine may call),
 *   extraArrays?: Map name -> {kind, type, mode}  (immediate line at memory level)
 *   extraScalars?: Set (names that exist as variables, immediate line)
 *   immediate?: bool
 * }
 * Annotates expression nodes with .shape ('s' scalar, 'v' vector, 'm' matrix,
 * 'b' boolean) and returns { errors: LangError[], locals: string[], dims: string[], calls: Set }.
 */
function unknownRoutine(n, callables) {
  if (n === 'print') return `there is no print; memory shows every variable and array as the program runs`;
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

export function analyze(body, env) {
  const errors = [];
  const routine = env.name;
  const E = (msg, node, col) => { errors.push(new LangError(msg, node.line, col ?? node.col, routine)); };
  const arrays = new Map();
  const scalarParams = new Map();
  const dims = new Set();
  for (const p of env.params) {
    if (p.kind === 'scalar') scalarParams.set(p.name, p);
    else arrays.set(p.name, p);
    for (const s of (p.shape || [])) { const se = parseShapeEntry(s); if (se.sym) dims.add(se.sym); }
  }
  if (env.extraArrays) for (const [k, v] of env.extraArrays) arrays.set(k, v);
  if (env.extraDims) for (const d of env.extraDims) dims.add(d);
  const features = env.features || new Set();
  const disabled = env.disabled || new Set();
  const assigned = new Set([...scalarParams.keys()]);
  if (env.extraScalars) for (const s of env.extraScalars) assigned.add(s);
  const calls = new Set();

  // pass 1: collect assigned scalar names
  function collect(stmts) {
    for (const s of stmts) {
      if (s.type === 'assign' && s.target.type === 'name' && !arrays.has(s.target.name)) assigned.add(s.target.name);
      else if (s.type === 'for') { assigned.add(s.var); collect(s.body); }
      else if (s.type === 'while') collect(s.body);
      else if (s.type === 'if') { for (const b of s.branches) collect(b.body); if (s.elseBody) collect(s.elseBody); }
      else if (s.type === 'swap') { for (const t of [s.a, s.b]) if (t.type === 'name' && !arrays.has(t.name)) assigned.add(t.name); }
      else if (s.type === 'call') {
        const c = env.callables.get(s.name);
        if (c) c.params.forEach((p, k) => {
          const a = s.args[k];
          if (p.kind === 'scalar' && p.mode !== 'in' && a && a.type === 'name' && !arrays.has(a.name)) assigned.add(a.name);
        });
      }
    }
  }
  collect(body);

  const needVector = (node, what) => {
    if (!features.has('vector')) { E(`${what} needs the vector unit, which this job does not have; use a for loop over the entries instead`, node); return false; }
    return true;
  };

  // known names, for "did you mean" suggestions
  const known = () => [...arrays.keys(), ...dims, ...assigned];
  function didYouMean(n) {
    const m = closestName(n, known());
    return m ? `; did you mean '${m}'?` : '';
  }

  function nameKind(n, node) {
    if (arrays.has(n)) return arrays.get(n).kind === 'matrix' ? 'm' : 'v';
    if (dims.has(n) || assigned.has(n)) return 's';
    if (n in BUILTINS) { E(`'${n}' is a built-in function; call it like ${n}(x)`, node); return 's'; }
    if (env.callables.has(n)) { E(`'${n}' is a routine; call it on its own line, like ${n}(…), and its results come back through its out parameters`, node); return 's'; }
    const hint = didYouMean(n);
    E(`unknown name '${n}': it is not a parameter, and no line of this routine assigns to it${hint || `. Assign it first, as in ${n} = 0`}`, node);
    return 's';
  }

  // shape of an array reference (bare name or index node) when used as an array
  function indexShape(node, asArg) {
    const a = arrays.get(node.name);
    if (!a) {
      if (dims.has(node.name) || assigned.has(node.name)) E(`'${node.name}' is a single number, not an array, so it takes no index`, node);
      else {
        const m = closestName(node.name, [...arrays.keys()]);
        E(`unknown array '${node.name}'${m ? `; did you mean '${m}'?` : '; your routine can use only the arrays in its heading'}`, node);
      }
      return 's';
    }
    const want = a.kind === 'matrix' ? 2 : 1;
    if (node.parts.length !== want) {
      E(`'${node.name}' is a ${a.kind}; index it like ${a.kind === 'matrix' ? `${node.name}[i, j]` : `${node.name}[i]`}`, node);
      return 's';
    }
    let ranges = 0;
    for (const part of node.parts) {
      if (part.type === 'at') expect(part.expr, 's', 'an index');
      else {
        ranges++;
        if (part.type === 'range') { expect(part.lo, 's', 'a slice bound'); expect(part.hi, 's', 'a slice bound'); }
      }
    }
    if (ranges > 0) needVector(node, 'a slice');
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
      if (got === 's') E(`a condition must be a comparison, like x > 0 or x != 0`, node);
      else E(`a condition must be a comparison, like x > 0`, node);
    }
    return got;
  }

  function expr(node, asArg = false) {
    let sh;
    switch (node.type) {
      case 'int': case 'real': sh = 's'; break;
      case 'acc':
        if (!features.has('acc')) E(`the accumulator 'acc' is not available in this job (machines have it from Chapter 3)`, node);
        sh = 's'; break;
      case 'name': {
        sh = nameKind(node.name, node);
        if ((sh === 'v' || sh === 'm') && !asArg) {
          if (sh === 'm') E(`'${node.name}' is a matrix; use one entry, like ${node.name}[i, j]`, node);
          else if (!features.has('vector')) E(`'${node.name}' is an array; use one entry at a time, like ${node.name}[i]`, node);
        }
        break;
      }
      case 'index': sh = indexShape(node, asArg); break;
      case 'neg': {
        const s = expr(node.expr);
        if (s === 'b') E(`'-' cannot be applied to a comparison`, node);
        if (s === 'm') E(`a matrix cannot be used in arithmetic`, node);
        sh = s === 'v' ? 'v' : 's';
        break;
      }
      case 'bin': {
        const l = expr(node.left), r = expr(node.right);
        if (l === 'b' || r === 'b') { E(`a comparison cannot be used in arithmetic`, node); sh = 's'; break; }
        if (l === 'm' || r === 'm') { E(`a matrix cannot be used in arithmetic; pass it to a routine`, node); sh = 's'; break; }
        if (l === 's' && r === 's') sh = 's';
        else {
          sh = 'v';
          if (node.op === '+' || node.op === '-') {
            if (l !== r) E(`cannot ${node.op === '+' ? 'add' : 'subtract'} a vector and a number`, node);
          } else if (node.op === '*') {
            if (l === 'v' && r === 'v') E(`vectors cannot be multiplied element by element; use dot(u, v)`, node);
          } else if (node.op === '/') {
            if (r === 'v') E(`cannot divide by a vector`, node);
          }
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
        const b = BUILTINS[node.name];
        if (!b) {
          if (env.callables.has(node.name)) E(`'${node.name}' is a routine; call it on its own line. Its results come back through its out parameters`, node);
          else if (arrays.has(node.name)) E(`use square brackets to index an array: ${node.name}[${arrays.get(node.name).kind === 'matrix' ? 'i, j' : 'i'}]`, node);
          else E(unknownFunction(node), node);
          node.args.forEach((a) => expr(a));
          sh = 's'; break;
        }
        if (disabled.has(node.name)) E(`'${node.name}' is disabled in this job; compute it another way`, node);
        if (b.feature && !features.has(b.feature)) E(`'${node.name}' needs the vector unit, which this job does not have; use a for loop instead`, node);
        if (node.args.length !== b.args) E(`${node.name} takes ${b.args} argument${b.args > 1 ? 's' : ''}, not ${node.args.length}`, node);
        if (node.name === 'dot') {
          for (const a of node.args) {
            const s = expr(a);
            if (s !== 'v') E(`dot takes two vectors, like dot(x, y) or dot(A[i, 1:n], x)`, a);
          }
        } else for (const a of node.args) expect(a, 's', `an argument of ${node.name}`);
        sh = 's'; break;
      }
      default: E(`unexpected ${node.type}`, node); sh = 's';
    }
    node.shape = sh;
    return sh;
  }

  // targets: returns 's' (scalar variable or element), 'v' (slice or whole vector), 'acc'
  function target(t, how) {
    if (t.type === 'acc') {
      if (!features.has('acc')) E(`the accumulator 'acc' is not available in this job (machines have it from Chapter 3)`, t);
      t.shape = 's';
      return 'acc';
    }
    if (t.type === 'name') {
      const n = t.name;
      if (arrays.has(n)) {
        const a = arrays.get(n);
        if (a.kind === 'matrix') {
          E(a.mode === 'in' ? `'${n}' is read-only: it is an 'in' parameter, so this routine cannot change it`
            : `cannot assign to the whole matrix '${n}'; assign its entries one at a time, like ${n}[i, j]`, t);
          t.shape = 'm'; return 'm';
        }
        if (needVector(t, `assigning a whole vector`)) { /* ok */ }
        if (a.mode === 'in') E(`'${n}' is read-only: it is an 'in' parameter, so this routine cannot change it`, t);
        t.shape = 'v'; return 'v';
      }
      if (dims.has(n)) E(`'${n}' is an array size and cannot be changed; use another name for your variable`, t);
      else if (n in BUILTINS) E(`'${n}' is a built-in function and cannot be assigned`, t);
      else if (env.callables.has(n)) E(`'${n}' is a routine and cannot be assigned`, t);
      t.shape = 's';
      return 's';
    }
    // index
    const sh = indexShape(t, false);
    const a = arrays.get(t.name);
    if (a && a.mode === 'in') E(`'${t.name}' is read-only: it is an 'in' parameter, so this routine cannot change it`, t);
    t.shape = sh;
    return sh;
  }

  function stmts(list, inLoop) {
    for (const s of list) stmt(s, inLoop);
  }
  function stmt(s, inLoop) {
    switch (s.type) {
      case 'assign': {
        const t = target(s.target);
        if (t === 'acc') { s.acc = true; expect(s.expr, 's', 'the value for acc'); break; }
        if (t === 'm') { expr(s.expr); break; }
        const r = expr(s.expr);
        if (r === 'b') E(`a comparison cannot be stored; use it directly in an if or while`, s.expr);
        else if (r === 'm') E(`a matrix cannot be assigned`, s.expr);
        else if (t === 's' && r === 'v') E(`a vector cannot be stored in a single number${features.has('vector') && !disabled.has('dot') ? '; for the sum of products use dot(u, v)' : ''}`, s.expr);
        else if (t === 'v' && r === 'v' && (s.op === '*=' || s.op === '/=')) E(`vectors cannot be multiplied or divided element by element`, s);
        if (t === 'v') s.vector = true;
        break;
      }
      case 'for': {
        const n = s.var;
        if (arrays.has(n)) E(`'${n}' is an array and cannot be a loop variable`, s, s.varCol);
        else if (dims.has(n)) E(`'${n}' is an array size and cannot be a loop variable; use another name, like i`, s, s.varCol);
        else if (n === 'acc') E(`'acc' cannot be a loop variable`, s, s.varCol);
        else if (n in BUILTINS) E(`'${n}' is a built-in function`, s, s.varCol);
        expect(s.from, 's', 'a loop bound');
        expect(s.to, 's', 'a loop bound');
        stmts(s.body, true);
        break;
      }
      case 'while': expect(s.cond, 'b', 'a condition'); stmts(s.body, true); break;
      case 'if':
        for (const b of s.branches) { expect(b.cond, 'b', 'a condition'); stmts(b.body, inLoop); }
        if (s.elseBody) stmts(s.elseBody, inLoop);
        break;
      case 'swap': {
        const a = target(s.a), b = target(s.b);
        if (a === 'acc' || b === 'acc') E(`'acc' cannot be swapped`, s);
        else if (a !== b) E(`cannot swap a ${a === 'v' ? 'vector' : 'number'} with a ${b === 'v' ? 'vector' : 'number'}`, s);
        if (a === 'v' || b === 'v') s.vector = true;
        break;
      }
      case 'break': if (!inLoop) E(`'break' is only allowed inside a loop; to leave the routine early, write 'return'`, s); break;
      case 'return':
        if (s.value) E(returnValueMessage(s, scalarParams), s, s.value.col);
        break;
      case 'call': {
        calls.add(s.name);
        if (s.name === routine) { E(`a routine cannot call itself; use a loop instead`, s); break; }
        const c = env.callables.get(s.name);
        // statement position resolves declared routines first (a library routine may be called 'dot')
        if (!c && s.name in BUILTINS) { E(`'${s.name}' is a built-in function; use its value in an expression, like y = ${s.name}(...)`, s); break; }
        if (!c) {
          if (arrays.has(s.name)) E(`use square brackets to index an array: ${s.name}[${arrays.get(s.name).kind === 'matrix' ? 'i, j' : 'i'}]`, s);
          else E(unknownRoutine(s.name, env.callables), s);
          s.args.forEach((a) => expr(a, true));
          break;
        }
        if (s.args.length !== c.params.length) {
          E(`${s.name} takes ${c.params.length} argument${c.params.length === 1 ? '' : 's'} (${c.params.map((p) => p.name).join(', ')}), not ${s.args.length}`, s);
          s.args.forEach((a) => expr(a, true));
          break;
        }
        c.params.forEach((p, k) => {
          const a = s.args[k];
          if (p.kind === 'scalar') {
            if (p.mode === 'in') { expect(a, 's', `argument '${p.name}'`); return; }
            if (a.type !== 'name' || arrays.has(a.name) || dims.has(a.name) || a.name in BUILTINS) {
              E(`argument '${p.name}' of ${s.name} is an out parameter; pass a variable name`, a);
              return;
            }
            a.shape = 's';
            return;
          }
          // array parameter
          if (a.type !== 'name' && a.type !== 'index') { E(`argument '${p.name}' of ${s.name} must be an array${features.has('vector') ? ' or a slice' : ''}`, a); expr(a); return; }
          const sh = expr(a, true);
          const want = p.kind === 'matrix' ? 'm' : 'v';
          if (sh !== want) { E(`argument '${p.name}' of ${s.name} must be a ${p.kind}`, a); return; }
          const src = arrays.get(a.name);
          if (src && src.mode === 'in' && p.mode !== 'in') E(`'${a.name}' is read-only here, but ${s.name} may write to its '${p.name}'`, a);
        });
        break;
      }
      case 'expr': {
        const r = expr(s.expr);
        s.expr.shape = r;
        break;
      }
      default: E(`unexpected statement ${s.type}`, s);
    }
  }
  function unknownFunction(node) {
    const n = node.name;
    const a0 = node.args[0];
    if (['len', 'length', 'size', 'numel'].includes(n) && a0 && a0.type === 'name' && arrays.has(a0.name)) {
      const a = arrays.get(a0.name);
      const sh = (a.shape || []).map((x) => String(x));
      if (a.kind === 'vector' && sh.length === 1) return `there is no ${n}(); the length of ${a0.name} is ${sh[0]}`;
      if (a.kind === 'matrix' && sh.length === 2) return `there is no ${n}(); ${a0.name} has ${sh[0]} rows and ${sh[1]} columns`;
    }
    const avail = Object.keys(BUILTINS).filter((b) => (!BUILTINS[b].feature || features.has(BUILTINS[b].feature)) && !disabled.has(b));
    const list = avail.join(', ');
    if (n === 'pow') return `unknown function 'pow'; there is no power function, so multiply instead, like x * x. The functions are ${list}`;
    if (n === 'print') return `there is no print; memory shows every variable and array as the program runs`;
    const m = closestName(n, avail);
    return `unknown function '${n}'${m ? `; did you mean '${m}'?` : ''}; the functions are ${list}`;
  }

  stmts(body, false);

  const locals = [...assigned].filter((n) => !scalarParams.has(n) && !dims.has(n) && !(env.extraScalars && env.extraScalars.has(n)));
  return { errors, locals, dims: [...dims], calls };
}
