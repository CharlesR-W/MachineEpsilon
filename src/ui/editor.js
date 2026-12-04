// editor.js — CodeMirror 5 glue: the order-code mode, one document per routine,
// breakpoints, the executing line, and compile errors drawn inline.
/* global CodeMirror */

const KW = ['for', 'to', 'downto', 'while', 'if', 'else', 'swap', 'break', 'return', 'and', 'or', 'not'];
const BI = ['sqrt', 'abs', 'sign', 'max', 'min', 'dot'];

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
      { regex: /[-+*/=<>!]=?|:/, token: 'operator' },
      { regex: /[[\](),]/, token: 'bracket' },
      { regex: /[A-Z][A-Za-z0-9_]*/, token: 'variable-2' },
      { regex: /[a-z_][A-Za-z0-9_]*/, token: 'variable' },
    ],
    meta: { lineComment: '#' },
  });
}

/**
 * One editor with a document per routine.
 * opts: { onChange(routine, text), onBreakpoints(), onLeaveLine(), canBreak() }
 * onLeaveLine: the cursor moved to another line (compile errors may then be shown at once).
 * canBreak: are breakpoints unlocked? (default: yes)
 */
export class CodeEditor {
  constructor(host, opts) {
    defineMode();
    this.opts = opts;
    this.cm = CodeMirror(host, {
      mode: 'ordercode', theme: 'default', lineNumbers: true, indentUnit: 2, tabSize: 4, indentWithTabs: false,
      gutters: ['gutter-bp', 'CodeMirror-linenumbers'], styleActiveLine: true, matchBrackets: true,
      extraKeys: {
        Tab: (cm) => { if (cm.somethingSelected()) cm.indentSelection('add'); else cm.replaceSelection('  ', 'end'); },
        'Shift-Tab': (cm) => cm.indentSelection('subtract'),
        'Ctrl-/': 'toggleComment', 'Cmd-/': 'toggleComment',
        Enter: (cm) => {
          // keep the indentation; indent once more after a block opener
          const cur = cm.getCursor(), line = cm.getLine(cur.line).slice(0, cur.ch);
          let ind = /^\s*/.exec(line)[0];
          if (/^\s*(for|while|if|else)\b/.test(line) && !/#/.test(line.split(/\b(for|while|if|else)\b/)[0])) ind += '  ';
          cm.replaceSelection('\n' + ind, 'end');
        },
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
      if (this.opts.canBreak && !this.opts.canBreak()) return;
      if (gutter === 'gutter-bp' || gutter === 'CodeMirror-linenumbers') this.toggleBp(line + 1);
    });
    let lastLine = 0;
    this.cm.on('cursorActivity', (cm) => {
      const l = cm.getCursor().line;
      if (l !== lastLine) { lastLine = l; if (this.opts.onLeaveLine) this.opts.onLeaveLine(); }
    });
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
      const m = document.createElement('span'); m.className = 'bp-marker'; m.textContent = '●'; m.title = 'Breakpoint. Click to remove it.';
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
