// palette.js — the tiles a step is built from: parts of the arrays, signs, functions, numbers and the
// programs this job may call. A tile puts its text into the step bar; pointing at one says what it does
// and lights the part on the arrays.
import { h } from '../format.js';
import { partsOf, partWords, JOINS, BASE_SIGNS, variablesOf } from '../frames-adapter.js';
import { pic, modeFor } from './program.js';

const TIPS = {
  '=': 'becomes: the part on the left is replaced by the right side',
  '-=': 'subtract the right side from what is there', '+=': 'add the right side to what is there',
  '/=': 'divide what is there by the right side', '*=': 'multiply what is there by the right side',
  '+': 'add: both sides must have the same shape', '-': 'subtract: both sides must have the same shape',
  '/': 'divide by a number (4 cycles; + − × take 1)', '(': 'group', ')': 'group',
  ',': 'separates the things a program takes, or several results',
  "'": 'transpose: a column becomes a row, a row becomes a column',
  '<=': 'at most, for “stop if”', '<': 'less than, for “stop if”', '>=': 'at least, for “stop if”', '>': 'more than, for “stop if”',
  abs: 'abs(…): the sizes of the entries, without their signs',
  sign: 'sign(number): −1 for a negative number, +1 otherwise (also for 0)',
  sqrt: 'sqrt(…): square root (8 cycles)',
  max: 'max(…): the largest entry',
  argmax: 'argmax(column): which row holds the largest entry. Keep it in a name: p = argmax(…)',
  swaprows: 'swaprows(arrays…, row, row): exchange two rows in each array listed, e.g. swaprows(A, b, here, p)',
  first: 'first(part): the first entry of a part, e.g. first(A.below) is the entry just below the diagonal',
  rotaterows: 'rotaterows(arrays…, row, row, c, s): the first row becomes c × first + s × second, the second c × second − s × first',
  rotatecols: 'rotatecols(arrays…, column, column, c, s): the same for two columns',
  identity: 'identity: 1 on the diagonal, 0 elsewhere. Stored whole into a square matrix: Q = identity',
  'stop if': 'stop if a ≤ b: ends this block when the comparison holds (outside a loop: ends the program)',
  wide: 'wide(…): works the formula out with twice the machine’s digits, then rounds each entry once',
};
const FACE = { '-': '−', '*': '×', '-=': '−=', '*=': '×=', '<=': '≤', '>=': '≥', "'": 'ᵀ' };
const WORD_TILES = ['identity', 'stop if'];
const SHOWN_PROGRAMS = 5;
// the help line when no tile is pointed at: true with a mouse, a finger or the keyboard (focus shows a tile's help)
const REST = {
  explain: 'Tap or click a tile to read what it does; it is not put in. Press ? again to use the tiles.',
  building: 'Pick tiles, or parts on the arrays, or type. To read what a tile does, press ? and then the tile.',
  idle: 'To read what a tile does, press ? and then the tile. With a mouse, pointing at it is enough.',
};
const TRAY_SHARE = 0.4;   // a wide screen: the most of the left column the tray takes (the program keeps the rest)

function timesTip(products) {
  const has = (x) => !products || products.includes(x);
  const known = [['row col', 'a row × a column is one number'], ['col row', 'a column × a row is a whole matrix'], ['blk col', 'a matrix × a column is a column'], ['row blk', 'a row × a matrix is a row']]
    .filter(([x]) => has(x)).map(([, w]) => w);
  return `times. A number × anything scales it${known.length ? ' · ' + known.join(' · ') : ''}${products && known.length < 4 ? ' · other products come in later jobs' : ''}`;
}

