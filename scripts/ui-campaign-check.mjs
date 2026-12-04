// Plays the whole campaign through the UI from a fresh profile, with each job's intended
// solution. On the way it checks which controls are on screen at the milestones of the unlock
// schedule (ONBOARDING §2: 0.0, 0.1, 0.4, 1.1, 1.3, 1.6, Chapter 2, Chapter 3), that an
// earlier job keeps the controls already earned, and at the end that pinning a new version of
// a library routine marks the jobs that call it for checking again.
//   node scripts/ui-campaign-check.mjs [outDir]     (a few screenshots; default: none)
import { start } from './ui-lib.mjs';

const t = await start({ outDir: process.argv[2] || null });
const { page, ok, eq, S, wait } = t;
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const text = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent : null; }, sel);

// Controls with an element on the job screen, by data-ui id. `deck-load` has no element of its own.
const DOM = ['decks', 'hints', 'jobs', 'step', 'tape', 'drift', 'error', 'cycles', 'figures', 'fast', 'slots', 'immediate', 'log'];
// What must have appeared by the time each milestone job is open (cumulative).
const MILESTONES = [
  ['add', '0.0', []],
  ['total', '0.1', ['decks', 'hints', 'jobs', 'manual', 'skip']],
  ['small-difference', '0.4', ['step', 'tape', 'deck-load', 'drift', 'error']],
  ['triangle', '1.1', ['cycles', 'library', 'mask']],
  ['eliminate', '1.3', ['figures', 'fast', 'callable', 'call-line', 'board-lines']],
  ['standing-order', '1.6', ['breakpoints', 'slots', 'immediate', 'log', 'tabs', 'int-arrays']],
  ['band', 'Chapter 2', []],
  ['residue', 'Chapter 3', []],
];
const EVENT_IDS = ['zoom', 'pin', 'natives'];        // unlocked by what happens, not by the schedule

/** Compare what is on screen with what the schedule says for the job that is open. */
async function checkVisibility(label, expected) {
  const state = await S(async () => {
    const P = await import('./src/ui/progress.js');
    const { UI_IDS, ALWAYS_VISIBLE } = await import('./src/ui/unlocks.js');
    return { visible: UI_IDS.filter((id) => P.visible(id) && !ALWAYS_VISIBLE.includes(id)), always: [...ALWAYS_VISIBLE] };
  });
  const want = new Set(expected);
  const scheduled = state.visible.filter((id) => !EVENT_IDS.includes(id));
  eq([...scheduled].sort(), [...want].sort(), `${label}: the unlocked controls are exactly those of the schedule`);
  for (const id of state.always) if (id !== 'notes') ok(await t.shown(id), `${label}: ${id} is on screen`);
  const wrong = [];
  for (const id of DOM) {
    const shown = await t.shown(id);
    const applies = id !== 'hints' || await S(() => (window.__app.screen.job.hints || []).length > 0);
    if (shown !== (want.has(id) && applies)) wrong.push(`${id} ${shown ? 'shown' : 'hidden'}`);
  }
  eq(wrong, [], `${label}: gated controls drawn or hidden as scheduled`);
  eq(await count('.decklist li.can') > 0, want.has('deck-load'), `${label}: decks ${want.has('deck-load') ? 'can' : 'cannot yet'} be clicked to load them`);
}

async function runAndWait() {
  const fast = await t.shown('fast');
  if (!fast) await S(() => { window.__app.screen.speed = 9; });
  await page.keyboard.press(fast ? 'F6' : 'F5');
  await wait(50);
  await t.idle(180000);
  await wait(120);
}

