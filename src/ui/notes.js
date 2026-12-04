// notes.js — the notes column under the job card (ONBOARDING §3.1): tips, the chapter note,
// guided steps, "New in this job" (syntax and newly unlocked controls) and hints.
// tutorial.js decides which step is current and which tips show; this file draws them.
import * as store from './store.js';
import * as P from './progress.js';
import { h } from './format.js';
import { fillPlaceholders, stepHtml } from './tutorial.js';
import { UNLOCK_BY_ID, fillNote, hasNote } from './unlocks.js';
import { showManual } from './manual.js';

const MAX_TIPS = 2, MAX_UNLOCKS = 2;
const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };

export class NotesColumn {
  /** @param {HTMLElement} host  @param {import('./jobscreen.js').JobScreen} screen */
  constructor(host, screen) {
    this.host = host;
    this.s = screen;
    const job = screen.job;
    const seen = new Set(store.ui().syntaxSeen);
    const own = (job.notes && job.notes.syntax) || [];
    // syntax of earlier jobs the player has not seen (they skipped the job or the introduction)
    const earlier = P.campaign.jobs.slice(0, Math.max(0, P.indexOf(job))).flatMap((j) => (j.notes && j.notes.syntax) || []).filter((it) => !seen.has(it.id));
    // this job's new syntax opens in full; what earlier, unvisited jobs introduced is one line each
    this.syntax = { own, earlier, open: new Set(store.settings().showAllControls ? [] : own.filter((it) => !seen.has(it.id)).map((it) => it.id)) };
    store.seeSyntax([...own, ...earlier].map((it) => it.id));
    const ch = screen.chapter;
    this.chapterNote = ch && ch.intro && P.jobsIn(ch.number)[0] === job ? ch : null;
    // open on the first visit, unless guided steps need the room
    this.chapterOpen = this.chapterNote ? !store.chapterSeen(ch.number) && !(screen.tutorial.steps.length && !screen.tutorial.done) : false;
    if (this.chapterNote) store.markChapterSeen(ch.number);
    this.stepsOpen = false;        // "Steps (done)" unfolded to read again
    this.tipsOpen = false;         // the older tips unfolded
    this.unlocksOpen = false;      // every unlock note unfolded
    this.liveText = [];            // per step: its text as last drawn from memory (jobscreen fixes it)
    this.hintSel = store.jobRec(job.id).notes.hints - 1;     // the open hint on show (-1: none)
  }

  render() {
    const s = this.s, el = this.host;
    el.innerHTML = '';                 // the column scrolls as a whole (jobscreen's .left-scroll); nothing here does
    const guided = store.settings().guidedSteps !== false;
    if (guided && s.tutorial.steps.length) el.append(this.steps());
    if (guided) {
      // the two newest tips; older ones fold into one line
      const tips = s.tutorial.visible, shown = this.tipsOpen ? tips : tips.slice(0, MAX_TIPS);
      for (const t of shown) el.append(this.tip(t));
      if (tips.length > MAX_TIPS) {
        const n = tips.length - MAX_TIPS;
        el.append(h('button', { class: 'foldline', 'data-ui-fold': 'tips', onclick: () => { this.tipsOpen = !this.tipsOpen; this.render(); } },
          this.tipsOpen ? 'Fold the earlier notes' : `${n} earlier note${n > 1 ? 's' : ''} ▸`));
      }
    }
    if (this.chapterNote) el.append(this.chapter());
    const nb = this.newBox();
    if (nb) el.append(nb);
    const hb = this.hints();
    if (hb) el.append(hb);
  }

