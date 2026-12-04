import { open } from './lib.mjs';
import { writeFileSync } from 'node:fs';
const W = +(process.env.W||1366), H = +(process.env.H||768);
const { browser, page, shot, text } = await open(W,H);
const chart = async () => { await page.evaluate(()=>{location.hash='';}); await page.waitForTimeout(500);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await shot('chart-bulletin-'+(await page.evaluate(()=>document.querySelector('.overlay, dialog, .modal')?.innerText.slice(0,40).replace(/\W+/g,'_')))); await n.click(); await page.waitForTimeout(300);} };
const openJob = async (t) => { await chart(); await page.getByText(new RegExp('^'+t+'$','i')).first().click(); await page.waitForTimeout(800);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await shot('bulletin-'+t.replace(/ /g,'_')); writeFileSync(`/tmp/claude-1000/me-bulletin-${t}.txt`, await text()); await n.click(); await page.waitForTimeout(300);} };
const req = async (t) => { await openJob(t); await page.getByRole('button',{name:/requisition/i}).click(); await page.waitForTimeout(300);
  await page.getByRole('button',{name:/^requisition$/i}).click(); await page.waitForTimeout(500); };
const capture = async (t, tag) => { await openJob(t); await shot(tag); if (W===1366) writeFileSync(`/tmp/claude-1000/me-${tag}.txt`, await text());
  // open all memos
  for (let i=1;i<=6;i++){ const m = page.getByText(new RegExp('^Memo '+i+'$')); if (await m.count()) { await m.first().click(); await page.waitForTimeout(150);} }
  if (W===1366) writeFileSync(`/tmp/claude-1000/me-${tag}-memos.txt`, await text());
};
for (const t of ['total','product','table']) await req(t);
await capture('small difference','20-job04');
await req('small difference');
await chart(); await shot('21-chart-after-ch0');
await capture('triangle','22-job11');
for (const t of ['triangle','lower','eliminate','zero']) await req(t);
await capture('small pivot','23-job15');
await page.mouse.move(683, 300); await page.keyboard.press('v');
await page.waitForTimeout(200);
await page.keyboard.press('F10'); await page.waitForTimeout(300);
await shot('24-job15-afterstep');
await browser.close();
