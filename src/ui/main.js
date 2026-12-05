// main.js — boots the game: loads the campaign and the save, then routes between the title
// screen, the job board and a job. Owns the top bar, Menu, Settings, dialogs and the keys.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt, toast } from './format.js';
import { TitleScreen } from './title.js';
import { Board, chapterName } from './board.js';
import { JobScreen } from './jobscreen.js';
import { showManual } from './manual.js';
import { sound } from './audio.js';
import { matchKey, keyRows, keyHint, SWALLOW } from './keys.js';
import { UNLOCK_BY_ID } from './unlocks.js';

class App {
  constructor() {
    this.el = document.getElementById('app');
    this.overlayRoot = document.getElementById('overlay-root');
    this.screen = null;
    this.titleShown = false;
    this.top = h('header', { class: 'topbar' });
    this.main = h('main');
    this.el.innerHTML = '';
    this.el.append(this.top, this.main);
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('hashchange', () => this.route());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    store.onChange(() => {
      if (this.screen instanceof JobScreen) this.renderTop();
      else if (this.screen instanceof Board && !this.ov) this.reroute();
    });
  }

  mount(node) { this.main.innerHTML = ''; this.main.append(node); }
  reroute() {
    if (this.rerouting) return;
    this.rerouting = true;
    const seq = this.routeSeq;
    queueMicrotask(() => { this.rerouting = false; if (seq === this.routeSeq) this.route(); });
  }

  // --------------------------------------------------------------- routes
  route() {
    this.routeSeq = (this.routeSeq || 0) + 1;
    const m = /^#job\/(.+)$/.exec(location.hash);
    const id = m && decodeURIComponent(m[1]);
    if (id && P.campaign.byId.has(id)) return this.showJob(id);
    if (location.hash === '#board' || this.titleShown) return this.showBoard();
    return this.showTitle();
  }
  go(hash) { this.closeOverlay(); if (location.hash === hash) this.route(); else location.hash = hash; }
  openJob(id) { this.go(`#job/${id}`); }
  openBoard() { this.go('#board'); }

  leave() {
    if (this.screen && this.screen.destroy) this.screen.destroy();
    this.screen = null;
    document.getElementById('tooltip').hidden = true;
  }

  showTitle() {
    this.leave();
    this.titleShown = true;
    this.screen = new TitleScreen(this);
    this.renderTop();
  }

  showBoard() {
    this.titleShown = true;
    this.leave();
    this.screen = new Board(this);
    this.renderTop();
  }

  showJob(id) {
    const job = P.campaign.byId.get(id);
    this.titleShown = true;
    this.leave();
    store.setLast(id);
    this.screen = new JobScreen(this, job);
    this.renderTop();
    this.screen.applyGates();
    this.screen.afterTutorial();
  }

  // --------------------------------------------------------------- top bar
  renderTop() {
    const t = this.top, sc = this.screen;
    t.hidden = sc instanceof TitleScreen;
    t.innerHTML = '';
    if (t.hidden) return;
    const jobs = P.visible('jobs');
    t.append(h('button', { class: 'brand', title: jobs ? 'Job board' : '', onclick: () => { if (jobs) this.openBoard(); } }, h('i', {}, 'ε'), h('span', { class: 'bn' }, 'MACHINE EPSILON')));
    if (sc instanceof JobScreen) {
      const job = sc.job, ch = sc.chapter;
      t.append(h('button', { class: 'btn sm quiet line', 'data-ui': 'jobs', title: UNLOCK_BY_ID.jobs.note.replace('◂ ', ''), onclick: () => this.openBoard() }, '◂ Jobs'),
        h('div', { class: 'crumb' }, h('span', { class: 'no' }, `${P.jobNo(job)}${job.optional ? ' ★' : ''}`), h('span', { class: 'job' }, job.title),
          ch ? h('span', { class: 'ch' }, chapterName(ch)) : null),
        h('span', { class: 'sp' }), sc.figsEl, this.slotsEl(sc));
    } else {
      t.append(h('div', { class: 'crumb' }, h('span', { class: 'job' }, 'Job board')), h('span', { class: 'sp' }));
    }
    t.append(h('button', { class: 'btn sm', 'data-ui': 'menu', onclick: (e) => this.menu(e.currentTarget) }, 'Menu'));
    for (const el of t.querySelectorAll('[data-ui], [data-ui-gate]')) el.hidden = !P.visible(el.dataset.ui || el.dataset.uiGate);
  }

