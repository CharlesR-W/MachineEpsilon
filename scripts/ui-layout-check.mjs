// UI check of the job screen's layout and of what the notes column keeps (campaign jobs):
// - at 1366×768, 1280×720, 960×600, 900×420 and 960×1080, in both themes, the task line and
//   RUN are fully visible, nothing scrolls sideways, and the left column has one scroll region;
// - the card keeps its acceptance rule after RUN; unlock notes come two at a time and go when
//   the job is accepted; tips go when they stop applying;
// - the wording of a guided step is fixed once shown, and a reload puts back the failed deck,
//   the deck marks and the Accepted panel with its Next-job button.
//   node scripts/ui-layout-check.mjs [outDir]      (screenshots; default docs/rework/ui-shots)
import { start } from './ui-lib.mjs';

const t = await start({ outDir: process.argv[2] || 'docs/rework/ui-shots' });
const { page, ok, eq, S, wait } = t;
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel);
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const run = async () => { await S(() => { window.__app.screen.speed = 9; }); await page.keyboard.press('F5'); await wait(60); await t.idle(); await wait(200); };
const SIZES = [[1366, 768], [1280, 720], [960, 600], [900, 420], [960, 1080]];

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

await t.done();
