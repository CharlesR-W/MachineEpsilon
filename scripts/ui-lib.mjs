// ui-lib.mjs — shared by the scripts/ui-*.mjs checks: a throwaway static file server for this
// folder (started and stopped inside the script; nothing is left running), headless Chromium,
// and small helpers for driving the page.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

/**
 * The page's query for a game: `typed` (the old game, which every existing check drives) unless
 * `frames`; `fixture` and `demo` load the test or demonstration jobs (both are typed games).
 */
export function gameQuery({ fixture = false, demo = false, frames = false } = {}) {
  const q = [fixture ? 'fixture' : demo ? 'demo' : null, frames ? 'frames' : 'typed'].filter(Boolean);
  return `?${q.join('&')}`;
}

/**
 * Serve ROOT on a free local port. Returns { base, close }.
 * The checks were written for the typed game, and some open pages by hand (`base + 'index.html#job/x'`):
 * a request for the game without `typed` or `frames` in its query is redirected to the same address
 * with `typed` added (the browser keeps the #hash across the redirect). `?frames` opens the Frames game.
 */
export async function serve() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const path = decodeURIComponent(url.pathname);
      if ((path === '/' || path === '/index.html') && !url.searchParams.has('typed') && !url.searchParams.has('frames')) {
        url.searchParams.append('typed', '');
        res.writeHead(302, { location: `${url.pathname}?${url.searchParams.toString().replace(/=(?=&|$)/g, '')}`, 'cache-control': 'no-store' });
        res.end();
        return;
      }
      const file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
      if (file !== ROOT && !file.startsWith(ROOT + sep)) throw new Error('outside the folder');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { base: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((ok) => server.close(ok)) };
}

/**
 * Start the server and a browser page. Returns helpers; call done() at the end (it closes
 * everything and exits non-zero when an expectation failed or the page logged an error).
 */
export async function start({ width = 1366, height = 768, outDir = null, theme = 'light' } = {}) {
  const srv = await serve();
  const out = outDir ? resolve(ROOT, outDir) : null;
  if (out) mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true });
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let failed = 0;
  const t = {
    base: srv.base, page, ctx, errors,
    ok(cond, what) { console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; return !!cond; },
    eq(got, want, what) { const same = JSON.stringify(got) === JSON.stringify(want); return t.ok(same, same ? what : `${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); },
    S: (fn, arg) => page.evaluate(fn, arg),
    wait: (ms) => page.waitForTimeout(ms),
    shot: async (name, size) => {
      if (!out) return;
      if (size) await page.setViewportSize(size);
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(out, `${name}.png`) });
    },
    /** The address of the game at a hash: the typed game unless `frames`; `fixture`, `demo` as in open(). */
    url: (hash = '', opts = {}) => `${srv.base}index.html${gameQuery(opts)}${hash}`,
    /**
     * Open the game at a hash and wait for the screen. The typed game by default (every older check);
     * `frames: true` opens the Frames game; `fixture` loads the test jobs, `demo` the demonstration jobs.
     */
    async open(hash = '', opts = {}) {
      await page.goto(t.url(hash, opts));
      await page.waitForFunction(() => window.__app && window.__app.screen, null, { timeout: 15000 });
      await page.waitForTimeout(250);
    },
    /** Go to a job in the loaded page (a job already open is left as it is). */
    async job(id) {
      if (await page.evaluate((j) => !!(window.__app.screen && window.__app.screen.job && window.__app.screen.job.id === j), id)) return;
      await page.evaluate((j) => window.__app.openJob(j), id);
      await page.waitForFunction((j) => window.__app.screen && window.__app.screen.job && window.__app.screen.job.id === j, id, { timeout: 10000 });
      await page.waitForTimeout(200);
    },
    /** Replace the program in the editor (typing would auto-indent) and wait for the compile. */
    async program(text, routine = null) {
      await page.evaluate(([txt, r]) => { const s = window.__app.screen; if (r) { s.editor.show(r); s.renderTabs(); } s.editor.cm.setValue(txt); }, [text, routine]);
      await page.waitForTimeout(450);
    },
    /** The reference solution of the open job, from its `solutions`. */
    solution: () => page.evaluate(() => { const j = window.__app.screen.job; const s = j.solutions && (j.solutions.intended || Object.values(j.solutions).find((x) => x.expect === 'pass')); return s ? s.sources : null; }),
    async solve() {
      const src = await t.solution();
      for (const [r, text] of Object.entries(src)) await t.program(text, r);
    },
    idle: (ms = 60000) => page.waitForFunction(() => window.__app.screen.mode === 'idle' && !window.__app.screen.seeker, null, { timeout: ms }),
    /** The line beside Run: { kind: 'ok' | 'fail' | 'over' | 'paused' | '', text }. */
    outcome: () => page.evaluate(() => { const el = document.querySelector('.outcome'); return { kind: el.className.replace('outcome', '').trim(), text: el.textContent.trim() }; }),
    clearSave: () => page.evaluate(() => { localStorage.clear(); }),
    async done() {
      for (const e of errors) console.log('page error:', e);
      await browser.close();
      await srv.close();
      const bad = failed + errors.length;
      console.log(bad ? `\n${failed} failed expectation(s), ${errors.length} page error(s)` : '\nall checks passed');
      process.exit(bad ? 1 : 0);
    },
  };
  return t;
}
