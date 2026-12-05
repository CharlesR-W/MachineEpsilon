// UI check of the job screen's layout and of what the notes column keeps (campaign jobs):
// - at 1366×768, 1280×720, 960×600, 915×400, 900×420 and 960×1080, in both themes, the task line and
//   RUN are fully visible, nothing scrolls sideways, and the left column has one scroll region;
// - the card keeps its acceptance rule after RUN; unlock notes come two at a time and go when
//   the job is accepted; tips go when they stop applying;
// - the wording of a guided step is fixed once shown, and a reload puts back the failed deck,
//   the deck marks and the Accepted panel with its Next-job button;
// - the expansion platform (INTERFACES §9), on the demonstration chapters: the board with twenty
//   chapters at 1366×768, 915×400 and 900×420 in both themes; entering a track on a new save;
//   each kind of picture with the values it draws, at four sizes and in both themes; where the
//   picture goes and how it is switched; redrawing while stepping and during a check; the previous
//   program's curve; faults and data that cannot be drawn; the limit rows; the end of a track.
//   node scripts/ui-layout-check.mjs [outDir]      (screenshots; default docs/rework/ui-shots)
import { start } from './ui-lib.mjs';

const t = await start({ outDir: process.argv[2] || 'docs/rework/ui-shots' });
const { page, ok, eq, S, wait } = t;
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel);
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const run = async () => { await S(() => { window.__app.screen.speed = 9; }); await page.keyboard.press('F5'); await wait(60); await t.idle(); await wait(200); };
const SIZES = [[1366, 768], [1280, 720], [960, 600], [915, 400], [900, 420], [960, 1080]];

/** What the layout looks like now: is the task line readable, is RUN whole, what scrolls. */
const measure = () => S(() => {
  const whole = (el) => {
    if (!el || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
      const b = p.getBoundingClientRect();
      if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) return false;
    }
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);     // nothing lies over it
    return !!at && (el.contains(at) || at.contains(el));
  };
  const scrolls = (el) => el.getClientRects().length && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2;
  const left = document.querySelector('.col-left');
  return {
    task: whole(document.querySelector('.strip .task')) || whole(document.querySelector('.jobcard dd')),
    run: whole(document.querySelector('[data-ui="run"]')),
    sideways: document.documentElement.scrollWidth > innerWidth || document.querySelector('.jobscreen').scrollWidth > innerWidth,
    leftScrollers: [left, ...left.querySelectorAll('*')].filter(scrolls).map((el) => el.className.split(' ')[0]),
    nested: [...left.querySelectorAll('*')].filter(scrolls).some((el) => [...el.querySelectorAll('*')].some(scrolls)),
    // the def line above the editor: on one line; its comment beside it or wrapped below it, never cut off
    sig: (() => {
      const el = document.querySelector('.sigline'), def = el && el.querySelector('.sig-def'), note = el && el.querySelector('.sig-note');
      if (!def) return null;
      const lh = parseFloat(getComputedStyle(def).lineHeight), box = el.getBoundingClientRect();
      const inside = (n) => { const r = n.getBoundingClientRect(); return r.height >= lh * 0.9 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.bottom <= box.bottom + 0.5; };
      return { oneLine: def.getBoundingClientRect().height < lh * 1.5, whole: inside(def) && (!note || inside(note)) && el.scrollWidth <= el.clientWidth + 1 };
    })(),
  };
});

await t.open('');
await t.clearSave();

// ------------------------------------------------------------------ sizes and themes
for (const theme of ['light', 'dark']) {
  await page.emulateMedia({ colorScheme: theme });
  for (const id of ['total', 'small-difference', 'triangle', 'small-pivot']) {
    await t.open(`#job/${id}`);
    const no = await S(async () => { const P = await import('./src/ui/progress.js'); return P.jobNo(window.__app.screen.job); });
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      await wait(300);
      const m = await measure();
      ok(m.task && m.run && !m.sideways, `${no} at ${w}×${h}, ${theme}: the task line and RUN are whole, nothing scrolls sideways${m.task ? '' : ' (task clipped)'}${m.run ? '' : ' (RUN clipped)'}`);
      ok(m.leftScrollers.length <= 1 && !m.nested, `${no} at ${w}×${h}, ${theme}: at most one scroll region in the card column (${m.leftScrollers.join(', ') || 'none'})`);
      ok(m.sig && m.sig.oneLine && m.sig.whole, `${no} at ${w}×${h}, ${theme}: the def line is on one line and its comment is whole (${JSON.stringify(m.sig)})`);
      // memory draws the deck's own numbers, also when a low panel lays a vector flat
      if (id === 'total') {
        const drawn = await S(() => {
          const mem = window.__app.screen.mem, proto = CanvasRenderingContext2D.prototype, real = proto.fillText, seen = [];
          proto.fillText = function (s, ...rest) { seen.push(String(s)); return real.call(this, s, ...rest); };
          try { mem.layoutDirty = true; mem.draw(); } finally { proto.fillText = real; }
          const v = window.__app.screen.session.decks[window.__app.screen.deck].inputs.v;
          return { flat: mem.blocks.some((b) => b.flat), cells: seen.filter((s) => /^[−\d.]+$/.test(s) && s.includes('.')), want: v.map((x) => x.toFixed(2)) };
        });
        eq(drawn.cells.slice(0, drawn.want.length), drawn.want, `${no} at ${w}×${h}, ${theme}: memory shows the deck's numbers in order${drawn.flat ? ' (vector lying flat)' : ''}`);
        if (h === 420) ok(drawn.flat, `${no} at ${w}×${h}, ${theme}: the vector lies flat in the low panel`);
      }
      if (theme === 'light' && w === 1366) await t.shot(`40-layout-${no.replace('.', '-')}-${id}-1366`);
      if (id === 'total' || (id === 'small-pivot' && theme === 'light')) await t.shot(`41-layout-${no.replace('.', '-')}-${w}x${h}-${theme}`);
      // the drawer of a low window, closed: the task stays on the strip and the editor is whole
      if (await count('.strip .task') && await S(() => getComputedStyle(document.querySelector('.strip')).display !== 'none')) {
        await S(() => window.__app.screen.setDrawer(false));
        await wait(150);
        const c = await measure();
        ok(c.task && c.run, `${no} at ${w}×${h}, ${theme}: with the card drawer closed the strip shows the task`);
        if (id === 'total') await t.shot(`41-layout-${no.replace('.', '-')}-${w}x${h}-${theme}-closed`);
        await S(() => window.__app.screen.setDrawer(true));
      }
    }
  }
}
await page.emulateMedia({ colorScheme: 'light' });
await page.setViewportSize({ width: 1366, height: 768 });

