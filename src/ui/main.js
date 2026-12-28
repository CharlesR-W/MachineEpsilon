// main.js — boots the game: loads the campaign and the save, then routes between the title
// screen, the job board and a job. Owns the top bar, the menu, Settings, dialogs and the keys.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt, toast } from './format.js';
import { TitleScreen } from './title.js';
import { Board } from './board.js';
import { FramesBoard } from './frames-board.js';
import { JobScreen } from './jobscreen.js';
import * as game from './frames-game.js';
import { FramesScreen } from './frames/screen.js';
import { frameJob, graphInfo, textOf } from './frames-adapter.js';
import { showManual } from './manual.js';
import { showFramesManual } from './frames/manual.js';
import { sound } from './audio.js';
import { matchKey, SWALLOW } from './keys.js';

class App {
  constructor() {
    this.el = document.getElementById('app');
    this.overlayRoot = document.getElementById('overlay-root');
    this.screen = null;
    this.titleShown = false;
    this.top = h('header', { class: 'topbar' });
    this.main = h('main');
    const message = h('span', { role: 'alert' });
    this.saveNotice = h('div', { class: 'save-notice', hidden: true }, message,
      h('button', { class: 'btn sm', onclick: () => this.exportSave() }, 'Export save'),
      h('button', { class: 'btn sm', onclick: () => store.dismissSaveNotice() }, 'Dismiss'));
    this.el.innerHTML = '';
    this.el.append(this.top, this.main, this.saveNotice);
    store.onSaveNotice((text) => {
      message.textContent = text;
      this.saveNotice.hidden = !text;
    });
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('hashchange', () => this.route());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    store.onChange((remote) => {
      if (remote?.conflicts.length) toast(`Both tabs edited ${remote.conflicts.join(', ')}. The other version is in the comments.`, 6000);
      if (this.screen instanceof JobScreen) {
        if (remote) this.screen.refreshSources();
        this.renderTop();
      } else if (this.screen instanceof FramesScreen) {
        this.screen.onStore(remote);
        this.renderTop();
      } else if (this.screen instanceof Board && !this.ov) this.reroute();
      else if (this.screen instanceof FramesBoard) this.screen.render();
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
    if (id && !game.typed) {
      const { job, notice } = game.resolve(id);
      if (job?.frames) return this.showFramesJob(id);
      if (!job) {
        // the board shows the notice once; the address becomes the board's, so a reload does not repeat it
        this.notice = notice;
        history.replaceState(null, '', `${location.pathname}${location.search}#board`);
        return this.showBoard();
      }
    }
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
  showTitle() { this.leave(); this.titleShown = true; this.screen = new TitleScreen(this); this.renderTop(); }
  showBoard() { this.titleShown = true; this.leave(); this.screen = game.typed ? new Board(this) : new FramesBoard(this); this.renderTop(); }
  showJob(id) {
    const job = P.campaign.byId.get(id);
    this.titleShown = true;
    this.leave();
    store.setLast(id);
    this.screen = new JobScreen(this, job);
    this.renderTop();
  }

  showFramesJob(id) {
    this.titleShown = true;
    this.leave();
    store.setLast(id);
    this.screen = new FramesScreen(this, frameJob(id));
    this.renderTop();
  }

  // --------------------------------------------------------------- top bar
  /** The machine's precision in this job (its P), beside the title: "4 significant digits", "4 digits" on a phone. */
  digitsEl(job) {
    const d = textOf(job).digits;
    return h('span', { class: 'fr-digits', 'data-digits': d, title: `In this job the machine keeps every number to ${d} significant digits` },
      h('span', { class: 'long' }, `${d} significant digits`), h('span', { class: 'short', 'aria-hidden': 'true' }, `${d} digits`));
  }
  renderTop() {
    const t = this.top, sc = this.screen;
    t.hidden = sc instanceof TitleScreen;
    t.innerHTML = '';
    if (t.hidden) return;
    if (sc instanceof JobScreen) {
      const job = sc.job;
      t.append(h('button', { class: 'btn sm quiet line', 'data-nav': 'jobs', title: 'The job board', onclick: () => this.openBoard() }, '‹ Jobs'),
        h('div', { class: 'crumb' }, h('span', { class: 'no' }, `${P.jobNo(job)}`), h('span', { class: 'job' }, job.title)),
        h('span', { class: 'sp' }), sc.figsEl, this.slotsEl(sc));
    } else if (sc instanceof FramesScreen) {
      t.append(h('button', { class: 'btn sm quiet line', 'data-nav': 'jobs', title: 'The job board', onclick: () => this.openBoard() }, '‹ Jobs'),
        h('div', { class: 'crumb' }, h('span', { class: 'no' }, game.no(sc.job.id)), h('span', { class: 'job' }, sc.job.title), this.digitsEl(sc.job)),
        h('span', { class: 'sp' }), ...sc.topEls());
    } else {
      t.append(h('span', { class: 'brand' }, h('i', {}, 'ε'), h('span', { class: 'bn' }, 'MACHINE EPSILON')), h('span', { class: 'sp' }));
    }
    t.append(h('button', { class: 'btn sm quiet line', 'data-nav': 'menu', 'aria-label': 'Menu', title: 'Menu', onclick: (e) => this.menu(e.currentTarget) }, '☰'));
  }

  slotsEl(sc) {
    const job = sc.job, rec = store.jobRec(job.id), lib = store.libEntry(job.id), N = store.SLOT_NAMES;
    const seg = h('div', { class: 'seg slots', title: 'Three slots, each with its own version of the program' });
    for (let k = 0; k < store.SLOTS; k++) {
      const r = rec.slots[k].result;
      const fresh = r && !r.stale && !r.oldCode && r.hash === store.hashSources(store.slotSources(job, k)) && P.versionsCurrent(r);
      const pinned = lib && lib.from === 'player' && lib.slot === k;
      const state = !r ? 'not run yet' : !fresh ? 'changed since its last Run' : r.passed ? `accepted: TIME ${fmtInt(r.time)}, SIZE ${r.size}, ERROR ${fmtErr(r.error)}` : 'not accepted at its last Run';
      seg.append(h('button', { class: k === sc.slot ? 'on' : '', 'data-slot': N[k], title: `Slot ${N[k]}: ${state}.${pinned ? ' The version in your library.' : ''}`, onclick: () => sc.setSlot(k) },
        N[k], r && fresh && r.passed ? h('i', { class: 'dot' }) : null));
    }
    return seg;
  }

  /** A small menu under `anchor`. items: [label, fn, {kbd}] or null for a rule. */
  popup(anchor, items) {
    const menu = h('div', { class: 'menu-pop', role: 'menu' });
    const close = () => { menu.remove(); document.removeEventListener('mousedown', away, true); document.removeEventListener('keydown', esc, true); };
    const away = (ev) => { if (!menu.contains(ev.target)) close(); };
    const ring = hasRing(anchor);
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close(); refocus(anchor, ring); } };
    for (const it of items) {
      if (!it) { menu.append(h('hr')); continue; }
      const [label, fn, o = {}] = it;
      menu.append(h('button', { role: 'menuitem', onclick: () => { close(); fn(); } }, label, o.kbd ? h('kbd', {}, o.kbd) : null));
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
    // the typed game's manual teaches its Python; the Frames game has a short manual of its own
    const items = [['Manual', () => (game.typed ? showManual : showFramesManual)(this), { kbd: 'F1' }], ['Settings', () => this.showSettings()]];
    if (sc) {
      const job = sc.job, cur = sc.slot, N = store.SLOT_NAMES;
      items.push(null);
      for (let k = 0; k < store.SLOTS; k++) if (k !== cur) items.push([`Copy slot ${N[cur]} to slot ${N[k]}`, () => { store.copySlot(job.id, cur, k); toast(`Slot ${N[cur]} copied to slot ${N[k]}.`); this.renderTop(); }]);
      items.push([`Clear slot ${N[cur]}…`, () => this.confirm(`Clear slot ${N[cur]}?`, '<p>The program in this slot goes back to the text the job started with.</p>', 'Clear the slot', () => { store.clearSlot(job.id, cur); sc.slot = -1; sc.setSlot(cur); })]);
    }
    if (this.screen instanceof FramesScreen) items.push(null, ...this.screen.menuItems());
    items.push(null, ['Save to file…', () => this.exportSave()], ['Load from file…', () => this.importSave()]);
    this.popup(anchor, items);
  }

  // --------------------------------------------------------------- overlays
  overlay(sheet, onClose) {
    this.closeOverlay();
    const ov = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === ov) this.closeOverlay(); } }, sheet);
    const prevFocus = document.activeElement, ring = hasRing(prevFocus);
    if (prevFocus && prevFocus.blur) prevFocus.blur();
    this.main.inert = true; this.top.inert = true;       // keys must not reach the editor underneath
    this.saveNotice.inert = true;
    this.overlayRoot.append(ov);
    sheet.tabIndex = -1; sheet.focus();
    this.ov = { el: ov, onClose, prevFocus, ring };
    return ov;
  }
  closeOverlay() {
    if (!this.ov) return false;
    const { el, onClose, prevFocus, ring } = this.ov;
    this.ov = null;
    el.remove();
    this.main.inert = false; this.top.inert = false;
    this.saveNotice.inert = false;
    refocus(prevFocus, ring);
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

  showSettings() {
    const s = store.settings();
    const sound1 = h('input', { type: 'checkbox', 'data-setting': 'sound' });
    sound1.checked = !!s.sound;
    sound1.addEventListener('change', () => { store.setSetting('sound', sound1.checked); if (sound1.checked) sound('accept'); });
    const themeSeg = h('div', { class: 'seg' });
    const drawTheme = () => {
      themeSeg.innerHTML = '';
      for (const [v, label] of [['auto', 'System'], ['light', 'Light'], ['dark', 'Dark']]) {
        themeSeg.append(h('button', { class: (s.theme || 'auto') === v ? 'on' : '', 'data-theme-choice': v, onclick: () => { store.setSetting('theme', v); this.applyTheme(); drawTheme(); } }, label));
      }
    };
    drawTheme();
    this.overlay(h('div', { class: 'sheet dialog settings', role: 'dialog', 'aria-label': 'Settings' },
      h('div', { class: 'sheet-head' }, h('h2', {}, 'Settings'), h('span', { class: 'sp' }), this.closeBtn()),
      h('div', { class: 'sheet-body' },
        h('label', { class: 'row' }, h('b', {}, 'Sound'), sound1),
        h('div', { class: 'row' }, h('b', {}, 'Colours'), themeSeg),
        h('div', { class: 'row' }, h('b', {}, 'Save file'),
          h('button', { class: 'btn sm', onclick: () => this.exportSave() }, 'Save to file…'),
          h('button', { class: 'btn sm', onclick: () => this.importSave() }, 'Load from file…')),
        h('div', { class: 'row' }, h('b', {}, 'Progress'),
          h('button', { class: 'btn sm', 'data-reset': '', onclick: () => this.confirm('Erase all progress?', '<p>Every program, result and library routine in this browser is erased.</p><p>Save to a file first if you may want them back.</p>', 'Erase everything', async () => {
            if (!await store.resetAll()) { toast('Could not erase progress.'); return; }
            this.titleShown = false;
            history.replaceState(null, '', location.pathname + location.search);
            this.route();
            toast('Progress erased.');
          }) }, 'Erase…')))));
  }

  applyTheme() {
    const t = store.settings().theme || 'auto';
    document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
    if (this.screen instanceof JobScreen) { this.screen.mem.retheme(); if (this.screen.views) this.screen.views.retheme(); }
    else if (this.screen instanceof FramesScreen) this.screen.retheme?.();   // optional: canvases that read the colours
  }

  // --------------------------------------------------------------- save files
  exportSave() {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `machine-epsilon-save-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  /** Load a save from JSON text (also used by the checks). */
  async loadSave(text) {
    if (!await store.importJSON(text)) { toast('Could not save that file in this browser.'); return false; }
    this.applyTheme();
    this.titleShown = true;
    toast('Save loaded.');
    const job = game.typed ? P.continueTarget() : game.resume();
    if (job) this.openJob(job.id); else this.openBoard();
    return true;
  }
  importSave() {
    const inp = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, 'data-load-file': '' });
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      inp.remove();
      if (!f) return;
      try { await this.loadSave(await f.text()); } catch (e) { toast(`That file could not be loaded: ${e.message}`, 4000); }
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
    if (id === 'manual') { e.preventDefault(); (game.typed ? showManual : showFramesManual)(this); return; }
    // The shortcuts below drive the typed JobScreen. A Frames screen may take a key action itself by
    // defining keyAction(id, e) and returning true; otherwise the key does what the browser does.
    if (!this.ov && this.screen instanceof FramesScreen && this.screen.keyAction?.(id, e)) { e.preventDefault(); return; }
    if (this.ov || !sc) return;
    // every shortcut is an F-key or a Ctrl/Alt chord: none of them may reach the editor
    e.preventDefault(); e.stopPropagation();
    switch (id) {
      case 'run': sc.runKey(); break;
      case 'step': sc.stepKey(); break;
      case 'reset': sc.reset(); break;
      case 'test-prev': sc.selectTest(sc.sel - 1); break;
      case 'test-next': sc.selectTest(sc.sel + 1); break;
      case 'view-value': sc.setView('value'); break;
      case 'view-drift': sc.setView('drift'); break;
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
  // ?demo shows the core with the demonstration tracks (src/jobs/ch99-demo.js) in place of the
  // real ones: toy jobs that exercise the board and every kind of picture. Players never see them.
  const demoOn = params.has('demo') && !fixture;
  if (demoOn) ({ chapters, jobs } = (await import('../jobs/ch99-demo.js')).withDemo(chapters, jobs));
  P.initCampaign(chapters, jobs, fixture);
  game.init(jobs, { typed: params.has('typed') || fixture || demoOn });
  await store.init({ ...P.saveInfo(), ...graphInfo() }, { fixture, demo: demoOn });
  const app = new App();
  window.__app = app;          // for the checks in scripts/ and the curious
  app.applyTheme();
  app.route();
}
boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="boot">The game could not start: ${String(e.message || e).replace(/</g, '&lt;')}</div>`;
});

