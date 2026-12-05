// board.js — the job board (ONBOARDING §1.4): chapters are rows. The chapter in hand shows
// its jobs as cards; the other chapters are rows of small tiles. Every job is open. Pointing at a job tints the jobs whose routines it calls and describes it below.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt } from './format.js';
import { isCard } from '../jobs/card.js';

const plain = (html) => { const d = document.createElement('div'); d.innerHTML = (html || '').replace(/<\/p>/g, '</p> '); return d.textContent.replace(/\s+/g, ' ').trim(); };
/** One line saying what the job asks for. */
export const taskLine = (job) => (isCard(job.brief) ? plain(job.brief.ret) : plain(job.brief).split(/(?<=\.)\s/)[0]);
const STATE = { solved: 'ACCEPTED', open: 'OPEN', oldCode: 'OLD CODE' };
// which tracks the player opened or folded, and which chapter notes are open: kept for the visit, not saved
const seen = { opened: new Set(), folded: new Set(), intro: new Set() };
/** "Chapter 3 · Trust" for the core, "Track 9 · Patterns" for a track. */
export const chapterName = (ch) => `${P.isTrack(ch) ? 'Track' : 'Chapter'} ${ch.number} · ${ch.title}`;

export class Board {
  constructor(app) {
    this.app = app;
    this.introOpen = seen.intro;
    this.sel = null;
    this.root = h('div', { class: 'board' });
    app.mount(this.root);
    this.render();
    const next = this.root.querySelector('.next');
    if (next) { next.focus({ preventScroll: true }); this.showNext(); }
  }
  destroy() {}

  /** Bring the recommended job into view, with its chapter's head when both fit. */
  showNext() {
    const next = this.root.querySelector('.next'), body = this.root.querySelector('.board-body');
    if (!next || !body) return;
    const at = (el) => el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
    const sec = next.closest('.chapter'), grp = sec.previousElementSibling;
    // with the group heading (Core, Tracks) when the chapter is the first under it
    const top = at(grp && grp.classList.contains('grp') ? grp : sec) - 6, bottom = at(next) + next.offsetHeight + 8;
    body.scrollTop = Math.max(0, bottom - top <= body.clientHeight ? top : bottom - body.clientHeight);
  }

