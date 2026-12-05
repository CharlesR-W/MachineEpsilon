// Track 10 · The drum: what the cards promise about the decks, what the memos say the store
// picture shows, the library edge to `eight`, and the claims about digits and the views.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob, ref } from '../src/engine/index.js';
import { jobs as ALL } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { MANUAL_SECTION_IDS } from '../src/ui/manual-sections.js';
import { checkPlayerText, calls } from './helpers-ch04.js';
import {
  jobs as CH10, chapter, growth, bureauEliminationError, bureauSweepError, backwardError,
} from '../src/jobs/ch10-drum.js';

const byId = Object.fromEntries(CH10.map((j) => [j.id, j]));
const METHOD_NAMES = [/\bgram\b/i, /schmidt/i, /\bCGS/i, /\bMGS/i, /orthogonali[sz]/i, /\bblock(ed|ing)?\b/i, /\btil(e|es|ing)\b/i,
  /\bpanel/i, /\bstrips?\b/i, /cache/i, /\bBLAS/i, /LAPACK/i, /getrf/i, /crout/i, /(left|right)-looking/i, /loop (order|interchange)/i,
  /intensity/i, /\bLU\b/, /transpos/i];

/** Every text field of a card a player reads before acceptance (the accepted-panel note may name the method, EXPANSION §6 rule 5). */
const cardBefore = (brief) => ['ret', 'budget', 'given', 'accept', 'acceptPlain', 'note', 'from', 'body'].map((k) => brief[k] || '').join('\n');
const session = (job, sources = job.solutions.intended.sources) => new JobSession(job, sources, { library: referenceLibrary });
/** Runs one deck of a job with a listed solution and returns the finished run. */
function runDeck(job, label, deck) {
  const s = session(job, job.solutions[label].sources);
  const i = s.decks.findIndex((d) => d.name === deck);
  assert.ok(i >= 0, `${job.id}: no deck '${deck}'`);
  const run = s.startDeck(i, { tracing: false });
  run.run();
  return run;
}
/** Fetches of array `name` in a finished run: { lines, total, max, min } over its lines. */
function fetchesOf(run, name) {
  const st = run.store(), L = st.layout.find((l) => l.name === name);
  const f = Array.from(st.fetches.slice(L.base, L.base + L.lines));
  return { lines: L.lines, total: f.reduce((a, b) => a + b, 0), max: Math.max(...f), min: Math.min(...f), f };
}

test('Track 10: no method named in a title, card (before acceptance), syntax box, tip or early memo', () => {
  for (const job of CH10) for (const re of METHOD_NAMES) {
    assert.ok(!re.test(job.title) && !re.test(cardBefore(job.brief)), `${job.id}: title or card names ${re}`);
    job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
  }
  for (const re of METHOD_NAMES) assert.ok(!re.test(chapter.intro), `intro names ${re}`);
});

test('Track 10: player text (deck names, acceptPlain, notes, syntax compiles, method names)', () => checkPlayerText(CH10, METHOD_NAMES));

test('Track 10: notes follow INTERFACES §2 (unique syntax ids, never an answer)', () => {
  const ids = new Set(ALL.filter((j) => !CH10.includes(j)).flatMap((j) => (j.notes?.syntax || []).map((s) => s.id)));
  for (const job of CH10) {
    for (const item of job.notes?.syntax || []) {
      assert.ok(!ids.has(item.id), `${job.id}: syntax id ${item.id} is taken`); ids.add(item.id);
      assert.ok(item.id.startsWith(`${job.id}:`), `${job.id}: syntax id ${item.id}`);
      assert.ok(MANUAL_SECTION_IDS.includes(item.manual), item.id);
      const routine = item.routine ?? job.routines[0].name;
      for (const sol of Object.values(job.solutions)) {
        if (sol.expect === 'pass') assert.notEqual(item.code.trim(), (sol.sources[routine] || '').trim(), `${item.id} is an answer`);
      }
    }
  }
  assert.ok(byId['rows-or-columns'].notes.syntax.some((s) => s.manual === 'timing'), 'the first job explains the drum');
});

test('Track 10: every job has the drum, the register limit, an allowance and a store picture', () => {
  for (const job of CH10) {
    assert.deepEqual(job.store, { lines: 32, words: 8, miss: 100 }, job.id);
    assert.equal(typeof job.allowance, 'function', job.id);
    assert.ok(job.views.some((v) => v.kind === 'store'), job.id);
    assert.ok(/16 names/.test(job.brief.budget) && /32 lines of 8 numbers/.test(job.brief.given), `${job.id}: the card states the rule`);
  }
  assert.deepEqual(chapter.after, [1]);
  assert.deepEqual(byId['channel-by-channel'].after, [4]);
});

// ---------------------------------------------------------------- decks lie in the stated families

const decksOf = (job) => session(job).decks;
const decimals = (x, d) => Math.abs(Math.round(x * 10 ** d) - x * 10 ** d) < 1e-6;