  /** Bring what just changed into view: the newest tip, else the current step. */
  reveal() {
    const el = this.host.querySelector('.nbox.tip') || this.host.querySelector('.steps li.cur');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
  showHints() {
    const el = this.host.querySelector('[data-ui="hints"]');
    if (el) el.scrollIntoView({ block: 'end' });
  }

  fill(html) { return fillPlaceholders(html, this.s.tutorVars()); }

  tip(t) {
    return h('div', { class: 'nbox tip', 'data-tip': t.id },
      h('h3', {}, 'Note', h('button', { class: 'textlink', onclick: () => { this.s.tutorial.dismissTip(t.id); this.render(); } }, 'dismiss')),
      h('div', { html: this.fill(t.html) }));
  }

  chapter() {
    const ch = this.chapterNote;
    const box = h('div', { class: 'nbox chapter-note' },
      h('h3', {}, h('button', { class: 'fold', onclick: () => { this.chapterOpen = !this.chapterOpen; this.render(); } },
        `Chapter ${ch.number} · ${ch.title}`, h('span', { class: 'textlink' }, this.chapterOpen ? 'fold' : 'read'))));
    if (this.chapterOpen) box.append(h('div', { html: ch.intro }));
    return box;
  }

  steps() {
    const s = this.s, t = s.tutorial, n = t.steps.length;
    const box = h('div', { class: 'nbox steps' });
    if (t.done) {
      box.append(h('h3', {}, h('button', { class: 'fold', onclick: () => { this.stepsOpen = !this.stepsOpen; this.render(); } }, 'Steps (done)', h('span', { class: 'textlink' }, this.stepsOpen ? 'fold' : 'read again'))));
      if (!this.stepsOpen) { box.classList.remove('steps'); return box; }
    } else {
      box.append(h('h3', {}, `Steps · ${t.step + 1} of ${n}`,
        h('button', { class: 'textlink', title: 'Stop showing the steps on this job', onclick: () => { t.hide(); s.saveTutorial(); s.afterTutorial(); } }, 'hide')));
    }
    const vars = s.tutorVars();
    const fixed = store.jobRec(s.job.id).notes.texts || [];
    const ol = h('ol');
    t.steps.forEach((st, k) => {
      if (k > t.step || fixed[k] === '~') return;          // later steps, and steps passed unseen, are not shown
      // a step's wording is fixed once taken (JobScreen.freezeSteps); until then it is drawn from memory
      let html = fixed[k];
      if (!html) { html = fillPlaceholders(stepHtml(st, vars.outValues), vars); if (k === t.step) this.liveText[k] = html; }
      if (k < t.step && !this.stepsOpen) { ol.append(h('li', { class: 'done' }, h('i', {}, '✓'), h('span', { title: plain(html) }, plain(html)))); return; }
      const li = h('li', { class: k < t.step ? 'done open' : 'cur' }, h('i', {}, k < t.step ? '✓' : String(k + 1)), h('div', { html }));
      if (k === t.step && st.done.on === 'next') {
        li.lastChild.append(h('div', { class: 'acts' }, h('button', { class: 'btn sm secondary', 'data-step-next': '', onclick: () => s.emit('next') }, (st.button && st.button.label) || 'Next')));
      }
      ol.append(li);
    });
    box.append(ol);
    return box;
  }

  syntaxItem(it) {
    const open = this.syntax.open.has(it.id);
    const first = it.code.split('\n').find((l) => l.trim() && !l.trim().startsWith('#')) || it.code.split('\n')[0];
    if (!open) {
      return h('div', { class: 'item', 'data-syntax': it.id },
        h('button', { class: 'oneline', onclick: () => { this.syntax.open.add(it.id); this.render(); } }, h('code', {}, first.trim()), h('span', { class: 'textlink' }, 'show')));
    }
    return h('div', { class: 'item', 'data-syntax': it.id },
      h('div', { html: it.html }), h('pre', {}, it.code),
      P.visible('manual') ? h('button', { class: 'textlink mlink', onclick: () => showManual(this.s.app, it.manual) }, 'Full rules in the manual') : null);
  }

  newBox() {
    const s = this.s;
    const unlocks = s.freshUnlocks.filter(hasNote);
    const { own, earlier } = this.syntax;
    if (!own.length && !earlier.length && !unlocks.length) return null;
    const box = h('div', { class: 'nbox newbox' }, h('h3', {}, 'New in this job'));
    for (const it of own) box.append(this.syntaxItem(it));
    if (earlier.length) { box.append(h('div', { class: 'sub' }, 'From earlier jobs')); for (const it of earlier) box.append(this.syntaxItem(it)); }
    // two notes at a time: the next comes up when one is dismissed or its control is used
    for (const id of this.unlocksOpen ? unlocks : unlocks.slice(0, MAX_UNLOCKS)) {
      box.append(h('div', { class: `item unlock${s.coachUnlock === id ? ' pointed' : ''}`, 'data-unlock': id },
        h('div', { html: s.unlockNote(id) }),
        h('button', { class: 'x', title: 'Remove this note. The same sentence stays in the control\'s tooltip.', onclick: () => s.introduced(id) }, 'got it')));
    }
    if (unlocks.length > MAX_UNLOCKS) {
      const n = unlocks.length - MAX_UNLOCKS;
      box.append(h('button', { class: 'foldline', 'data-ui-fold': 'unlocks', onclick: () => { this.unlocksOpen = !this.unlocksOpen; this.render(); } },
        this.unlocksOpen ? 'Show two at a time' : `${n} more new control${n > 1 ? 's' : ''} ▸`));
    }
    return box;
  }

  hints() {
    const s = this.s, job = s.job, list = job.hints || [];
    if (!list.length || !P.visible('hints')) return null;
    const opened = Math.min(store.jobRec(job.id).notes.hints, list.length);
    if (this.hintSel >= opened) this.hintSel = opened - 1;
    const row = h('div', { class: 'row' });
    list.forEach((txt, k) => {
      const isOpen = k < opened;
      row.append(h('button', { class: `hintbtn${isOpen ? ' open' : ''}${k === this.hintSel ? ' sel' : ''}`, disabled: k > opened, 'data-hint': k + 1,
        title: isOpen ? '' : k === opened ? 'Open this hint. It costs nothing.' : `Open hint ${k} first.`,
        onclick: () => {
          if (!isOpen) { store.setNotes(job.id, { hints: k + 1 }); this.hintSel = k; this.render(); s.emit('hint', { k: k + 1 }); return; }
          this.hintSel = this.hintSel === k ? -1 : k; this.render();
        } }, `Hint ${k + 1}`));
    });
    const box = h('div', { class: 'nbox hints', 'data-ui': 'hints' }, h('h3', {}, 'Hints'), row);
    if (this.hintSel >= 0) box.append(h('div', { class: 'hint-body', html: list[this.hintSel] }));
    // every job is open: after the last hint, say that this one can wait
    const nx = P.nextJob(job);
    if (opened === list.length && nx && !P.isDone(job)) {
      box.append(h('button', { class: 'textlink skip', 'data-next': nx.id, title: 'Every job is open. Where a later job calls a routine from this one, the Bureau\'s routine stands in until yours is accepted.',
        onclick: () => s.app.openJob(nx.id) }, `Leave this for now and go to ${P.jobNo(nx)} ${nx.title} ▸`));
    }
    return box;
  }
}

/** The note for an unlock id, with its placeholders filled for this job. */
export function unlockNoteHtml(id, vars, ownerSkipped) {
  const u = UNLOCK_BY_ID[id];
  if (!u || !u.note) return '';
  return fillNote(ownerSkipped && u.noteIfSkipped ? u.noteIfSkipped : u.note, vars);
}
