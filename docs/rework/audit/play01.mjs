import { open, setCode } from './lib.mjs';
const W = +(process.env.W||1366), H = +(process.env.H||768);
const { browser, page, shot, text } = await open(W,H);
const status = async (label) => { const t = await page.evaluate(() => { const q = s => [...document.querySelectorAll(s)].map(e=>e.innerText.replace(/\s+/g,' ')).join(' | '); return 'MSG: '+q('.why, .status, .error, .diag, .lint')+'\nBOTTOM: '+ (document.body.innerText.split('VERIFY')[0].split('×').slice(-1)[0].replace(/\s+/g,' ').slice(-300)); }); console.log(`== ${label}\n${t}`); };
await page.getByText(/^total$/i).first().click(); await page.waitForTimeout(800);
// Attempt 1: python habit
await setCode(page, 'for i in range(n):\n    s += v[i]\n'); await page.waitForTimeout(500);
await shot('10-play01-python-syntax'); await status('python');
// Attempt 2: first-figure-only
await setCode(page, 's = v[1] + v[2] + v[3] + v[4]\n'); await page.waitForTimeout(400);
await page.keyboard.press('F9'); await page.waitForTimeout(2500);
await shot('11-play01-hardcoded-verify'); await status('hardcoded verify');
console.log((await text()).split('VERIFY').slice(-1)[0].slice(0,1500));
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
// Attempt 3: forgot init
await setCode(page, 'for i = 1 to n\n  s = s + v[i]\n'); await page.waitForTimeout(400);
await page.click('.CodeMirror-lines', {position:{x:5,y:5}}).catch(()=>{});
await page.keyboard.press('F10'); await page.waitForTimeout(400); await page.keyboard.press('F10'); await page.waitForTimeout(400);
await shot('12-play01-unassigned'); await status('unassigned');
// Attempt 4: correct
await setCode(page, 's = 0\nfor i = 1 to n\n  s = s + v[i]\n'); await page.waitForTimeout(400);
for (let k=0;k<5;k++){ await page.keyboard.press('F10'); await page.waitForTimeout(250); }
await shot('13-play01-stepping'); await status('stepping');
await page.keyboard.press('F5'); await page.waitForTimeout(3000);
await shot('14-play01-run-done'); await status('run');
await page.keyboard.press('F9'); await page.waitForTimeout(3000);
await shot('15-play01-verify'); 
console.log('VERIFY TEXT:\n'+(await text()).split('VERIFYF9').slice(-1)[0].slice(0,2500));
await browser.close();