test('ROWS OR COLUMNS, TURN THE TABLE: sizes, two decimals, under 100', () => {
  for (const id of ['rows-or-columns', 'turn-the-table']) {
    for (const d of decksOf(byId[id])) {
      const A = d.inputs.A, m = A.length, n = A[0].length;
      assert.ok(m >= 1 && m <= 64 && n >= 1 && n <= (id === 'rows-or-columns' ? 24 : 64), `${id} '${d.name}': ${m} by ${n}`);
      for (const x of A.flat()) assert.ok(Math.abs(x) < 100 && decimals(x, 2), `${id} '${d.name}': ${x}`);
    }
  }
  // the ladder's first clue: the column walk passes the ledger that fits and fails the one that does not
  const r = runJob(byId['rows-or-columns'], byId['rows-or-columns'].solutions.naive.sources, { library: referenceLibrary });
  assert.equal(r.decks.find((d) => d.name === 'short ledger').ok, true);
  assert.equal(r.decks.find((d) => d.name === 'long ledger').overAllowance, true);
});

test('EIGHT FORECASTS, PRODUCT OF TABLES: sizes, two decimals, at most 10', () => {
  for (const id of ['eight-forecasts', 'product-of-tables']) {
    for (const d of decksOf(byId[id])) {
      const { n, k } = d.dims;
      assert.ok(n >= 1 && n <= 24, `${id} '${d.name}': n ${n}`);
      if (id === 'eight-forecasts') assert.ok(k >= 1 && k <= 8, `${id} '${d.name}': k ${k}`);
      for (const name of ['A', 'X', 'B']) for (const x of (d.inputs[name] || []).flat()) assert.ok(Math.abs(x) <= 10 && decimals(x, 2), `${id} '${d.name}': ${x}`);
    }
  }
});

test('THE FRAME: sizes, three decimals, and every random deck passes the screen the card states', () => {
  for (const d of decksOf(byId['the-frame'])) {
    const A = d.inputs.A, n = A.length;
    assert.ok(n >= 1 && n <= 32, d.name);
    for (const x of A.flat()) assert.ok(Math.abs(x) < 10 && (decimals(x, 3) || (d.name === 'tiny corner' && x === 0.0001)), `'${d.name}': ${x}`);
    if (d.name.startsWith('random') || /size/.test(d.name)) assert.ok(ref.cond1(A) < 1e4 && growth(A) <= 8, `'${d.name}': condition or growth`);
    assert.ok(bureauEliminationError(A) <= 0.5, `'${d.name}': the Bureau's elimination does not come within half the limit (the card says every matrix)`);
  }
});

test('CHANNEL BY CHANNEL: sizes, at most 10, independent channels, and every random deck passes the screen', () => {
  for (const d of decksOf(byId['channel-by-channel'])) {
    const { n, k } = d.dims;
    assert.ok(k >= 1 && k <= 16 && n >= k && n <= 128, d.name);
    assert.ok(d.A.flat().every((x) => Math.abs(x) <= 10 && (x === 0 || Math.abs(x) >= 1e-6)), d.name);
    const s = ref.singularValues(d.A);
    assert.ok(s[s.length - 1] > 1e-4 * s[0], `'${d.name}': channels not independent`);
    assert.ok(bureauSweepError(d.A) <= 0.5, `'${d.name}': screen (the card says every record)`);
  }
});

// ---------------------------------------------------------------- what the memos say the picture shows

test('memo 1 of each job: the fetch counts are what the store picture shows', () => {
  let run = runDeck(byId['rows-or-columns'], 'naive', 'long ledger');
  assert.deepEqual([fetchesOf(run, 'A').lines, fetchesOf(run, 'A').total, fetchesOf(run, 'A').min], [128, 1024, 8]);
  run = runDeck(byId['rows-or-columns'], 'naive', 'short ledger');
  assert.equal(fetchesOf(run, 'A').max, 1);

  run = runDeck(byId['turn-the-table'], 'naive', 'square, 64');
  assert.deepEqual([fetchesOf(run, 'A').total, fetchesOf(run, 'B').lines, fetchesOf(run, 'B').total, fetchesOf(run, 'B').min], [512, 512, 4096, 8]);
  run = runDeck(byId['turn-the-table'], 'along the rows of B', 'square, 64');
  assert.deepEqual([fetchesOf(run, 'A').total, fetchesOf(run, 'B').total], [4096, 512]);

  run = runDeck(byId['eight-forecasts'], 'naive', 'full size, 24');
  assert.deepEqual([fetchesOf(run, 'A').lines, fetchesOf(run, 'A').total, fetchesOf(run, 'A').min], [72, 576, 8]);
  run = runDeck(byId['eight-forecasts'], 'naive', 'one column, 24');
  assert.equal(fetchesOf(run, 'A').total, 72);

  run = runDeck(byId['product-of-tables'], 'naive', 'full size, 24');
  assert.deepEqual([fetchesOf(run, 'B').lines, fetchesOf(run, 'B').total, fetchesOf(run, 'B').min], [72, 1728, 24]);

  run = runDeck(byId['the-frame'], 'naive', 'full size, 32');
  const A = fetchesOf(run, 'A');
  assert.deepEqual([A.lines, A.total, A.max], [128, 1867, 28]);
  assert.deepEqual(A.f.slice(0, 4), [1, 1, 1, 1], 'row 0 comes once');

  run = runDeck(byId['channel-by-channel'], 'naive', 'well apart');
  const last = run.store().calls.at(-1);
  assert.equal(run.store().calls.length, 16);
  assert.equal(last.byArray.Q, 3840);
  assert.equal(last.misses, 4336, 'the call counter the memo quotes');
  assert.deepEqual([fetchesOf(run, 'Q').lines, fetchesOf(run, 'Q').total, fetchesOf(run, 'v').lines], [256, 30720, 16]);
});

