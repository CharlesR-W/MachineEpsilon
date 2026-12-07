// UI check over the whole campaign and the demonstration tracks (?demo):
// - every job opens without a page error, with a task, a def line, its tests as dots and its tabs;
// - every chapter on the board lists its jobs as rows of one height, each summary on one line;
// - a job with pictures gets a picture tab, and the console switches to it once per visit;
// - Next job goes on in order, and the last job of a track sends the player to the board.
//   node scripts/ui-campaign-check.mjs
import { start } from './ui-lib.mjs';

const t = await start();
const { page, ok, eq, S, wait } = t;
const count = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((el) => el.getClientRects().length).length, sel);
const run = async () => { await page.click('[data-act=run]'); await wait(60); await t.idle(); await wait(150); };

// A running caller keeps the library it compiled. Its next Run picks up a pin from another tab.
await t.open('#job/eliminate');
await t.solve();
const callLine = await S(() => window.__app.screen.source.split('\n').findIndex((line) => line.includes('backsolve(')) + 1);
const callerBreakpoint = `.CodeMirror-linenumber:text-is("${callLine}")`;
await page.click(callerBreakpoint);
await run();
eq((await t.outcome()).kind, 'paused', 'ELIMINATE pauses with the Bureau routine compiled');
const other = await t.ctx.newPage();
await other.goto(t.base + 'index.html#job/triangle');
await other.waitForFunction(() => window.__app?.screen?.job?.id === 'triangle');
await other.evaluate(() => {
  const screen = window.__app.screen;
  screen.editor.cm.setValue('spare = 1.0 + 1.0\n' + screen.job.solutions.intended.sources.backsolve);
});
await other.click('[data-act=run]');
await other.locator('.outcome.ok').waitFor();
await other.evaluate(async () => (await import('./src/ui/store.js')).flush());
await other.close();
await page.waitForFunction(async () => (await import('./src/ui/store.js')).jobRec('triangle').solved);
await page.click(callerBreakpoint);
await page.click('[data-act=step]');
ok(await S(() => {
  const screen = window.__app.screen;
  return screen.editor.current === 'backsolve' && screen.editor.text('backsolve') === screen.session.library.backsolve.source
    && !screen.editor.text('backsolve').includes('spare =');
}), 'stepping into the call shows the source compiled before the new pin');
await run();
const accepted = () => S(() => {
  const result = window.__app.screen.rec.accepted;
  return [result.time, result.libVersions.triangle];
});
eq(await accepted(), [627, 0], 'Continue credits the Bureau version the paused caller ran');
await run();
eq(await accepted(), [574, 1], 'a fresh Run in the same tab uses the new TRIANGLE pin');
ok(await S(() => window.__app.screen.editor.text('backsolve').startsWith('spare =')), 'the open library tab follows the fresh Run');

await t.open('', { demo: true }); await t.clearSave(); await t.open('#board', { demo: true });
const ids = await S(async () => (await import('./src/ui/progress.js')).campaign.order);
ok(ids.length > 50, `${ids.length} jobs`);

// ---- every job opens
const bad = [];
for (const id of ids) {
  await t.job(id);
  const v = await S(() => {
    const s = window.__app.screen, q = (x) => document.querySelector(x);
    return { task: (q('.brief .task') || {}).textContent || '', sig: (q('.sigline') || {}).textContent || '', dots: document.querySelectorAll('.tests .dots .dot').length,
      decks: s.session ? s.session.decks.length : -1, tabs: document.querySelectorAll('.lower > header button').length, pics: s.job.views ? s.job.views.length : 0 };
  });
  const why = [];
  if (!v.task.trim()) why.push('no task');
  if (!/^def \w+\(/.test(v.sig.trim())) why.push(`def line "${v.sig}"`);
  if (v.dots !== v.decks) why.push(`${v.dots} dots for ${v.decks} tests`);
  if (v.tabs !== 3 + (v.pics ? 1 : 0)) why.push(`${v.tabs} tabs`);
  if (why.length) bad.push(`${id}: ${why.join(', ')}`);
}
ok(bad.length === 0, `every job opens with a task, a def line, its tests and its tabs${bad.length ? `: ${bad.slice(0, 6).join('; ')}` : ''}`);

// ---- the board
await t.open('#board', { demo: true });
const chapters = await page.evaluate(() => [...document.querySelectorAll('.chlist .ch')].map((b) => b.dataset.chapter));
const boardBad = [];
for (const n of chapters) {
  await page.click(`.chlist [data-chapter="${n}"]`); await wait(60);
  const v = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.chpane .job')];
    return { n: rows.length, heights: [...new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)))],
      wrapped: rows.filter((r) => { const s = r.querySelector('.sum'); return s.scrollHeight > s.clientHeight + 2 || s.getClientRects().length > 1; }).map((r) => r.dataset.job) };
  });
  if (!v.n || v.heights.length !== 1 || v.wrapped.length) boardBad.push(`chapter ${n}: ${v.n} rows, heights ${v.heights}, wrapped ${v.wrapped}`);
}
ok(boardBad.length === 0, `every chapter: rows of one height, one line of summary${boardBad.length ? `: ${boardBad.join('; ')}` : ''}`);
ok(await page.evaluate(() => document.querySelector('.chpane').scrollTop === 0), 'choosing a chapter does not scroll the page');