  slotsEl(sc) {
    const job = sc.job, rec = store.jobRec(job.id), lib = store.libEntry(job.id), N = store.SLOT_NAMES;
    const seg = h('div', { class: 'seg' });
    for (let k = 0; k < store.SLOTS; k++) {
      const r = rec.slots[k].result;
      const fresh = r && !r.stale && !r.oldCode && r.hash === store.hashSources(store.slotSources(job, k)) && P.versionsCurrent(r.libVersions);
      const pinned = lib && lib.from === 'player' && lib.slot === k;
      const state = !r ? 'not checked yet' : !fresh ? 'changed since its last check' : r.passed ? `accepted: TIME ${fmtInt(r.time)}, SIZE ${r.size}, ERROR ${fmtErr(r.error)}` : 'not accepted at its last check';
      seg.append(h('button', { class: k === sc.slot ? 'on' : '', title: `Slot ${N[k]}, ${state}.${pinned ? ' This is the version in your library.' : ''}`, onclick: () => sc.setSlot(k) },
        N[k], r && fresh && r.passed ? h('i', { class: 'dot' }) : null, pinned ? h('small', {}, 'lib') : null));
    }
    return h('div', { class: 'slots', 'data-ui': 'slots', title: UNLOCK_BY_ID.slots.note }, h('span', { class: 'lbl' }, 'Slot'), seg,
      h('button', { class: 'btn sm quiet', title: 'Copy or clear a slot', 'aria-label': 'Copy or clear a slot', onclick: (e) => this.slotMenu(e.currentTarget, sc) }, '⋯'));
  }

