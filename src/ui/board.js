// board.js — the job board (PLAN §2.4): the chapters on the left, the selected chapter's jobs on
// the right as rows of equal height. Clicking a row opens the job. The selected chapter is
// remembered in the save.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt } from './format.js';
import { summaryOf } from './brief.js';
import { methodsOf, methodsAmong } from '../jobs/methods.js';

/** "Chapter 3 · Trust" for the core, "Track 9 · Patterns" for a track. */
export const chapterName = (ch) => `${P.isTrack(ch) ? 'Track' : 'Chapter'} ${ch.number} · ${ch.title}`;
/** The first paragraph of a chapter's introduction (the board shows one or two sentences). */
const firstPara = (html) => { const m = /<p>[\s\S]*?<\/p>/.exec(html || ''); return m ? m[0] : html || ''; };

export class Board {
  constructor(app) {
    this.app = app;
    this.root = h('div', { class: 'board' });
    app.mount(this.root);
    const chapters = this.chapters();
    const remembered = store.boardChapter(), cur = P.currentJob();
    this.sel = chapters.some((c) => c.number === remembered) ? remembered : cur ? cur.chapter : chapters[0] && chapters[0].number;
    this.render();
  }
  destroy() {}

  /** Chapters with jobs: the core first, then the tracks. */
  chapters() {
    const all = P.campaign.chapters.filter((c) => P.jobsIn(c.number).length);
    return [...all.filter((c) => !P.isTrack(c)), ...all.filter((c) => P.isTrack(c))];
  }

  select(n) {
    this.sel = n;
    store.setBoardChapter(n);
    this.render();
    const el = this.root.querySelector('.chlist .on');
    if (el) el.focus({ preventScroll: true });
  }

  render() {
    const root = this.root, chapters = this.chapters();
    const listEl = root.querySelector('.chlist'), keep = listEl ? listEl.scrollTop : 0;
    root.innerHTML = '';
    const list = h('nav', { class: 'chlist', 'aria-label': 'Chapters' });
    let tracks = false;
    for (const ch of chapters) {
      if (P.isTrack(ch) && !tracks) { tracks = true; list.append(h('div', { class: 'grp' }, 'Tracks')); }
      const jobs = P.jobsIn(ch.number), need = jobs.filter((j) => !j.optional);
      const done = need.filter((j) => P.isDone(j)).length;
      list.append(h('button', { class: `ch${ch.number === this.sel ? ' on' : ''}${done === need.length && need.length ? ' done' : ''}`, 'data-chapter': String(ch.number), onclick: () => this.select(ch.number) },
        h('span', { class: 'no' }, String(ch.number)), h('span', { class: 'nm' }, ch.title), h('span', { class: 'ct' }, `${done}/${need.length}`)));
    }
    root.append(list);
    list.scrollTop = keep;
    const ch = chapters.find((c) => c.number === this.sel);
    if (ch) root.append(this.chapterPane(ch));
  }

  chapterPane(ch) {
    const jobs = P.jobsIn(ch.number), cur = P.currentJob();
    const after = P.afterOf(ch);
    const meta = [ch.machine, `${ch.precision} digits`, after.length ? `after ${P.chapterList(after)}` : null].filter(Boolean).join(' · ');
    const pane = h('section', { class: 'chpane', 'data-chapter': String(ch.number) },
      h('header', {}, h('h1', {}, chapterName(ch)), h('span', { class: 'meta' }, meta)),
      ch.intro ? h('div', { class: 'chintro', html: firstPara(ch.intro) }) : null);
    // The chapter's textbook methods, alphabetical so the list does not say which job teaches which.
    const taught = methodsAmong(jobs.map((j) => j.id));
    if (taught.length) {
      pane.append(h('details', { class: 'syllabus' },
        h('summary', {}, 'Methods in this chapter'),
        h('p', {}, taught.join(' · '))));
    }
    const rows = h('ol', { class: 'jobs' });
    for (const job of jobs) rows.append(this.row(job, job === cur));
    pane.append(rows);
    if (P.campaign.fixture) pane.append(h('p', { class: 'note' }, 'Test jobs: the campaign did not load.'));
    return pane;
  }

  row(job, next) {
    const rec = store.hasRec(job.id) ? store.jobRec(job.id) : null, acc = rec && rec.accepted;
    const solved = !!(rec && rec.solved), stale = solved && P.isStale(job);
    const started = rec && rec.slots.some((s) => s.result || (s.sources && Object.values(s.sources).some((t) => t.trim())));
    const state = h('span', { class: 'st' });
    if (solved && acc) {
      state.append(h('i', {}, stale ? '↻' : '✓'), h('span', { class: 'figs' },
        h('span', {}, h('small', {}, 'time'), fmtInt(acc.time)), h('span', {}, h('small', {}, 'size'), String(acc.size)), h('span', {}, h('small', {}, 'error'), fmtErr(acc.error))));
      if (stale) state.title = 'A routine it calls, or the game, changed since it was accepted: Run it again';
    } else if (solved) state.append(h('i', {}, '✓'), 'done');
    else if (!started) state.append(h('span', { class: 'new' }, 'new'));
    const adds = P.exportsOf(job);
    const named = solved ? methodsOf(job.id) : []; // the textbook name, shown only once the job is solved
    return h('li', {}, h('button', { class: `job${solved ? ' done' : ''}${stale ? ' stale' : ''}${next ? ' next' : ''}`, 'data-job': job.id, onclick: () => this.app.openJob(job.id) },
      h('span', { class: 'no' }, P.jobNo(job)),
      h('span', { class: 't' }, job.title, job.optional ? h('span', { class: 'opt', title: 'Optional' }, '★') : null),
      h('span', { class: 'sum' }, summaryOf(job)),
      h('span', { class: 'adds', title: adds.length ? 'Later jobs can call it' : null },
        ...(adds.length ? ['adds ', ...adds.flatMap((n, i) => [i ? ', ' : '', h('code', {}, n)])] : []),
        named.length ? h('span', { class: 'meth', title: 'Textbook name' }, `${adds.length ? ' · ' : ''}${named.join(', ')}`) : null),
      state));
  }
}
