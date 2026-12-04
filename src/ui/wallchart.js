// wallchart.js — job select: a wall chart of chapters, jobs and the library
// lines between them.
import * as store from './store.js';
import * as P from './progress.js';
import { h, fmtErr, fmtInt } from './format.js';

const LANE = 6;   // px between same-column link lanes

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
    this.planLinks();
  }

  /** One link per (from, to) pair; same-column links get their own vertical lane so they do not bunch. */
  planLinks() {
    const pairs = new Map();
    for (const [from, to, name] of P.edges()) {
      if (!this.cards.has(from.id) || !this.cards.has(to.id)) continue;
      const k = `${from.id}>${to.id}`;
      if (pairs.has(k)) pairs.get(k).names.push(name); else pairs.set(k, { from, to, names: [name] });
    }
    this.links = [...pairs.values()];
    const order = new Map();
    for (const ch of P.campaign.chapters) P.jobsIn(ch.number).forEach((j, i) => order.set(j.id, i));
    const byCol = new Map();
    for (const L of this.links) {
      if (L.from.chapter !== L.to.chapter) continue;
      const a = order.get(L.from.id), b = order.get(L.to.id);
      L.span = [Math.min(a, b), Math.max(a, b)];
      if (!byCol.has(L.from.chapter)) byCol.set(L.from.chapter, []);
      byCol.get(L.from.chapter).push(L);
    }
    this.laneCount = new Map();
    for (const [ch, list] of byCol) {
      // interval colouring, shortest spans innermost; links that share a card never share a lane
      list.sort((x, y) => (x.span[1] - x.span[0]) - (y.span[1] - y.span[0]) || x.span[0] - y.span[0]);
      const lanes = [];
      for (const L of list) {
        let i = 0;
        while (lanes[i] && lanes[i].some(([s0, s1]) => !(L.span[1] < s0 || L.span[0] > s1))) i++;
        (lanes[i] = lanes[i] || []).push(L.span);
        L.lane = i;
      }
      this.laneCount.set(ch, lanes.length);
      const col = [...this.inner.querySelectorAll('.chapter')][P.campaign.chapters.findIndex((c) => c.number === ch)];
      const need = 12 + lanes.length * LANE + 16;     // the lanes, plus room for links into the next column
      if (col && need > 34) col.style.marginRight = `${need - 34}px`;
    }
  }

  drawLinks() {
    const svg = this.svg;
    const box = this.inner.getBoundingClientRect();
    svg.setAttribute('width', this.inner.scrollWidth);
    svg.setAttribute('height', this.inner.scrollHeight);
    svg.innerHTML = '';
    this.paths = [];
    const rect = new Map();
    for (const [id, card] of this.cards) { const r = card.getBoundingClientRect(); rect.set(id, { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, h: r.height }); }
    // spread the ends on each side of each card, ordered by where the other end lies, so they leave side by side
    const ends = new Map();
    const side = (id, s, L, other) => { const k = `${id}:${s}`; if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ L, other }); };
    for (const L of this.links) {
      const same = L.from.chapter === L.to.chapter;
      side(L.from.id, 'R', L, L.to.id);
      side(L.to.id, same ? 'R' : 'L', L, L.from.id);
    }
    const anchor = new Map();
    for (const [k, list] of ends) {
      const id = k.slice(0, k.lastIndexOf(':')), R = rect.get(id);
      list.sort((x, y) => rect.get(x.other).t - rect.get(y.other).t || (x.L.lane ?? 0) - (y.L.lane ?? 0));
      const gap = Math.min(9, (R.h - 16) / Math.max(1, list.length));
      const y0 = R.t + R.h / 2 - gap * (list.length - 1) / 2;
      list.forEach((e, i) => anchor.set(`${k}:${e.L.from.id}>${e.L.to.id}`, y0 + i * gap));
    }
    const at = (id, s, L) => anchor.get(`${id}:${s}:${L.from.id}>${L.to.id}`);
    for (const L of this.links) {
      const { from, to } = L;
      const ra = rect.get(from.id), rb = rect.get(to.id);
      let x2, y2, d;
      if (from.chapter === to.chapter) {
        // same column: out to a private lane, along it, and back in
        const x1 = ra.r, y1 = at(from.id, 'R', L);
        x2 = rb.r; y2 = at(to.id, 'R', L);
        const lx = Math.max(x1, x2) + 12 + L.lane * LANE, r = Math.min(5, Math.abs(y2 - y1) / 2), sg = Math.sign(y2 - y1) || 1;
        d = `M${x1},${y1} H${lx - r} Q${lx},${y1} ${lx},${y1 + sg * r} V${y2 - sg * r} Q${lx},${y2} ${lx - r},${y2} H${x2}`;
      } else {
        const x1 = ra.r, y1 = at(from.id, 'R', L);
        x2 = rb.l; y2 = at(to.id, 'L', L);
        const mx = (x1 + x2) / 2;
        d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
      }
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      const acc = store.jobRec(to.id).accepted;
      if (P.isStale(to) && acc?.libVersions && from.id in acc.libVersions) p.classList.add('stale');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = `${L.names.join(', ')}: ${from.title} → ${to.title}`;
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
