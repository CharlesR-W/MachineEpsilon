// frames-board.js — the job board of the Frames game. Left: "Main line" and the chapters that have
// jobs in the game. Right: the main line as a numbered spine of its jobs with Continue on top, or one
// chapter's jobs as rows. No job is locked; nothing compares the player with anyone else.
// The typed game keeps its own board (board.js).
import * as store from './store.js';
import * as P from './progress.js';
import * as game from './frames-game.js';
import { mainLine, frameJob, textOf } from './frames-adapter.js';
import { h, fmtTimes, fmtCount as fmtInt } from './format.js';

/** What the board remembers in store.boardChapter() for "Main line" (the save keeps an integer; chapter 0 exists). */
export const MAIN = -1;

/** "Chapter 3 · Accuracy and conditioning"; "Chapter 3" when the campaign has no title for it. */
export function chapterTitle(n) {
  const ch = P.campaign.chapters.find((c) => c.number === n);
  return { kind: P.isTrack(ch) ? 'Track' : 'Chapter', title: ch?.title || '' };
}

/** Why an accepted job must be run again, in a few words (recheck from tiles.js). */
function recheckWhy(r) {
  if (r.definition) return 'The job changed since it was accepted: run it again.';
  if (r.failed) return 'It failed a later run: run it again.';
  return 'A program it uses changed since it was accepted: run it again.';
}

export class FramesBoard {
  constructor(app) {
    this.app = app;
    this.notice = app.notice || null;   // a link to a job not in the game: shown once, until dismissed
    app.notice = null;
    this.root = h('div', { class: 'fb' });
    app.mount(this.root);
    const remembered = store.boardChapter();
    this.sel = this.chapters().includes(remembered) ? remembered : MAIN;
    this.render();
  }
  destroy() {}

  /** Visible chapters with jobs, core first then tracks, each by number. */
  chapters() {
    const nums = game.progress().map((p) => p.chapter);
    const track = (n) => P.isTrack(P.campaign.chapters.find((c) => c.number === n));
    return nums.sort((a, b) => track(a) - track(b) || a - b);
  }

  /** The number a chapter shows: chapters count up from the first with no gaps, a track has its name only. */
  shownNo(n) {
    const track = P.isTrack(P.campaign.chapters.find((c) => c.number === n));
    const core = this.chapters().filter((c) => !P.isTrack(P.campaign.chapters.find((x) => x.number === c)));
    return track || !core.includes(n) ? null : core[0] + core.indexOf(n);
  }

  select(n) {
    this.sel = n;
    store.setBoardChapter(n);
    this.render();
    this.root.querySelector('.fb-nav [aria-current="true"]')?.focus({ preventScroll: true });
  }

  /** Draw everything again; keeps focus, the nav's scroll and (same entry) the pane's scroll. */
  render() {
    const root = this.root;
    const focusKey = focusKeyOf(document.activeElement, root);
    const oldNav = root.querySelector('.fb-nav'), oldPane = root.querySelector('.fb-pane');
    const navScroll = oldNav ? [oldNav.scrollLeft, oldNav.scrollTop] : [0, 0];
    const paneScroll = oldPane && oldPane.dataset.board === String(this.sel) ? oldPane.scrollTop : 0;
    root.innerHTML = '';
    if (this.notice) {
      root.append(h('div', { class: 'fb-notice', role: 'status', 'data-notice': '' },
        h('span', {}, this.notice),
        h('button', { class: 'btn sm quiet line', 'data-notice-close': '', onclick: () => {
            this.notice = null;
            this.render();
            this.root.querySelector('.fb-nav [aria-current="true"]')?.focus({ preventScroll: true });
          } }, 'Dismiss')));
    }
    const nav = this.nav(), pane = this.sel === MAIN ? this.mainPane() : this.chapterPane(this.sel);
    root.append(h('div', { class: 'fb-body' }, nav, pane));
    [nav.scrollLeft, nav.scrollTop] = navScroll;
    pane.scrollTop = paneScroll;
    if (focusKey) root.querySelector(focusKey)?.focus({ preventScroll: true });
  }