  render() {
    const { chapters, jobs } = P.campaign;
    const root = this.root;
    const was = root.querySelector('.board-body'), scrolled = was ? was.scrollTop : null;      // a redraw keeps the player's place
    root.innerHTML = '';
    this.cells = new Map();
    const state = (j) => (P.isOldCode(j) ? 'oldCode' : P.isStale(j) ? 'stale' : P.jobState(j));
    const all = jobs.map(state);
    const count = (s) => all.filter((x) => x === s).length;
    const solved = jobs.filter((j) => store.jobRec(j.id).solved).length;
    const current = P.currentJob();
    this.lines = P.visible('board-lines');

    // ---- head: counts, and a legend of the states that occur
    const key = h('div', { class: 'key' });
    key.append(h('span', {}, 'Every job is open. The outlined one is next in order.'));
    if (jobs.some((j) => j.optional)) key.append(h('span', {}, h('i', {}, '★'), 'optional'));
    if (count('stale')) key.append(h('span', {}, h('i', {}, 'Check again'), 'a routine this job calls has changed; RUN it again'));
    if (count('oldCode')) key.append(h('span', {}, h('i', {}, 'Old code'), 'Accepted on the old order code; rewrite it and press RUN'));
    root.append(h('div', { class: 'board-head' }, h('h1', {}, 'Job board'),
      h('span', { class: 'sub' }, `${solved} of ${jobs.length} jobs accepted`),
      P.campaign.fixture ? h('span', { class: 'sub' }, 'Test jobs (the campaign is not loaded)') : null, key));

    // ---- chapters: the core, then the tracks (INTERFACES §9.2)
    const body = h('div', { class: 'board-body' });
    const last = P.campaign.byId.get(store.last());
    const tracks = chapters.filter((c) => P.isTrack(c) && P.jobsIn(c.number).length);
    // the tracks are below the core: a link in the head goes to them
    if (tracks.length) root.querySelector('.board-head .sub').after(h('button', { class: 'textlink', 'data-jump': 'tracks', onclick: () => { const g = body.querySelector('.grp[data-group="tracks"]'); if (g) { body.scrollTop += g.getBoundingClientRect().top - body.getBoundingClientRect().top - 4; const first = g.nextElementSibling && g.nextElementSibling.querySelector('.ch-head'); if (first) first.focus({ preventScroll: true }); } } },
      `Go to the ${tracks.length} track${tracks.length > 1 ? 's' : ''}`));
    if (tracks.length) body.append(h('div', { class: 'grp' }, h('h2', {}, 'Core'), h('span', {}, 'Chapters in order. Each one uses routines from the chapters before it.')));
    let headed = false;
    for (const ch of chapters) {
      const list = P.jobsIn(ch.number);
      if (!list.length) continue;
      const track = P.isTrack(ch);
      if (track && !headed) {
        headed = true;
        body.append(h('div', { class: 'grp', 'data-group': 'tracks' }, h('h2', {}, 'Tracks'), h('span', {}, 'Separate sets of jobs, each with its own order. All are open; each says which core chapters it builds on.')));
      }
      const need = list.filter((j) => !j.optional);
      const done = need.filter((j) => P.isDone(j)).length;
      // cards for the chapter with the recommended job and the one last worked in; small tiles for the rest
      const inHand = list.includes(current) || !!(last && list.includes(last) && !P.isDone(last));
      const small = !P.campaign.fixture && !inHand;
      // a track is one line until it is opened; the track in hand starts open
      const folded = track && (seen.folded.has(ch.number) || (!inHand && !seen.opened.has(ch.number)));
      const sec = h('section', { class: `chapter${track ? ' track' : ''}${folded ? ' folded' : ''}`, 'data-chapter': String(ch.number) });
      const open = this.introOpen.has(ch.number);
      const after = P.afterOf(ch), ready = P.chaptersDone(after);
      const machine = [ch.machine, `${ch.precision} significant digits`].filter(Boolean).join(' · '), progress = `${done} of ${need.length} done`;
      const meta = `${machine} · ${progress}`;
      const redraw = (focus) => { this.render(); const el = this.root.querySelector(`[data-chapter="${ch.number}"] ${focus}`); if (el) el.focus({ preventScroll: true }); };
      if (track) {
        const toggle = () => { if (folded) { seen.folded.delete(ch.number); seen.opened.add(ch.number); } else { seen.opened.delete(ch.number); seen.folded.add(ch.number); } redraw('.ch-head'); };
        sec.append(h('button', { class: 'ch-head', 'aria-expanded': String(!folded), title: folded ? 'Show the jobs of this track' : 'Fold this track to one line', onclick: toggle },
          h('i', { class: 'caret', 'aria-hidden': 'true' }, folded ? '▸' : '▾'),
          h('b', {}, chapterName(ch)),
          h('span', { class: 'mach' }, machine),
          h('span', { class: 'prog' }, progress),
          after.length ? h('span', { class: `after${ready ? ' ready' : ''}`, 'data-after': after.join(',') }, ready ? `✓ ${P.chapterList(after)} done` : `Suggested after ${P.chapterList(after)}`) : null,
          h('span', { class: 'pips', 'aria-hidden': 'true' }, ...list.map((j) => h('i', { class: `${P.isDone(j) ? 'done' : ''}${j.optional ? ' opt' : ''}${j === current ? ' cur' : ''}` })))));
        if (!folded && ch.intro) {
          sec.append(h('button', { class: 'textlink ch-about', 'aria-expanded': String(open), onclick: () => { if (open) this.introOpen.delete(ch.number); else this.introOpen.add(ch.number); redraw('.ch-about'); } }, open ? 'fold the note' : 'about this track'));
        }
      } else {
        sec.append(h('button', { class: 'ch-head', 'aria-expanded': String(open), onclick: () => { if (open) this.introOpen.delete(ch.number); else this.introOpen.add(ch.number); redraw('.ch-head'); } },
          h('b', {}, chapterName(ch)),
          h('span', {}, meta),
          ch.intro ? h('span', { class: 'tog' }, open ? 'fold' : 'about this chapter') : null));
      }
      if (!folded) {
        if (open && ch.intro) sec.append(h('div', { class: 'ch-intro', html: ch.intro }));
        const row = h('div', { class: small ? 'tilerow' : 'jobrow' });
        for (const job of list) row.append(small ? this.tile(job, state(job), job === current) : this.cardFor(job, state(job), job === current));
        sec.append(row);
      }
      body.append(sec);
    }
    if (this.lines && !store.ui().introduced.includes('board-lines')) {
      body.append(h('div', { class: 'more', 'data-unlock': 'board-lines' }, 'Point at a job: the jobs whose routines it calls get a teal bar on their left edge.'));
    }
    root.append(body);
    this.drawer = h('div', { class: 'card drawer', hidden: true });
    root.append(this.drawer);
    // the job pointed at may have gone with a folded track
    this.select(this.sel && this.cells.has(this.sel.id) ? this.sel : null);
    if (scrolled !== null) body.scrollTop = scrolled;
  }

  bind(el, job, st) {
    this.cells.set(job.id, el);
    el.dataset.job = job.id;
    el.dataset.state = st;
    el.addEventListener('mouseenter', () => this.select(job));
    el.addEventListener('focus', () => this.select(job));
    el.addEventListener('click', () => this.app.openJob(job.id));
    return el;
  }

  figs(job) {
    const acc = store.jobRec(job.id).accepted;
    if (!acc) return null;
    const out = h('span', { class: 'figs3' });
    out.append(h('span', {}, h('small', {}, 'Time'), fmtInt(acc.time)), h('span', {}, h('small', {}, 'Size'), String(acc.size)));
    out.append(h('span', {}, h('small', {}, 'Error'), fmtErr(acc.error)));
    return P.isOldCode(job) ? h('span', {}, h('small', {}, 'Figures from the old code'), out) : out;
  }

