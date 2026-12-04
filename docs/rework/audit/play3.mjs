import { open, setCode } from './lib.mjs';
const W = +(process.env.W||1366), H = +(process.env.H||768);
const { browser, page, shot, text } = await open(W,H);
const chart = async () => { await page.evaluate(()=>{location.hash='';}); await page.waitForTimeout(500);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await n.click(); await page.waitForTimeout(300);} };
const openJob = async (t) => { await chart(); await page.getByText(new RegExp('^'+t+'$','i')).first().click(); await page.waitForTimeout(800);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await n.click(); await page.waitForTimeout(300);} };
const req = async (t) => { await openJob(t); await page.getByRole('button',{name:/requisition/i}).click(); await page.waitForTimeout(300);
  await page.getByRole('button',{name:/^requisition$/i}).click(); await page.waitForTimeout(500); };
const btn = (re) => page.getByRole('button',{name:re}).first().click();
for (const t of ['total','product','table']) await req(t);
await openJob('small difference');
await setCode(page, 'e = sqrt(x * x + 1) - x\n'); await page.waitForTimeout(300);
await page.locator('.deck-light').nth(2).click(); await page.waitForTimeout(300);
for (let k=0;k<2;k++){ await btn(/step/i); await page.waitForTimeout(300);} 
await btn(/^drift/i); await page.waitForTimeout(300);
await shot('35-job04-naive-stepped-drift');
console.log((await text()).match(/TAPE[\s\S]*?›/)?.[0]);
console.log('BOTTOM:', (await text()).split('VERIFYF9')[0].split('↺RESETF8').slice(-1)[0].replace(/\s+/g,' '));
await req('small difference');
for (const t of ['triangle','lower','eliminate','zero']) await req(t);
await openJob('small pivot');
await setCode(page, `for k = 1 to n - 1
  for i = k + 1 to n
    m = A[i, k] / A[k, k]
    for j = k to n
      A[i, j] = A[i, j] - m * A[k, j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`); await page.waitForTimeout(300);
await btn(/fast/i); await page.waitForTimeout(1500);
await btn(/^drift/i); await page.waitForTimeout(300); await shot('36-job15-naive-drift');
console.log('BOTTOM:', (await text()).split('VERIFYF9')[0].split('↺RESETF8').slice(-1)[0].replace(/\s+/g,' '));
await btn(/^log/i); await page.waitForTimeout(300); await shot('37-job15-naive-log');
await page.locator('.deck-light').nth(5).click(); await page.waitForTimeout(300);
await btn(/fast/i); await page.waitForTimeout(1500); await btn(/^drift/i); await shot('38-job15-survey-drift');
await page.locator('.CodeMirror').click(); await page.keyboard.press('End'); await page.keyboard.press('d'); await page.waitForTimeout(200);
console.log('typed d in editor -> view now', await page.evaluate(()=>[...document.querySelectorAll('button.on')].map(b=>b.innerText).join(',')));
await browser.close();
