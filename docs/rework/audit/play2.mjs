import { open, setCode } from './lib.mjs';
const { browser, page, shot, text } = await open();
const chart = async () => { await page.evaluate(()=>{location.hash='';}); await page.waitForTimeout(500);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await n.click(); await page.waitForTimeout(300);} };
const openJob = async (t) => { await chart(); await page.getByText(new RegExp('^'+t+'$','i')).first().click(); await page.waitForTimeout(800);
  const n = page.getByRole('button',{name:/noted/i}); if (await n.count()) { await n.click(); await page.waitForTimeout(300);} };
const req = async (t) => { await openJob(t); await page.getByRole('button',{name:/requisition/i}).click(); await page.waitForTimeout(300);
  await page.getByRole('button',{name:/^requisition$/i}).click(); await page.waitForTimeout(500); };
const memos = async () => { const n = await page.locator('.memo-head').count(); for (let i=0;i<n;i++){ await page.locator('.memo-head').nth(i).click(); await page.waitForTimeout(150);} 
  const t = await text(); console.log(t.slice(t.indexOf('MEMOS FROM'), t.indexOf('Stuck?'))); };
const bottom = async () => console.log('BOTTOM:', (await text()).split('VERIFYF9')[0].split('↺RESETF8').slice(-1)[0].replace(/\s+/g,' '));
for (const t of ['total','product','table']) await req(t);
await openJob('small difference'); console.log('== 0.4'); await memos();
await setCode(page, 'e = sqrt(x * x + 1) - x\n'); await page.waitForTimeout(300);
await page.keyboard.press('F9'); await page.waitForTimeout(2500); await shot('30-job04-naive-verify');
console.log((await text()).split('VERIFYF9').slice(-1)[0].slice(0,1800));
await page.getByRole('button',{name:/watch it/i}).click().catch(()=>console.log('no watch btn')); await page.waitForTimeout(500);
for (let k=0;k<6;k++){ await page.keyboard.press('F10'); await page.waitForTimeout(200);} 
await page.mouse.click(1100,300); await page.keyboard.press('d'); await page.waitForTimeout(300);
await shot('31-job04-naive-watch-drift'); await bottom();
console.log((await text()).match(/TAPE[\s\S]*?›/)?.[0]);
await req('small difference');
await openJob('triangle'); console.log('== 1.1'); await memos();
for (const t of ['triangle','lower','eliminate','zero']) await req(t);
await openJob('small pivot'); console.log('== 1.5'); await memos();
const naive = `for k = 1 to n - 1
  for i = k + 1 to n
    m = A[i, k] / A[k, k]
    for j = k to n
      A[i, j] = A[i, j] - m * A[k, j]
    b[i] = b[i] - m * b[k]
backsolve(A, b, x)
`;
await setCode(page, naive); await page.waitForTimeout(300);
await page.keyboard.press('F9'); await page.waitForTimeout(3000); await shot('32-job15-naive-verify');
console.log((await text()).split('VERIFYF9').slice(-1)[0].slice(0,1800));
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
await page.keyboard.press('1'); await page.keyboard.press('F6'); await page.waitForTimeout(1500);
await page.mouse.click(1100,300); await page.keyboard.press('d'); await page.waitForTimeout(400);
await shot('33-job15-naive-drift'); await bottom();
await page.keyboard.press('l'); await page.waitForTimeout(300); await shot('34-job15-naive-log');
await browser.close();