// ---- every job is open from the start: a fresh profile goes straight to 6.6
await t.open('');
await t.clearSave();
await t.open('#job/conjugate');
eq(await S(() => window.__app.screen.job && window.__app.screen.job.id), 'conjugate', 'fresh profile: 6.6 CONJUGATE opens directly');
{
  const call = await S(async () => {
    const P = await import('./src/ui/progress.js'), { signature } = await import('./src/engine/index.js');
    const job = window.__app.screen.job, name = job.library[0], owner = P.campaign.exporter.get(name);
    // a call as the order code writes it: the def line's parameters, and a variable for each result
    const sig = signature(owner, name), targets = sig.results.map((r, k) => `t${k}`).join(', ');
    return { name, owner: P.jobNo(owner), text: `${targets ? `${targets} = ` : ''}${name}(${sig.params.map((q) => q.name).join(', ')})\n` };
  });
  await t.program(call.text);
  const sess = await S(() => { const s = window.__app.screen.session; return { errors: s.errors.map((e) => e.message), used: s.libraryUsed }; });
  ok(sess.errors.length === 0 && sess.used.includes(call.name), `fresh profile: a call to ${call.name} (from unsolved ${call.owner}) compiles against the Bureau's routine${sess.errors.length ? `: ${sess.errors[0]}` : ''}`);
  ok(new RegExp(`Bureau routine: you have not solved ${call.owner.replace('.', '\\.')}`).test(await text('.jobcard .lib') || ''), 'the card says whose routine stands in');
  ok(await t.shown('decks') && await t.shown('fast') && await t.shown('drift') && await t.shown('immediate'), '6.6 opened first: the controls scheduled up to it are shown');
  ok(await count('.notes [data-unlock]') <= 2 && await count('.notes [data-ui-fold="unlocks"]') === 1, 'their notes come two at a time, the rest folded');
  await S(() => window.__app.openBoard());
  await page.waitForSelector('.board');
  ok(await count('.board .chapter') === await S(async () => (await import('./src/ui/progress.js')).campaign.chapters.length) && await count('.board [data-state="locked"]') === 0, 'board: every chapter is shown and no job is locked');
  eq(await S(() => document.querySelector('.board .next')?.dataset.job), await S(async () => (await import('./src/ui/progress.js')).campaign.order[0]), 'board: the recommended job is the first unsolved one in order');
  await t.shot('campaign-board-fresh-all-open');
}

await t.clearSave();
await t.open('');
await page.click('[data-title="start"]');
await page.waitForSelector('.jobscreen .CodeMirror');

const ids = await S(async () => (await import('./src/ui/progress.js')).campaign.order);
const expected = [];
let stage = 0;
for (const id of ids) {
  await t.job(id);
  const m = MILESTONES.findIndex(([job]) => job === id);
  if (m >= 0) {
    for (let k = 0; k <= m; k++) for (const u of MILESTONES[k][2]) if (!expected.includes(u)) expected.push(u);
    // a milestone job missing from this build of the campaign (0.0 ADD is added separately) is skipped
    stage = m;
    await checkVisibility(`${MILESTONES[m][1]} ${id}`, expected);
    if (id === 'total') {
      ok(await count('.notes [data-unlock="decks"]') === 1 && await count('.notes [data-unlock]') <= 2, '0.1: the new controls have their notes under "New in this job"');
      ok(await count('.coach:not([hidden])') === 1, '0.1: one coach mark');
    }
    await t.shot(`campaign-${MILESTONES[m][1].replace(/\W+/g, '-')}-${id}`);
  }
  await t.solve();
  await runAndWait();
  const stamp = await text('.result-panel:not([hidden]) .stamp');
  ok(/ACCEPTED/.test(stamp || ''), `${id}: intended solution accepted through the UI${stamp ? '' : ` (${(await t.status()).text})`}`);
  if (id === 'eliminate') {
    // going back keeps what has been earned (ONBOARDING §2.1)
    await t.job(ids.includes('total') ? 'total' : ids[0]);
    await checkVisibility('back at 0.1 after 1.3', expected);
  }
  if (id === 'mirror') await t.shot('campaign-mirror-accepted');
}
ok(stage === MILESTONES.length - 1, 'every milestone of the schedule was reached');

// ---- pin a different (still correct) version of backsolve from slot B
const triId = await S(async () => { const P = await import('./src/ui/progress.js'); return P.campaign.exporter.get('backsolve')?.id; });
if (ok(!!triId, 'a job exports backsolve')) {
  await t.job(triId);
  await page.click('.topbar .slots .seg button:nth-child(2)');
  await wait(250);
  const src = await t.solution();
  await t.program(`# slot B variant\n${src.backsolve}`);
  await runAndWait();
  ok(/ACCEPTED/.test(await text('.result-panel:not([hidden]) .stamp') || ''), 'slot B: accepted');
  ok(await count('.result-panel .pinbox [data-ui="pin"], .result-panel .pinbox') >= 1, 'the result panel offers to pin the new version');
  ok(await count('.result-panel table') === 1, 'and compares it with the version in the library');
  await t.shot('campaign-pin-offer');
  await page.click('.result-panel .pinbox button');
  await wait(300);
  await S(() => window.__app.openBoard());
  await page.waitForSelector('.board');
  await wait(300);
  const stale = await page.$$eval('.board [data-state="stale"]', (els) => els.map((e) => e.dataset.job));
  ok(stale.length > 0, `jobs that call backsolve are marked for checking again (${stale.join(', ')})`);
  ok(/Check again/i.test(await text('.board-head .key') || ''), 'the board legend explains the mark');
  await page.hover(`.board [data-job="${stale[0]}"]`);
  await wait(150);
  ok(await count('.board .feeds') >= 1, 'pointing at a job tints the jobs whose routines it calls');
  await t.shot('campaign-board-stale');
}
await t.done();