// How each element last got focus: a click or tap, or the keyboard. Browsers ring a focused element
// as soon as a key is pressed (F1, Esc), so a tab that was clicked would keep a ring after a sheet
// opened by key closes; this remembers that it was clicked.
const pointerFocused = new WeakSet();
let byPointer = false;
document.addEventListener('pointerdown', () => { byPointer = true; }, true);
document.addEventListener('keydown', () => { byPointer = false; }, true);
document.addEventListener('focusin', (e) => { if (byPointer) pointerFocused.add(e.target); else pointerFocused.delete(e.target); }, true);
/** Should `el` show a focus ring when focus goes back to it? Only if the keyboard put it there. */
const hasRing = (el) => !!el && !pointerFocused.has(el);
/**
 * Give focus back to `el` after a sheet or menu closes. A key closed it, so the browser would ring
 * the element even if a click had focused it: keep the ring only if it had one before.
 */
function refocus(el, ring) {
  if (!el || !el.focus || !document.contains(el)) return;
  if (!ring) { el.classList.add('quiet-focus'); el.addEventListener('blur', () => el.classList.remove('quiet-focus'), { once: true }); }
  el.focus({ preventScroll: true, focusVisible: ring });
  if (!ring) pointerFocused.add(el);         // focusin above ran during a key press: it is still the clicked element
}