// ------------------------------------------------------------------ 0.0: step text is fixed; a reload restores the check
await t.clearSave();
await t.open('');
await page.click('[data-title="start"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await S(() => window.__app.screen.job.id), 'add', 'Start opens 0.0 ADD');
await run();
ok((await t.status()).kind === 'bad', '0.0: the starter program is not accepted');
const step2 = await text('.nbox.steps li.cur');
ok(/Not accepted: your routine returned s = 7\.50?\b/.test(step2 || ''), `0.0: step 2 quotes the failed result ("${(step2 || '').slice(0, 40)}…")`);
ok(await count('.jobcard dt') >= 3 && /Accepted when/.test(await text('.jobcard dl') || ''), '0.0: the card still shows its acceptance rule after RUN');
await t.open('');
await page.click('[data-title="continue"]');
await page.waitForSelector('.jobscreen .CodeMirror');
await wait(300);
eq(await text('.nbox.steps li.cur'), step2, 'after a reload step 2 reads the same: no dash where the value was');
ok((await t.status()).kind === 'bad' && /failed/.test((await t.status()).text), 'after a reload the failed check is on screen again');
ok(await S(() => window.__app.screen.run && window.__app.screen.run.finished), 'and memory shows the deck as it ended');
await t.solve();
await run();
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), '0.0: accepted');
await S(() => { window.__app.screen.notes.stepsOpen = true; window.__app.screen.notes.render(); });
const done2 = await text('.nbox.steps li.done.open:nth-child(2)') || await text('.nbox.steps li:nth-child(2)');
ok(/returned s = 7\.50?\b/.test(done2 || '') && !/s = 108\b/.test(done2 || ''), 'the finished step 2 keeps the wording it had: it does not quote the accepted run');
await t.open('');
await page.click('[data-title="continue"], [data-title="board"]');
await wait(300);
await t.job('add');
ok(await count('.result-panel:not([hidden]) [data-next-job]') === 1, 'after a reload the Accepted panel and its Next-job button are back');

// ------------------------------------------------------------------ 0.1: notes two at a time, gone on acceptance; tips retire
await t.job('total');
ok(await count('.notes [data-unlock]') === 2 && await count('.notes [data-ui-fold="unlocks"]') === 1, '0.1: two unlock notes, the third folded into one line');
await t.program('s = v[0] + v[1] + v[2] + v[3]\nreturn s\n');
await run();
ok(await count('.notes [data-tip]') >= 1 && await count('.notes [data-tip]') <= 2, '0.1: a tip answers the failed check; at most two show');
ok(await count('.coach:not([hidden])') === 0 || !(await S(() => window.__app.screen.coachUnlock)), '0.1: no "New" outline once a check has run');
const marks = await S(() => window.__app.screen.marks.map((m) => m && m.state));
const deck = await S(() => window.__app.screen.deck);
await t.open('#job/total');
eq(await S(() => window.__app.screen.deck), deck, 'after a reload the failed deck is loaded again');
eq(await S(() => window.__app.screen.marks.map((m) => m && m.state)), marks, 'and the deck marks are back');
ok(await count('.notes [data-unlock]') === 2, 'the unread notes of this job are still here after a reload');
await t.solve();
await run();
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), '0.1: accepted');
ok(await count('.notes [data-tip]') === 0 && await count('.notes [data-unlock]') === 0, 'acceptance retires the tips and the unlock notes');
await t.job('product');
const here = await page.$$eval('.notes [data-unlock]', (els) => els.map((e) => e.dataset.unlock));
ok(here.every((id) => ['step', 'tape'].includes(id)), `0.2 shows only its own new controls (${here.join(', ')})`);
ok(/Follow step 1/.test((await t.status()).text) || !(await count('.nbox.steps li.cur')), `0.2: the status line defers to the current step ("${(await t.status()).text}")`);

// ================================================================== the expansion platform (INTERFACES §9)
// The demonstration chapters (src/jobs/ch99-demo.js, loaded with ?demo) fill the board to twenty
// chapters and carry one job for each kind of picture and each kind of stated limit, all of them
// running on the engine's track platform (API §10): nothing they show is canned.
const D = { demo: true };
const LOW = [[915, 400], [900, 420]];
const setTheme = (theme) => page.emulateMedia({ colorScheme: theme });
const runSolved = async (id, { solve = true } = {}) => {
  await t.open(`#job/${id}`, D);
  if (solve) await t.solve();
  await run();
};
const backToProgram = () => S(() => { const s = window.__app.screen; if (!s.panelEl.hidden) s.hidePanel(); });
/** What the picture panel shows now. */
const picture = () => S(() => {
  const s = window.__app.screen, v = s.views;
  if (!v) return null;
  const body = v.bodyEl.getBoundingClientRect(), panel = v.el.getBoundingClientRect();
  let ink = 0, colours = 0;
  if (!v.canvas.hidden && v.canvas.width > 1 && body.height > 1) {
    const d = v.ctx.getImageData(0, 0, v.canvas.width, v.canvas.height).data, seen = new Set(), bg = `${d[0]},${d[1]},${d[2]},${d[3]}`;
    for (let k = 0; k < d.length; k += 4) { const c = `${d[k]},${d[k + 1]},${d[k + 2]},${d[k + 3]}`; if (c !== bg && d[k + 3] > 0) ink++; if (seen.size < 64) seen.add(c); }
    colours = seen.size; ink /= d.length / 4;
  }
  return {
    kind: v.view.kind, title: v.view.title, state: v.model ? v.model.state : null, sum: v.sumEl.textContent, msg: v.msgEl.hidden ? '' : v.msgEl.textContent,
    legend: [...v.legendEl.querySelectorAll('.lg')].map((e) => e.textContent), ink, colours,
    shown: v.shown(), w: body.width, h: body.height,
    whole: panel.left >= -0.5 && panel.top >= -0.5 && panel.right <= innerWidth + 0.5 && panel.bottom <= innerHeight + 0.5,
    sideways: document.documentElement.scrollWidth > innerWidth || document.querySelector('.jobscreen').scrollWidth > innerWidth,
    tabs: [...v.tabsEl.children].map((b) => b.textContent), label: v.canvas.getAttribute('aria-label') || '',
    slots: [...v.domEl.querySelectorAll('.slots li span')].map((e) => e.textContent), figs: [...v.domEl.querySelectorAll('.sfig b')].map((e) => e.textContent),
    paneShared: s.paneShared, memShown: document.querySelector('.mem-panel').getClientRects().length > 0,
  };
});
const tab = async (i) => { await S((k) => window.__app.screen.views.setTab(k), i); await wait(150); };
const pane = async (which) => { await S((w) => { const s = window.__app.screen; if (s.paneShared) s.setPane(w); }, which); await wait(150); };

await page.setViewportSize({ width: 1366, height: 768 });
await setTheme('light');
await t.open('', D);
await t.clearSave();