  nav() {
    const nav = h('nav', { class: 'fb-nav', 'aria-label': 'Jobs' });
    const item = (key, label, count) => {
      const on = key === this.sel;
      return h('button', { class: `fb-nav-item${on ? ' on' : ''}${count && count.done === count.total ? ' done' : ''}`, 'data-board-nav': key === MAIN ? 'main' : String(key),
        'aria-current': on ? 'true' : null, onclick: () => this.select(key) }, ...label,
        count ? h('span', { class: 'fb-count', title: `${count.done} of ${count.total} jobs accepted` }, `${count.done}/${count.total}`) : null);
    };
    const done = game.done(), main = mainLine();
    nav.append(item(MAIN, [h('span', { class: 'fb-nm' }, 'Main line')], { done: main.filter((j) => done.has(j.id)).length, total: main.length }));
    const byChapter = new Map(game.progress().map((p) => [p.chapter, p]));
    for (const n of this.chapters()) {
      const p = byChapter.get(n), { title } = chapterTitle(n), no = this.shownNo(n);
      nav.append(item(n, [h('span', { class: 'fb-no' }, no === null ? '' : String(no)), h('span', { class: 'fb-nm', title: title || null }, title || (no === null ? 'Track' : `Chapter ${no}`))],
        { done: p.main.done + p.side.done, total: p.main.total + p.side.total }));
    }
    return nav;
  }

  mainPane() {
    const next = game.resume();
    const pane = h('section', { class: 'fb-pane', 'data-board': String(MAIN) },
      h('header', { class: 'fb-head' }, h('h1', {}, 'Main line')),
      h('p', { class: 'fb-lede', 'data-board': 'main-what' }, this.mainWhat()),
      next
        ? h('button', { class: 'btn primary fb-continue', 'data-board': 'continue', onclick: () => this.app.openJob(next.id) }, `Continue: ${game.label(next.id)}`)
        : h('p', { class: 'fb-all', 'data-board': 'all-accepted' }, 'Every job is accepted.'),
      h('p', { class: 'fb-rule', 'data-board': 'tile-rule' }, "A finished job's program becomes a tile. Until yours is accepted, the tile uses the Bureau's stand-in."));
    const ol = h('ol', { class: 'fb-jobs fb-spine' });
    for (const job of mainLine()) ol.append(this.row(game.entry(job.id), next?.id === job.id));
    pane.append(ol);
    return pane;
  }

  /** One line under the Main line heading: what it is, counted from the jobs themselves. */
  mainWhat() {
    const jobs = mainLine(), earn = jobs.filter((j) => { const t = textOf(j); return t.tiles?.length || t.earned?.signs?.length; }).length;
    const each = earn === jobs.length ? 'each earning' : `${fmtInt(earn)} of them earning`;
    return `The shortest path through the game: ${fmtInt(jobs.length)} jobs, ${each} a tile or a sign that later jobs use. The chapters hold these jobs and optional ones besides.`;
  }

  chapterPane(n) {
    const next = game.resume(), { kind, title } = chapterTitle(n), no = this.shownNo(n);
    const pane = h('section', { class: 'fb-pane', 'data-board': String(n) },
      h('header', { class: 'fb-head' }, h('span', { class: 'fb-kicker' }, no === null ? kind : `${kind} ${no}`), title ? h('h1', {}, title) : null));
    const ol = h('ol', { class: 'fb-jobs' });
    for (const e of game.list) if (e.chapter === n && !e.hidden) ol.append(this.row(e, next?.id === e.id));
    pane.append(ol);
    return pane;
  }

