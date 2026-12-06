// editor.js — CodeMirror 5 glue: the Python mode, one document per routine,
// breakpoints, the executing line and the names it reads and writes, and compile errors drawn inline. The editor holds only the
// routine's body: the job screen draws its def line above it (API §6.10), so line 1 is the
// body's first line.
/* global CodeMirror */

// the order code's keywords (API §6.8) and built-in functions (§6.7; range only in a for header)
const KW = ['if', 'elif', 'else', 'while', 'for', 'in', 'break', 'continue', 'pass', 'return', 'and', 'or', 'not'];
const BI = ['sqrt', 'abs', 'sign', 'min', 'max', 'len', 'dot', 'range', 'sum', 'enumerate', 'zip'];
export const INDENT = 4;          // one level of indentation, in spaces

let modeDefined = false;
export function defineMode() {
  if (modeDefined) return;
  modeDefined = true;
  CodeMirror.defineSimpleMode('ordercode', {
    start: [
      { regex: /#.*/, token: 'comment' },
      { regex: new RegExp(`(?:${KW.join('|')})\\b`), token: 'keyword' },
      { regex: /acc\b/, token: 'atom' },
      { regex: new RegExp(`(?:${BI.join('|')})(?=\\s*\\()`), token: 'builtin' },
      { regex: /[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/, token: 'def' },
      { regex: /(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/, token: 'number' },
      { regex: /\/\/=?|[-+*/%=<>!]=?|:/, token: 'operator' },
      { regex: /[[\](),]/, token: 'bracket' },
      { regex: /[A-Z][A-Za-z0-9_]*/, token: 'variable-2' },
      { regex: /[a-z_][A-Za-z0-9_]*/, token: 'variable' },
    ],
    meta: { lineComment: '#' },
  });
}

/** A line without its comment (the order code has no strings, so # always starts one). */
export function stripComment(line) { const k = line.indexOf('#'); return k < 0 ? line : line.slice(0, k); }
/** The column a line's indentation reaches, a tab counting to the next multiple of 4 (API §6.2). */
function indentCol(line) {
  let c = 0;
  for (const ch of /^[ \t]*/.exec(line)[0]) c = ch === '\t' ? c - (c % INDENT) + INDENT : c + 1;
  return c;
}

/**
 * Enter: the new line starts at this line's indentation; one level deeper after a line that opens
 * a block (its code ends with ':'), one level shallower after return, break, continue or pass.
 */
function newline(cm) {
  if (cm.isReadOnly()) return CodeMirror.Pass;
  const befores = [];
  const ins = cm.listSelections().map((r) => {
    const from = CodeMirror.cmpPos(r.anchor, r.head) < 0 ? r.anchor : r.head;
    const before = cm.getLine(from.line).slice(0, from.ch);
    befores.push(before);
    let col = indentCol(before);
    const c = stripComment(before).trimEnd();
    if (c.endsWith(':')) col += INDENT;
    else if (/^\s*(return|break|continue|pass)\b/.test(c)) col = Math.max(0, col - INDENT);
    return '\n' + ' '.repeat(col);
  });
  cm.operation(() => {
    cm.replaceSelections(ins, 'end');
    // a statement split in two: its second part starts at the new indentation, not after it
    // (a break inside a line's leading blanks keeps the line's own indentation)
    cm.listSelections().forEach((r, k) => {
      if (!/\S/.test(befores[k])) return;
      const rest = cm.getLine(r.head.line).slice(r.head.ch), lead = /^[ \t]*/.exec(rest)[0].length;
      if (lead && /\S/.test(rest)) cm.replaceRange('', r.head, { line: r.head.line, ch: r.head.ch + lead });
    });
  });
}

/** Tab: spaces to the next multiple of 4; with a selection, indent every line it touches. */
function tab(cm) {
  if (cm.isReadOnly()) return CodeMirror.Pass;
  if (cm.somethingSelected()) { cm.indentSelection('add'); return; }
  const cur = cm.getCursor(), col = CodeMirror.countColumn(cm.getLine(cur.line), cur.ch, INDENT);
  cm.replaceSelection(' '.repeat(INDENT - (col % INDENT)), 'end');
}

/** Backspace in a line's leading spaces goes back to the previous level of indentation. */
function backspace(cm) {
  if (cm.somethingSelected() || cm.isReadOnly() || cm.listSelections().length > 1) return CodeMirror.Pass;
  const cur = cm.getCursor(), before = cm.getLine(cur.line).slice(0, cur.ch);
  if (!/^ +$/.test(before)) return CodeMirror.Pass;
  cm.replaceRange('', { line: cur.line, ch: Math.floor((before.length - 1) / INDENT) * INDENT }, cur, '+delete');
  return undefined;
}

/**
 * One editor with a document per routine.
 * opts: { onChange(routine, text), onBreakpoints() }
 */
export class CodeEditor {
  constructor(host, opts) {
    defineMode();
    this.opts = opts;
    this.cm = CodeMirror(host, {
      mode: 'ordercode', theme: 'default', lineNumbers: true, indentUnit: INDENT, tabSize: INDENT, indentWithTabs: false,
      gutters: ['gutter-bp', 'CodeMirror-linenumbers'], styleActiveLine: true, matchBrackets: true,
      extraKeys: {
        Tab: tab,
        'Shift-Tab': (cm) => cm.indentSelection('subtract'),
        Backspace: backspace,
        'Ctrl-/': 'toggleComment', 'Cmd-/': 'toggleComment',
        Enter: newline,
      },
      lineWiseCopyCut: true, viewportMargin: 50, spellcheck: false,
    });
    this.docs = new Map();         // routine -> CodeMirror.Doc
    this.readonly = new Set();
    this.bps = new Map();          // routine -> Set(LineHandle): breakpoints ride along with their lines as text is edited
    this.marks = [];               // compile error marks/widgets
    this.lineClasses = [];         // [doc, handle, class]
    this.current = null;
    this.cm.on('gutterClick', (cm, line, gutter) => {
      if (gutter === 'gutter-bp' || gutter === 'CodeMirror-linenumbers') this.toggleBp(line + 1);
    });
    this.nameMarks = [];
    this.suppress = false;
  }

  setRoutines(list) {
    // list: [{ name, text, readonly }]
    for (const d of this.docs.values()) d.off && d.off('change', d._me_listener);
    const keep = new Map([...this.docs.keys()].map((n) => [n, this.bpLines(n)]));
    this.docs.clear(); this.readonly.clear();
    for (const r of list) { this.addDoc(r.name, r.text, r.readonly); if (keep.has(r.name)) this.restoreBps(r.name, keep.get(r.name)); }
    this.show(list[0].name);
  }
  addDoc(name, text, readonly = false) {
    const doc = CodeMirror.Doc(text, 'ordercode');
    const listener = () => { if (!this.suppress && !readonly) this.opts.onChange(name, doc.getValue()); };
    doc.on('change', listener);
    doc._me_listener = listener;
    const lines = this.bpLines(name);     // a replaced doc keeps its breakpoints by line number
    this.docs.set(name, doc);
    if (readonly) this.readonly.add(name);
    this.bps.set(name, new Set());
    this.restoreBps(name, lines);
    return doc;
  }
  has(name) { return this.docs.has(name); }
  removeDoc(name) {
    if (!this.docs.has(name)) return;
    this.docs.delete(name); this.readonly.delete(name);
    if (this.current === name) this.show(this.docs.keys().next().value);
  }
  show(name) {
    const doc = this.docs.get(name);
    if (!doc) return;
    this.current = name;
    this.cm.swapDoc(doc);
    this.cm.setOption('readOnly', this.readonly.has(name) ? 'nocursor' : false);
    this.refreshBpGutter();
  }
  setText(name, text) {
    const doc = this.docs.get(name);
    if (!doc || doc.getValue() === text) return;
    const lines = this.bpLines(name);
    this.suppress = true; doc.setValue(text); doc.clearHistory(); this.suppress = false;
    this.restoreBps(name, lines);
    if (name === this.current) this.refreshBpGutter();
  }
  text(name) { return this.docs.get(name)?.getValue() ?? ''; }
  focus() { this.cm.focus(); }
  refresh() { this.cm.refresh(); }

  // ------------------------------------------------------------ breakpoints
  /** current 1-based line numbers of a routine's breakpoints; breakpoints on deleted lines are dropped */
  bpLines(name) {
    const set = this.bps.get(name), doc = this.docs.get(name), out = [];
    if (!set || !doc) return out;
    for (const hd of [...set]) {
      const n = doc.getLineNumber(hd);
      if (n == null) set.delete(hd); else out.push(n + 1);
    }
    return out;
  }
  restoreBps(name, lines) {
    const set = this.bps.get(name), doc = this.docs.get(name);
    for (const l of lines) if (l - 1 < doc.lineCount()) set.add(doc.getLineHandle(l - 1));
  }
  toggleBp(line) {
    const set = this.bps.get(this.current), doc = this.docs.get(this.current);
    if (!set || !doc) return;
    const hd = doc.getLineHandle(line - 1);
    if (!hd) return;
    if (set.has(hd)) set.delete(hd); else set.add(hd);
    this.refreshBpGutter();
    this.opts.onBreakpoints && this.opts.onBreakpoints();
  }
  refreshBpGutter() {
    this.cm.clearGutter('gutter-bp');
    for (const l of this.bpLines(this.current)) {
      const m = document.createElement('span'); m.className = 'bp-marker'; m.textContent = '●'; m.title = 'Breakpoint: Run pauses before this line';
      this.cm.setGutterMarker(l - 1, 'gutter-bp', m);
    }
  }
  /** Set of 'routine:line' for DeckRun.run, at the lines' current positions */
  breakpoints() {
    const s = new Set();
    for (const r of this.bps.keys()) for (const l of this.bpLines(r)) s.add(`${r}:${l}`);
    return s;
  }

  // ------------------------------------------------------------ execution marks
  clearLines() {
    for (const [doc, line, cls] of this.lineClasses) doc.removeLineClass(line, 'background', cls);
    this.lineClasses = [];
    for (const m of this.nameMarks) m.clear();
    this.nameMarks = [];
  }
  /** Tint the names on a line: `reads` as read, `writes` as written (both when in both). */
  /**
   * Tint the names on a line that the next statement reads (tok-rd) and writes (tok-wr). Where the
   * line assigns, a name left of the `=` (outside subscripts) counts as written and one right of it as
   * read; a subscript is always read; `+=` and the like read their target too. A call's arguments
   * are tinted as the engine reports them.
   */
  markNames(routine, line, reads, writes) {
    const doc = this.docs.get(routine);
    if (!doc || !line || line > doc.lineCount()) return;
    const code = stripComment(doc.getLine(line - 1)), rd = new Set(reads), wr = new Set(writes);
    const split = assignSplit(code);
    let depth = 0, last = 0;
    for (const m of code.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
      for (const ch of code.slice(last, m.index)) depth += ch === '[' ? 1 : ch === ']' ? -1 : 0;
      last = m.index;
      const name = m[0];
      if (!rd.has(name) && !wr.has(name)) continue;
      let r = rd.has(name), w = wr.has(name);
      if (depth > 0) w = false;                              // a subscript is read
      else if (split && m.index < split.at) r = r && split.aug;
      else if (split) w = false;
      if (!r && !w) continue;
      const cls = [r ? 'tok-rd' : '', w ? 'tok-wr' : ''].filter(Boolean).join(' ');
      this.nameMarks.push(doc.markText({ line: line - 1, ch: m.index }, { line: line - 1, ch: m.index + name.length }, { className: cls }));
    }
  }
  markLine(routine, line, cls, reveal = false) {
    const doc = this.docs.get(routine);
    if (!doc || !line || line > doc.lineCount()) return;
    const handle = doc.addLineClass(line - 1, 'background', cls);
    this.lineClasses.push([doc, handle, cls]);
    if (reveal) {
      if (this.current !== routine) this.show(routine);
      this.cm.scrollIntoView({ line: line - 1, ch: 0 }, 60);
    }
  }

  // ------------------------------------------------------------ compile errors
  clearErrors() {
    for (const m of this.marks) m.clear();
    this.marks = [];
  }
  showErrors(errors) {
    this.clearErrors();
    for (const e of errors) {
      const doc = this.docs.get(e.routine);
      if (!doc) continue;
      const ln = Math.max(0, Math.min(doc.lineCount() - 1, (e.line || 1) - 1));
      const text = doc.getLine(ln);
      const col = Math.max(0, Math.min(text.length, (e.col || 1) - 1));
      const endTok = /^[A-Za-z0-9_.]+/.exec(text.slice(col));
      const end = col + Math.max(1, endTok ? endTok[0].length : 1);
      if (text.length) this.marks.push(doc.markText({ line: ln, ch: col }, { line: ln, ch: Math.min(end, text.length) }, { className: 'err-squiggle' }));
      const w = document.createElement('div');
      w.className = 'err-widget';
      const lead = text.slice(0, col).replace(/[^\t]/g, ' ');
      w.innerHTML = '';
      const caret = document.createElement('span'); caret.className = 'caret'; caret.textContent = lead + '^ ';
      w.append(caret, document.createTextNode(e.message));
      this.marks.push(doc.addLineWidget(ln, w, { coverGutter: false, noHScroll: true }));
      const h = doc.addLineClass(ln, 'background', 'line-error');
      this.marks.push({ clear: () => doc.removeLineClass(h, 'background', 'line-error') });
    }
  }
}

/** Where a line's assignment splits it: { at: index of the operator, aug: augmented } or null. `for … in` splits at `in`. */
function assignSplit(code) {
  const f = /^\s*for\s+(.*?)\s+in\s/.exec(code);
  if (f) return { at: code.indexOf(' in ', f.index) + 1, aug: false };
  let depth = 0;
  for (let k = 0; k < code.length; k++) {
    const c = code[k];
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    else if (depth === 0 && c === '=' && code[k + 1] !== '=' && !'=!<>'.includes(code[k - 1] || ' ')) return { at: k, aug: /[-+*/%@]/.test(code[k - 1] || '') };
  }
  return null;
}