// ------------------------------------------------------------------ the board with twenty chapters
const board = () => S(() => {
  const body = document.querySelector('.board-body'), box = body.getBoundingClientRect();
  const heads = [...document.querySelectorAll('.chapter.track .ch-head')];
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1; };
  return {
    chapters: document.querySelectorAll('.chapter').length, tracks: heads.length,
    groups: [...document.querySelectorAll('.grp h2')].map((e) => e.textContent),
    folded: document.querySelectorAll('.chapter.track.folded').length,
    after: [...document.querySelectorAll('.chapter.track [data-after]')].map((e) => e.textContent),
    sideways: document.documentElement.scrollWidth > innerWidth || body.scrollWidth > body.clientWidth + 1,
    // a track's line: its title is whole, nothing in it runs under its neighbour
    clipped: heads.filter((hd) => { const b = hd.querySelector('b'), r = b.getBoundingClientRect(), hr = hd.getBoundingClientRect(); const kids = [...hd.children].filter((k) => k.getClientRects().length).map((k) => k.getBoundingClientRect()); return r.right > hr.right + 0.5 || b.scrollWidth > b.clientWidth + 1 || kids.some((a, i) => kids.slice(i + 1).some((c) => a.right > c.left + 0.5 && c.right > a.left + 0.5 && a.bottom > c.top + 0.5 && c.bottom > a.top + 0.5)); }).map((hd) => hd.querySelector('b').textContent),
    rowHeights: [...new Set(heads.map((hd) => Math.round(hd.getBoundingClientRect().height)))],
    progress: heads.filter((hd) => hd.querySelector('.prog').getClientRects().length > 0).map((hd) => hd.querySelector('.prog').textContent),
    drawer: !document.querySelector('.board .drawer').hidden, focus: document.activeElement ? `${document.activeElement.className}` : '', scroll: Math.round(body.scrollTop),
    bodyHeight: Math.round(box.height),
    nextInView: !!document.querySelector('.next') && inView(document.querySelector('.next')),
    locked: document.querySelectorAll('.jc.locked, .tile.locked, [data-job][disabled]').length,
    jobs: document.querySelectorAll('[data-job]').length, jump: !!document.querySelector('[data-jump="tracks"]'),
    tracksInView: inView(document.querySelector('.grp[data-group="tracks"]')),
  };
});
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  for (const [w, hgt] of [[1366, 768], ...LOW]) {
    await page.setViewportSize({ width: w, height: hgt });
    await page.mouse.move(2, 2);                 // the pointer rests on nothing
    await t.open('', D);
    await t.open('#board', D);
    let b = await board();
    const at = `board at ${w}×${hgt}, ${theme}`;
    eq([b.chapters, b.tracks, b.groups], [20, 12, ['Core', 'Tracks']], `${at}: twenty chapters, the eight of the core and twelve tracks under their own heading`);
    ok(b.folded === 12 && b.rowHeights.length === 1 && b.rowHeights[0] <= 44, `${at}: on a new save each track is one line (${b.rowHeights.join(', ')} px)`);
    ok(!b.sideways && !b.clipped.length, `${at}: nothing scrolls sideways and no track title is cut or overlapped${b.clipped.length ? ` (${b.clipped.join('; ')})` : ''}`);
    ok(b.after.length === 11 && b.after.includes('Suggested after Chapters 4 and 5') && b.after.includes('Suggested after Chapter 1') && b.after.includes('Suggested after Chapters 4, 5 and 7'), `${at}: each track says which core chapters it is suggested after`);
    ok(b.nextInView && b.locked === 0, `${at}: the recommended job is in view and no job is locked`);
    ok(b.progress.length === 12 && b.progress.includes('0 of 9 done'), `${at}: each track's line says how much of it is done (${b.progress[1]})`);
    ok(b.bodyHeight >= 150, `${at}: the list of chapters keeps ${b.bodyHeight} px`);
    if (theme === 'light' || w === 1366) await t.shot(`50-board-${w}x${hgt}-${theme}`);
    // the link in the head goes to the tracks
    await page.click('[data-jump="tracks"]');
    await wait(150);
    b = await board();
    ok(b.tracksInView, `${at}: "Go to the 12 tracks" brings the Tracks heading into view`);
    if (theme === 'light' || w === 1366) await t.shot(`50-board-${w}x${hgt}-${theme}-tracks`);
    // a track opens in place, with every job a button; its fold state lasts while the board is open
    const before = b.jobs;
    await page.click('[data-chapter="9"] .ch-head');
    await wait(150);
    b = await board();
    ok(b.folded === 11 && b.jobs > before && !b.sideways && b.locked === 0, `${at}: a track opens to its jobs (${b.jobs - before} more), all open`);
    ok(await count('[data-chapter="9"] .tile') >= 9 && /after Ch\. 6/.test(await text('[data-chapter="9"] .tilerow') || ''), `${at}: a job that adds its own chapter says so on its tile`);
    if (theme === 'light') await t.shot(`50-board-${w}x${hgt}-${theme}-track-open`);
    // the note about the track opens where the player is
    const y0 = (await board()).scroll;
    await page.click('[data-chapter="9"] .ch-about');
    await wait(120);
    b = await board();
    ok(Math.abs(b.scroll - y0) <= 1 && await count('[data-chapter="9"] .ch-intro') === 1 && /ch-about/.test(b.focus), `${at}: "about this track" opens the note without moving the list (scroll ${y0} then ${b.scroll})`);
    await page.click('[data-chapter="9"] .ch-about');
    // folding a track whose job is pointed at: the description goes with it
    await page.hover('[data-chapter="9"] .tile');
    await wait(80);
    ok((await board()).drawer, `${at}: pointing at a job of the track describes it`);
    await page.focus('[data-chapter="9"] .ch-head');
    await page.keyboard.press('Enter');
    await wait(120);
    b = await board();
    ok(b.folded === 12 && /ch-head/.test(b.focus) && !t.errors.length, `${at}: the track folds again with a job pointed at, and the keyboard stays on its line`);
    await page.mouse.move(2, 2);
  }
}
await setTheme('light');
await page.setViewportSize({ width: 1366, height: 768 });

