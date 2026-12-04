// main.js — boots the console: loads the campaign, top bar, routing between
// the wall chart and a job, overlays (score card, bulletins, manual), keys.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt, toast } from './format.js';
import { WallChart } from './wallchart.js';
import { JobScreen } from './jobscreen.js';
import { showManual } from './manual.js';
import { sound } from './audio.js';

class App {
  constructor() {
    this.el = document.getElementById('app');
    this.overlayRoot = document.getElementById('overlay-root');
    this.screen = null;
    this.top = h('header', { class: 'topbar' });
    this.main = h('main');
    this.el.innerHTML = '';
    this.el.append(this.top, this.main);
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('hashchange', () => this.route());
    store.onChange(() => {
      if (this.screen instanceof JobScreen) this.renderTop();
      else if (this.screen instanceof WallChart && !this.ov && !this.rerouting) { this.rerouting = true; queueMicrotask(() => { this.rerouting = false; this.route(); }); }
    });
  }

  mount(node) { this.main.innerHTML = ''; this.main.append(node); }

  route() {
    const m = /^#job\/(.+)$/.exec(location.hash);
    const id = m && decodeURIComponent(m[1]);
    if (id && P.campaign.byId.has(id)) this.showJob(id);
    else this.showChart();
  }
  openJob(id) { this.closeOverlay(); if (location.hash === `#job/${id}`) this.route(); else location.hash = `#job/${id}`; }
  openChart() { this.closeOverlay(); if (location.hash === '' || location.hash === '#') this.route(); else location.hash = ''; }

  showChart() {
    if (this.screen) this.screen.destroy();
    this.screen = null;
    this.renderTop();
    this.screen = new WallChart(this);
    // a chapter that opened since the last visit gets its bulletin once
    const fresh = P.campaign.chapters.find((c) => P.chapterOpen(c.number) && !store.chapterSeen(c.number));
    if (fresh && !P.campaign.fixture) { store.markChapterSeen(fresh.number); this.showBulletin(fresh); }
  }

  showJob(id) {
    const job = P.campaign.byId.get(id);
    if (P.jobState(job) === 'locked') { toast('that job is not open yet'); this.openChart(); return; }
    if (this.screen) this.screen.destroy();
    this.screen = null;
    store.setLast(id);
    this.screen = new JobScreen(this, job);
    this.renderTop();
  }

  renderTop() {
    const t = this.top;
    t.innerHTML = '';
    const sc = this.screen;
    t.append(h('span', { class: 'brand', title: 'wall chart', onclick: () => this.openChart() }, h('span', { class: 'eps' }, 'ε'), 'MACHINE EPSILON'), h('span', { class: 'sep' }));
    if (sc instanceof JobScreen) {
      const job = sc.job, ch = sc.chapter;
      t.append(h('button', { class: 'btn small', onclick: () => this.openChart(), title: 'back to the wall chart' }, '◂ chart'),
        h('span', { class: 'crumb' }, `CH ${job.chapter} · ${(ch?.title || '').toUpperCase()} / `, h('b', {}, `${P.jobNo(job)} ${job.title}`)),
        h('span', { class: 'machine-tag', title: 'significant decimal digits of this machine' }, `${(ch?.machine || 'EPSILON').toUpperCase()} · ${job.precision} DIGITS`),
        h('span', { class: 'grow' }));
      const rec = store.jobRec(job.id);
      const lib = store.libEntry(job.id);
      t.append(h('span', { class: 'slots-label' }, 'SLOT'));
      const slots = h('div', { class: 'slots' });
      for (let k = 0; k < 3; k++) {
        const r = rec.slots[k].result;
        const cur = store.slotSources(job, k);
        const libOk = !r || P.versionsCurrent(r.libVersions);
        const fresh = r && r.hash === store.hashSources(cur) && libOk;
        const mark = r ? (r.passed ? 'pass' : 'fail') : '';
        const pinned = lib && lib.from === 'player' && lib.slot === k;
        slots.append(h('button', { class: `btn small${k === sc.slot ? ' on' : ''}`, onclick: () => sc.setSlot(k),
          title: `slot ${store.SLOT_NAMES[k]}${r ? ` — last verify ${r.passed ? 'accepted' : 'failed'}${fresh ? '' : libOk ? ' (edited since)' : ' (a library routine changed since)'}: TIME ${fmtInt(r.time)} SIZE ${r.size} ERROR ${fmtErr(r.error)}` : ' — not verified'}${pinned ? ' — pinned in the library' : ''}` },
          store.SLOT_NAMES[k], r ? h('span', { class: `mark ${mark}`, style: fresh ? {} : { opacity: 0.4 } }) : null, pinned ? h('span', { class: 'pin' }, '⚲') : null));
      }
      t.append(slots, h('button', { class: 'btn small', title: 'copy or clear slots', onclick: (e) => this.slotMenu(e, sc) }, '⋯'));
    } else t.append(h('span', { class: 'crumb' }, 'COMPUTATION BUREAU · JOB BOARD'), h('span', { class: 'grow' }));
    t.append(h('span', { class: 'sep' }),
      h('button', { class: 'btn small', onclick: () => showManual(this), title: 'the order-code manual (F1)' }, 'Manual', h('span', { class: 'k' }, 'F1')),
      h('button', { class: `btn small${store.settings().sound ? ' on' : ''}`, title: 'relay sounds', onclick: () => { store.setSetting('sound', !store.settings().sound); if (store.settings().sound) sound('accept'); this.renderTop(); } }, store.settings().sound ? '♪ on' : '♪ off'));
    if (!(sc instanceof JobScreen)) {
      t.append(h('button', { class: 'btn small', onclick: () => this.exportSave(), title: 'download the whole save as JSON' }, 'Export'),
        h('button', { class: 'btn small', onclick: () => this.importSave(), title: 'load a save from JSON' }, 'Import'),
        h('button', { class: 'btn small danger', onclick: () => this.confirm('Clear all records?', '<p>Every slot, result, memo and library entry will be erased. Export first if you may want them back.</p>', 'Erase', () => { store.resetAll(); this.route(); }) }, 'Reset'));
    }
  }

