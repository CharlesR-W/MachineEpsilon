import { open, setCode } from './lib.mjs';
const { browser, page, shot, text } = await open();
await page.getByText(/^total$/i).first().click(); await page.waitForTimeout(600);
console.log(await page.evaluate(()=>location.hash));
await page.getByRole('button',{name:/requisition/i}).click(); await page.waitForTimeout(400);
await shot('16-requisition-dialog');
console.log((await text()).split('VERIFYF9').slice(-1)[0]);
await browser.close();