// ------------------------------------------------------------------ entering a track directly, on a new save
await t.clearSave();
await t.open('#job/demo-colsums', D);
for (const id of ['run', 'step', 'decks', 'cycles', 'views']) ok(await t.shown(id), `10.1 opened first on a new save: ${id} is on screen`);
const vis = await S(async () => {
  const P = await import('./src/ui/progress.js'), U = await import('./src/ui/unlocks.js');
  const core = P.scopeJobs('core'), all = U.unlocksThrough(core.at(-1).id, P.campaign.order), mine = P.scheduledFor(window.__app.screen.job);
  return { need: ['memory-hierarchy', 'deck-load', 'tape', 'figures'].filter((id) => !P.visible(id)), late: all.filter((id) => !mine.includes(id)), lateShown: all.filter((id) => !mine.includes(id) && P.visible(id)) };
});
ok(!vis.need.length && vis.late.length > 0 && !vis.lateShown.length, `10.1: the store, the decks, the tape and the figures are unlocked; the ${vis.late.length} controls of later core chapters are not (${vis.lateShown.join(', ') || 'none shown'})`);
ok(/Track 10 · The drum/.test(await text('.crumb') || ''), '10.1: the top bar names the track');
const notes = await page.$$eval('.notes [data-unlock]', (els) => els.map((e) => e.dataset.unlock));
eq(notes, ['views', 'memory-hierarchy'], '10.1: the two notes shown first are about its picture and the drum');
const noteText = `${await text('.notes [data-unlock="views"]')} ${await text('.notes [data-unlock="memory-hierarchy"]')}`;
ok(/Store/.test(noteText) && /8 lines of 4 cells/.test(noteText) && /20 cycles/.test(noteText) && !/[{}]/.test(noteText), `10.1: the notes name the picture and the drum's figures ("${noteText.slice(0, 150)}…")`);
await t.shot('51-track-entry-10-1');
await t.open('#board', D);
let b0 = await board();
ok(await S(() => { const sec = document.querySelector('[data-chapter="10"]'); return !sec.classList.contains('folded') && !!sec.querySelector('.jc.next'); }), 'back on the board, the track in hand is open and its next job is outlined');
ok(b0.nextInView, 'and that job is in view');
await t.shot('51-board-track-in-hand');
await page.reload();
await page.waitForFunction(() => window.__app && window.__app.screen, null, { timeout: 15000 });
await t.open('', D);
await page.click('[data-title="continue"], [data-title="start"]');
await page.waitForSelector('.jobscreen .CodeMirror'); await wait(200);
eq(await S(() => window.__app.screen.job.id), 'demo-colsums', 'after a reload the title screen goes on with the track job, not with 0.0');

// ------------------------------------------------------------------ each kind of picture, with the values it draws
await t.clearSave();
const KINDS = [
  ['demo-fill', 0, 'spy', (p) => p.sum === '144 not zero · 110 new' && p.legend.join('|') === 'not zero|new'],
  ['demo-fill', 1, 'heat', (p) => p.legend.length >= 1 && p.colours > 6],
  ['demo-fill', 2, 'plot', (p) => p.sum.startsWith('110 new entries in all')],
  ['demo-power', 0, 'trace', (p) => /values at or below 1 × 10⁻⁹ are drawn hollow on the bottom line/.test(p.sum) && p.legend.length === 2],
  ['demo-power', 1, 'ticks', (p) => /^6 values of yours · 6 ticks/.test(p.sum) && p.legend.join('|') === 'true value|yours'],
  ['demo-smooth', 0, 'field', (p) => /^largest size 0\.\d+/.test(p.sum) && p.colours > 6],
  ['demo-colsums', 0, 'store', (p) => p.slots.length === 8 && p.slots[0] === 'c · 4–7' && p.figs[0] === '34' && p.sum === '34 lines fetched from the drum · 680 drum cycles'],
  ['demo-recip', 0, 'plot', (p) => p.legend.some((x) => /r·a − 1/.test(x))],
];
for (const theme of ['light', 'dark']) {
  await setTheme(theme);
  let open = null;
  for (const [id, i, kind, good] of KINDS) {
    await page.setViewportSize({ width: 1366, height: 768 });
    if (open !== id) { await runSolved(id); ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), `${id}, ${theme}: its solution is accepted`); await backToProgram(); open = id; }
    for (const [w, hgt] of [[1366, 768], ...LOW, [960, 1080]]) {
      await page.setViewportSize({ width: w, height: hgt });
      await wait(200);
      await pane('view');
      await tab(i);
      const p = await picture();
      const at = `${id} '${p.title}' (${kind}) at ${w}×${hgt}, ${theme}`;
      ok(p.kind === kind && p.state === 'ok' && p.shown && p.whole && !p.sideways && p.h >= 70 && p.w >= 200, `${at}: drawn, whole and inside the window (${Math.round(p.w)}×${Math.round(p.h)} px${p.state === 'ok' ? '' : `, ${p.state} ${p.msg}`})`);
      ok(kind === 'store' ? p.slots.length > 0 : p.ink > 0.004 && p.colours >= 3, `${at}: the canvas carries the drawing (${(p.ink * 100).toFixed(1)}% of it, ${p.colours} colours)`);
      ok(good(p), `${at}: it shows this run's values (${p.sum || p.legend.join(', ') || p.slots.slice(0, 2).join(', ')})`);
      if (kind !== 'store') ok(p.label.startsWith(p.title), `${at}: the canvas is labelled for a screen reader`);
      const m = await measure();
      ok(m.run && !m.sideways, `${at}: RUN is whole`);
      if (theme === 'light' || w === 1366) await t.shot(`52-view-${kind}-${id.replace('demo-', '')}-${w}x${hgt}-${theme}`);
    }
  }
}
await setTheme('light');
await page.setViewportSize({ width: 1366, height: 768 });

// ------------------------------------------------------------------ where the picture goes, and switching
await runSolved('demo-fill'); await backToProgram();
let p = await picture();
ok(!p.paneShared && p.memShown && p.shown, 'a tall window: memory and the picture are both on screen');
eq(p.tabs, ['Pattern of the factors', 'Size of entries', 'New entries by row'], 'one tab for each view the job declares');
await page.keyboard.press('Alt+p'); await wait(150);
eq((await picture()).title, 'Size of entries', 'Alt+P goes to the next picture');
await page.keyboard.press('Alt+p'); await page.keyboard.press('Alt+p'); await wait(150);
eq((await picture()).title, 'Pattern of the factors', 'and round to the first');
await page.focus('.vtabs button.on');
await page.keyboard.press('ArrowRight'); await wait(150);
ok(await S(() => { const a = document.activeElement; return a.getAttribute('role') === 'tab' && a.getAttribute('aria-selected') === 'true' && a.textContent === 'Size of entries'; }), 'the arrow keys move along the tabs and the keyboard stays on the chosen tab');
await page.keyboard.press('Enter'); await page.keyboard.press('ArrowLeft'); await wait(150);
eq(await S(() => document.activeElement.textContent), 'Pattern of the factors', 'and back');
await page.click('.view-panel .vsize'); await wait(200);
p = await picture();
ok(!p.memShown && p.shown && p.h > 300, `Larger gives the picture the column (${Math.round(p.h)} px high)`);
await t.shot('53-view-larger');
await page.click('.view-panel .vsize'); await wait(150);
await page.click('.view-panel .vsize:last-of-type'); await wait(200);
p = await picture();
ok(p.memShown && !p.shown && p.tabs.length === 3, 'Fold leaves the tabs and gives memory the column');
await page.click('.vtabs button:nth-child(2)'); await wait(200);
ok((await picture()).shown, 'choosing a tab unfolds the picture');
// a low window: memory, the tape and the picture share one place
await page.setViewportSize({ width: 915, height: 400 }); await wait(250);
await S(() => window.__app.screen.setPane('mem')); await wait(150);
p = await picture();
ok(p.paneShared && p.memShown && !p.shown, '915×400: memory first; the picture is behind the Picture button on the strip');
eq(await page.$$eval('.paneseg button:not([hidden])', (els) => els.filter((e) => e.getClientRects().length).map((e) => e.textContent)), ['Memory', 'Tape', 'Pictures'], '915×400: the strip switches between memory, the tape and the pictures');
await page.keyboard.press('Alt+p'); await wait(200);
p = await picture();
ok(p.shown && !p.memShown, '915×400: Alt+P shows the picture in memory\'s place');
await page.keyboard.press('Alt+m'); await wait(200);
p = await picture();
ok(!p.shown && p.memShown, '915×400: Alt+M goes back to memory');
await tab(0);
for (let k = 0; k < 30; k++) await page.keyboard.press('F10');
await wait(150);
const hiddenSum = (await picture()).sum;
await page.setViewportSize({ width: 1366, height: 768 }); await wait(300);
p = await picture();
ok(p.shown && p.memShown, 'back in a tall window both are on screen again');
ok(await S(() => { const s = window.__app.screen; return s.views.key.startsWith(`${s.stateKey()}:`); }) && p.sum !== hiddenSum, `the picture that was behind memory while the machine stepped is up to date when it shows again ("${hiddenSum}" then "${p.sum}")`);