// ---- pictures: a tab, and the console switches to it once per visit
const withViews = await S(async () => (await import('./src/ui/progress.js')).campaign.jobs.find((j) => j.views && j.views.length && j.solutions && j.solutions.intended && j.chapter === 99 || (j.views && j.views.length && j.solutions && j.solutions.intended))?.id);
if (withViews) {
  await t.job(withViews);
  ok(await count('[data-lower=pic]') === 1, `${withViews}: a picture tab`);
  await t.solve(); await run();
  eq(await S(() => window.__app.screen.lower), 'pic', 'the first Run with data switches to the picture');
  await page.click('[data-lower=tape]'); await wait(80);
  await page.click('[data-act=reset]'); await wait(80);
  await run();
  eq(await S(() => window.__app.screen.lower), 'tape', 'but only once per visit');
}

// ---- Next job, and the end of a track
await t.job(ids[0]);
await t.solve(); await run();
await page.click('[data-next-job]'); await wait(300);
eq(await S(() => window.__app.screen.job.id), ids[1], 'Next job opens the next one');
const lastOfTrack = await S(async () => { const P = await import('./src/ui/progress.js'); const s = P.scopes()[1]; return s ? P.scopeJobs(s).at(-1).id : null; });
if (lastOfTrack) {
  await S(async (id) => { const P = await import('./src/ui/progress.js'); const store = await import('./src/ui/store.js'); for (const j of P.scopeJobs(P.scopeOf(P.campaign.byId.get(id)))) if (j.id !== id) store.markSolved(j.id); }, lastOfTrack);
  await t.job(lastOfTrack);
  await t.solve(); await run();
  ok(await count('[data-board]') === 1 && await count('[data-next-job]') === 0, 'the last job of a track offers the board instead');
}

// ---- localStorage fills up after the game has opened: keep the edited source available
await t.job('add');
await S(async () => {
  const store = await import('./src/ui/store.js');
  await store.flush();
  // Fill this throwaway origin to within a few KiB of Chromium's quota.
  for (const size of [1_000_000, 100_000, 10_000]) {
    const chunk = 'x'.repeat(size);
    for (let i = 0; i < 10; i++) {
      try { localStorage.setItem(`padding-${size}-${i}`, chunk); }
      catch (e) { if (e.name !== 'QuotaExceededError') throw e; break; }
    }
  }
  store.setSlotSource('add', 2, 'add', '# my unsaved program\n' + ' '.repeat(20_000));
  await store.flush();
});
const notice = page.locator('.save-notice');
ok(await notice.isVisible(), 'a failed write shows the save notice');
await page.click('[data-nav=jobs]');
await page.waitForSelector('.chpane');
ok(await notice.isVisible(), 'the notice stays on screen when leaving the job');
const [download] = await Promise.all([page.waitForEvent('download'), notice.getByRole('button', { name: 'Export save' }).click()]);
const chunks = [];
for await (const chunk of await download.createReadStream()) chunks.push(chunk);
const exported = JSON.parse(Buffer.concat(chunks).toString());
ok(exported.jobs.add.slots[2].sources.add === '# my unsaved program\n' + ' '.repeat(20_000), 'Export save downloads the current program after a failed write');
await notice.getByRole('button', { name: 'Dismiss' }).click();
ok(!(await notice.isVisible()), 'the player can dismiss the save notice');

await t.done();
