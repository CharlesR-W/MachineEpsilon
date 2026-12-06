// Chapters 0 and 1: v2 cards, intro items, hints (docs/redesign/INTERFACES.md §3, TEXT-BRIEF.md),
// and the numbers the text quotes, checked against the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob } from '../src/engine/index.js';
import { jobs, jobById } from '../src/jobs/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { isCardV2 } from '../src/jobs/card.js';

const mine = jobs.filter((j) => j.chapter <= 1);
const opts = { library: referenceLibrary };
const deckNames = (job) => new JobSession(job, job.solutions.intended.sources, opts).decks.map((d) => d.name);
const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const sentences = (html) => plain(html).split(/(?<=[.!?])\s+(?=[A-Z(<]|$)/).filter(Boolean).length;

/** Every tape line of one deck run of `src` in routine `routine` (other routines: the intended ones). */
function tapeOf(job, routine, src, deck = 0) {
  const s = new JobSession(job, { ...job.solutions.intended.sources, [routine]: src }, opts);
  assert.deepEqual(s.errors, [], `${job.id}: does not compile`);
  const i = typeof deck === 'number' ? deck : s.decks.findIndex((d) => d.name === deck);
  const r = s.startDeck(i, {});
  const lines = [];
  for (const st of r.stepper()) for (const t of st.tape || []) lines.push(t.text);
  return { lines, run: r };
}

test('ch0–1: v2 cards, no notes, at most three short hints', () => {
  for (const job of mine) {
    assert.ok(isCardV2(job.brief), `${job.id}: v2 card`);
    assert.equal(job.notes, undefined, `${job.id}: notes are replaced by intro`);
    assert.ok(job.hints.length >= 1 && job.hints.length <= 3, `${job.id}: 1–3 hints`);
    job.hints.forEach((h, k) => assert.ok(sentences(h) <= 2, `${job.id} hint ${k + 1}: ${sentences(h)} sentences`));
    for (const k of ['task', 'accept', 'limit', 'inputs']) {
      if (job.brief[k]) assert.ok(sentences(job.brief[k]) <= 2, `${job.id}: ${k} is one or two sentences`);
    }
  }
  const limited = mine.filter((j) => j.brief.limit).map((j) => j.id);
  assert.deepEqual(limited, ['ledger', 'standing-order'], 'a limit only where one binds');
});

test('ch0–1: every chapter introduction is at most two sentences', async () => {
  for (const file of ['ch00-orientation', 'ch01-triangles']) {
    const { chapter } = await import(`../src/jobs/${file}.js`);
    assert.ok(chapter.intro && sentences(chapter.intro) <= 2, `${chapter.id}: ${sentences(chapter.intro)} sentences`);
  }
});

test('ch0–1: intro items compile in their job, are not answers, and are introduced once', () => {
  const seen = new Set();
  for (const job of mine) {
    for (const item of job.intro || []) {
      const where = `${job.id} intro '${item.name}'`;
      assert.deepEqual(Object.keys(item).sort(), ['code', 'name', 'text'], where);
      assert.ok(!seen.has(item.name), `${where}: introduced twice`); seen.add(item.name);
      assert.ok(sentences(item.text) <= 2, `${where}: text is one line`);
      assert.ok(item.code.split('\n').length <= 4, `${where}: 1–4 lines of code`);
      // A routine with results must end with a return: the example is a fragment, so add one.
      const body = (r) => {
        const outs = r.params.filter((q) => q.kind === 'scalar' && q.mode === 'out').map((q) => q.name);
        return outs.length ? `${item.code}\nreturn ${outs.join(', ')}\n` : item.code;
      };
      const compiles = job.routines.some((r) => new JobSession(job, { ...job.solutions.intended.sources, [r.name]: body(r) }, opts).errors.length === 0);
      assert.ok(compiles, `${where}: example does not compile in any routine of the job`);
      for (const sol of Object.values(job.solutions)) {
        if (sol.expect !== 'pass') continue;
        for (const src of Object.values(sol.sources)) assert.notEqual(item.code.trim(), src.trim(), `${where}: example is an answer`);
      }
    }
  }
  for (const id of ['add', 'ledger', 'triangle', 'eliminate', 'zero', 'standing-order']) assert.ok(jobById[id].intro?.length, `${id}: has an intro`);
});

test('ch0–1: hints name only tests that exist', () => {
  const notDecks = new Set(['division by zero']);
  for (const job of mine) {
    const names = new Set(deckNames(job));
    for (const t of job.hints) {
      for (const [, em] of t.matchAll(/<em>([^<]*)<\/em>/g)) assert.ok(names.has(em) || notDecks.has(em), `${job.id}: '${em}' is not a test`);
    }
  }
});

test('ch0–1: test names describe the test', () => {
  for (const job of mine) {
    const names = deckNames(job);
    assert.equal(new Set(names).size, names.length, `${job.id}: duplicate test names`);
    for (const name of names) {
      assert.ok(name.length <= 24, `${job.id}: '${name}' is longer than 24 characters`);
      assert.equal(name, name.toLowerCase(), `${job.id}: '${name}' is not lowercase`);
    }
  }
});

test('Chapter 0 is ADD, SMALL DIFFERENCE, LEDGER, all required', () => {
  const ch0 = jobs.filter((j) => j.chapter === 0);
  assert.deepEqual(ch0.map((j) => j.id), ['add', 'small-difference', 'ledger']);
  assert.deepEqual(ch0.map((j) => j.order), [1, 2, 3]);
  assert.ok(ch0.every((j) => !j.optional));
  assert.deepEqual(jobById.add.exports, [], 'ADD files nothing in the library');
});

test('0.1 ADD: the rounding examples, the tape example and the check message are what the machine does', () => {
  const job = jobById.add;
  assert.deepEqual(deckNames(job), ['four numbers']);
  assert.equal(job.brief.reference['four numbers'].s, '107.5');
  // Each example line "s = a + b  # exact → stored" rounds as its comment says.
  const [digits, tape] = job.intro;
  const { lines } = tapeOf(job, 'add', `${digits.code}\n${tape.code}\nreturn s\n`);
  assert.deepEqual(lines, ['7.50 + 100 = 107.5 → 108', '104 + 2.50 = 106.5 → 106', '1000 + 4.56 = 1004.56 → 1000',
    '0.0100 + 0.00456 = 0.01456 → 0.0146', '100 + 3.75 = 103.75 → 104']);
  for (const line of digits.code.split('\n')) {
    const [, exact, stored] = line.match(/# (\S+)\s+→ (\S+)/);
    assert.ok(lines.some((t) => t.endsWith(`= ${exact} → ${stored}`)), line);
  }
  assert.match(tape.code, /100 \+ 3\.75 = 103\.75 → 104/);
  // The starter fails, and the hint names what it leaves out.
  const starter = runJob(job, { add: job.routines[0].starter }, opts);
  assert.equal(starter.passed, false);
  assert.equal(starter.decks[0].message, 's = 7.5; the exact sum is 107.5');
  assert.match(job.hints[0], /v\[3\]<\/code>, which is 100/);
  // The fix is accepted with 107.5 stored as 108; the reversed order gives 107.
  const ok = runJob(job, job.solutions.intended.sources, opts);
  assert.equal(ok.passed, true);
  assert.equal(ok.decks[0].message, 's = 108; the exact sum is 107.5');
  assert.equal(runJob(job, job.solutions['other order'].sources, opts).decks[0].message, 's = 107; the exact sum is 107.5');
});

test('0.2 SMALL DIFFERENCE: the formula fails first on x = 40, as the card and hint 1 say', () => {
  const job = jobById['small-difference'];
  const r = runJob(job, job.solutions.naive.sources, opts);
  const failed = r.decks.find((d) => !d.ok);
  assert.equal(failed.name, 'x = 40');
  assert.match(failed.message, /^e = 0; the exact value is 0\.0125\./);
  const { lines } = tapeOf(job, 'excess', job.solutions.naive.sources.excess, 'x = 40');
  assert.deepEqual(lines, ['40.0 × 40.0 = 1600 → 1600', '1600 + 1.00 = 1601 → 1600', '√1600 = 40 → 40.0', '40.0 − 40.0 = 0 → 0']);
  // The card's band for x = 40: 3% of the exact value, rounded to 0.0004.
  const exact = 1 / (Math.sqrt(1601) + 40);
  assert.equal(Number((0.03 * exact).toPrecision(1)), 0.0004);
  assert.match(job.brief.accept, /0\.0125, so within 0\.0004/);
});

test('0.3 LEDGER: a plain loop returns 1.00 on pence after pounds; the corrected loop costs 4 cycles an entry', () => {
  const job = jobById.ledger;
  const naive = runJob(job, job.solutions.naive.sources, opts);
  assert.equal(naive.decks[0].name, 'pence after pounds');
  const { run } = tapeOf(job, 'ledger', job.solutions.naive.sources.ledger, 'pence after pounds');
  assert.equal(run.result.ok, false);
  const s = new JobSession(job, job.solutions.naive.sources, opts); const d = s.startDeck(0, {}); d.run();
  assert.equal(d.snapshot().s, 1);
  const ok = runJob(job, job.solutions.intended.sources, opts);
  for (const deck of ok.decks) {
    const n = new JobSession(job, job.solutions.intended.sources, opts).decks[deck.index].inputs.v.length;
    assert.equal(deck.cycles, 4 * n, `${deck.name}: 4 cycles per entry`);
  }
});

test('1.1 TRIANGLE: the sizes example runs on the stored triangle', () => {
  const job = jobById.triangle;
  const item = job.intro.find((i) => i.name === 'len, .shape');
  const { run } = tapeOf(job, 'backsolve', `${item.code}\nx[0] = m + n\n`);
  assert.equal(run.fault, null);
  assert.deepEqual(run.snapshot().x.slice(0, 1), [4]);
});

test('1.5 SMALL PIVOT: hint 1\'s numbers (tiny corner gives x = [0, 1] without exchanges); rows within 10×', () => {
  const job = jobById['small-pivot'];
  const s = new JobSession(job, job.solutions.naive.sources, opts);
  const d = s.startDeck(s.decks.findIndex((k) => k.name === 'tiny corner'), {}); d.run();
  assert.deepEqual(d.snapshot().x, [0, 1]);
  assert.deepEqual(d.snapshot().b, [1, -10000]);
  for (const deck of s.decks) {
    const big = deck.inputs.A.map((row) => Math.max(...row.map(Math.abs)));
    assert.ok(Math.max(...big) <= 10 * Math.min(...big), `'${deck.name}': row sizes ${big}`);
  }
});

test('1.6 STANDING ORDER and 1.7 SCALE: the numbers hint 1 quotes', () => {
  const so = jobById['standing-order'];
  const uncapped = { ...so, limits: { cyclesPerTest: 1e6 } };
  const r = runJob(uncapped, so.solutions['eliminates afresh every time'].sources, opts);
  assert.equal(r.decks.find((d) => d.name === 'random, n = 7').cycles, 3192);
  assert.match(so.hints[0], /takes 3,192 cycles; the limit is 1,800/);
  const sc = jobById.scale;
  const s = new JobSession(sc, sc.solutions.naive.sources, opts);
  const d = s.startDeck(s.decks.findIndex((k) => k.name === 'different units'), {}); d.run();
  assert.deepEqual(d.snapshot().x, [0, 1]);
});
