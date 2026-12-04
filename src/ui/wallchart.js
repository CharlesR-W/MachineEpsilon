// wallchart.js — job select: a wall chart of chapters, jobs and the library
// lines between them.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt } from './format.js';

export class WallChart {
  constructor(app) {
    this.app = app;
    this.root = h('div', { class: 'wall' });
    this.build();
    app.mount(this.root);
    this.drawLinks();
    this.ro = new ResizeObserver(() => this.drawLinks());
    this.ro.observe(this.inner);
    const cur = this.root.querySelector('.jobcard.current');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  destroy() { this.ro.disconnect(); }

  build() {
    const { chapters, jobs } = P.campaign;
    const solved = jobs.filter((j) => store.jobRec(j.id).solved).length;
    const skipped = jobs.filter((j) => store.jobRec(j.id).skipped && !store.jobRec(j.id).solved).length;
    this.root.append(
      h('div', { class: 'wall-title' }, h('h1', {}, 'WORK IN HAND'),
        h('span', { class: 'totals' }, `${solved} accepted · ${skipped} requisitioned · ${jobs.length} jobs on the books`),
        P.campaign.fixture ? h('span', { class: 'totals', style: { color: 'var(--red)' } }, 'DEV FIXTURE — src/jobs/index.js not loaded') : null),
      h('div', { class: 'wall-legend' },
        h('span', {}, h('span', { class: 'sw', style: { borderColor: 'var(--teal)' } }), 'accepted'),
        h('span', {}, h('span', { class: 'sw', style: { borderColor: 'var(--amber)', borderStyle: 'dashed' } }), 'requisitioned'),
        h('span', {}, h('span', { class: 'sw', style: { borderColor: 'var(--amber)' } }), 'stale: re-verify'),
        h('span', {}, h('span', { class: 'sw', style: { borderColor: 'var(--rule-2)' } }), 'open'),
        h('span', {}, '— lines: library routines feeding later jobs (hover a job)'),
        h('span', {}, 'figures: TIME · SIZE · ERROR')),
    );
    this.inner = h('div', { class: 'wall-inner' });
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.classList.add('links');
    this.inner.append(this.svg);
    this.cards = new Map();
    const lastId = store.last();
    for (const ch of chapters) {
      const list = P.jobsIn(ch.number);
      const open = P.chapterOpen(ch.number) || P.campaign.fixture;
      const done = list.filter((j) => P.isDone(j)).length;
      const col = h('div', { class: `chapter${open ? '' : ' locked'}` });
      col.append(h('div', { class: 'chapter-head', title: open ? 'read the chapter bulletin' : 'opens when every non-★ job of the previous chapter is accepted or requisitioned', onclick: () => open && this.app.showBulletin(ch) },
        h('span', { class: 'num' }, ch.number),
        h('div', { class: 'ttl' }, ch.title),
        h('div', { class: 'mach' }, `${(ch.machine || '').toUpperCase()} · ${ch.precision} DIGITS`),
        h('div', { class: 'prog' }, h('div', { class: 'fill', style: { width: `${list.length ? 100 * done / list.length : 0}%` } }))));
      for (const job of list) {
        const st = P.jobState(job);
        const rec = store.jobRec(job.id);
        const stale = P.isStale(job);
        const cls = ['jobcard', st, stale ? 'stale' : '', job.optional ? 'optional' : '', job.id === lastId ? 'current' : ''].join(' ');
        const acc = rec.accepted;
        const card = h('div', { class: cls, onclick: () => st !== 'locked' && this.app.openJob(job.id),
          onmouseenter: () => this.highlight(job), onmouseleave: () => this.highlight(null) },
          h('div', { class: 'no' }, P.jobNo(job)),
          h('div', { class: 'nm' }, job.title),
          h('span', { class: 'st' }, stale ? 'STALE' : { solved: 'ACCEPTED', skipped: 'REQ.', open: 'OPEN', locked: 'LOCKED' }[st]),
          acc ? h('div', { class: 'figs3' }, h('span', {}, h('i', {}, 'T'), fmtInt(acc.time)), h('span', {}, h('i', {}, 'S'), acc.size), h('span', {}, h('i', {}, 'E'), fmtErr(acc.error))) : null,
          P.exportsOf(job).length && (job.exports || job.libraryExport !== false) && P.edges().some(([a]) => a === job)
            ? h('div', { class: 'exp', html: `issues <b>${P.exportsOf(job).join(', ')}</b>` }) : null);
        this.cards.set(job.id, card);
        col.append(card);
      }
      this.inner.append(col);
    }
    this.root.append(this.inner);
  }

  drawLinks() {
    const svg = this.svg;
    const box = this.inner.getBoundingClientRect();
    svg.setAttribute('width', this.inner.scrollWidth);
    svg.setAttribute('height', this.inner.scrollHeight);
    svg.innerHTML = '';
    this.paths = [];
    for (const [from, to, name] of P.edges()) {
      const a = this.cards.get(from.id), b = this.cards.get(to.id);
      if (!a || !b) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      let x1, y1, x2, y2, d;
      if (from.chapter === to.chapter) {
        // same column: loop out to the right
        x1 = ra.right - box.left; y1 = ra.top + ra.height / 2 - box.top;
        x2 = rb.right - box.left; y2 = rb.top + rb.height / 2 - box.top;
        const bulge = 14 + Math.min(40, Math.abs(y2 - y1) / 6);
        d = `M${x1},${y1} C${x1 + bulge},${y1} ${x2 + bulge},${y2} ${x2},${y2}`;
      } else {
        x1 = ra.right - box.left; y1 = ra.top + ra.height / 2 - box.top;
        x2 = rb.left - box.left; y2 = rb.top + rb.height / 2 - box.top;
        const mx = (x1 + x2) / 2;
        d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
      }
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      const stale = P.isStale(to) && store.jobRec(to.id).accepted?.libVersions && from.id in store.jobRec(to.id).accepted.libVersions;
      if (stale) p.classList.add('stale');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = `${name}: ${from.title} → ${to.title}`;
      p.append(t);
      svg.append(p);
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', x2); c.setAttribute('cy', y2); c.setAttribute('r', 2.2);
      svg.append(c);
      this.paths.push({ p, from, to });
    }
  }

  highlight(job) {
    for (const { p, from, to } of this.paths || []) p.classList.toggle('hl', !!job && (from === job || to === job));
    for (const [id, card] of this.cards) {
      const linked = job && (this.paths || []).some(({ from, to }) => (from === job && to.id === id) || (to === job && from.id === id));
      card.classList.toggle('hl', !!linked);
    }
  }
}
