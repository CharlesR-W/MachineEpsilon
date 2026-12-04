// board.js — the job board (ONBOARDING §1.4): chapters are rows. The chapter in hand shows
// its jobs as cards; finished chapters fold to small tiles; the next locked chapter is one
// line. Pointing at a job tints the jobs whose routines it calls and describes it below.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt } from './format.js';
import { isCard } from '../jobs/card.js';

const plain = (html) => { const d = document.createElement('div'); d.innerHTML = (html || '').replace(/<\/p>/g, '</p> '); return d.textContent.replace(/\s+/g, ' ').trim(); };
/** One line saying what the job asks for. */
export const taskLine = (job) => (isCard(job.brief) ? plain(job.brief.ret) : plain(job.brief).split(/(?<=\.)\s/)[0]);
const STATE = { solved: 'ACCEPTED', skipped: 'SKIPPED', open: 'OPEN', locked: 'LOCKED' };

export class Board {
  constructor(app) {
    this.app = app;
    this.introOpen = new Set();
    this.sel = null;
    this.root = h('div', { class: 'board' });
    app.mount(this.root);
    this.render();
    const next = this.root.querySelector('.next');
    if (next) { next.scrollIntoView({ block: 'nearest' }); next.focus({ preventScroll: true }); }
  }
  destroy() {}

  render() {
    const { chapters, jobs } = P.campaign;
    const root = this.root;
    root.innerHTML = '';
    this.cells = new Map();
    const state = (j) => (P.isStale(j) ? 'stale' : P.jobState(j));
    const all = jobs.map(state);
    const count = (s) => all.filter((x) => x === s).length;
    const solved = jobs.filter((j) => store.jobRec(j.id).solved).length;
    const current = P.currentJob();
    this.lines = P.visible('board-lines');

    // ---- head: counts, and a legend of the states that occur
    const key = h('div', { class: 'key' });
    const visibleJobs = jobs.filter((j) => P.chapterOpen(j.chapter) || P.campaign.fixture);
    if (visibleJobs.some((j) => j.optional)) key.append(h('span', {}, h('i', {}, '★'), 'optional: skipping it never blocks anything'));
    if (count('skipped')) key.append(h('span', {}, h('i', {}, 'Skipped'), 'a sealed Bureau routine stands in; open the job to try it again'));
    if (count('stale')) key.append(h('span', {}, h('i', {}, 'Check again'), 'a routine this job calls has changed; RUN it again'));
    root.append(h('div', { class: 'board-head' }, h('h1', {}, 'Job board'),
      h('span', { class: 'sub' }, `${solved} of ${jobs.length} jobs accepted${count('skipped') ? ` · ${count('skipped')} skipped` : ''}`),
      P.campaign.fixture ? h('span', { class: 'sub' }, 'Test jobs (the campaign is not loaded)') : null, key));

    // ---- chapters
    const body = h('div', { class: 'board-body' });
    let locked = 0, teaser = false;
    for (const ch of chapters) {
      const list = P.jobsIn(ch.number);
      if (!list.length) continue;
      if (!(P.chapterOpen(ch.number) || P.campaign.fixture)) {
        if (!teaser) {
          teaser = true;
          const prev = P.jobsIn(chapters[chapters.indexOf(ch) - 1].number).filter((j) => !j.optional);
          const range = prev.length > 1 ? `${P.jobNo(prev[0])}–${P.jobNo(prev[prev.length - 1])} are` : `${P.jobNo(prev[0])} is`;
          body.append(h('div', { class: 'teaser' }, h('b', {}, `Chapter ${ch.number} · ${ch.title}`), `Opens when ${range} done (accepted or skipped).`,
            this.skipTo(list[0], `Skip to Chapter ${ch.number}…`)));
        } else locked++;
        continue;
      }
      const need = list.filter((j) => !j.optional);
      const done = need.filter((j) => P.isDone(j)).length;
      const finished = done === need.length && !list.includes(current);
      const sec = h('section', { class: 'chapter' });
      const open = this.introOpen.has(ch.number);
      sec.append(h('button', { class: 'ch-head', 'aria-expanded': String(open), onclick: () => { if (open) this.introOpen.delete(ch.number); else this.introOpen.add(ch.number); this.render(); } },
        h('b', {}, `Chapter ${ch.number} · ${ch.title}`),
        h('span', {}, [ch.machine, `${ch.precision} significant digits`, `${done} of ${need.length} done`].filter(Boolean).join(' · ')),
        ch.intro ? h('span', { class: 'tog' }, open ? 'fold' : 'about this chapter') : null));
      if (open && ch.intro) sec.append(h('div', { class: 'ch-intro', html: ch.intro }));
      const row = h('div', { class: finished ? 'tilerow' : 'jobrow' });
      for (const job of list) row.append(finished ? this.tile(job, state(job)) : this.cardFor(job, state(job), job === current));
      sec.append(row);
      body.append(sec);
    }
    if (locked) body.append(h('div', { class: 'more' }, `${locked} more chapter${locked > 1 ? 's' : ''} after that.`));
    if (this.lines && !store.ui().introduced.includes('board-lines')) {
      body.append(h('div', { class: 'more', 'data-unlock': 'board-lines' }, 'Point at a job: the jobs whose routines it calls get a teal bar on their left edge.'));
    }
    root.append(body);
    this.drawer = h('div', { class: 'card drawer', hidden: true });
    root.append(this.drawer);
    this.select(this.sel && P.campaign.byId.get(this.sel.id) ? this.sel : null);
  }