  /** A small menu under `anchor`. items: [label, fn, {kbd, ui}] or null for a rule. */
  popup(anchor, items) {
    const menu = h('div', { class: 'menu-pop', role: 'menu' });
    const close = () => { menu.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc, true); };
    const away = (ev) => { if (!menu.contains(ev.target)) close(); };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close(); anchor.focus(); } };
    for (const it of items) {
      if (!it) { menu.append(h('hr')); continue; }
      const [label, fn, o = {}] = it;
      menu.append(h('button', { role: 'menuitem', ...(o.ui ? { 'data-ui': o.ui } : {}), onclick: () => { close(); fn(); } }, label, o.kbd ? h('kbd', {}, o.kbd) : null));
    }
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.left = `${Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
    setTimeout(() => { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', esc, true); });
    menu.firstChild.focus();
  }

  menu(anchor) {
    const sc = this.screen instanceof JobScreen ? this.screen : null;
    this.popup(anchor, [
      P.visible('manual') ? ['Manual', () => showManual(this), { kbd: keyHint('manual'), ui: 'manual' }] : false,
      ['Keyboard', () => this.showKeys()],
      ['Settings', () => this.showSettings()],
      null,
      ['Save to file…', () => this.exportSave()],
      ['Load from file…', () => this.importSave()],
    ].filter((x) => x !== false));
  }

  slotMenu(anchor, sc) {
    const job = sc.job, cur = sc.slot, N = store.SLOT_NAMES;
    const items = [];
    for (let k = 0; k < store.SLOTS; k++) if (k !== cur) items.push([`Copy slot ${N[cur]} to slot ${N[k]}`, () => { store.copySlot(job.id, cur, k); toast(`Slot ${N[cur]} copied to slot ${N[k]}.`); this.renderTop(); }]);
    items.push(null, ['Restart this deck', () => sc.restartDeck()], [`Clear slot ${N[cur]}…`, () => this.confirm(`Clear slot ${N[cur]}?`, '<p>The program in this slot goes back to the text the job started with.</p>', 'Clear the slot', () => { store.clearSlot(job.id, cur); sc.slot = -1; sc.setSlot(cur); })]);
    this.popup(anchor, items);
  }

  // --------------------------------------------------------------- overlays
  overlay(sheet, onClose) {
    this.closeOverlay();
    const ov = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === ov) this.closeOverlay(); } }, sheet);
    const prevFocus = document.activeElement;
    if (prevFocus && prevFocus.blur) prevFocus.blur();
    this.main.inert = true; this.top.inert = true;       // keys must not reach the editor underneath
    this.overlayRoot.append(ov);
    sheet.tabIndex = -1; sheet.focus();
    this.ov = { el: ov, onClose, prevFocus };
    return ov;
  }
  closeOverlay() {
    if (!this.ov) return false;
    const { el, onClose, prevFocus } = this.ov;
    this.ov = null;
    el.remove();
    this.main.inert = false; this.top.inert = false;
    if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
    if (onClose) onClose();
    return true;
  }
  closeBtn() { return h('button', { class: 'btn sm', onclick: () => this.closeOverlay() }, 'Close', h('kbd', {}, 'Esc')); }

  confirm(title, html, okLabel, fn) {
    this.overlay(h('div', { class: 'sheet dialog', role: 'dialog', 'aria-label': title },
      h('div', { class: 'sheet-head' }, h('h2', {}, title)),
      h('div', { class: 'sheet-body', html }),
      h('div', { class: 'sheet-foot' }, h('span', { class: 'sp' }),
        h('button', { class: 'btn', onclick: () => this.closeOverlay() }, 'Cancel'),
        h('button', { class: 'btn primary', 'data-confirm': '', onclick: () => { this.closeOverlay(); fn(); } }, okLabel))));
  }

  showKeys() {
    const t = h('table', { class: 'keys' });
    for (const [label, keys] of keyRows(P.visible)) t.append(h('tr', {}, h('td', {}, label), h('td', {}, h('kbd', {}, keys))));
    this.overlay(h('div', { class: 'sheet dialog', role: 'dialog', 'aria-label': 'Keyboard' },
      h('div', { class: 'sheet-head' }, h('h2', {}, 'Keyboard'), h('span', { class: 'sp' }), this.closeBtn()),
      h('div', { class: 'sheet-body' }, t, h('p', { style: { marginTop: '10px', color: 'var(--ink-2)' } }, 'Every shortcut works while you are typing in the editor.'))));
  }

  showSettings() {
    const s = store.settings();
    const check = (key, title, text, after) => {
      const inp = h('input', { type: 'checkbox', 'data-setting': key });
      inp.checked = key === 'guidedSteps' ? s[key] !== false : !!s[key];
      inp.addEventListener('change', () => { store.setSetting(key, inp.checked); if (after) after(inp.checked); });
      return h('label', {}, inp, h('b', {}, title), h('span', {}, text));
    };
    const rebuild = () => { this.dirtySettings = true; };
    const themeSeg = h('div', { class: 'seg' });
    const drawTheme = () => {
      themeSeg.innerHTML = '';
      for (const [v, label] of [['auto', 'Same as the system'], ['light', 'Light'], ['dark', 'Dark']]) {
        themeSeg.append(h('button', { class: (s.theme || 'auto') === v ? 'on' : '', 'data-theme-choice': v, onclick: () => { store.setSetting('theme', v); this.applyTheme(); drawTheme(); } }, label));
      }
    };
    drawTheme();
    const sheet = h('div', { class: 'sheet dialog settings', role: 'dialog', 'aria-label': 'Settings' },
      h('div', { class: 'sheet-head' }, h('h2', {}, 'Settings'), h('span', { class: 'sp' }), this.closeBtn()),
      h('div', { class: 'sheet-body' },
        check('showAllControls', 'Show all controls', 'Every button and panel is on screen from the first job. Off: each appears at the job that first needs it.', rebuild),
        check('guidedSteps', 'Guided steps and tips', 'The numbered steps and the notes that react to what you do. Syntax boxes and hints stay either way.', rebuild),
        check('sound', 'Sound', 'Relay clicks while the machine runs.', (on) => { if (on) sound('accept'); }),
        h('div', { class: 'row' }, h('b', {}, 'Colours'), themeSeg),
        h('div', { class: 'row' }, h('b', {}, 'Save file'),
          h('button', { class: 'btn sm', onclick: () => this.exportSave() }, 'Save to file…'),
          h('button', { class: 'btn sm', onclick: () => this.importSave() }, 'Load from file…')),
        h('div', { class: 'row' }, h('b', {}, 'Progress'),
          h('button', { class: 'btn sm', 'data-reset': '', onclick: () => this.confirm('Reset progress?', '<p>Every program, result and library routine in this browser is erased, and the game starts again from the first job.</p><p>Save to a file first if you may want them back.</p>', 'Erase everything', () => { store.resetAll(); this.titleShown = false; history.replaceState(null, '', location.pathname + location.search); this.route(); }) }, 'Reset progress…'))));
    this.overlay(sheet, () => { if (this.dirtySettings) { this.dirtySettings = false; this.route(); } });
  }

  applyTheme() {
    const t = store.settings().theme || 'auto';
    document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
    if (this.screen instanceof JobScreen) { this.screen.mem.retheme(); if (this.screen.views) this.screen.views.retheme(); }
  }

  // --------------------------------------------------------------- save files
  exportSave() {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `machine-epsilon-save-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /** Load a save from JSON text (also used by the checks). */
  loadSave(text) {
    store.importJSON(text);
    this.applyTheme();
    this.titleShown = true;
    toast('Save loaded.');
    const job = P.continueTarget();
    if (job) this.openJob(job.id); else this.openBoard();
  }
  importSave() {
    const inp = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, 'data-load-file': '' });
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      inp.remove();
      if (!f) return;
      try { this.loadSave(await f.text()); } catch (e) { toast(`That file could not be loaded: ${e.message}`, 4000); }
    });
    document.body.append(inp); inp.click();
  }

  // --------------------------------------------------------------- keys
  onKey(e) {
    const sc = this.screen instanceof JobScreen ? this.screen : null;
    if (e.key === 'Escape') {
      if (document.querySelector('.menu-pop')) return;          // the open menu closes itself
      if (this.closeOverlay()) { e.preventDefault(); return; }
      if (sc && sc.mode !== 'idle') { e.preventDefault(); sc.stop(); }
      return;
    }
    const id = matchKey(e);
    if (sc && SWALLOW.includes(e.key)) e.preventDefault();       // F5 must never reload the page from the console
    if (!id) return;
    if (id === 'manual') { e.preventDefault(); if (P.visible('manual')) showManual(this); return; }
    if (this.ov || !sc) return;
    // every shortcut is an F-key or a Ctrl/Alt chord: none of them may reach the editor
    e.preventDefault(); e.stopPropagation();
    switch (id) {
      case 'run': sc.runKey(); break;
      case 'step': sc.step(); break;
      case 'fast': sc.start('fast'); break;
      case 'deck-prev': sc.selectDeck(sc.deck - 1); break;
      case 'deck-next': sc.selectDeck(sc.deck + 1); break;
      case 'view-value': sc.setView('value'); break;
      case 'view-drift': sc.setView('drift'); break;
      case 'view-log': sc.setView('log'); break;
      case 'pane-view': sc.showPicture(); break;
      case 'pane-mem': sc.setPane('mem'); break;
      default:
    }
  }
}