// ------------------------------------------------------------------ stepping, fast runs, faults, quiet states
await t.open('#job/demo-fill', D);
await t.solve();
await tab(0);
await page.keyboard.press('F10'); await wait(150);
const s1 = (await picture()).sum;
for (let k = 0; k < 40; k++) await page.keyboard.press('F10');
await wait(200);
const s2 = (await picture()).sum;
ok(s1 !== s2 && /not zero/.test(s2), `STEP redraws the picture from memory as it is ("${s1}" then "${s2}")`);
// a check runs flat out: no data function is called until it stops
const calls = await S(async () => {
  const s = window.__app.screen, v = s.views; let n = 0, busy = false;
  for (const view of v.views) { const f = view.data; view.data = (...a) => { n++; return f(...a); }; }
  s.speed = 9; s.runKey();
  await new Promise((done) => { const tick = () => { if (v.el.classList.contains('busy')) busy = true; if (s.mode === 'idle' && !s.seeker) done(); else setTimeout(tick, 2); }; tick(); });
  const during = n;
  await new Promise((r) => setTimeout(r, 300));
  return { during, after: n, busy };
});
ok(calls.after >= 1 && calls.after <= 12, `a check of three decks calls the data functions only when it stops (${calls.during} during, ${calls.after} in all)`);
await backToProgram();
// the previous program's curve
await tab(2);
ok(!/previous program/.test((await picture()).sum), 'one program so far: no comparison is drawn');
await t.program(`${(await t.solution()).factors}\n# the same, with a comment\n`, 'factors');
await run(); await backToProgram(); await tab(2);
p = await picture();
ok(/dashed: the previous program on this deck/.test(p.sum) && p.legend.some((x) => /previous program/.test(x)), `after a second, different program the first one's curve is drawn dashed (${p.legend.join(', ')})`);
await t.shot('54-view-plot-previous');
await S(() => window.__app.screen.setSlot(1)); await wait(300);
await S(() => window.__app.screen.setSlot(0)); await wait(300);
await run(); await backToProgram(); await tab(2);
ok(!/previous program/.test((await picture()).sum), 'changing slots forgets the comparison');
// a fault: the picture stays, and says so; the step limit and the deck's line say what was exceeded
await t.open('#job/demo-wide', D);
const control = await S(() => Object.values(window.__app.screen.job.solutions).find((x) => x.expect !== 'pass').sources);
for (const [r, src] of Object.entries(control)) await t.program(src, r);
await run();
const st = await t.status();
ok(st.kind === 'bad' && /over the step limit: at most [\d ]+ steps on this deck/.test(st.text), `a program over the stated step limit is told the limit ("${st.text.slice(0, 110)}")`);
p = await picture();
ok(p.state === 'ok' && /Stopped by a fault\./.test(p.sum), `after the fault the picture shows memory as it stopped, and says so ("${p.sum}")`);
ok(await count('.decklist .cyc.over') >= 1 && await count('.meter.over[data-limit="steps"]') === 1, 'the deck line and the Steps row are marked over');
ok(/Steps/.test(await text('.tfigs-more') || '') && await count('.tfigs-more b.over') === 1, 'the top bar shows Steps against the limit');
await t.shot('55-limits-steps-over');
await t.solve(); await run(); await backToProgram();
const big = await S(() => window.__app.screen.session.decks.findIndex((d) => d.dims.n === 330));
await S((k) => window.__app.screen.selectDeck(k), big); await wait(300);
await tab(0);
p = await picture();
ok(p.state === 'ok' && /1 dot = \d+ × \d+ entries/.test(p.sum), `a 330 × 330 matrix is binned and the summary says how (${p.sum})`);
await t.shot('52-view-spy-wide-330');
await tab(1);
p = await picture();
ok(p.state === 'ok' && /1 cell = \d+ × \d+ entries, the largest shown/.test(p.sum), `and so is its heat map (${p.sum})`);
await t.shot('52-view-heat-wide-330');
// calls against a quota, cycles against an allowance
await runSolved('demo-power'); await backToProgram();
ok(/36 of 40/.test(await text('.meter[data-limit="calls:apply"] .v') || ''), '8.1: calls of apply against the quota of this deck');
ok(/apply calls/.test(await text('.tfigs-more') || ''), '8.1: and in the top bar');
await t.shot('55-limits-calls');
await runSolved('demo-colsums'); await backToProgram();
ok(/808 of 908/.test(await text('.meter[data-limit="cycles"] .v') || '') && /908/.test(await text('.tfigs') || ''), '10.1: cycles against this deck\'s allowance');
ok(await S(() => { const m = window.__app.screen.mem; return !!m.storeTele && m.storeDrawn && m.storeDrawn.resident + m.storeDrawn.hit + m.storeDrawn.miss > 0; }), '10.1: the lines in the fast store are marked on the memory grid');
await page.click('[data-fetches]'); await wait(150);
ok(await count('.fgrid i') === 34, '10.1: Fetches shows one cell for each line of each array');
await t.shot('52-view-store-fetches');
// over the allowance: the answer passes, the time does not; the store panel and the grid show the drum as the engine has it
await t.open('#job/demo-colsums', D);
await t.program(await S(() => window.__app.screen.job.solutions.downTheColumns.sources.colsums), 'colsums');
await run();
let over = await t.status();
ok(over.kind === 'bad' && /failed: it took 2 728 cycles, over this deck's allowance of 908\. The answer itself passed: error [\d.]+ of the 1 allowed/.test(over.text), `10.1 down the columns: over the allowance, and the answer itself passed ("${over.text.slice(0, 150)}")`);
ok(await count('.meter.over[data-limit="cycles"]') === 1 && /2 728 of 908/.test(await text('.meter[data-limit="cycles"] .v') || ''), '10.1: the Cycles row is marked over its allowance');
p = await picture();
const tele = await S(() => { const t = window.__app.screen.run.store(); return { misses: t.misses, drum: t.drumCycles, resident: t.resident.length, calls: t.calls.map((c) => c.state), cycles: window.__app.screen.run.vm.cycles }; });
eq([tele.misses, tele.drum, tele.cycles, tele.calls], [130, 2600, 2728, ['done']], '10.1: the engine counted 130 lines fetched, 2 600 drum cycles of 2 728');
ok(p.state === 'ok' && p.figs[0] === '130' && p.figs[1] === '2 600' && p.figs[2] === '128' && p.figs[3] === '2 728 of 908' && await count('.sfig.over') === 1 && p.sum === '130 lines fetched from the drum · 2 600 drum cycles', `10.1: the store panel shows those figures, and the cycles over the allowance (${p.figs.join(' | ')})`);
await t.shot('58-store-over-allowance');
// stepping a store job: each statement's touches are outlined on the grid, a fetched line costs 20 cycles, and the panel says which line went back
await S(() => window.__app.screen.restartDeck(true)); await wait(200);
let seenMiss = false, seenHit = false, evicted = false, grid = true, lastOk = true, gridWhy = '';
for (let k = 0; k < 60; k++) {
  await page.keyboard.press('F10'); await wait(30);
  const d = await S(() => {
    const s = window.__app.screen, t = s.run.store(), m = s.mem;
    const say = document.querySelector('.store-last');
    return { last: t.last || [], resident: t.resident.length, drawn: m.storeDrawn, tele: m.storeTele ? m.storeTele.resident.length : -1, say: say ? say.textContent : '', cycles: s.run.vm.cycles, drum: t.drumCycles, state: t.calls.at(-1).state };
  });
  if (d.last.some((x) => !x.hit)) seenMiss = true;
  if (d.last.some((x) => x.hit)) seenHit = true;
  if (d.last.some((x) => x.evicted != null) && /went back/.test(d.say)) evicted = true;
  // 16 × 8 is drawn cell by cell: every line the engine holds is underlined, every touch of the last statement outlined
  if (d.tele !== d.resident || d.drawn.resident !== d.resident || d.drawn.hit + d.drawn.miss !== d.last.length) { if (grid) gridWhy = `step ${k + 1}: engine holds ${d.resident} lines and touched ${d.last.length}; the grid has ${d.tele}, drew ${JSON.stringify(d.drawn)}`; grid = false; }
  if (d.last.length && !/^Last access: /.test(d.say)) lastOk = false;
  if (d.state !== 'running') lastOk = false;
}
ok(seenMiss && seenHit && evicted, '10.1 stepped: lines are fetched, found in the store, and sent back to the drum, and the panel says so');
ok(grid, `10.1 stepped: after every statement the memory grid marks exactly the lines the engine holds and the touches of that statement${gridWhy ? ` (${gridWhy})` : ''}`);
ok(lastOk, '10.1 stepped: the panel names the last access after every statement that touched memory');
ok(await S(() => { const s = window.__app.screen, t = s.run.store(); return t.drumCycles === 20 * t.misses && s.run.vm.cycles > t.drumCycles; }), '10.1 stepped: each fetch has cost 20 cycles');
await t.shot('58-store-stepping');

// a table driver: one call of the routine for each of 400 values
await t.open('#job/demo-recip', D);
await t.solve();
const big12 = await S(() => window.__app.screen.session.decks.findIndex((d) => d.values.length === 400));
await S((k) => window.__app.screen.selectDeck(k), big12); await wait(300);
for (let k = 0; k < 13; k++) { await page.keyboard.press('F10'); await wait(25); }
let tb = await S(() => { const s = window.__app.screen, st = s.run.state(); return { rows: s.run.table.length, calls: s.run.calls().recip, status: st.status, line: st.position && st.position.line, mode: s.mode }; });
ok(tb.rows === 6 && tb.calls === 7 && tb.status === 'paused' && tb.line === 2, `12.1: thirteen steps go through six calls and into the seventh (${tb.rows} rows kept, line ${tb.line})`);
ok(/Paused before line 2/.test((await t.status()).text), '12.1: the status line names the next line of the call in hand');
p = await picture();
ok(p.state === 'ok' && p.ink > 0.002, '12.1: the plot shows the six values so far');
// a time slice that ends between two calls: the deck is paused, not finished
await S(() => {
  const s = window.__app.screen, run = s.run, orig = run.run.bind(run);
  let first = true;
  run.run = (o) => { if (!first) return orig(o); first = false; const r = orig({ ...o, ms: 0 }); queueMicrotask(() => s.stop()); return r; };     // STOP pressed after one short slice
  s.start('fast');
});
await wait(300);
tb = await S(() => { const s = window.__app.screen, st = s.run.state(); delete s.run.run; return { status: st.status, pos: st.position, stack: st.stack.length, finished: s.run.finished, mode: s.mode, marks: s.marks.filter((m) => m && (m.state === 'pass' || m.state === 'fail')).length, panel: !s.panelEl.hidden, rows: s.run.table.length }; });
ok(tb.status === 'paused' && tb.pos === null && tb.stack === 0 && !tb.finished, `12.1: the slice ended between two calls (status ${tb.status}, no next line, ${tb.rows} rows)`);
let bt = await t.status();
ok(bt.kind === 'paused' && /Stopped\. Paused between two calls/.test(bt.text) && tb.marks === 0 && !tb.panel && tb.mode === 'idle', `12.1: it is shown as paused, with no verdict ("${bt.text.slice(0, 90)}")`);
ok((await picture()).state === 'ok' && !t.errors.length, '12.1: the picture is drawn from the rows kept so far');
await t.shot('59-table-between-calls');
await page.keyboard.press('F10'); await wait(120);
bt = await t.status();
ok(/Paused before line 2/.test(bt.text) && await S(() => window.__app.screen.run.state().position.line === 2), `12.1: STEP from there runs the first statement of the next call ("${bt.text.slice(0, 60)}")`);
await S(() => { const s = window.__app.screen; s.speed = 9; s.runKey(); });
await t.idle();
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), '12.1: RUN from there finishes the 400 calls and the job is accepted');
await backToProgram();
// animated RUN through the whole table, with a breakpoint on the routine's first line
await S((k) => window.__app.screen.selectDeck(k), big12); await wait(300);
await S(() => window.__app.screen.editor.toggleBp(1));
for (let k = 0; k < 3; k++) { await S(() => { const s = window.__app.screen; s.speed = 9; s.runKey(); }); await t.idle(); }
tb = await S(() => { const s = window.__app.screen, pos = s.run.state().position; return { rows: s.run.table.length, line: pos && pos.line, bps: s.editor.breakpoints().size }; });
ok(tb.bps === 1 && tb.line === 1 && tb.rows === 2, `12.1: at full speed a breakpoint on line 1 stops at the start of every call (${tb.rows} rows kept after three presses of RUN, line ${tb.line})`);
await S(() => window.__app.screen.editor.toggleBp(1));