  /** One job: number, TITLE, what it does, the tile it earns, its state. The whole row opens the job. */
  row(entry, isNext) {
    const id = entry.id, job = entry.frames ? frameJob(id) : null, t = job ? textOf(job) : null;
    const acc = store.acceptance(entry);
    const state = h('span', { class: 'fb-state' });
    if (acc.accepted) {
      const run = entry.frames ? store.framesJob(id).accepted : store.hasRec(id) ? store.jobRec(id).accepted : null;
      state.append(h('i', { class: 'fb-tick', 'aria-label': 'accepted' }, '✓'));
      if (run) {
        // always labelled, at every width: "TIME 36 ✓ par 44 · SIZE 3 par 2 · ERROR 0.17× ✓ par 0.2×"
        const par = t?.par || {}, has = (x) => x !== null && x !== undefined;
        const fig = (key, label, value, parV, fmt) => {
          const met = has(value) && has(parV) && value <= parV;
          return h('span', { class: 'fb-fig', 'data-fig': key }, h('small', {}, label), ' ', fmt(value),
            has(parV) ? h('small', { class: `fb-par${met ? ' met' : ''}`, 'data-met': met ? '' : null, title: `Par, the Bureau’s own program: ${fmt(parV)}` }, ` ${met ? '✓ ' : ''}par ${fmt(parV)}`) : null);
        };
        state.append(h('span', { class: 'fb-figs' },
          fig('time', 'TIME', run.time, par.cycles, fmtInt), h('span', { class: 'fb-sep', 'aria-hidden': 'true' }, ' · '),
          fig('size', 'SIZE', run.size, par.size, fmtInt), h('span', { class: 'fb-sep', 'aria-hidden': 'true' }, ' · '),
          fig('error', 'ERROR', run.error, par.error, fmtTimes)));
      }
      if (acc.recheck) state.append(h('span', { class: 'fb-tag fb-again', 'data-recheck': '', title: recheckWhy(acc.recheck) }, 'run again'));
    } else if (isNext) state.append(h('span', { class: 'fb-tag fb-next-tag' }, 'next'));

    let tile = null;
    if (t?.tiles?.length) {
      // Every tile the job earns (one program stands behind them all). Only the player's own program is
      // tagged; the Main line pane says the rule once.
      const mine = store.tileState(id).from === 'player', from = mine ? 'player' : 'bureau';
      tile = h('span', { class: 'fb-tile', 'data-tile-from': from },
        h('span', { class: 'fb-chips' }, t.tiles.map((name) => h('code', { class: 'fb-chip', 'data-tile': name, 'data-tile-from': from,
          title: mine ? `The ${name} tile uses your program.` : `The ${name} tile uses the Bureau's stand-in until your program for this job is accepted.` }, name))),
        mine ? h('small', {}, 'your program') : null);
    } else if (t?.earned?.signs?.length) {
      // DOT and TIMES earn a sign for the step bar, not a tile
      tile = h('span', { class: 'fb-tile', 'data-sign': '' },
        h('span', { class: 'fb-chips' }, t.earned.signs.map((s) => h('code', { class: 'fb-chip fb-sign', title: `Passing this job gives the sign ${s} in steps.` }, s))),
        h('small', {}, 'sign'));
    }
    const no = game.no(id);
    const cls = ['fb-row', acc.accepted && 'is-done', acc.recheck && 'is-again', isNext && 'is-next'].filter(Boolean).join(' ');
    const a = h('a', { class: cls, href: `#job/${encodeURIComponent(id)}`, 'data-job': id,
      onclick: (e) => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); this.app.openJob(id); } },
      h('span', { class: 'fb-no' }, no || h('span', { class: 'fb-dot', 'aria-hidden': 'true' }, '·')),
      h('span', { class: 'fb-main' }, h('span', { class: 'fb-title' }, entry.title || job?.title || id), t?.does ? h('span', { class: 'fb-does' }, t.does) : null),
      tile, state);
    return h('li', { class: cls.replace('fb-row', 'fb-li') }, a);
  }
}

/** A selector that finds the same control after a redraw, or null. */
function focusKeyOf(el, root) {
  if (!el || !root.contains(el)) return null;
  for (const k of ['job', 'boardNav', 'board', 'noticeClose']) {
    if (el.dataset[k] !== undefined) {
      const attr = k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      return `[data-${attr}="${CSS.escape(el.dataset[k])}"]`;
    }
  }
  return null;
}
