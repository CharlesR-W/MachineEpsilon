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
 * opts: { onChange(routine, text), onBreakpoints() }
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
    this.bps = new Map();          // routine -> Set(line)
    this.marks = [];               // compile error marks/widgets
    this.lineClasses = [];         // [doc, handle, class]
    this.current = null;
    this.cm.on('gutterClick', (cm, line, gutter) => { if (gutter === 'gutter-bp' || gutter === 'CodeMirror-linenumbers') this.toggleBp(line + 1); });
    this.suppress = false;
  }

  setRoutines(list) {
    // list: [{ name, text, readonly }]
    for (const d of this.docs.values()) d.off && d.off('change', d._me_listener);
    this.docs.clear(); this.readonly.clear();
    for (const r of list) this.addDoc(r.name, r.text, r.readonly);
    this.show(list[0].name);
  }
  addDoc(name, text, readonly = false) {
    const doc = CodeMirror.Doc(text, 'ordercode');
    const listener = () => { if (!this.suppress && !readonly) this.opts.onChange(name, doc.getValue()); };
    doc.on('change', listener);
    doc._me_listener = listener;
    this.docs.set(name, doc);
    if (readonly) this.readonly.add(name);
    if (!this.bps.has(name)) this.bps.set(name, new Set());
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
    this.suppress = true; doc.setValue(text); doc.clearHistory(); this.suppress = false;
  }
  text(name) { return this.docs.get(name)?.getValue() ?? ''; }
  focus() { this.cm.focus(); }
  refresh() { this.cm.refresh(); }

  // ------------------------------------------------------------ breakpoints
  toggleBp(line) {
    const set = this.bps.get(this.current);
    if (!set) return;
    if (set.has(line)) set.delete(line); else set.add(line);
    this.refreshBpGutter();
    this.opts.onBreakpoints && this.opts.onBreakpoints();
  }
  refreshBpGutter() {
    this.cm.clearGutter('gutter-bp');
    const set = this.bps.get(this.current) || new Set();
    for (const l of set) {
      if (l - 1 >= this.cm.lineCount()) continue;
      const m = document.createElement('span'); m.className = 'bp-marker'; m.textContent = '●'; m.title = 'breakpoint (click to remove)';
      this.cm.setGutterMarker(l - 1, 'gutter-bp', m);
    }
  }
  /** Set of 'routine:line' for DeckRun.run */
  breakpoints() {
    const s = new Set();
    for (const [r, set] of this.bps) for (const l of set) s.add(`${r}:${l}`);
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