export class Palette {
  constructor(screen) {
    this.s = screen;
    this.job = screen.job;
    // the help line has a line of its own, as tall as the longest help this tray can show (fitGloss), so
    // showing a tile's help never moves a tile; `measure` is an invisible twin it is measured in
    this.gloss = h('p', { class: 'fr-gloss', 'data-gloss': '', 'aria-live': 'polite' });
    this.measure = h('p', { class: 'fr-gloss fr-gmeasure', 'aria-hidden': 'true' });
    this.help = h('div', { class: 'fr-help' }, this.gloss, this.measure);
    this.body = h('div', { class: 'fr-groups' });
    // the tray can fold to its heading, giving a long program the column; the screen remembers it this visit
    this.toggle = h('button', { class: 'btn sm quiet fr-traytoggle', 'data-tray-toggle': '', type: 'button' });
    this.toggle.addEventListener('click', () => { this.s.trayOpen = !this.s.trayOpen; this.fold(); this.fit(); });
    // "?": while it is on, pressing a tile (a tap, a click, Enter) shows its help and puts nothing in
    this.explain = false;
    this.ask = h('button', { class: 'btn sm quiet line fr-ask', 'data-explain': '', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Explain tiles: a tile pressed says what it does, and is not put in', title: 'Explain tiles: a tile pressed says what it does, and is not put in' }, '?');
    this.ask.addEventListener('click', () => this.setExplain(!this.explain));
    this.el = h('section', { class: 'card fr-palette', 'aria-label': 'Tiles' },
      h('header', { class: 'fr-phead' }, h('span', { class: 'fr-lab' }, 'Tiles'), this.ask, h('span', { class: 'sp' }), this.toggle), this.help, this.body);
    this.fold();
    // keep the caret in the step bar: a tile press must not take focus from it
    this.el.addEventListener('mousedown', (e) => { if (e.target.closest('[data-tile]') && this.s.prog.comp) e.preventDefault(); });
    this.el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tile]');
      if (!t) return;
      if (this.explain) { this.pinned = t; this.point(t); return; }
      this.s.insert(t.dataset.tile);
    });
    for (const [ev, on] of [['mouseover', true], ['focusin', true], ['mouseout', false], ['focusout', false]]) {
      this.el.addEventListener(ev, (e) => {
        const t = e.target.closest('[data-tile]');
        if (!t) return;
        if (!on && e.relatedTarget && t.contains(e.relatedTarget)) return;
        this.point(on ? t : (this.explain && this.pinned?.isConnected ? this.pinned : null));
      });
    }
    // sizes follow the window: the help line's height, and on a wide screen the tray's height in whole rows
    this.ro = new ResizeObserver(() => { cancelAnimationFrame(this.fitFrame); this.fitFrame = requestAnimationFrame(() => this.fit()); });
    this.ro.observe(this.help);
    document.fonts?.ready.then(() => { this.glossKey = null; this.fit(); });
  }
  setExplain(on) {
    this.explain = on;
    this.pinned = null;
    this.ask.setAttribute('aria-pressed', String(on));
    this.el.classList.toggle('explain', on);
    this.point(null);
  }
  /** Draw the tray open or folded (screen.trayOpen; opening the step bar leaves it as the player set it). */
  fold() {
    const open = this.s.trayOpen !== false;
    this.el.classList.toggle('folded', !open);
    this.body.hidden = !open;
    this.help.hidden = !open;
    this.ask.hidden = !open;
    this.toggle.textContent = open ? 'Hide' : 'Show';
    this.toggle.setAttribute('aria-expanded', String(open));
    this.toggle.title = open ? 'Fold the tiles away' : 'Show the tiles';
  }
  point(t) {
    this.gloss.textContent = t ? t.dataset.tip || '' : this.restGloss();
    this.gloss.classList.toggle('on', !!t);
    const ref = t?.dataset.ref;
    if (ref) { const [name, part] = ref.split('.'); this.s.arrays.highlight([{ name, part: part || null }]); }
    else this.s.arrays.highlight(null);
  }
  restGloss() {
    return this.explain ? REST.explain : this.s.prog.comp ? REST.building : REST.idle;
  }
  fit() { this.fitGloss(); this.fitTray(); this.keepStepInView(); }
  /** The help line's height: the tallest of every help this tray can show, at its present width. */
  fitGloss() {
    const w = this.help.clientWidth;
    if (!w || this.help.hidden) return;
    const tips = new Set([...Object.values(REST), ...[...this.body.querySelectorAll('[data-tip]')].map((b) => b.dataset.tip)]);
    const key = `${w}|${[...tips].join('\n')}`;
    if (key === this.glossKey) return;
    this.glossKey = key;
    let most = 0;
    for (const tip of tips) { this.measure.textContent = tip; most = Math.max(most, this.measure.offsetHeight); }
    this.measure.textContent = '';
    this.gloss.style.minHeight = `${most}px`;
  }
  /**
   * A wide screen: the tray takes at most TRAY_SHARE of the column, and its tiles scroll inside it; the
   * height stops at the foot of a whole row of tiles, so no row is cut in two. Narrow: the tray is in the
   * page's one column and is not bounded.
   */
  fitTray() {
    const g = this.body, col = this.el.parentElement, top = g.scrollTop;
    g.style.maxHeight = 'none';   // measured unbounded (the style sheet's bound is only a fallback)
    this.el.classList.remove('clipped');
    if (g.hidden || !col || !matchMedia('(min-width: 1000px)').matches) return;
    const room = col.clientHeight * TRAY_SHARE - (this.el.offsetHeight - g.offsetHeight);
    if (g.scrollHeight <= room) return;
    const y0 = g.getBoundingClientRect().top;
    let fits = 0, first = Infinity;
    for (const b of g.querySelectorAll('.fr-tile, .fr-more > summary')) {
      if (!b.offsetParent) continue;
      const y = b.getBoundingClientRect().bottom - y0;
      first = Math.min(first, y);
      if (y <= room) fits = Math.max(fits, y);
    }
    g.style.maxHeight = `${Math.ceil(fits || first) + 2}px`;
    g.scrollTop = top;
    this.el.classList.add('clipped');
  }
  /** A wide screen: the open step box stays whole in view above the tray, also when the tray has just grown. */
  keepStepInView() {
    const box = this.s.prog.comp && this.s.prog.compEl, sc = this.s.leftScroll;
    if (!box?.isConnected || !sc) return;
    // narrow: one scrolling column; the browser brings the box whole into view
    if (!matchMedia('(min-width: 1000px)').matches) { const r = box.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 0) box.scrollIntoView({ block: 'nearest' }); return; }
    const r = box.getBoundingClientRect(), v = sc.getBoundingClientRect();
    if (r.bottom > v.bottom) sc.scrollTop += Math.min(r.bottom - v.bottom + 8, r.top - v.top);
    else if (r.top < v.top) sc.scrollTop -= v.top - r.top + 8;
  }
  tile(text, face, tip, { ref = null, wide = false, ghost = false } = {}) {
    return h('button', {
      class: `fr-tile${wide ? ' wide' : ''}${ghost ? ' ghost' : ''}`, 'data-tile': text, 'data-tip': tip || '', 'data-ref': ref, title: tip || '', 'aria-label': tip ? `${text}: ${tip}` : text,
    }, face);
  }
  group(name, kids) {
    return h('div', { class: 'fr-group', 'data-group': name.toLowerCase() }, h('span', { class: 'fr-glab' }, name), h('div', { class: 'fr-tiles' }, kids));
  }
  render() {
    const job = this.job, pal = this.s.prog.pal, prog = this.s.prog;
    const { routine, bpath, blk } = prog.contextBlock();
    const rt = prog.routines.find((r) => r.name === routine) || prog.routines[0];
    const arrays = rt.params.filter((p) => p.kind === 'mat' || p.kind === 'vec');
    const modes = blk ? prog.modesAt(routine, bpath) : null;   // inside a block inside a loop: both loops' cuts
    const tiles = this.s.tiles().filter((t) => !(pal.disabled || []).includes(t.name));
    const groups = [];

    // arrays and parts: the parts the block's cut gives each array, then the whole array
    const parts = [];
    for (const a of arrays) {
      const m = modes?.[a.name];
      if (m) {
        const joined = new Set(Object.keys(JOINS[m] || {}));
        const own = partsOf(m).filter((p) => !joined.has(p));
        const extra = pal.parts.filter((r) => r.startsWith(a.name + '.')).map((r) => r.split('.')[1]).filter((p) => !own.includes(p) && partsOf(m).includes(p));   // only parts this cut has
        for (const p of [...own, ...extra]) {
          const mode = modeFor(a.kind, modes, a.name, p);
          parts.push(this.tile(`${a.name}.${p}`, [pic(a.kind, mode, p), `${a.name}.${p}`], `${a.name}.${p}: ${partWords(mode, p) || 'a part'}`, { ref: `${a.name}.${p}`, wide: true }));
        }
      }
      parts.push(this.tile(a.name, [pic(a.kind, null, null), a.name], `${a.name}: the whole ${a.kind === 'mat' ? 'matrix' : 'column'}`, { ref: a.name, wide: true }));
    }
    if (pal.funcs.includes('swaprows') || pal.funcs.includes('rotaterows')) parts.push(this.tile('here', 'here', 'here: the current row (or column) of the loop, for swaprows and rotaterows', { wide: true }));
    // a loop over pairs names its two rows here and there (rotaterows(A, here, there, c, s)); other loops have next
    const paired = !!modes && Object.values(modes).some((m) => !!m && m.startsWith('pair'));
    if (paired) parts.push(this.tile('there', 'there', 'there: the second row (or column) of the pair, for rotaterows and rotatecols', { wide: true }));
    else if (pal.funcs.includes('rotaterows') || pal.funcs.includes('rotatecols')) parts.push(this.tile('next', 'next', 'next: the row (or column) after the current one', { wide: true }));
    if (parts.length) groups.push(this.group(modes ? 'Parts' : 'Arrays', parts));

    // signs
    const cmp = pal.funcs.includes('stop if') ? ['<=', '<'] : [];
    // nothing the job switches off: '/' off takes '/=' with it (the engine reads a /= b as a = a / b)
    const off = new Set(pal.disabled || []);
    const signs = ['=', ...pal.signs, ...BASE_SIGNS.slice(1), ...(tiles.length || pal.funcs.length ? [','] : []), ...cmp]
      .filter((t) => !off.has(t) && !(t.length === 2 && t[1] === '=' && off.has(t[0])));
    groups.push(this.group('Signs', signs.map((t) => this.tile(t, FACE[t] || t, t === '*' ? timesTip(pal.products) : TIPS[t]))));

    const funcs = pal.funcs.filter((f) => !off.has(f));
    if (funcs.length) {
      groups.push(this.group('Functions', funcs.map((f) => (WORD_TILES.includes(f)
        ? this.tile(f, f, TIPS[f], { wide: true })
        : this.tile(`${f}( )`, [h('span', { class: 'fr-fn' }, f), '( )'], TIPS[f] || f, { wide: true })))));
    }

    // numbers: the test's numbers, names the program set, a new name, and plain numbers
    const vars = variablesOf(job, prog.program[routine] || [], routine);
    const used = new Set([...vars.map((v) => v.name), ...job.params.map((p) => p.name), ...rt.params.map((p) => p.name)]);
    const free = ['t', 's', 'm', 'r', 'v', 'w'].find((n) => !used.has(n)) || 't2';
    const nums = [
      ...rt.params.filter((p) => p.kind === 'num').map((p) => this.tile(p.name, p.name, p.role === 'out' ? `${p.name}: the number this program must give` : `${p.name}: a number the test gives`, { wide: true })),
      ...vars.map((v) => this.tile(v.name, v.name, `${v.name}: a ${v.kind} a step of yours sets`, { wide: true })),
      this.tile(`${free} =`, `+ name`, `A name keeps one number for later steps: ${free} = …`, { wide: true, ghost: true }),
      ...['0', '1', '2'].map((n) => this.tile(n, n, `the number ${n} (any number can be typed)`)),
    ];
    groups.push(this.group('Numbers', nums));

    if (tiles.length) {
      const items = tiles.map((t) => {
        const tag = t.from === 'yours' ? 'your program' : t.from === 'bureau' ? 'the Bureau’s stand-in' : '';
        // the stand-in, said once in the help (by pointing, focus, or ? then a tap): a program the Bureau lends
        const tip = t.from === 'bureau' ? `${t.label}: ${(t.does || 'a program').replace(/[.\s]+$/, '')}. The Bureau’s stand-in: a program it lends you until yours for its job is accepted.`
          : `${t.label}: ${t.does || 'a program'}${tag ? ` (${tag})` : ''}`;
        return h('button', { class: 'fr-tile fr-prog', 'data-tile': t.call, 'data-tip': tip, title: tip, 'aria-label': `${t.label}: ${tip}` },
          h('code', {}, t.call), tag ? h('small', { class: `fr-tag ${t.from}` }, tag) : null);
      });
      const shown = items.slice(0, SHOWN_PROGRAMS), more = items.slice(SHOWN_PROGRAMS);
      const kids = [...shown];
      if (more.length) kids.push(h('details', { class: 'fr-more', open: this.moreOpen || null, ontoggle: (e) => { this.moreOpen = e.target.open; } },
        h('summary', {}, `${more.length} more`), h('div', { class: 'fr-tiles' }, more)));
      groups.push(this.group('Programs', kids));
    }
    this.body.replaceChildren(...groups);
    this.pinned = null;
    this.gloss.textContent = this.restGloss();
    this.gloss.classList.remove('on');
    if (!this.colSeen && this.el.parentElement) { this.colSeen = true; this.ro.observe(this.el.parentElement); }
    this.fit();
  }
}