// FAST passes the deck in memory and a later deck fails: the passed run is still the comparison afterwards
await t.clearSave();
await t.open('#job/demo-fill', D);
await t.solve();
await run(); await backToProgram();
const idA = await S(() => window.__app.screen.programId());
await t.program(await S(() => window.__app.screen.job.solutions.noSkip.sources.factors), 'factors');
await S(() => window.__app.screen.start('fast'));
await t.idle();
const fb = await S(() => { const s = window.__app.screen; return { marks: s.marks.map((m) => m && m.state), deck: s.deck, id: s.programId(), hist: (s.views.history.get(0) || []).map((r) => r.id), series: (s.views.history.get(0) || []).map((r) => Object.keys(r.series).length) }; });
ok(fb.marks[0] === 'pass' && fb.marks[1] === 'fail' && (await t.status()).kind === 'bad', `9.1 without the test for zero: FAST passes deck 1 and deck 2 fails (${fb.marks.join(', ')})`);
eq([fb.hist.slice(-2), fb.series.slice(-2)], [[idA, fb.id], [1, 1]], '9.1: deck 1 keeps the record of the run that passed, after the record of the first program');
// the deck that failed is the one on screen: its name in the status line, its limit in the rows, its memory in the pictures
const fs = await t.status();
const fl = await S(() => {
  const s = window.__app.screen, A = s.run.snapshot().A, d = s.session.decks[s.deck];
  return { deck: s.deck, name: d.name, cap: d.cycleCap, cycles: s.run.vm.cycles, fault: s.run.fault && s.run.fault.kind,
    nz: A.flat().filter((v) => v !== 0 && Math.abs(v) > 1e-9).length };
});
ok(fl.deck === 1 && fl.name === 'arrow, point last' && /^Deck 2, arrow, point last/.test(fs.text) && /loaded now/.test(fs.text), `9.1 FAST: the status line names deck 2 and says it is loaded ("${fs.text.slice(0, 150)}")`);
const meter = await text('.meter[data-limit="cycles"] .v') || '';
ok(fl.cap === 400 && new RegExp(`of ${fl.cap}\\b`).test(meter.replace(/\s/g, ' ')) && await count('.meter.over[data-limit="cycles"]') === 1 && await count('.decklist .cyc.over') === 1, `9.1 FAST: the Cycles row is deck 2's, against its own limit, and marked over ("${meter}")`);
await backToProgram(); await tab(0);
p = await picture();
ok(p.state === 'ok' && new RegExp(`^${fl.nz} not zero`).test(p.sum) && /Stopped by a fault\./.test(p.sum), `9.1 FAST: the picture is drawn from deck 2's memory as it stopped (${p.sum}; ${fl.nz} entries of A are not zero)`);
await t.shot('61-later-deck-failed-1366');
await page.setViewportSize({ width: 915, height: 400 }); await wait(300); await pane('view');
p = await picture();
const topOver = await S(() => [...document.querySelectorAll('.tfigs b.over, .tfigs .over')].filter((e) => e.getClientRects().length).map((e) => e.textContent).join(' '));
ok(p.state === 'ok' && p.shown && p.ink > 0 && p.whole && !p.sideways && /402/.test(topOver.replace(/\s/g, '')), `9.1 FAST at 915×400: the picture is on screen and whole, and the top bar marks the cycles over ("${topOver}")`);
await t.shot('61-later-deck-failed-915');
await page.setViewportSize({ width: 1366, height: 768 }); await wait(300);
await backToProgram();
await S(() => window.__app.screen.selectDeck(0)); await wait(300);
await t.program(`${(await t.solution()).factors}\n# a third program\n`, 'factors');
await S(() => window.__app.screen.start('fast'));
await t.idle();
await backToProgram(); await tab(2);
p = await picture();
ok(/dashed: the previous program on this deck/.test(p.sum) && await S((id) => window.__app.screen.views.previous().id === id, fb.id), 'after a third program is accepted, the dashed curve is the second program\'s run on deck 1');
await t.shot('60-compare-after-later-deck-failed');