test('the numbers on the cards: each allowance as the card works it out', () => {
  const a = (id, dims) => byId[id].allowance(dims);
  assert.equal(a('rows-or-columns', { m: 64, n: 16 }), 21524);
  assert.equal(a('turn-the-table', { m: 64, n: 64 }), 164840);
  assert.equal(a('eight-forecasts', { n: 24, k: 8 }), 34216);
  assert.equal(a('product-of-tables', { n: 24 }), 104248);
  assert.equal(a('the-frame', { n: 32 }), 126168);
  assert.equal(a('channel-by-channel', { n: 128, k: 16 }), 2384872);
});

// ---------------------------------------------------------------- the library edge

test('PRODUCT OF TABLES hands eight only matrices within its card (n ≤ 24, k ≤ 8)', () => {
  for (const { deck, args } of calls('product-of-tables', 'eight')) {
    const n = args.A.length, k = args.X[0].length;
    assert.ok(n <= 24 && k >= 1 && k <= 8 && args.X.length === n && args.Y[0].length === k, `'${deck}': n ${n}, k ${k}`);
  }
});

// ---------------------------------------------------------------- digits (design §5)

test('THE FRAME: panels applied in the same order give the same digits as one step at a time', () => {
  const job = byId['the-frame'];
  const finals = (label) => session(job, job.solutions[label].sources).decks.map((d, i) => {
    const run = session(job, job.solutions[label].sources).startDeck(i, { tracing: false });
    run.run();
    return JSON.stringify(run.snapshot());
  });
  const base = finals('naive');
  for (const label of ['intended', 'panels of 8', 'panels of 4']) assert.deepEqual(finals(label), base, label);
  assert.notDeepEqual(finals('panels of 8, product formed first'), base, 'regrouping changes the digits');
});

test('THE FRAME: the check forms each residual exactly (huge factors that cancel)', () => {
  const run = (A, F) => backwardError(A, F, A.map((_, i) => i));
  // L·U's bottom-right entry is exactly 1e16 + 1 − 1e16 = 1, against 0.001: wrong, ERROR about 50
  assert.ok(Math.abs(run([[0.001, 0, 1], [0, 0.001, 1], [0, 0, 0.001]], [[1e-20, 0, 1], [0, 1e-20, 1], [1e16, 1, -1e16]]) / 0.02 - 49.95) < 1e-9);
  // terms of 1e398 that cancel exactly: L·U is within 0.01 of A
  assert.ok(Math.abs(run([[0.001, 0, 1, 1], [0, 0.001, 0, 0], [0, 0, 0.001, 0], [0, 0, 0, 0.001]],
    [[1e-300, 0, 1, 1], [1e298, 0, -1e298, -1e298], [0, 1, 1e298, 1e298], [0, 1e100, 1e100, 0]]) - 0.01) < 1e-12);
  assert.equal(run([[1, 2], [3, 4]], [[1, 2], [3, -2]]), 0);
});

test('PRODUCT OF TABLES: strips keep each sum in the same order, so the digits are the same', () => {
  const job = byId['product-of-tables'];
  const finals = (label) => session(job, job.solutions[label].sources).decks.map((d, i) => {
    const run = session(job, job.solutions[label].sources).startDeck(i, { tracing: false });
    run.run();
    return JSON.stringify(run.snapshot().C);
  });
  assert.deepEqual(finals('intended'), finals('naive'));
});

// ---------------------------------------------------------------- CHANNEL BY CHANNEL's driver and pictures

test('CHANNEL BY CHANNEL: the heat picture draws the published QᵀQ − I, and a non-finite column stops the deck at once', () => {
  const job = byId['channel-by-channel'];
  const run = runDeck(job, 'intended', 'nearly parallel');
  const heat = run.viewData(job.views.findIndex((v) => v.kind === 'heat'));
  assert.equal(heat.ok, true, heat.error);
  assert.equal(heat.data.cells.length, 16);
  const s = session(job, job.solutions['returns a huge column once'].sources);
  const r = s.startDeck(s.decks.findIndex((d) => d.name === 'well apart'), { tracing: false });
  r.run();
  assert.equal(r.result.ok, false);
  assert.match(r.result.message, /after call 0 the columns so far are too large to measure/);
  assert.equal(r.store().calls.length, 1, 'no call after the failure');
  const fresh = session(job).startDeck(3, { tracing: false });
  assert.ok(!fresh.viewData(job.views.findIndex((v) => v.kind === 'heat')).data, 'nothing to draw before the first return');
});
