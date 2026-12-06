// ui-shots.mjs — screenshots of the main screens, for review (PLAN §2.3–2.5).
//   node scripts/ui-shots.mjs [outDir]          (default docs/redesign/shots; 1366 × 768, light, then the job in dark)
import { start } from './ui-lib.mjs';

const outDir = process.argv[2] || 'docs/redesign/shots';
const JOB = 'eliminate', BP_LINE = 5;      // line 5 of the intended solution: A[i, j] = A[i, j] - m * A[k, j]
const t = await start({ outDir, theme: 'light', width: +(process.env.W || 1366), height: +(process.env.H || 768) });
const run = async () => { await t.page.click('[data-act=run]'); await t.wait(100); await t.idle(); await t.wait(200); };

await t.open(); await t.clearSave(); await t.open();
await t.shot('1-title');
await t.page.click('[data-title=start]'); await t.wait(300);
await t.S(() => window.__app.openBoard()); await t.wait(300);
await t.page.click('.chlist [data-chapter="1"]'); await t.wait(200);
await t.shot('2-board');

await t.job(JOB);
await t.shot('3-job-fresh');
const sols = await t.S(() => Object.fromEntries(Object.entries(window.__app.screen.job.solutions).map(([k, s]) => [k, s.sources])));
const failing = Object.entries(sols).find(([k]) => k !== 'intended' && /forget/.test(k)) || Object.entries(sols).find(([k]) => k !== 'intended');
for (const [r, text] of Object.entries(failing[1])) await t.program(text, r);
await run();
t.ok(await t.S(() => document.querySelector('.outcome').classList.contains('fail')), 'a wrong program fails a test');
await t.shot('5-job-failed');

for (const [r, text] of Object.entries(sols.intended)) await t.program(text, r);
await run();
t.ok(await t.S(() => document.querySelector('.outcome').classList.contains('ok')), 'the intended program is accepted');
await t.shot('6-job-accepted');

await t.S((l) => { const s = window.__app.screen; s.editor.toggleBp(l); }, BP_LINE);
await run();
t.ok(await t.S(() => window.__app.screen.paused), 'Run stops at the breakpoint');
await t.shot('4-job-paused');

await t.page.click('[data-lower=lib]'); await t.wait(150);
await t.shot('7-library');
await t.page.keyboard.press('F1'); await t.wait(300);
await t.shot('8-manual');
await t.page.keyboard.press('Escape'); await t.wait(150);

await t.page.emulateMedia({ colorScheme: 'dark' });
await t.open(`#job/${JOB}`); await t.job(JOB); await t.wait(300);
await t.shot('9-job-dark');
await t.done();