// data that cannot be drawn: a quiet line, and the run is not touched
await runSolved('demo-odd');
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), '99.1 is accepted with views that throw, meddle and return nonsense');
await backToProgram();
const quiet = { 'Nothing yet': /^Nothing to draw yet\.$/, Throws: /^No picture/, Nonsense: /^No picture/, Meddles: /^No picture/, 'Empty choice': /^Nothing to draw yet\.$/ };
const titles = (await picture()).tabs;
for (let i = 0; i < titles.length; i++) {
  await tab(i);
  p = await picture();
  if (quiet[p.title]) ok(quiet[p.title].test(p.msg) && p.state !== 'ok', `'${p.title}': a quiet line ("${p.msg}")`);
  else ok(p.state === 'ok' && p.ink > 0.002, `'${p.title}': drawn (${p.sum})`);
  await t.shot(`56-odd-${i}-${p.title.toLowerCase().replace(/[^a-z]+/g, '-')}`);
}
ok((await t.status()).kind === 'ok', 'the status line still says Accepted');
await tab(titles.indexOf('Empty choice'));
eq(await page.$$eval('.vsel button', (els) => els.map((e) => e.textContent)), ['none yet', 'some <b>'], 'a series with nothing in it keeps the switch, so the other can be chosen; labels are shown as text');
await page.click('.vsel button:nth-child(2)'); await wait(150);
p = await picture();
ok(p.state === 'ok' && p.ink > 0.002 && await count('.view-legend b, .view-legend i:not([class])') === 0, 'the other series is drawn');
const box = await page.$eval('.view-body canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(box.x, box.y); await wait(120);
const tip = await S(() => { const tt = document.getElementById('tooltip'); return { hidden: tt.hidden, text: tt.textContent, tags: tt.querySelectorAll('b, i').length }; });
ok(!tip.hidden && /k <i> = /.test(tip.text) && /some <b>/.test(tip.text) && tip.tags === 0, `pointing at the chart reads a value, with the labels as plain text ("${tip.text}")`);
await page.mouse.move(2, 2);
for (const [w, hgt] of LOW) {
  await page.setViewportSize({ width: w, height: hgt }); await wait(200);
  await pane('view'); await tab(0);
  p = await picture();
  ok(p.state === 'ok' && p.whole && !p.sideways, `zeros on a log axis at ${w}×${hgt}: drawn and whole`);
}
await page.setViewportSize({ width: 1366, height: 768 });

// ------------------------------------------------------------------ the end of a track
const lastOdd = await S(async () => { const P = await import('./src/ui/progress.js'); return P.scopeJobs('odd-data').at(-1).id; });
await runSolved(lastOdd);
ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), 'the last job of a track is accepted');
ok(await count('.result-panel [data-next-job]') === 0 && await count('.result-panel [data-board]') === 1, 'it offers the job board, not a job of another track');
ok(/This is the last job of the track Odd data\./.test(await text('.result-panel [data-scope-end]') || ''), `and says where the player is ("${await text('.result-panel [data-scope-end]')}")`);
await t.shot('57-track-end');
await runSolved('demo-odd');
const nextId = await page.$eval('.result-panel [data-next-job]', (e) => e.dataset.nextJob).catch(() => null);
ok(nextId && await S(async (id) => { const P = await import('./src/ui/progress.js'); return P.scopeOf(P.campaign.byId.get(id)) === 'odd-data'; }, nextId), 'Next from a track job is a job of the same track');