  /** A full card, for the chapter in hand. */
  cardFor(job, st, next) {
    const cls = st === 'solved' ? '' : st === 'oldCode' ? 'stale' : st;
    return this.bind(h('button', { class: `card jc ${cls}${next ? ' next' : ''}` },
      h('div', { class: 'num' }, `${P.jobNo(job)}${job.optional ? ' ★' : ''}`),
      h('h2', {}, job.title),
      h('p', {}, taskLine(job)),
      h('div', { class: 'foot' }, h('span', { class: 'st' }, st === 'stale' ? 'CHECK AGAIN' : STATE[st]), st === 'solved' || st === 'stale' || st === 'oldCode' ? this.figs(job) : this.later(job))), job, st);
  }

  /** For a job whose own `after` adds chapters: "after Ch. 6" (advice, as on the track's head). */
  later(job) {
    const extra = P.extraAfter(job);
    return extra.length ? h('span', { class: 'later', title: `Suggested after ${P.chapterList(P.afterOf(job))}` }, `after Ch. ${extra.join(', ')}`) : null;
  }

  /** A small tile, for a finished chapter. */
  tile(job, st, next = false) {
    const acc = store.jobRec(job.id).accepted;
    const extra = P.extraAfter(job);
    const word = st === 'oldCode' ? 'Old code' : st === 'stale' ? 'Check again' : st === 'solved' ? (acc ? `Time ${fmtInt(acc.time)}` : 'Accepted') : extra.length ? `Open · after Ch. ${extra.join(', ')}` : 'Open';
    return this.bind(h('button', { class: `tile ${st === 'solved' ? '' : st === 'oldCode' ? 'stale' : st}${next ? ' next' : ''}` },
      h('span', { class: 't' }, `${job.title}${job.optional ? ' ★' : ''}`),
      h('span', { class: 'st' }, st === 'solved' ? h('i', {}, '✓') : null, word),
      h('span', { class: 'no' }, P.jobNo(job))), job, st);
  }

  /** Point at a job: describe it below, and tint the jobs whose routines it calls. */
  select(job) {
    this.sel = job;
    const feeders = new Set();
    if (job && this.lines) for (const name of job.library || []) { const o = P.campaign.exporter.get(name); if (o && o !== job) feeders.add(o.id); }
    for (const [id, el] of this.cells) {
      el.classList.toggle('sel', !!job && id === job.id);
      el.classList.toggle('feeds', feeders.has(id));
    }
    const d = this.drawer;
    d.hidden = !job;
    if (!job) return;
    if (this.lines && feeders.size) store.introduce(['board-lines']);
    const st = this.cells.get(job.id).dataset.state;
    const users = P.edges().filter(([a]) => a === job).map(([, b]) => b);
    const exported = P.exportsOf(job);
    d.innerHTML = '';
    d.append(h('h2', {}, h('span', { class: 'num' }, `${P.jobNo(job)}${job.optional ? ' ★' : ''}`), job.title),
      h('p', {}, taskLine(job)));
    const uses = [];
    if (P.visible('library')) {
      if ((job.library || []).length) uses.push(`Calls ${job.library.join(', ')}.`);
      if (users.length && exported.length) {       // each routine with the jobs that call it
        const callers = (name) => P.campaign.jobs.filter((j) => j !== job && (j.library || []).includes(name)).map((j) => P.jobNo(j));
        uses.push(`Adds to your library: ${exported.map((name) => { const c = callers(name); return `${name} (${c.length ? `called by ${c.join(', ')}` : 'no later job calls it'})`; }).join('; ')}.`);
      }
    }
    // the Bureau stands in wherever the player has no current pin, including archived routines
    const standIns = (job.library || []).map((name) => P.campaign.exporter.get(name)).filter((o, k, arr) => o && o !== job && arr.indexOf(o) === k && !(store.libEntry(o.id) && store.libEntry(o.id).from === 'player'));
    if (standIns.length && st !== 'solved') uses.push(`The Bureau's routine stands in for ${standIns.map((o) => `${P.jobNo(o)} ${o.title}`).join(', ')} until you pin your own routines.`);
    if (P.extraAfter(job).length && st !== 'solved') uses.push(`Suggested after ${P.chapterList(P.afterOf(job))}${P.chaptersDone(P.afterOf(job)) ? ', which you have done' : ''}.`);
    if (st === 'stale') uses.push('A routine this job calls has changed. Open it and press RUN to check it again.');
    if (st === 'oldCode') uses.push('Accepted on the old order code; rewrite it and press RUN.');
    if (uses.length) d.append(h('div', { class: 'uses' }, uses.join(' ')));
    d.append(h('div', { class: 'side' }, st === 'solved' || st === 'stale' || st === 'oldCode' ? this.figs(job) : null,
      h('button', { class: 'btn primary', tabindex: '-1', onclick: () => this.app.openJob(job.id) }, 'Open this job')));
  }
}