  bind(el, job, st) {
    this.cells.set(job.id, el);
    el.dataset.job = job.id;
    el.dataset.state = st;
    el.addEventListener('mouseenter', () => this.select(job));
    el.addEventListener('focus', () => this.select(job));
    // a locked job cannot be opened; clicking it offers to skip the jobs in its way
    el.addEventListener('click', () => { if (st !== 'locked') this.app.openJob(job.id); else { const b = this.skipTo(job, ''); if (b) b.click(); } });
    if (st === 'locked') el.setAttribute('aria-disabled', 'true');
    return el;
  }

  figs(job) {
    const acc = store.jobRec(job.id).accepted;
    if (!acc) return null;
    const out = h('span', { class: 'figs3' });
    out.append(h('span', {}, h('small', {}, 'Time'), fmtInt(acc.time)), h('span', {}, h('small', {}, 'Size'), String(acc.size)));
    out.append(h('span', {}, h('small', {}, 'Error'), fmtErr(acc.error)));
    return out.childElementCount ? out : null;
  }

  /** A full card, for the chapter in hand. */
  cardFor(job, st, next) {
    const cls = st === 'solved' ? '' : st;
    return this.bind(h('button', { class: `card jc ${cls}${next ? ' next' : ''}` },
      h('div', { class: 'num' }, `${P.jobNo(job)}${job.optional ? ' ★' : ''}`),
      h('h2', {}, job.title),
      h('p', {}, taskLine(job)),
      h('div', { class: 'foot' }, h('span', { class: 'st' }, st === 'stale' ? 'CHECK AGAIN' : STATE[st]), st === 'solved' || st === 'stale' ? this.figs(job) : null)), job, st);
  }

  /** A small tile, for a finished chapter. */
  tile(job, st) {
    const acc = store.jobRec(job.id).accepted;
    const word = st === 'stale' ? 'Check again' : st === 'solved' ? (acc ? `Time ${fmtInt(acc.time)}` : 'Accepted') : st === 'skipped' ? 'Skipped' : st === 'open' ? 'Open' : 'Locked';
    return this.bind(h('button', { class: `tile ${st === 'solved' ? '' : st}` },
      h('span', { class: 't' }, `${job.title}${job.optional ? ' ★' : ''}`),
      h('span', { class: 'st' }, st === 'solved' ? h('i', {}, '✓') : null, word),
      h('span', { class: 'no' }, P.jobNo(job))), job, st);
  }

  /**
   * A link that skips every unfinished job before `job` in one go, with one confirmation; null
   * when skipping is not unlocked yet or one of those jobs cannot be skipped.
   */
  skipTo(job, label) {
    const list = P.blockers(job);
    if (!P.visible('skip') || !list.length || !list.every((j) => P.referenceSources(j))) return null;
    const names = list.map((j) => `${P.jobNo(j)} ${j.title}`).join(', ');
    return h('button', { class: 'textlink skipto', 'data-skip-to': job.id, onclick: (e) => {
      e.stopPropagation();
      this.app.confirm(`Skip ${list.length} job${list.length > 1 ? 's' : ''}?`,
        `<p>${list.length > 1 ? 'These jobs are' : 'This job is'} marked as skipped: ${names}.</p><p>Where a later job calls a routine from one of them, a sealed Bureau routine stands in. You can open any of them later and write your own.</p>`,
        list.length > 1 ? 'Skip these jobs' : 'Skip this job', () => { if (!P.skipAll(list)) return; this.sel = null; this.render(); this.select(job); });
    } }, label);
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
    if (st === 'skipped') uses.push('Skipped: a sealed Bureau routine stands in. Open the job to try it again.');
    if (st === 'stale') uses.push('A routine this job calls has changed. Open it and press RUN to check it again.');
    if (st === 'locked') uses.push('Opens when the job before it is done (accepted or skipped).');
    if (uses.length) d.append(h('div', { class: 'uses' }, uses.join(' ')));
    d.append(h('div', { class: 'side' }, st === 'solved' || st === 'stale' ? this.figs(job) : null,
      st !== 'locked' ? h('button', { class: 'btn primary', tabindex: '-1', onclick: () => this.app.openJob(job.id) }, 'Open this job')
        : this.skipTo(job, 'Skip the jobs before it…')));
  }
}