// ------------------------------------------------------------------- boot
async function boot() {
  const params = new URLSearchParams(location.search);
  let mod = null, fixture = false;
  if (!params.has('fixture')) {
    try { mod = await import('../jobs/index.js'); } catch (e) { console.warn('src/jobs/index.js not loaded; using the dev fixture', e); }
  }
  if (!mod || !Array.isArray(mod.jobs) || !mod.jobs.length) { mod = await import('./dev-fixture.js'); fixture = true; }
  let chapters = mod.chapters || [], jobs = mod.jobs;
  // ?demo adds the demonstration tracks (src/jobs/ch99-demo.js): toy jobs that exercise the board
  // and every kind of picture. Players never see them. A demo chapter gives way to a real one.
  const demoOn = params.has('demo') && !fixture;
  if (demoOn) {
    const demo = await import('../jobs/ch99-demo.js');
    const taken = new Set(chapters.map((c) => c.number)), ids = new Set(jobs.map((j) => j.id));
    const add = demo.chapters.filter((c) => !taken.has(c.number));
    chapters = [...chapters, ...add];
    jobs = [...jobs, ...demo.jobs.filter((j) => add.some((c) => c.number === j.chapter) && !ids.has(j.id))];
  }
  P.initCampaign(chapters, jobs, fixture);
  store.init(P.saveInfo(), { fixture, demo: demoOn });
  const app = new App();
  window.__app = app;          // for the checks in scripts/ and the curious
  app.applyTheme();
  app.route();
}
boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="boot">The game could not start: ${String(e.message || e).replace(/</g, '&lt;')}</div>`;
});
