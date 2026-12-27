// The targets, hints and player text of the ch06 Frames jobs (src/frames/chapters/ch06.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, judge } from '../src/frames/jobs.js';
import { offeredOf, tilesEarned } from '../src/frames/tiles.js';

const CH6 = JOBS.filter((j) => j.chapter === 6 && !j.hidden);
const VIEWS = ['tape', 'drift'];
const FUNCS = ['abs', 'sign', 'sqrt', 'wide', 'max', 'argmax', 'norm', 'first', 'identity', 'swaprows', 'rotaterows', 'rotatecols'];
const PARTS = /\b([A-Za-z]\w*)\.(here|above|below|left|right|aboveLeft|aboveRight|belowLeft|belowRight|hereBelow|hereAbove|hereLeft|hereRight)\b/g;
const TILES = [...new Set(JOBS.flatMap(tilesEarned))];
const named = (text, name) => (/[A-Z]/.test(name) || ['sqrt', 'argmax', 'backsolve', 'sor', 'pcg'].includes(name)
  ? new RegExp(`\\b${name}\\b`) : new RegExp(`\\b${name}\\(`)).test(text); // names that are also English words count as calls only

const texts = (j) => [['task', j.task], ['does', j.does], ['fresh', j.fresh], ['accept', j.accept], ...j.hints.map((h, i) => [`hint ${i + 1}`, h])].filter(([, t]) => t);

/** The names a text mentions and the job's palette does not hold. */
function notOffered(job, text) {
  const off = offeredOf(job, JOBS), out = [];
  const own = new Set(tilesEarned(job)), arrays = new Set(job.params.map((q) => q.name));
  for (const f of FUNCS) if (named(text, f) && !off.funcs.includes(f)) out.push(f);
  for (const t of TILES) if (named(text, t) && !off.tiles.includes(t) && !own.has(t) && !job.natives?.[t]) out.push(t);
  for (const [whole, name] of text.matchAll(PARTS)) if (!arrays.has(name)) out.push(whole);
  if (text.includes('stop if') && !off.funcs.includes('stop if') && !off.signs.includes('stop if')) out.push('stop if');
  for (const s of ['+=', '-=', '*=', '/=']) if (text.replaceAll('−', '-').replaceAll('×', '*').includes(s) && !off.signs.includes(s)) out.push(s);
  if (off.disabled.includes('/') && / \/ /.test(text)) out.push('/');
  return out;
}

test('the chapter has its seven jobs on show', () => assert.equal(CH6.length, 7));

for (const job of CH6) {
  test(`${job.title}: par is present and the reference reaches it`, () => {
    for (const k of ['cycles', 'size', 'error']) assert.ok(Number.isFinite(job.par?.[k]) && job.par[k] > 0, `par.${k}`);
    const v = judge(job, job.reference);
    assert.equal(v.ok, true, v.message);
    for (const [k, got] of [['cycles', v.time], ['size', v.size], ['error', v.error]]) assert.ok(got <= job.par[k], `${k}: ${got} is over the target ${job.par[k]}`);
  });

  test(`${job.title}: hints and text`, () => {
    assert.ok(job.hints.length === 2 || job.hints.length === 3);
    for (const h of job.hints) assert.ok(typeof h === 'string' && h.trim() && h.length < 400, `${h.length} characters: ${h}`);
    for (const k of ['task', 'does', 'accept', 'earns']) assert.ok(typeof job[k] === 'string' && job[k].trim(), k);
    assert.ok(Array.isArray(job.views) && job.views.every((v) => VIEWS.includes(v)));
    for (const [where, text] of texts(job)) {
      assert.deepEqual(notOffered(job, text), [], `${where} names what the palette does not hold`);
      assert.doesNotMatch(text, / \* |<=|ᵀ'|[a-z]'\s*[*·]/, `${where}: signs as the screen shows them`);
    }
  });
}

test('the first job says what sparse means and what A × u costs; the sweep jobs say why backsolve is supplied', () => {
  const by = Object.fromEntries(CH6.map((j) => [j.id, j]));
  assert.match(by.relax.fresh, /sparse.*9 cycles a row.*287 cycles a row/s);
  for (const id of ['in-place', 'overshoot']) {
    assert.match(by[id].fresh, /supplie[sd].*in place of yours.*1,104.*21,169/s, id);
    assert.match(by[id].task, /Division is switched off/, id);
  }
});

test('the check on names finds a name the palette does not hold', () => {
  const relax = CH6.find((j) => j.id === 'relax'), inPlace = CH6.find((j) => j.id === 'in-place');
  assert.deepEqual(notOffered(relax, 'call backsolve(A, r, d), then solve(S, g, c)').sort(), ['backsolve', 'solve']);
  assert.deepEqual(notOffered(inPlace, 'u += r / 4'), ['/']);
  assert.deepEqual(notOffered(inPlace, 'backsolve(A, r, d)'), []);
});