  slotMenu(e, sc) {
    const job = sc.job, cur = sc.slot, N = store.SLOT_NAMES;
    const items = [];
    for (let k = 0; k < 3; k++) if (k !== cur) items.push([`copy ${N[cur]} → ${N[k]}`, () => { store.copySlot(job.id, cur, k); toast(`slot ${N[cur]} copied to ${N[k]}`); this.renderTop(); }]);
    items.push([`clear ${N[cur]}`, () => this.confirm(`Clear slot ${N[cur]}?`, '<p>The program in this slot returns to the starter text.</p>', 'Clear', () => { store.clearSlot(job.id, cur); sc.slot = -1; sc.setSlot(cur); })]);
    const menu = h('div', { class: 'sheet', style: { position: 'fixed', left: `${Math.min(e.clientX - 60, innerWidth - 180)}px`, top: '34px', zIndex: 60, padding: '6px', minWidth: '160px' } },
      ...items.map(([label, fn]) => h('button', { class: 'btn small', style: { display: 'block', width: '100%', textAlign: 'left', marginBottom: '3px' }, onclick: () => { close(); fn(); } }, label)));
    const close = () => { menu.remove(); document.removeEventListener('mousedown', away, true); };
    const away = (ev) => { if (!menu.contains(ev.target)) close(); };
    setTimeout(() => document.addEventListener('mousedown', away, true));
    document.body.append(menu);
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

  confirm(title, html, okLabel, fn) {
    const sheet = h('div', { class: 'sheet dialog' },
      h('div', { class: 'sheet-head' }, h('h2', {}, title)),
      h('div', { class: 'sheet-body', html }),
      h('div', { class: 'sheet-foot' }, h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: () => this.closeOverlay() }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: () => { this.closeOverlay(); fn(); } }, okLabel)));
    this.overlay(sheet);
  }

  showBulletin(ch) {
    const sheet = h('div', { class: 'sheet bulletin-sheet' },
      h('div', { class: 'sheet-head' }, h('h2', {}, `BULLETIN · CHAPTER ${ch.number} · ${ch.title.toUpperCase()}`), h('span', { class: 'grow' }), h('span', { class: 'machine-tag' }, `${(ch.machine || '').toUpperCase()} · ${ch.precision} DIGITS`)),
      h('div', { class: 'sheet-body brief', html: ch.intro || '' }),
      h('div', { class: 'sheet-foot' }, h('span', { class: 'note' }, 'Bulletins are kept in the manual.'), h('span', { class: 'grow' }), h('button', { class: 'btn primary', onclick: () => this.closeOverlay() }, 'Noted')));
    this.overlay(sheet);
  }

  showScoreCard(js, result, outcome) {
    const job = js.job, rec = store.jobRec(job.id), par = job.par || {}, lim = result.limits || {};
    const N = store.SLOT_NAMES;
    const cols = [{ label: 'THIS PROGRAM', r: { time: result.time, size: result.size, error: result.error, passed: result.passed }, cur: true }];
    for (let k = 0; k < 3; k++) {
      if (k === js.slot) continue;
      const r = rec.slots[k].result;
      const fresh = r && r.hash === store.hashSources(store.slotSources(job, k));
      cols.push({ label: `SLOT ${N[k]}`, r, edited: r && !fresh, libStale: r && !P.versionsCurrent(r.libVersions) });
    }
    const cell = (c, key) => {
      if (!c.r) return h('td', { class: 'na' }, '—');
      const v = c.r[key];
      const over = key === 'time' ? lim.cycles != null && v > lim.cycles : key === 'size' ? lim.size != null && v > lim.size : !(v <= 1);
      const txt = key === 'error' ? fmtErr(v ?? Infinity) : fmtInt(v);
      return h('td', { class: `${c.cur ? 'cur' : ''}${over ? ' over' : ''}` }, txt);
    };
    const figs = h('table', { class: 'figs' },
      h('tr', {}, h('th', {}, ''), ...cols.map((c) => h('th', { class: c.cur ? 'cur' : '' }, `${c.cur ? `SLOT ${N[js.slot]} · NOW` : c.label}`, c.r ? h('span', { class: 'edited' }, c.edited ? 'edited since' : c.libStale ? 'library changed since' : c.r.passed ? 'accepted' : 'failed') : null)),
        h('th', {}, 'LIMIT'), h('th', {}, 'BUREAU')),
      ...[['TIME', 'time', 'cycles, all decks'], ['SIZE', 'size', 'statements'], ['ERROR', 'error', 'worst deck ÷ tolerance']].map(([lab, key, sub]) =>
        h('tr', {}, h('td', {}, lab, h('span', { class: 'edited' }, sub)), ...cols.map((c) => cell(c, key)),
          h('td', { class: 'na' }, key === 'time' ? (lim.cycles != null ? fmtInt(lim.cycles) : '—') : key === 'size' ? (lim.size != null ? lim.size : '—') : '1'),
          h('td', { class: 'bureau' }, key === 'error' ? (par.error != null ? fmtErr(par.error) : '—') : key === 'time' ? (par.cycles != null ? fmtInt(par.cycles) : '—') : (par.size ?? '—')))));
    const dt = h('table', { class: 'decktable' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'DECK'), h('th', {}, 'CYCLES'), h('th', {}, 'ERROR'), h('th', {}, 'VERDICT')));
    result.decks.forEach((d, i) => {
      const msg = d.fault ? `fault at ${d.fault.routine}${d.fault.line ? ' line ' + d.fault.line : ''}: ${d.fault.message}`
        : d.quantity != null ? `${d.label || 'quantity'} ${Number(d.quantity).toExponential(2)} ${d.ok ? '≤' : '>'} ${Number(d.tolerance).toExponential(1)}` : (d.message || (d.ok ? 'accepted' : 'rejected'));
      dt.append(h('tr', { class: d.ok ? '' : 'fail', title: 'select this deck', onclick: () => { this.closeOverlay(); js.selectDeck(i); } },
        h('td', {}, h('span', { style: { color: d.ok ? 'var(--teal)' : 'var(--red)' } }, d.ok ? '●' : '✗')), h('td', {}, d.name),
        h('td', { class: 'num' }, fmtInt(d.cycles)), h('td', { class: 'num' }, fmtErr(d.error)), h('td', { class: 'msg' }, msg)));
    });
    const foot = h('div', { class: 'sheet-foot' });
    const memos = rec.memos.length, hints = (job.hints || []).length;
    foot.append(h('span', { class: 'note' }, hints ? `memos opened: ${memos} of ${hints}` : ''), h('span', { class: 'grow' }));
    if (!result.passed) {
      const ff = result.decks.findIndex((d) => !d.ok);
      if (ff >= 0) {
        const d = result.decks[ff];
        foot.append(h('button', { class: 'btn teal', onclick: () => { this.closeOverlay(); js.selectDeck(ff); if (d.fault) js.seekBeforeFault(); } }, d.fault ? 'Watch it fault' : 'Step the failing deck'));
      }
    }
    if (outcome.canPin) {
      const deps = P.dependents(job.id);
      foot.append(h('button', { class: 'btn primary', title: 'make this program the library routine later jobs call', onclick: () => {
        P.pinSlot(job, js.slot, js.verifySources, result);
        toast(`pinned slot ${N[js.slot]}${deps.length ? ` — ${deps.length} job${deps.length > 1 ? 's' : ''} marked stale` : ''}`);
        this.closeOverlay(); js.renderCard(); this.renderTop();
      } }, `Pin to library${deps.length ? ` (${deps.length} stale)` : ''}`));
    }
    const nx = result.passed ? P.nextJob(job) : null;
    if (nx) foot.append(h('button', { class: 'btn primary', onclick: () => this.openJob(nx.id) }, `Next: ${nx.title} ▸`));
    foot.append(h('button', { class: 'btn', onclick: () => this.closeOverlay() }, 'Close', h('span', { class: 'k' }, 'Esc')));
    const sheet = h('div', { class: 'sheet scorecard' },
      h('div', { class: 'sheet-head' }, h('h2', {}, `SCORE CARD · ${P.jobNo(job)} ${job.title}`), h('span', { class: 'grow' }),
        h('span', { class: `stamp ${result.passed ? 'pass' : 'fail'}` }, result.passed ? 'ACCEPTED' : 'REJECTED')),
      h('div', { class: 'sheet-body' },
        outcome.firstSolve ? h('p', { style: { color: 'var(--teal)', margin: '0 0 6px' } }, `First acceptance. ${outcome.pinned ? `Your ${P.exportsOf(job).join(', ')} is now in the library.` : ''}`) : null,
        outcome.pinned && !outcome.firstSolve ? h('p', { class: 'note' }, 'Pinned to the library.') : null,
        !result.passed && result.failures.some((f) => !f.startsWith("deck '")) ? h('ul', { class: 'failures' }, ...result.failures.filter((f) => !f.startsWith("deck '")).map((f) => h('li', {}, f))) : null,
        !result.passed && result.errors && result.errors.length ? h('ul', { class: 'failures' }, ...result.errors.slice(0, 4).map((e) => h('li', {}, `${e.routine} line ${e.line}: ${e.message}`))) : null,
        figs, dt),
      foot);
    this.overlay(sheet);
  }

  // --------------------------------------------------------------- save files
  exportSave() {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `machine-epsilon-save-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  importSave() {
    const inp = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
    inp.addEventListener('change', async () => {
      const f = inp.files[0]; if (!f) return;
      try { store.importJSON(await f.text()); toast('save loaded'); this.route(); } catch (e) { toast(`could not load: ${e.message}`, 3000); }
      inp.remove();
    });
    document.body.append(inp); inp.click();
  }

  // --------------------------------------------------------------- keys
  onKey(e) {
    const sc = this.screen instanceof JobScreen ? this.screen : null;
    const k = e.key;
    const alt = e.altKey && !e.ctrlKey && !e.metaKey;
    const code = alt ? e.code : '';
    if (k === 'F1') { e.preventDefault(); showManual(this); return; }
    if (k === 'Escape') {
      if (this.closeOverlay()) { e.preventDefault(); return; }
      if (sc && sc.mode !== 'idle') { e.preventDefault(); sc.stop(); return; }
      return;
    }
    if (['F5', 'F6', 'F8', 'F9', 'F10'].includes(k)) e.preventDefault();   // never reload the page from the console
    if (this.ov) return;
    if (!sc) return;
    const act = (fn) => { e.preventDefault(); e.stopPropagation(); fn(); };
    if (k === 'F10' || code === 'KeyS' || (e.ctrlKey && k === 'Enter' && !e.shiftKey)) return act(() => sc.step());
    if (k === 'F5' || code === 'KeyR') return act(() => (sc.mode === 'run' ? sc.stop() : sc.startMode('run')));
    if (k === 'F6' || code === 'KeyF') return act(() => (sc.mode === 'fast' ? sc.stop() : sc.startMode('fast')));
    if (k === 'F9' || code === 'KeyV') return act(() => sc.startVerify());
    if (k === 'F8' || code === 'KeyX') return act(() => sc.resetDeck());
    const inText = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.closest?.('.CodeMirror'));
    if (!inText && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (k === 'v' || k === 'V') return act(() => sc.setView('value'));
      if (k === 'd' || k === 'D') return act(() => sc.setView('drift'));
      if (k === 'l' || k === 'L') return act(() => sc.setView('log'));
      if (k === 'i') return act(() => sc.immInput.focus());
      if (k === 'e') return act(() => sc.editor.focus());
      if (/^[1-9]$/.test(k) && sc.session && +k <= sc.session.decks.length) return act(() => sc.selectDeck(+k - 1));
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
  P.initCampaign(mod.chapters || [], mod.jobs, fixture);
  const app = new App();
  window.__app = app;          // for tests and the curious
  app.route();
}
boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="boot" style="color:#ff5b4a">The machine failed to start: ${String(e.message || e).replace(/</g, '&lt;')}</div>`;
});