// ------------------------------------------------------------------ ticks: every value is drawn divided by `scale`
await runSolved('demo-power');
await backToProgram();
await pane('view'); await tab(1);
const tk = await S(() => {
  const v = window.__app.screen.views, view = v.views[v.tab], f = view.data;
  view.data = () => ({ truth: [2, 1], marks: [2], scale: 2 });
  v.raw = null; v.paint();
  const m = v.model, out = m && m.state === 'ok' ? { kind: m.kind, truth: m.truth.map((x) => x.v), marks: m.stacks.map((x) => x.values[0]), same: Math.abs(m.stacks[0].u - m.truth[0].u) < 1e-12, sum: v.sumEl.textContent } : { state: m && m.state };
  view.data = f;
  return out;
});
eq([tk.kind, tk.truth, tk.marks, tk.same], ['ticks', [1, 0.5], [1], true], `ticks with scale 2: truth 2 and 1 are drawn at 1 and 0.5, and the mark 2 on the tick at 1 (${tk.sum})`);
await t.shot('58-ticks-scale');

// ------------------------------------------------------------------ a spy picture drawn small keeps every entry of the pattern
// 9.11 PROBES BY PATTERN, the fixed-stride program on plate 10 × 10: the eighth call is refused, so
// 163 listed entries are held and 297 are still zero. Both kinds must be drawn at every size.
await t.open('#job/probes-by-pattern');
for (const [r, src] of Object.entries(await S(() => window.__app.screen.job.solutions.naive.sources))) await t.program(src, r);
await S(() => { const s = window.__app.screen; s.selectDeck(s.session.decks.findIndex((d) => d.name === 'plate 10 × 10')); });
await run();
for (const [w, hgt] of [[1366, 768], [960, 600], [900, 420]]) {
  await page.setViewportSize({ width: w, height: hgt }); await wait(250);
  await pane('view');
  const spy = await S(() => {
    const v = window.__app.screen.views, m = v.model, g = v.geom, dpr = window.devicePixelRatio || 1;
    if (!m || m.state !== 'ok' || !g) return null;
    const ctx = v.canvas.getContext('2d');
    const px = (k) => Array.from(ctx.getImageData(Math.round((g.x + (k % m.C) * g.cs) * dpr), Math.round((g.y + Math.floor(k / m.C) * g.cs) * dpr), Math.round(g.cs * dpr), Math.round(g.cs * dpr)).data).join();
    const paper = px(m.cell.indexOf(0));
    const zeroNow = JSON.stringify(v.T['rule-strong']), tints = [0, 1, 2, 3, 4, 5].map((k) => JSON.stringify(v.groupColour(k)));
    const out = { cs: g.cs, bin: m.bin, held: 0, zero: 0, blankHeld: 0, blankZero: 0, clash: tints.includes(zeroNow), tints: new Set(tints).size, legend: [...v.legendEl.querySelectorAll('.lg')].map((e) => e.textContent) };
    m.cell.forEach((st, k) => {
      if (st === 1 || st === 2) { out.held++; if (px(k) === paper) out.blankHeld++; }
      if (st === 3) { out.zero++; if (px(k) === paper) out.blankZero++; }
    });
    return out;
  });
  ok(spy && spy.cs < 5 && spy.held > 0 && spy.zero > 0 && spy.blankHeld === 0 && spy.blankZero === 0 && !spy.clash && spy.tints === 6 && spy.legend.includes('zero now'),
    `spy at ${w}×${hgt}: every dot of the pattern is drawn, held or still zero, no column tint is the colour of a zero entry, and the legend names both (${JSON.stringify(spy)})`);
  await t.shot(`58-spy-small-${w}x${hgt}`);
}
await page.setViewportSize({ width: 1366, height: 768 });

// ------------------------------------------------------------------ the drum: what the chosen call fetched from each array
// 10.6 CHANNEL BY CHANNEL, the column-by-column program on 'well apart': 16 calls; the last fetches 4 336 lines.
await t.open('#job/channel-by-channel');
for (const [r, src] of Object.entries(await S(() => window.__app.screen.job.solutions.naive.sources))) await t.program(src, r);
await S(() => { const s = window.__app.screen; s.selectDeck(s.session.decks.findIndex((d) => d.name === 'well apart')); });
await run();
for (const [w, hgt] of [[1366, 768], [900, 420]]) {
  await page.setViewportSize({ width: w, height: hgt }); await wait(250);
  await pane('view');
  await S(() => { const v = window.__app.screen.views; v.setTab(v.views.findIndex((x) => x.kind === 'store')); }); await wait(150);
  const by = await S(() => {
    const v = window.__app.screen.views, el = document.querySelector('.store-callby'), right = document.querySelector('.store-right');
    if (!el) return null;
    el.scrollIntoView({ block: 'end' });
    const r = el.getBoundingClientRect(), b = v.bodyEl.getBoundingClientRect();
    return { parts: [...el.querySelectorAll('.by')].map((x) => x.textContent), call: document.querySelector('.store-call span').textContent, fits: el.scrollWidth <= right.clientWidth + 1 && r.left >= b.left - 1 && r.right <= b.right + 1 && r.bottom <= b.bottom + 1, sideways: v.domEl.scrollWidth > v.domEl.clientWidth + 1 };
  });
  ok(by && by.call === 'Call 16 of 16, extend: 4 336 fetched' && by.parts.join('|') === 'Q 3 840|v 480|c 16' && by.fits && !by.sideways,
    `the drum at ${w}×${hgt}: the chosen call's fetches are listed for each array, inside the panel (${JSON.stringify(by)})`);
  await t.shot(`58-drum-call-by-array-${w}x${hgt}`);
}
await S(() => { document.querySelector('.store-call .btn').click(); }); await wait(150);
eq(await S(() => [document.querySelector('.store-call span').textContent, [...document.querySelectorAll('.store-callby .by')].map((x) => x.textContent).join('|')]), ['Call 15 of 16, extend: 4 047 fetched', 'Q 3 584|v 448|c 15'], 'the earlier-call button moves the per-array figures with it');
await page.setViewportSize({ width: 1366, height: 768 });

await t.done();
