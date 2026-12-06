// ui-peek.mjs — quick screenshots for development: title, board, a job, a run.
//   node scripts/ui-peek.mjs <outDir> [job-id] [fixture]
import { start } from './ui-lib.mjs';
const [outDir, jobId, fx] = process.argv.slice(2);
const t = await start({ outDir, theme: process.env.THEME || 'light', width: +(process.env.W || 1366), height: +(process.env.H || 768) });
const fixture = fx === 'fixture';
await t.open('', { fixture }); await t.clearSave(); await t.open('', { fixture });
await t.shot('title');
await t.page.evaluate(() => window.__app.openBoard()); await t.wait(400);
await t.shot('board');
const id = jobId || await t.S(async () => (await import('./src/ui/progress.js')).campaign.order[0]);
await t.job(id); await t.wait(300);
await t.shot('job');
await t.done();
