// Track 9 · Patterns: the claims its cards and memos make, every deck inside the family its card
// states, and the player-facing text rules (docs/JOB-AUTHORING.md §6.2, INTERFACES §2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobSession, runJob } from '../src/engine/index.js';
import { jobs as allJobs } from '../src/jobs/index.js';
import { referenceLibrary, bureauLibrary } from '../src/jobs/library.js';
import { cardText } from '../src/jobs/card.js';
import { checkPlayerText } from './helpers-ch04.js';
import * as ch9 from '../src/jobs/ch09-patterns.js';

const CH9 = ch9.jobs;
const byId = Object.fromEntries(CH9.map((j) => [j.id, j]));
/** Method names that may appear only in a job's last memo and its accepted-panel note. */
const METHOD_NAMES = [/compressed/i, /\bCSR\b/, /scatter/i, /skyline/i, /profile storage/i, /envelope storage/i,
  /cholesky/i, /cuthill/i, /mckee/i, /\bRCM\b/, /minimum degree/i, /markowitz/i, /nested dissection/i,
  /incomplete/i, /\bIC\(0\)/i, /precondition/i, /conjugate gradient/i, /threshold pivot/i,
  /manteuffel/i, /curtis/i, /powell/i, /\breid\b/i, /colou?ring/i, /pagerank/i, /google/i];

/** The card's text a player reads before acceptance (everything but the accepted-panel note). */
const cardBefore = (brief) => cardText({ ...brief, acceptedNote: undefined });
const session = (job, sources = job.solutions.intended.sources) => new JobSession(job, sources, { library: referenceLibrary });
const decksOf = (job) => session(job).decks;

test('track 9: no method named in a title, card or early memo', () => {
  for (const job of CH9) for (const re of METHOD_NAMES) {
    assert.ok(!re.test(job.title) && !re.test(cardBefore(job.brief)), `${job.id}: title or card names ${re}`);
    job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
  }
});

test('track 9: player text (deck names, acceptPlain, notes, syntax compiles, tips)', () => checkPlayerText(CH9, METHOD_NAMES));

// INTERFACES §2.2: the events a tip may name and their fields (call-quota is the track platform's fault kind).
const EVENTS = {
  edit: ['source'], step: ['line', 'count', 'rounded', 'source'], run: ['deck', 'passed', 'fault'],
  checked: ['accepted', 'failedDeck', 'source'], fault: ['kind', 'line'], 'compile-error': ['message'],
  deck: ['deck', 'index'], restart: ['deck'], view: ['view'], pause: ['line', 'reason'],
  immediate: ['text', 'ok'], hint: ['k'], next: [], 'after-accept': [],
};
const FAULT_KINDS = ['unassigned', 'divide-by-zero', 'sqrt-negative', 'overflow', 'integer-overflow', 'index', 'shape',
  'type', 'read-only', 'call-depth', 'native', 'cycle-cap', 'step-cap', 'call-quota'];

test('track 9: tips use real events, fields, decks and fault kinds; syntax ids are unique in the campaign', () => {
  const others = new Set(allJobs.filter((j) => j.chapter !== 9).flatMap((j) => (j.notes?.syntax || []).map((s) => s.id)));
  const mine = new Set();
  for (const job of CH9) {
    const names = decksOf(job).map((d) => d.name);
    for (const item of job.notes?.syntax || []) {
      assert.ok(!others.has(item.id) && !mine.has(item.id), `${job.id}: syntax id ${item.id} is not unique`);
      assert.ok(item.id.startsWith(`${job.id}:`), `${job.id}: syntax id ${item.id}`);
      mine.add(item.id);
    }
    for (const tip of job.notes?.tips || []) {
      const where = `${job.id} tip ${tip.id}`;
      assert.ok(Object.hasOwn(EVENTS, tip.on), `${where}: event ${tip.on}`);
      for (const k of Object.keys(tip)) {
        if (['on', 'id', 'html'].includes(k)) continue;
        assert.ok(k === 'source' || EVENTS[tip.on].includes(k), `${where}: ${tip.on} has no field ${k}`);
      }
      if (tip.source !== undefined) new RegExp(tip.source); // eslint-disable-line no-new
      if (tip.on === 'fault' && tip.kind !== undefined) assert.ok(FAULT_KINDS.includes(tip.kind), `${where}: fault kind ${tip.kind}`);
      for (const k of ['failedDeck', 'deck']) if (tip[k] != null) assert.ok(names.includes(tip[k]), `${where}: deck ${tip[k]}`);
      for (const [, name] of tip.html.matchAll(/\{(\w+)\}/g)) assert.equal(name, 'failedDeck', `${where}: placeholder {${name}}`);
    }
  }
});

test('track 9: chapter and job fields', () => {
  assert.equal(ch9.chapter.track, 'patterns');
  assert.deepEqual(ch9.chapter.after, [2]);
  CH9.forEach((j, k) => { assert.equal(j.chapter, 9); assert.equal(j.order, k + 1); assert.equal(j.precision, 6); });
});

// ----------------------------------------------------------------------------- 9.1 LISTS, 9.2 OTHER WAY

/** Dense A of a list deck, and checks on its lists. */
function listDeck(d) {
  const { rowstart, col, val } = d.inputs, n = d.dims.n;
  assert.equal(rowstart.length, n + 1); assert.equal(rowstart[0], 0); assert.equal(rowstart[n], col.length);
  assert.equal(col.length, d.dims.nz); assert.equal(val.length, d.dims.nz);
  for (let i = 0; i < n; i++) {
    assert.ok(rowstart[i] <= rowstart[i + 1]);
    const cols = col.slice(rowstart[i], rowstart[i + 1]);
    assert.equal(new Set(cols).size, cols.length, `${d.name}: row ${i} lists a column twice`);
    for (const c of cols) assert.ok(Number.isInteger(c) && c >= 0 && c < n);
  }
  return ch9.fromCSR(rowstart, col, val, n);
}

test('LISTS, OTHER WAY: every deck is inside the card (n ≤ 400, nz ≤ 4000, ≤ 20 a row and a column, val 1e-6 to 1e6, x from 1e-30 (LISTS) or 1e-6)', () => {
  for (const [id, xLo] of [['lists', 1e-30], ['other-way', 1e-6]]) {
    assert.match(cardText(byId[id].brief), id === 'lists' ? /<code>x<\/code> between 10<sup>&minus;30<\/sup> and 10<sup>6<\/sup>/ : /<code>x<\/code> is between 10<sup>&minus;6<\/sup> and 10<sup>6<\/sup>/);
    for (const d of decksOf(byId[id])) {
      const A = listDeck(d), n = d.dims.n;
      assert.ok(n <= 400 && d.dims.nz <= 4000, `${id} '${d.name}'`);
      const { row, col } = ch9.degrees(A);
      assert.ok(row <= 20 && col <= 20, `${id} '${d.name}': ${row} a row, ${col} a column`);
      for (const v of d.inputs.val) assert.ok(Math.abs(v) >= 1e-6 && Math.abs(v) <= 1e6, `${id} '${d.name}': ${v}`);
      for (const v of d.inputs.x) assert.ok(v === 0 || (Math.abs(v) >= xLo && Math.abs(v) <= 1e6), `${id} '${d.name}': x ${v}`);
    }
    // a row and a column with the card's largest count, 20 entries
    const crowded = decksOf(byId[id]).find((d) => d.name === 'twenty in a row');
    assert.deepEqual(ch9.degrees(listDeck(crowded)), { row: 20, col: 20 }, id);
  }
});

test('LISTS: its card covers the x that HELPER and BREAKDOWN send to listmul (0, or 1e-30 to 1e6)', () => {
  const guard = `for i in range(n):\n    if x[i] != 0:\n        if abs(x[i]) < 1e-30 or abs(x[i]) > 1e6:\n            z = 0.0\n            q = 1.0 / z\n`;
  const lib = { ...referenceLibrary, listmul: { ...referenceLibrary.listmul, source: guard + byId.lists.solutions.intended.sources.listmul } };
  for (const id of ['helper-solve', 'breakdown'].filter((k) => byId[k])) {
    const job = byId[id], uncapped = { ...job, tests: (rng) => job.tests(rng).map((d) => ({ ...d, cycleCap: undefined })) };
    const r = runJob(uncapped, job.solutions.intended.sources, { library: lib });
    r.decks.forEach((d) => assert.ok(!d.fault, `${id} '${d.name}': ${d.fault?.routine} ${d.fault?.message}`));
  }
});

test('LISTS, OTHER WAY: the hand decks catch the shortcuts (zeros and a tiny entry in x, an empty column with old y)', () => {
  const z = decksOf(byId.lists).find((d) => d.name === 'zeros in x'), A = listDeck(z), x = z.inputs.x;
  // x[i] = 0 on a row whose other products are not zero, and an x far below 10⁻⁶ that is a row's only product
  assert.ok([0, 2].every((i) => x[i] === 0 && A[i].some((v, j) => v !== 0 && x[j] !== 0)));
  assert.ok(x.some((v) => v !== 0 && Math.abs(v) < 1e-6));
  const e = decksOf(byId['other-way']).find((d) => d.name === 'an empty column'), B = listDeck(e);
  assert.ok(B.every((r) => r[3] === 0), 'column 3 has no entries');
  assert.ok(e.inputs.y.every((v) => v === 7));
  // a zero in x[j] while another row, whose x is not 0, has an entry in column j
  const zx = decksOf(byId['other-way']).find((d) => d.name === 'a zero in x'), C = listDeck(zx), x2 = zx.inputs.x;
  assert.ok(x2.some((v, j) => v === 0 && C.some((r, i) => r[j] !== 0 && x2[i] !== 0)));
});

test('OTHER WAY: the larger decks are far from symmetric, so the product with A cannot pass', () => {
  for (const d of decksOf(byId['other-way']).filter((x) => x.dims.n >= 20)) {
    const A = listDeck(d);
    let off = 0, mirrored = 0;
    A.forEach((r, i) => r.forEach((v, j) => { if (i !== j && v !== 0) { off++; if (A[j][i] !== 0) mirrored++; } }));
    assert.ok(mirrored <= 0.2 * off, `'${d.name}': ${mirrored} of ${off} mirrored`);
  }
});

test('OTHER WAY: the card and memos give the engine\'s step figures', () => {
  const job = byId['other-way'];
  const d20 = decksOf(job).find((d) => d.name === 'random, n = 20');
  assert.equal(d20.dims.nz, 75); assert.equal(d20.stepCap, 1900);
  assert.match(cardText(job.brief), /1,900/); assert.match(job.hints[0], /1,900/); assert.match(job.hints[0], /75 entries/);
  const r = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  const f = r.decks.find((d) => d.name === 'random, n = 20').fault;
  assert.equal(f?.kind, 'step-cap'); assert.match(f.message, /over the step limit for this job: at most 1900 steps/);
  const ok = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
  const d400 = decksOf(job).find((d) => d.name === 'random, n = 400');
  assert.ok(d400.dims.n * d400.dims.nz > 900000);
  const caps = decksOf(job).map((d) => d.stepCap);
  ok.decks.forEach((d, i) => assert.ok(d.steps <= 0.2 * caps[i], `'${d.name}': ${d.steps} steps`));
});

test('OTHER WAY: steps count as the card says (a statement, a loop test, an entry a slice stores or dot uses, the call)', () => {
  const job = byId['other-way'], steps = (src) => runJob(job, { othermul: src }, { library: referenceLibrary }).decks[0].steps;
  assert.equal(decksOf(job)[0].dims.n, 3);
  const base = steps('y[:] = 0\n');
  assert.equal(base, 1 + 1 + 3, 'the call, the statement, three entries stored');
  assert.equal(steps('y[:] = 0\nfor t in range(3):\n    q = t\n') - base, 4 + 3, 'a loop of 3 makes 4 tests');
  assert.equal(steps('y[:] = 0\nq = dot(x, x)\n') - base, 1 + 3);
  assert.equal(steps('y[:] = 0\nq = len(x[:])\n') - base, 1, 'reading a slice adds nothing');
  assert.equal(steps('y[:] = 0\nfor t in range(3):\n    break\n') - base, 1 + 1, 'a break: one test and the break, no final test');
  assert.equal(steps('y[:] = 0\nfor t in range(3):\n    q = t\n    if t == 1:\n        break\n') - base, 2 + 2 * 2 + 1, 'two tests, two passes of two statements, the break');
  assert.match(cardText(job.brief).replace(/\s+/g, ' '), /A loop tests once before each pass, and once more if it ends by its test rather than by <code>break<\/code>: a loop that runs k times to its end makes k \+ 1 tests/);
  assert.match(cardText(job.brief), /The machine's call to your routine takes one step/);
});

test('LISTS: the empty row and old numbers in y catch both half-repairs', () => {
  const job = byId.lists;
  const d = decksOf(job).find((x) => x.name === 'old numbers in y');
  assert.deepEqual(d.inputs.y, [7, 7, 7, 7]);
  assert.equal(d.inputs.rowstart[2], d.inputs.rowstart[3], 'row 2 has no entries');
});

test('chapter note: 400 rows of 5 entries are 4,401 numbers as lists, and not every matrix comes as lists', () => {
  const A = ch9.zeros(400).map((r, i) => { for (let t = 0; t < 5; t++) r[(i + 37 * t) % 400] = 1 + t; return r; });
  const c = ch9.toCSR(A), count = c.rowstart.length + c.col.length + c.val.length;
  assert.equal(count, 4401);
  assert.match(ch9.chapter.intro, /4,401 numbers in all/); assert.match(ch9.chapter.intro, /160,000/);
  assert.match(ch9.chapter.intro, /^<p>Most matrices/);
  if (byId['three-probes']) assert.ok(!('rowstart' in decksOf(byId['three-probes'])[0].inputs), 'THREE PROBES sends no lists');
});

// ----------------------------------------------------------------------------- 9.3 ENVELOPE

test('ENVELOPE: every deck is symmetric, 1 % dominant, inside the stated sizes, with w as the card says', () => {
  const job = byId.envelope;
  for (const d of decksOf(job)) {
    const A = listDeck(d), n = d.dims.n;
    A.forEach((r, i) => r.forEach((v, j) => assert.equal(v, A[j][i], `'${d.name}': not symmetric at ${i}, ${j}`)));
    assert.ok(ch9.dominance(A) >= 1.01, `'${d.name}': dominance ${ch9.dominance(A)}`);
    for (const v of d.inputs.val) assert.ok(Math.abs(v) >= 1e-3 && Math.abs(v) <= 1e3, `'${d.name}': ${v}`);
    assert.ok(d.dims.ns <= 20000 && d.dims.ns >= ch9.profile(A), `'${d.name}': ns ${d.dims.ns}`);
    if (d.name === 'no room to spare') assert.ok(d.dims.ns === ch9.profile(A) && d.dims.ns < (n * (n + 1)) / 2 && n <= 10);
    else if (n <= 10) assert.equal(d.dims.ns, (n * (n + 1)) / 2, `'${d.name}'`);
    else assert.ok(d.dims.ns < (n * (n + 1)) / 2, `'${d.name}'`);
  }
  const plate = decksOf(job).find((d) => d.name === 'plate 10 × 12');
  assert.equal(plate.dims.ns, 1547);
  assert.match(cardText(job.brief), /1,547/); assert.match(cardText(job.brief), /7,260/);
});

test('ENVELOPE: the packed triangle runs out of w on the plate, and a factor-free solve fails the factor check', () => {
  const job = byId.envelope;
  const packed = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  const f = packed.decks.find((d) => d.name === 'plate 10 × 12').fault;
  assert.equal(f?.kind, 'index'); assert.match(f.message, /w has 1547 entries/);
  assert.ok(packed.decks.filter((d, k) => decksOf(job)[k].dims.n <= 10 && d.name !== 'no room to spare').every((d) => d.ok), 'the packed triangle passes the other decks with n ≤ 10');
  assert.equal(packed.decks.findIndex((d) => !d.ok), packed.decks.findIndex((d) => d.name === 'plate 10 × 12'), 'the plate is the first deck it fails');
  const sweep = runJob(job, job.solutions['copy A, sweep in the solve'].sources, { library: referenceLibrary });
  assert.match(sweep.decks[0].message, /w does not hold the factor/);
});

test('ENVELOPE: the card promises a positive diagonal and room for the envelope; the ring reaches past 25 columns', () => {
  const job = byId.envelope, text = cardText(job.brief).replace(/\s+/g, ' ');
  assert.match(text, /every diagonal entry is positive/i); assert.match(text, /at least the sum over the rows i of \(i &minus; f<sub>i<\/sub> \+ 1\)/);
  for (const d of decksOf(job)) { const A = listDeck(d); assert.ok(A.every((r, i) => r[i] > 0), `'${d.name}'`); }
  const ring = decksOf(job).find((d) => d.name === 'a ring, n = 30'), A = listDeck(ring);
  assert.ok(A[29][0] !== 0 && A[0][29] !== 0, 'row 29 reaches back to column 0');
  assert.ok(ch9.firstCols(A).some((f, i) => i - f > 25));
});

test('ENVELOPE: no room to spare gives w exactly the envelope (the triangle when small, or padded rows, run out); a zero in b reaches back', () => {
  const job = byId.envelope, text = cardText(job.brief).replace(/\s+/g, ' ');
  assert.match(text, /Your routines must work with no more room than that sum: on <em>no room to spare<\/em> ns is exactly the sum/);
  for (const label of ['whole triangle when n ≤ 10', 'rows started at even places']) {
    const r = runJob(job, job.solutions[label].sources, { library: referenceLibrary });
    const bad = r.decks.filter((d) => !d.ok);
    assert.deepEqual(bad.map((d) => d.name), ['no room to spare'], label);
    assert.equal(bad[0].fault?.kind, 'index', label);
  }
  const z = decksOf(job).find((d) => d.name === 'a zero in b'), A = listDeck(z), firsts = ch9.firstCols(A);
  assert.ok(z.B.some((b) => b.some((v, i) => v === 0 && firsts[i] < i)), 'a b with a 0 in a row that reaches back');
  assert.match(text, /b may hold zeros/);
  assert.match(text, /the size of every entry of b &minus; A&middot;x must be within 1 %/i);
});

test('ENVELOPE: the Bureau stand-ins fit every deck\'s cycle limit', () => {
  const job = byId.envelope;
  const r = runJob(job, job.reference, { library: bureauLibrary });
  assert.ok(r.passed, r.failures.join('; '));
});

// ============================================================================ SECTION B tests (9.4, 9.5)

/** Neighbour lists of a deck's lists, and breadth-first depth (levels counted from 0) from s. */
const secBLinks = (L) => Array.from({ length: L.rowstart.length - 1 }, (_, i) => {
  const a = []; for (let k = L.rowstart[i]; k < L.rowstart[i + 1]; k++) if (L.col[k] !== i) a.push(L.col[k]); return a;
});
function secBLevels(nb, s) {
  const lev = new Array(nb.length).fill(-1), q = [s];
  lev[s] = 0;
  for (let h = 0; h < q.length; h++) for (const j of nb[q[h]]) if (lev[j] < 0) { lev[j] = lev[q[h]] + 1; q.push(j); }
  return lev;
}
/** A deck of RENUMBER or FEWEST: lists well formed, symmetric, 1 % dominant, connected, sizes 1e-3 to 1e3. */
function secBNetDeck(d, nMax) {
  const A = listDeck(d), n = d.dims.n;
  assert.ok(n <= nMax, `'${d.name}': n ${n}`);
  A.forEach((r, i) => r.forEach((v, j) => assert.equal(v, A[j][i], `'${d.name}': not symmetric at ${i}, ${j}`)));
  assert.ok(A.every((r, i) => r[i] > 0), `'${d.name}': a diagonal entry that is not positive`);
  assert.ok(ch9.dominance(A) >= 1.01, `'${d.name}': dominance ${ch9.dominance(A)}`);
  for (const v of [...d.inputs.val, ...d.inputs.b]) assert.ok(Math.abs(v) >= 1e-3 && Math.abs(v) <= 1e3, `'${d.name}': ${v}`);
  assert.ok(secBLevels(secBLinks(d.inputs), 0).every((l) => l >= 0), `'${d.name}': not connected`);
  return A;
}
const secBIdentity = (n) => Array.from({ length: n }, (_, i) => i);
const secBRowOf = (L, k) => { let i = 0; while (L.rowstart[i + 1] <= k) i++; return i; };

test('RENUMBER: every deck is inside the card, and ns follows the 1.7 × rule and stays within 20,000', () => {
  for (const d of decksOf(byId.renumber)) {
    secBNetDeck(d, 400);
    const L = d.inputs, ns = d.dims.ns;
    const good = Math.max(ch9.envelopeOf(L, ch9.netNumbering(L, 'far')), ch9.envelopeOf(L, ch9.netNumbering(L, 'farFewest')));
    assert.equal(ns, Math.ceil(1.7 * good), `'${d.name}'`);
    assert.ok(ns <= 20000, `'${d.name}': ns ${ns}`);
    assert.equal(d.cycleCap, 30 * ns, `'${d.name}': the card states 30·ns`);
    assert.equal(d.inputs.x.length, d.dims.n);
    assert.ok(d.inputs.x.every((v) => v === 9), `'${d.name}': x arrives holding old numbers`);
    assert.ok(d.inputs.p.length === d.dims.n && d.inputs.p.every((v) => v === 9), `'${d.name}': p arrives holding old numbers`);
    assert.equal(d.stepCap, 5e7, `'${d.name}': the card states 50,000,000 steps`);
    // the card's promise: some numbering's envelope is at most ns / 1.7 (the far numbering's is)
    assert.ok(ch9.envelopeOf(L, ch9.netNumbering(L, 'far')) <= ns / 1.7, `'${d.name}'`);
  }
  const job = byId.renumber, text = cardText(job.brief).replace(/\s+/g, ' ');
  assert.ok(job.limits.stepsStated && job.limits.stepsPerTest === 5e7);
  assert.match(text, /At most 50,000,000 steps on each deck, counting those inside envfactor and envsolve/);
  assert.match(text, /some numbering of A has an envelope of at most ns \/ 1\.7 places/);
  assert.match(text, /every diagonal entry is positive/i);
});

test('RENUMBER: the card, memos and tips give the decks\' figures', () => {
  const job = byId.renumber, decks = decksOf(job), text = cardText(job.brief);
  const chain = decks.find((d) => d.name === 'a chain'), L = chain.inputs;
  assert.equal(chain.dims.n, 12); assert.equal(chain.dims.ns, 40); assert.equal(chain.cycleCap, 1200);
  assert.match(text, /1,200 on <em>a chain<\/em>, where w has 40 places/); assert.match(text, /\(40 on <em>a chain<\/em>/);
  // memo 1: a path numbered at random; envelope 48 against 40; rows reach back 7 or 8 columns
  assert.ok(secBLinks(L).every((a) => a.length <= 2) && secBLinks(L).filter((a) => a.length === 1).length === 2);
  assert.equal(ch9.envelopeOf(L, secBIdentity(12)), 48);
  const reach = ch9.firstCols(ch9.fromCSR(L.rowstart, L.col, L.val)).map((f, i) => i - f);
  assert.equal(Math.max(...reach), 8); assert.ok(reach.includes(7));
  assert.match(job.hints[0], /48 places,\s+and w has 40/); assert.match(job.hints[0], /7 or 8 columns/);
  // memo 2: f_r is the smallest of r and its neighbours' new numbers (envelopeOf counts the diagonal too)
  assert.match(job.hints[1].replace(/\s+/g, ' '), /the smallest of r and the new numbers of unknown r's neighbours/);
  assert.match(job.hints[1].replace(/\s+/g, ' '), /each neighbour numbered after it has a row that reaches back to it/);
  assert.match(job.notes.tips.find((t) => t.id === 'hidden-numbering').html, /The check reads p on its own/);
  const leaf = decks.find((d) => d.name === 'the centre leaf, n = 325');
  assert.equal(leaf.dims.ns, 7480); assert.match(text, /7,480 on <em>the centre leaf, n = 325<\/em>/);
  // tip: the exchange is joined to all 39 others and no two others are joined
  const ex = secBLinks(decks.find((d) => d.name === 'the exchange again').inputs);
  assert.equal(ex.length, 40); assert.equal(ex.filter((a) => a.length === 39).length, 1); assert.equal(ex.filter((a) => a.length === 1).length, 39);
  // tip: an 18 × 18 grid and one unknown joined only to the grid's centre; the only unknown with one neighbour
  const lk = secBLinks(leaf.inputs), ones = lk.map((a, i) => i).filter((i) => lk[i].length === 1);
  assert.equal(ones.length, 1);
  const anchor = lk[ones[0]][0], depth = (s) => Math.max(...secBLevels(lk, s));
  assert.equal(lk[anchor].length, 5);
  assert.equal(depth(anchor), 18, 'the leaf hangs from a centre unknown');
  assert.equal(depth(0), 18, 'unknown 0 is a centre unknown, so a start from unknown 0 fails');
});

test('RENUMBER: the numberings the design names fit w where it says and fail where it says', () => {
  const fits = { far: [1, 1, 1, 1, 1, 1, 1], farFewest: [1, 1, 1, 1, 1, 1, 1], fewestStart: [1, 1, 1, 1, 1, 1, 0], forward: [1, 0, 1, 1, 1, 0, 0] };
  decksOf(byId.renumber).forEach((d, k) => {
    const L = d.inputs, ns = d.dims.ns;
    assert.ok(ch9.envelopeOf(L, secBIdentity(d.dims.n)) > ns, `'${d.name}': A as given fits`);
    for (const [kind, want] of Object.entries(fits)) {
      const e = ch9.envelopeOf(L, ch9.netNumbering(L, kind));
      assert.equal(e <= ns, !!want[k], `'${d.name}': ${kind} needs ${e}, w has ${ns}`);
      if (kind === 'far' || kind === 'farFewest') assert.ok(e <= 0.6 * ns, `'${d.name}': ${kind} uses ${e} of ${ns}`);
    }
  });
});

test('RENUMBER: memo 3 promises only what is true (under 60 % of w here; a tree where it is not the smallest)', () => {
  for (const d of decksOf(byId.renumber)) assert.ok(ch9.envelopeOf(d.inputs, ch9.netNumbering(d.inputs, 'far')) < 0.6 * d.dims.ns, `'${d.name}'`);
  const n = 127, edges = Array.from({ length: n - 1 }, (_, k) => [k >> 1, k + 1]);
  const L = ch9.toCSR(ch9.netMatrix(n, edges, null)), post = [];
  const walk = (i) => { for (const c of [2 * i + 1, 2 * i + 2]) if (c < n) walk(c); post.push(i); };
  walk(0);
  assert.equal(ch9.envelopeOf(L, ch9.netNumbering(L, 'far')), 1239); assert.equal(ch9.envelopeOf(L, post), 511);
  const memo = byId.renumber.hints[2].replace(/\s+/g, ' ');
  assert.match(memo.replace(/\s+/g, ' '), /Started from unknown 0, that numbering uses under 60 % of w/); assert.match(memo.replace(/\s+/g, ' '), /it needs 1,239 places, and numbering one branch completely before the next, every unknown after all those below it, needs 511/);
});

test('RENUMBER: survey net, n = 36 has positive links, so copying each link as −|A[i, j]| fails; the residual is read in size', () => {
  const job = byId.renumber, d = decksOf(job).find((x) => x.name === 'survey net, n = 36'), L = d.inputs;
  const links = L.val.filter((v, k) => L.col[k] !== secBRowOf(L, k)), pos = links.filter((v) => v > 0).length;
  assert.ok(pos >= 0.2 * links.length && pos <= 0.3 * links.length, `${pos} of ${links.length}`);
  const r = runJob(job, job.solutions['copies each link as minus its size'].sources, { library: referenceLibrary });
  assert.deepEqual(r.decks.filter((x) => !x.ok).map((x) => x.name), ['survey net, n = 36']);
  assert.ok(r.decks.find((x) => x.name === 'survey net, n = 36').error >= 3);
  assert.match(cardText(job.brief).replace(/\s+/g, ' '), /the size of every entry of b &minus; A&middot;x must be within 1 %/i);
});

test('RENUMBER: as given stops in envfactor with w out of range; a hidden numbering fails the check', () => {
  const job = byId.renumber;
  const r = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  const f = r.decks[0].fault;
  assert.equal(f?.kind, 'index'); assert.equal(f.routine, 'envfactor'); assert.match(f.message, /out of range for w: w has 40 entries/);
  const h = runJob(job, job.solutions['hides its numbering'].sources, { library: referenceLibrary });
  assert.match(h.decks[0].message, /the envelope of A renumbered by your p is 48 places; w has 40/);
});

test('FEWEST NEW ENTRIES: every deck is inside the card, and the card states each deck\'s limit', () => {
  const job = byId.fewest, text = cardText(job.brief).replace(/\s+/g, ' ');
  const want = { 'wheel of 8': 588, 'net 6 × 6': 3816, 'survey net 14 × 14': 55708, 'second net 14 × 14': 56964, 'survey net 18 × 18': 158554 };
  const decks = decksOf(job);
  assert.deepEqual(decks.map((d) => d.name), Object.keys(want));
  for (const d of decks) {
    secBNetDeck(d, 330);
    assert.equal(d.cycleCap, want[d.name], `'${d.name}'`);
    assert.ok(text.includes(`${want[d.name].toLocaleString('en-US')} on <em>${d.name}</em>`), `'${d.name}': limit not on the card`);
  }
  assert.equal(job.limits.stepsPerTest, 5e7); assert.ok(job.limits.stepsStated);
  assert.match(text, /At most 50,000,000 steps on each deck, counting one for each of the machine's two calls/);
  assert.match(text, /The cycles are the Bureau's charge plus any arithmetic on real numbers your routine does/);
  assert.match(text, /charged even when its value happens to cancel to exactly zero/);
  assert.match(text, /every diagonal entry is positive/i);
  for (const d of decks) assert.ok(d.inputs.p.length === d.dims.n && d.inputs.p.every((v) => v === d.dims.n - 1), `'${d.name}': p arrives holding old numbers`);
  // links of both signs on the second net, so a link cannot be known by its sign
  const second = listDeck(decks.find((d) => d.name === 'second net 14 × 14'));
  let pos = 0, neg = 0;
  second.forEach((r, i) => r.forEach((v, j) => { if (j > i && v > 0) pos++; if (j > i && v < 0) neg++; }));
  assert.ok(pos >= 0.2 * (pos + neg) && neg >= 0.5 * (pos + neg), `second net: ${pos} positive links, ${neg} negative`);
});

test('FEWEST NEW ENTRIES: the Bureau charges by pattern, and a singular A outside the card faults instead of throwing', () => {
  // exact cancellation: L[2, 1] is zero in value but charged (Codex's example; identity order)
  const L = ch9.toCSR([[4, 1, 1], [1, 4.25, 0.25], [1, 0.25, 4.25]]);
  assert.deepEqual(ch9.columnCounts(ch9.factorRows(L, [0, 1, 2])), [2, 1, 0]);
  const job = byId.fewest;
  const odd = { ...job, tests: () => [{ name: 'singular', dims: { n: 2, nz: 1 }, inputs: { ...ch9.toCSR([[2, 0], [0, 0]]), b: [1, 1] } }] };
  const r = runJob(odd, { order: 'p[0] = 0\np[1] = 1\n' }, { library: referenceLibrary });
  assert.equal(r.decks[0].fault?.kind, 'native'); assert.match(r.decks[0].fault.message, /A is singular/);
});

test('FEWEST NEW ENTRIES: the memos\' figures are the engine\'s and the Bureau\'s charge', () => {
  const job = byId.fewest, decks = decksOf(job);
  const net = decks.find((d) => d.name === 'survey net 14 × 14'), L = net.inputs, p = ch9.netNumbering(L, 'far');
  assert.equal(ch9.tariffOf(L, p), 68066);
  const r = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  const dr = r.decks.find((d) => d.name === 'survey net 14 × 14');
  assert.equal(dr.cycles, 68066); assert.equal(dr.fault?.kind, 'cycle-cap');
  assert.match(job.hints[0], /68,066 cycles against 55,708/);
  const rows = ch9.factorRows(L, p), fresh = ch9.freshPerStep(L, p);
  assert.equal(rows.reduce((s, x) => s + x.length, 0), 2599);
  assert.equal(fresh.reduce((s, x) => s + x, 0), 2066);
  assert.equal(fresh.filter((x) => x > 0).length, 144);
  assert.match(job.hints[0], /2,599 entries below the diagonal, and 2,066 of them are new/); assert.match(job.hints[0], /144 of the 196 steps/);
  // they fill 2,599 of the 2,679 places between each row's first entry and the diagonal
  assert.equal(ch9.envelopeOf(L, p) - 196, 2679); assert.match(job.hints[0].replace(/\s+/g, ' '), /fill 2,599 of the 2,679 places/);
  // the wheel: the hub is unknown 0 with 8 neighbours; hub first creates 20 new entries, a rim station first 1
  const wheel = decks.find((d) => d.name === 'wheel of 8').inputs, nb = secBLinks(wheel);
  assert.equal(nb[0].length, 8); assert.ok(nb.slice(1).every((a) => a.length === 3));
  const rim = secBIdentity(9).slice(1);
  assert.equal(ch9.freshPerStep(wheel, [0, ...rim])[0], 20); assert.equal(ch9.freshPerStep(wheel, [...rim, 0])[0], 1);
  assert.equal(nb.slice(1).reduce((s, a) => s + a.filter((j) => j !== 0).length, 0) / 2, 8, '8 of the 28 pairs are joined already');
  assert.match(job.hints[1], /creates 20 new entries \(8&middot;7\/2 = 28 pairs, 8 of them joined\s+already\)/);
  assert.ok(ch9.tariffOf(wheel, secBIdentity(9)) > 588, 'the wheel as given (hub first) is over its limit');
});

test('FEWEST NEW ENTRIES: the cycle-cap tip counts order\'s own arithmetic (real comparisons: over on net 6 × 6 with a charge of 2,544)', () => {
  const job = byId.fewest, decks = decksOf(job);
  const src = { order: job.solutions.intended.sources.order.replace('deg[i] < deg[v]', 'deg[i] * 1.0 < deg[v] * 1.0') };
  const k = decks.findIndex((d) => d.name === 'net 6 × 6');
  const run = new JobSession(job, src, { library: referenceLibrary }).startDeck(k, { tracing: false });
  run.run({});
  const r = runJob(job, src, { library: referenceLibrary }), d6 = r.decks[k];
  assert.equal(d6.fault?.kind, 'cycle-cap'); assert.equal(d6.cycles, 4434);
  assert.match(run.viewData(0).data.caption, /the Bureau charges 2,544 cycles for this order; this deck allows 3,816/);
  assert.equal(r.decks.find((d) => d.name === 'survey net 14 × 14').fault?.routine, 'order');
  const tip = job.notes.tips.find((t) => t.id === 'charge').html.replace(/\s+/g, ' ');
  assert.match(tip, /plus any arithmetic on real numbers that <code>order<\/code> itself does/);
  assert.match(tip, /the cycles over the limit are your routine's own/);
});

test('FEWEST NEW ENTRIES: a p that is not a numbering stops bureausolve before any charge', () => {
  const job = byId.fewest;
  const r = runJob(job, { order: 'p[:] = 0\n' }, { library: referenceLibrary });
  for (const d of r.decks) {
    assert.equal(d.fault?.kind, 'native', `'${d.name}'`); assert.equal(d.cycles, 0);
    assert.match(d.fault.message, /p is not a numbering: every unknown must appear once/);
  }
});

test('RENUMBER, FEWEST NEW ENTRIES: no ordering method named before the last memo or in a tip', () => {
  const extra = [/tinney/i, /min(imum)?[ -]fill/i, /\bAMD\b/, /pseudo-?peripheral/i, /level structure/i, /gibbs/i, /stockmeyer/i, /\bGPS\b/, /bandwidth/i];
  for (const job of [byId.renumber, byId.fewest]) for (const re of [...METHOD_NAMES, ...extra]) {
    assert.ok(!re.test(job.title) && !re.test(cardBefore(job.brief)), `${job.id}: card names ${re}`);
    job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${job.id}: memo ${i + 1} names ${re}`));
    for (const t of job.notes?.tips || []) assert.ok(!re.test(t.html), `${job.id}: tip ${t.id} names ${re}`);
    for (const v of job.views || []) assert.ok(!re.test(v.title) && !re.test(v.about || ''), `${job.id}: view ${v.title} names ${re}`);
  }
});
// ============================================================================ end of SECTION B tests

// ============================================================================ SECTION C tests (9.6)
const wlJob = byId['weak-links'];
const wlDecks = () => decksOf(wlJob);
/** Run `src` as linksolve on one deck with no cycle cap; returns the final snapshot and cycles. */
function wlRun(src, deckName, uncapped = false) {
  const job = uncapped ? { ...wlJob, tests: (rng) => wlJob.tests(rng).map((d) => ({ ...d, cycleCap: 1e9 })) } : wlJob;
  const s = new JobSession(job, { linksolve: src }, { library: referenceLibrary });
  const r = s.startDeck(s.decks.findIndex((d) => d.name === deckName), { tracing: false });
  r.run();
  return { mem: r.snapshot() };
}
/** Cycles of `src` on one deck, with the deck's cap or none. */
function wlCycles(src, deckName, uncapped = false) {
  const job = uncapped ? { ...wlJob, tests: (rng) => wlJob.tests(rng).map((d) => ({ ...d, cycleCap: 1e9 })) } : wlJob;
  return runJob(job, { linksolve: src }, { library: referenceLibrary }).decks.find((d) => d.name === deckName).cycles;
}

test('WEAK LINKS: every deck but two by two is inside the card; caps are 40·n', () => {
  for (const d of wlDecks()) {
    const { A, b } = d.inputs, n = A.length;
    assert.equal(d.cycleCap, 40 * n, d.name);
    assert.ok(n <= 50 && b.length === n, d.name);
    for (const v of b) assert.ok(Math.abs(v) >= 1e-8 && Math.abs(v) <= 1e8, `${d.name}: b ${v}`);
    if (d.name === 'two by two') { assert.deepEqual(A, [[0.000001, 2], [3, 1]]); continue; }
    const f = ch9.weakLinksFamily(A);
    assert.equal(f.offPattern, 0, d.name);
    // one number s brings every |A[j, n−1]| and |A[n−1, j]| into [0.5, 5]; s is between 1e-4 and 1e5
    const sLo = f.edgeMax / 5, sHi = f.edgeMin / 0.5;
    assert.ok(sLo <= sHi * (1 + 1e-9) && sHi >= 1e-4 * (1 - 1e-9) && sLo <= 1e5 * (1 + 1e-9), `${d.name}: edges ${f.edgeMin}..${f.edgeMax}`);
    assert.ok(f.ratioMin >= 1e-6 * (1 - 1e-5) && f.ratioMax <= 3 * (1 + 1e-5), `${d.name}: |d/a| ${f.ratioMin}..${f.ratioMax}`);
    assert.ok(f.weak <= 3, `${d.name}: ${f.weak} weak`);
    assert.ok(Math.abs(f.corner - 1) <= 1e-5, `${d.name}: corner ${f.corner}`);
    assert.ok(f.rho >= 0.01 && f.cond <= 1e7, `${d.name}: rho ${f.rho}, cond ${f.cond}`);
  }
});

test('WEAK LINKS: the memos give the engine\'s figures', () => {
  const S = wlJob.solutions;
  const two = wlRun(S.naive.sources.linksolve, 'two by two').mem;
  assert.deepEqual(two.x, [0, 1]); assert.equal(two.A[1][1], -6000000);
  assert.match(wlJob.hints[0], /x = \[0, 1\]/); assert.match(wlJob.hints[0], /&minus;6,000,000/);
  const oc = 'one cut off, n = 40';
  const upto = (k) => wlRun(`for j in range(${k}):\n    m = A[n - 1, j] / A[j, j]\n    A[n - 1, n - 1] -= m * A[j, n - 1]\n    b[n - 1] -= m * b[j]\n`, oc).mem.A[39][39];
  assert.equal(upto(2), -180.039); assert.equal(upto(3), 4967300); assert.equal(upto(39), 4967300);
  // the −180.039 is kept as −180: station 2's update from a zero corner gives 4,967,480
  const fromZero = wlRun(`for j in range(2):\n    m = A[n - 1, j] / A[j, j]\n    A[n - 1, n - 1] -= m * A[j, n - 1]\nA[n - 1, n - 1] = 0\nm = A[n - 1, 2] / A[2, 2]\nA[n - 1, n - 1] -= m * A[2, n - 1]\n`, oc).mem.A[39][39];
  assert.equal(fromZero, 4967480); assert.match(wlJob.hints[1], /survives only as &minus;180,/);
  const A = wlDecks().find((d) => d.name === oc).inputs.A;
  assert.ok(Math.abs(Math.abs(A[2][2] / A[39][2]) - 1e-6) < 1e-11);
  assert.equal(wlRun(S.naive.sources.linksolve, oc).mem.x[2].toFixed(2), '4.18');
  assert.equal(wlRun(S.intended.sources.linksolve, oc).mem.x[2].toFixed(3), '0.104');
  assert.match(wlJob.hints[1], /&minus;180\.039 to 4,967,300/); assert.match(wlJob.hints[1], /4\.18/);
  // weaker down the line: exchanging whenever smaller swaps at all 39 stations and needs 3,553 cycles
  // with no limit; with the deck's limit it stops at 1,622 after 28 exchanges
  const wd = 'weaker down the line';
  // k[j] = 1 after the run exactly for the stations j whose row was exchanged with the exchange row
  const swapped = (src, name, uncapped = true) => wlRun(src, name, uncapped).mem.k.slice(0, -1).flatMap((v, j) => (v === 1 ? [j] : []));
  const swaps = (src, name, uncapped = true) => swapped(src, name, uncapped).length;
  const ws = S['exchange whenever smaller'].sources.linksolve;
  assert.equal(wlCycles(ws, wd, true), 3553); assert.equal(swaps(ws, wd), 39);
  assert.equal(wlCycles(ws, wd), 1622); assert.equal(swaps(ws, wd, false), 28);
  assert.match(wlJob.hints[1], /39 exchanges and 3,553\ncycles with no limit; on the deck it stops at 1,622 cycles, after 28 exchanges/);
  assert.equal(wlCycles(S.naive.sources.linksolve, wd), 550); assert.match(wlJob.hints[2], /550 cycles/);
  // memo 3: the intended program exchanges at stations 3 and 24 of 'one weak, one cut off', at most once elsewhere
  const ow = 'one weak, one cut off';
  for (const d of wlDecks()) if (d.name !== ow) assert.ok(swaps(S.intended.sources.linksolve, d.name) <= 1, d.name);
  assert.deepEqual(swapped(S.intended.sources.linksolve, ow), [3, 24]);
  assert.match(wlJob.hints[2], /twice on <em>one weak,\none cut off<\/em> \(at stations 3 and 24\)/);
});

test('WEAK LINKS: one weak, one cut off needs both exchanges: its stations, and the program that stops after one', () => {
  const d = wlDecks().find((x) => x.name === 'one weak, one cut off'), A = d.inputs.A, m = A.length - 1;
  assert.equal(Math.abs(A[3][3] / A[m][3]).toFixed(6), '0.050000'); assert.ok(Math.abs(Math.abs(A[24][24] / A[m][24]) - 1e-6) < 1e-11);
  const S = wlJob.solutions, src = S['only the first exchange'].sources.linksolve;
  assert.notEqual(src, S.intended.sources.linksolve);
  const r = runJob(wlJob, { linksolve: src }, { library: referenceLibrary });
  for (const x of r.decks) assert.equal(x.ok, x.name !== 'one weak, one cut off', x.name);
  assert.ok(r.decks.at(-1).error >= 3);
});

test('WEAK LINKS: card, memos and accepted note name no method before the last memo', () => {
  for (const re of [/partial pivot/i, /gauss/i, /threshold/i]) {
    assert.ok(!re.test(cardBefore(wlJob.brief)), `card names ${re}`);
    wlJob.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `memo ${i + 1} names ${re}`));
  }
  assert.ok(!/partial pivot|gauss/i.test(cardText(wlJob.brief)));
});
test('WEAK LINKS: a coherent arrow of 49 identical stations (inside the card) passes at 3·10⁻³; it reaches 1.33·10⁻³', () => {
  const n = 50, A = ch9.weakLinksArrow(Array(49).fill(-0.10004), Array(49).fill(4.999), Array(49).fill(0.5), 36.75);
  const b = [...Array(49).fill(5.0091), 34.2755], f = ch9.weakLinksFamily(A);
  assert.ok(f.weak === 0 && f.rho >= 0.01 && f.cond <= 1e7);
  const job = { ...wlJob, tests: () => [{ name: 'coherent', dims: { n }, inputs: { A, b }, cycleCap: 40 * n }] };
  const r = runJob(job, wlJob.solutions.intended.sources, { library: referenceLibrary });
  assert.ok(r.passed && r.decks[0].error > 0.4 && r.decks[0].error < 0.5, `ERROR ${r.decks[0].error}`);
});
// ============================================================================ end of SECTION C tests

// ============================================================================ SECTION D tests (9.7–9.9)
import { ref as refSecD } from '../src/engine/index.js';

/** Section D's own method names (beyond METHOD_NAMES): allowed only in the last memo and the accepted-panel note. */
const SECD_NAMES = [/\bshift/i, /jacobi/i, /gauss.?seidel/i, /meijerink/i, /vorst/i, /breakdown/i, /\bM-matri/i];
const SECD_IDS = ['helper-solve', 'partial-factor', 'breakdown'].filter((id) => byId[id]);

test('Section D: no method of its own named in a card or an early memo', () => {
  for (const id of SECD_IDS) {
    const job = byId[id];
    for (const re of SECD_NAMES) {
      if (re.source === 'breakdown' && id === 'breakdown') continue; // the job's title is the word itself
      assert.ok(!re.test(cardBefore(job.brief)), `${id}: card names ${re}`);
      job.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${id}: memo ${i + 1} names ${re}`));
    }
  }
});

/** κ of an SPD matrix, from 300 steps of power and inverse iteration (dense Cholesky); a close estimate from below. */
function secdKappa(A) {
  const n = A.length, C = A.map((r) => [...r]);
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < j; k++) C[j][j] -= C[j][k] * C[j][k];
    if (!(C[j][j] > 0)) return Infinity;
    C[j][j] = Math.sqrt(C[j][j]);
    for (let i = j + 1; i < n; i++) { for (let k = 0; k < j; k++) C[i][j] -= C[i][k] * C[j][k]; C[i][j] /= C[j][j]; }
  }
  const solve = (b) => { const y = [...b]; for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) y[i] -= C[i][k] * y[k]; y[i] /= C[i][i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) y[i] -= C[k][i] * y[k]; y[i] /= C[i][i]; } return y; };
  const mul = (x) => A.map((r) => r.reduce((s, v, j) => s + v * x[j], 0));
  const iterate = (op) => { let x = A.map((_, i) => 1 + ((i * 7919) % 13) / 13), lam = 0;
    for (let t = 0; t < 300; t++) { const y = op(x), nx = Math.hypot(...x); lam = y.reduce((s, v, i) => s + v * x[i], 0) / (nx * nx); const ny = Math.hypot(...y); x = y.map((v) => v / ny); } return lam; };
  return iterate(mul) * iterate(solve);
}

/** The last-memo-free check of a deck's L lists: lower half of A's pattern, columns increasing, diagonal last. */
function secdLowerPattern(d, A) {
  const { lstart, lcol } = d.inputs, n = d.dims.n;
  assert.equal(lstart.length, n + 1); assert.equal(lstart[0], 0); assert.equal(lstart[n], lcol.length);
  assert.equal(lcol.length, d.dims.nl);
  for (let i = 0; i < n; i++) {
    const row = lcol.slice(lstart[i], lstart[i + 1]);
    const want = A[i].map((v, j) => j).filter((j) => j <= i && (A[i][j] !== 0 || j === i));
    assert.deepEqual(row, want, `'${d.name}': row ${i} of L's pattern`);
  }
}

test('HELPER: every deck is a plate inside the card (5-point, conductances 0.1 to 100, n ≤ 400, κ ≤ 11,000) with the Bureau\'s L', () => {
  const job = byId['helper-solve'];
  for (const d of decksOf(job)) {
    const A = listDeck(d), n = d.dims.n;
    assert.ok(n <= 400 && d.cycleCap === 1200 * n, `'${d.name}'`);
    A.forEach((r, i) => {
      const off = r.filter((v, j) => j !== i && v !== 0);
      assert.ok(off.length <= 4 && off.every((v) => v <= -0.1 && v >= -100), `'${d.name}' row ${i}`);
      const edge = r[i] + off.reduce((s, v) => s + v, 0);
      assert.ok(edge >= -1e-5 * r[i] && r[i] > 0, `'${d.name}' row ${i}: diagonal below the sum of its conductances`);
      r.forEach((v, j) => assert.equal(v, A[j][i], `'${d.name}': not symmetric at ${i}, ${j}`));
    });
    const kappa = secdKappa(A);
    assert.ok(kappa <= 11000, `'${d.name}': κ ${kappa}`);
    if (d.name === 'copper inlay 16 × 16') assert.ok(kappa > 10000, 'the inlay reaches the card\'s κ');
    secdLowerPattern(d, A);
    assert.ok(ch9.patternErrorSecD(A, d.inputs.lstart, d.inputs.lcol, d.inputs.lval) <= 2e-5, `'${d.name}': L is not the partial factor`);
    for (const v of d.inputs.b) assert.ok(Math.abs(v) >= 0.01 && Math.abs(v) <= 9, `'${d.name}': b ${v}`);
  }
  const old = decksOf(job).find((d) => d.inputs.x);
  assert.ok(old.inputs.x[0] === 0 && old.inputs.x.slice(1).every((v) => v === 9), 'a deck whose x holds old numbers after a 0');
});

test('HELPER: the acceptance can be met for every b: the exact x kept to 6 digits passes, and so does the intended on b = 1.005 everywhere', () => {
  const job = byId['helper-solve'];
  const r6 = (v) => Number(v.toPrecision(6));
  for (const d of decksOf(job)) {
    const A = listDeck(d), x = refSecD.solve(A, d.inputs.b).map(r6);
    assert.ok(ch9.helperMeasureSecD(d.inputs, x) <= 0.5e-3, `'${d.name}': the exact x rounded does not pass`);
  }
  // the review's case: on the inlay, b = 1.005 everywhere leaves at least 0.020 in |b − A·x| for any 6-digit x
  const inlay = structuredClone(decksOf(job).find((d) => d.name === 'copper inlay 16 × 16'));
  inlay.inputs.b = inlay.inputs.b.map(() => 1.005);
  const r = runJob({ ...job, tests: () => [inlay] }, job.solutions.intended.sources, { library: referenceLibrary });
  assert.ok(r.passed, r.failures?.join('; '));
  assert.ok(r.decks[0].error <= 0.5, `ERROR ${r.decks[0].error}`);
});

test('HELPER: a fixed number of steps that passes the other decks is too few on copper squares', () => {
  const job = byId['helper-solve'];
  const fixed = (k) => job.solutions['a fixed 16 steps'].sources.helpsolve.replace('range(16)', `range(${k})`);
  assert.ok(!/dot\(r, r\)/.test(fixed(16)));
  for (const k of [16, 17]) {
    const r = runJob(job, { helpsolve: fixed(k) }, { library: referenceLibrary });
    for (const d of r.decks) assert.equal(d.ok, d.name !== 'copper squares 18 × 18', `${k} steps, '${d.name}'`);
  }
});

test('HELPER: the native helper is HELPER_PROGRAM, to the cycle and the digit, and faults as the card says', () => {
  const job = byId['helper-solve'];
  const decks = decksOf(job).slice(0, 3);
  const capture = (j) => { const mems = []; return [{ ...j, tests: () => decks.map((d) => structuredClone(d)), check: (t, m, i) => { mems.push([...m.x, ...m.z]); return j.check(t, m, i); } }, mems]; };
  const [jn, mn] = capture(job);
  const [jp, mp] = capture({ ...job, natives: {}, routines: [...job.routines, { name: 'helper', params: job.natives.helper.params, starter: '' }] });
  const rn = runJob(jn, job.solutions.intended.sources, { library: referenceLibrary });
  const rp = runJob(jp, { ...job.solutions.intended.sources, helper: ch9.HELPER_PROGRAM }, { library: referenceLibrary });
  rn.decks.forEach((d, k) => { assert.equal(d.cycles, rp.decks[k].cycles, d.name); assert.deepEqual(mn[k], mp[k], d.name); });
  const one = { ...job, tests: () => [structuredClone(decks[0])] };
  const same = runJob(one, { helpsolve: 'helper(lstart, lcol, lval, r, r)\n' }, { library: referenceLibrary }).decks[0].fault;
  assert.equal(same?.kind, 'native'); assert.match(same.message, /r and z must be different vectors/);
  const zeroed = structuredClone(decks[0]); zeroed.inputs.lval[zeroed.inputs.lstart[1] - 1] = 0;
  const z = runJob({ ...job, tests: () => [zeroed] }, { helpsolve: 'helper(lstart, lcol, lval, b, x)\n' }, { library: referenceLibrary }).decks[0].fault;
  assert.equal(z?.kind, 'divide-by-zero');
  const d0 = decks[0];
  assert.equal(runJob(one, { helpsolve: 'helper(lstart, lcol, lval, b, x)\n' }, { library: referenceLibrary }).decks[0].cycles, 4 * (d0.dims.nl - d0.dims.n) + 8 * d0.dims.n);
});

test('HELPER: the memos\' figures are the engine\'s', () => {
  const job = byId['helper-solve'];
  const inlay = (sources) => runJob(job, sources, { library: referenceLibrary }).decks.find((d) => d.name === 'copper inlay 16 × 16');
  const last = (d) => d.samples.points[d.samples.points.length - 1];
  const naive = inlay(job.solutions.naive.sources);
  assert.equal(naive.fault?.kind, 'cycle-cap'); assert.equal(last(naive).calls.listmul, 61);
  assert.equal(Math.round(100 * last(naive).y[0]), 24);
  const corr = inlay(job.solutions['helper corrections only'].sources);
  assert.equal(corr.fault?.kind, 'cycle-cap'); assert.equal(last(corr).calls.listmul, 41);
  assert.equal(Math.round(1000 * last(corr).y[0]) / 10, 6.8);
  const once = inlay({ helpsolve: 'helper(lstart, lcol, lval, b, x)\n' });
  assert.equal(once.cycles, 3968);
  const s1 = new JobSession(job, { helpsolve: 'helper(lstart, lcol, lval, b, x)\n' }, { library: referenceLibrary });
  const k1 = s1.decks.findIndex((d) => d.name === 'copper inlay 16 × 16'), run1 = s1.startDeck(k1, { tracing: false }); run1.run({});
  const D1 = s1.decks[k1], A1 = listDeck(D1), x1 = run1.snapshot().x, b1 = D1.inputs.b;
  assert.equal(Math.round(100 * Math.hypot(...b1.map((v, i) => v - A1[i].reduce((t, a, j) => t + a * x1[j], 0))) / Math.hypot(...b1)), 21);
  const ok = inlay(job.solutions.intended.sources);
  assert.equal(last(ok).calls.listmul, 13);
  const free = { ...job, tests: (rng) => job.tests(rng).map((d) => ({ ...d, cycleCap: 1e9 })) };
  const long = runJob(free, job.solutions.naive.sources, { library: referenceLibrary }).decks.find((d) => d.name === 'copper inlay 16 × 16');
  assert.equal(long.samples.points[long.samples.points.length - 1].calls.listmul, 170);
  assert.match(job.solutions.naive.sources.helpsolve, /rr <= 2\.5e-7 \* bb/); assert.match(job.solutions.intended.sources.helpsolve, /dot\(r, r\) <= 2\.5e-7 \* bb/);
  for (const [text, n] of [[job.hints[0], '307,200'], [job.hints[0], '3,968'], [job.hints[1], '21 % of r'], [job.hints[1], '6.8 %'], [job.hints[1], '170 steps'], [job.hints[1], '5&middot;10<sup>&minus;4</sup> of b'],
    [job.hints[2], '2.5&middot;10<sup>&minus;7</sup>\nb&middot;b'], [job.hints[2], 'needs 13 steps'], [cardText(job.brief), '172,800']]) assert.ok(text.includes(n), n);
  // the step counts assume a listmul at 2 cycles an entry (LISTS's par); the memos and the tip say so
  const lm = runJob({ ...job, tests: (rng) => job.tests(rng).filter((d) => d.name === 'copper inlay 16 × 16') }, { helpsolve: 'listmul(rowstart, col, val, b, x)\n' }, { library: referenceLibrary });
  assert.equal(lm.decks[0].cycles, 2 * decksOf(job).find((d) => d.name === 'copper inlay 16 × 16').dims.nz);
  assert.match(job.hints[0], /costs 2\ncycles for each entry of A, as LISTS's par does/); assert.match(job.notes.tips[0].html, /as fast as LISTS's par \(the Bureau's costs 3\)/);
});

test('HELPER: the last memo\'s stop passes the review\'s checkerboard plate (κ 825) inside its limit', () => {
  const job = byId['helper-solve'];
  // 20 × 20 cells, high where (row + col) % 4 < 2; 60 between two high cells and from a high cell to the edge, 1 elsewhere; b = 1
  const hi = (i, j) => (i + j) % 4 < 2, r6 = (v) => Number(v.toPrecision(6));
  const A = ch9.gridLaplacian(20, 20, (i, j, a, b) => (a === i && b === j ? (hi(i, j) ? 60 : 1) : (hi(i, j) && hi(a, b) ? 60 : 1))).map((r) => r.map(r6));
  const c = ch9.toCSR(A), { lstart, lcol } = ch9.lowerListsSecD(A), lval = ch9.machinePartialSecD(A, lstart, lcol);
  assert.ok(ch9.patternErrorSecD(A, lstart, lcol, lval) <= 2e-5);
  const deck = { name: 'checkerboard', dims: { n: 400, nz: c.col.length, nl: lcol.length }, inputs: { ...c, lstart, lcol, lval, b: new Array(400).fill(1) }, cycleCap: 1200 * 400 };
  const r = runJob({ ...job, tests: () => [deck] }, job.solutions.intended.sources, { library: referenceLibrary });
  assert.ok(r.passed, r.failures?.join('; ')); assert.ok(r.decks[0].cycles <= 0.97 * deck.cycleCap && r.decks[0].error <= 0.5, `${r.decks[0].cycles} cycles, ERROR ${r.decks[0].error}`);
});

/** The view `k` of a job after a full run of deck `d` with `sources`. */
function secdView(job, sources, d, k = 0) {
  const run = new JobSession(job, sources, { library: referenceLibrary }).startDeck(d, { tracing: false });
  run.run({});
  return run.viewData(k);
}

test('PARTIAL FACTOR: every deck is inside the card (symmetric, signs, 1 % dominant, ≤ 8 off the diagonal, 10⁻³ to 10³) with L\'s pattern sorted', () => {
  const job = byId['partial-factor'];
  for (const d of decksOf(job)) {
    const A = listDeck(d), n = d.dims.n;
    assert.ok(n <= 400, d.name);
    A.forEach((r, i) => r.forEach((v, j) => {
      assert.equal(v, A[j][i], `'${d.name}': not symmetric at ${i}, ${j}`);
      if (i === j) assert.ok(v > 0, `'${d.name}': A[${i}, ${i}]`); else assert.ok(v <= 0, `'${d.name}': A[${i}, ${j}] = ${v}`);
    }));
    assert.ok(ch9.dominance(A) >= 1.01, `'${d.name}': dominance ${ch9.dominance(A)}`);
    assert.ok(A.every((r, i) => r.filter((v, j) => v !== 0 && j !== i).length <= 8), `'${d.name}': a row with more than 8 off the diagonal`);
    for (const v of d.inputs.val) assert.ok(Math.abs(v) >= 1e-3 && Math.abs(v) <= 1e3, `'${d.name}': ${v}`);
    secdLowerPattern(d, A);
  }
  const names = decksOf(job).map((d) => d.name);
  assert.ok(decksOf(job).some((d) => d.inputs.lval?.every((v) => v === 9)), 'a deck whose lval holds old numbers');
  const net = listDeck(decksOf(job)[names.indexOf('survey net 12 × 12')]);
  assert.ok(net.some((r, i) => r.filter((v, j) => v !== 0 && j !== i).length >= 6), 'the net has stations tied to 6 or more');
});

test('PARTIAL FACTOR: the memos\' figures and the picture are the engine\'s; the shortcut passes every plate', () => {
  const job = byId['partial-factor'];
  const plate = listDeck(decksOf(job)[0]);
  assert.ok(plate.every((r, i) => r[i] === 4.04 && r.every((v, j) => j === i || v === 0 || v === -1)));
  assert.deepEqual(listDeck(decksOf(job)[1]), [[4, -1, -1], [-1, 4, -1], [-1, -1, 4]]);
  const naive = secdView(job, job.solutions.naive.sources, 0);
  const diag = naive.data.cells.map((r, i) => Math.round(r[i] * 1000) / 1000);
  assert.deepEqual(diag, [0, 0.061, 0.061, 0.061, 0.123, 0.123, 0.061, 0.123, 0.123]);
  assert.deepEqual(ch9.lowerListsSecD(plate).lcol.slice(ch9.lowerListsSecD(plate).lstart[4], ch9.lowerListsSecD(plate).lstart[5]), [1, 3, 4]);
  const ok = secdView(job, job.solutions.intended.sources, 0);
  assert.match(ok.data.caption, /largest on the pattern \d(\.\d)? × 10⁻⁶; off it 0\.07/);
  const short = runJob(job, job.solutions['products on the diagonal only'].sources, { library: referenceLibrary });
  for (const d of short.decks) assert.equal(d.ok, !['three in a ring', 'four, all tied', 'survey net 12 × 12', 'survey net, evens first'].includes(d.name), d.name);
  for (const s of ['0.061', '0.12', '4.04', '0.495', 'columns 1, 3 and 4']) assert.ok(job.hints.join(' ').includes(s), s);
});

test('PARTIAL FACTOR: four, all tied needs two common columns; a negative diagonal is refused; room for the slow dot products', () => {
  const job = byId['partial-factor'];
  const four = decksOf(job).find((d) => d.name === 'four, all tied');
  assert.deepEqual(listDeck(four), [[4, -1, -1, -1], [-1, 4, -1, -1], [-1, -1, 4, -1], [-1, -1, -1, 4]]);
  const first = runJob(job, job.solutions['one common column only'].sources, { library: referenceLibrary });
  for (const d of first.decks) assert.equal(d.ok, !['four, all tied', 'survey net, evens first'].includes(d.name), d.name);
  // the review's shortcut: give up the walk at the first column that does not match, once one has; only the renumbered net catches it
  const run = runJob(job, job.solutions['common columns side by side only'].sources, { library: referenceLibrary });
  for (const d of run.decks) assert.equal(d.ok, d.name !== 'survey net, evens first', d.name);
  const names = decksOf(job).map((d) => d.name), net = listDeck(decksOf(job)[names.indexOf('survey net 12 × 12')]);
  const evens = [...Array(144).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
  assert.deepEqual(listDeck(decksOf(job)[names.indexOf('survey net, evens first')]), ch9.permute(net, evens), 'the same net, even-numbered stations first');
  const neg = runJob(job, { partial: `${job.solutions.intended.sources.partial}lval[:] = -lval\n` }, { library: referenceLibrary });
  assert.ok(neg.decks.every((d) => !d.ok && /must be positive/.test(d.message)));
  assert.ok(job.limits.stepsPerTest >= 2e7, 'memo 2 done column by column took 5.86 M steps on layers 20 × 20 in the review');
  assert.match(job.hints[1], /with L\[i, i\] = &radic;A\[i, i\]\nit comes out too large by those squares: in row 4, by 2 &times; 1\/4\.04 = 0\.495/);
});

test('BREAKDOWN: every deck is inside the card (symmetric, positive definite, ≤ 20 a row and a column, 10⁻⁶ to 10³) with L\'s pattern sorted', () => {
  const job = byId.breakdown;
  for (const d of decksOf(job)) {
    const A = listDeck(d), n = d.dims.n;
    assert.ok(n <= 400, d.name);
    A.forEach((r, i) => r.forEach((v, j) => assert.equal(v, A[j][i], `'${d.name}': not symmetric at ${i}, ${j}`)));
    assert.ok(Number.isFinite(secdKappa(A)), `'${d.name}': not positive definite`);
    const { row, col } = ch9.degrees(A);
    assert.ok(row <= 20 && col <= 20, `'${d.name}': ${row} a row, ${col} a column`);
    for (const v of d.inputs.val) assert.ok(Math.abs(v) >= 1e-6 && Math.abs(v) <= 1e3, `'${d.name}': ${v}`);
    for (const v of d.inputs.b) assert.ok(Math.abs(v) >= 0.01 && Math.abs(v) <= 9, `'${d.name}': b ${v}`);
    secdLowerPattern(d, A);
  }
});

test('BREAKDOWN: the partial factor breaks down where the memos say, the shifts are as stated, and the caps come from the composed run', () => {
  const job = byId.breakdown, decks = decksOf(job);
  const A4 = listDeck(decks[0]);
  assert.deepEqual(A4, [[4.7, 4, 1, -1], [4, 4.7, 0, -3], [1, 0, 4.7, 2], [-1, -3, 2, 4.7]]);
  // float64 pivots of the full factor and of the factor kept to the pattern (memos 1 and 2)
  const pivots = (keep) => { const L = ch9.zeros(4), piv = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) { if (keep && A4[i][j] === 0) continue; let s = A4[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { piv.push(s); L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; } return { piv, L }; };
  const kept = pivots(true).piv, full = pivots(false);
  assert.deepEqual(kept.map((v) => Number(v.toPrecision(6))), [4.7, 1.29574, 4.48723, -0.167853]);
  assert.equal(full.piv[3].toFixed(3), '0.760'); assert.equal(full.L[2][1].toFixed(3), '-0.748');
  assert.equal(Math.min(...refSecD.symEig(A4).values).toFixed(2), '0.14');
  const naive = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  assert.match(naive.decks[0].fault?.message ?? '', /sqrt\(-0\.167830\)/);
  const shifts = decks.map((d) => ch9.neededShiftSecD(listDeck(d)));
  assert.deepEqual(shifts, [0.008, 0.256, 0.016, 0.008, 0.008, 0, 0.032, 0]);
  assert.match(naive.decks[1].fault?.message ?? '', /sqrt\(-/);
  // memo 2: 0.4 % more on the diagonal leaves the last pivot at −0.067, 0.8 % makes it 0.030 (float64 and the machine)
  const shifted = (c) => { const B = A4.map((r, i) => r.map((v, j) => (i === j ? v * (1 + c) : v))), L = ch9.zeros(4), piv = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) { if (B[i][j] === 0) continue; let t = B[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k];
      if (i === j) { piv.push(t); L[i][i] = Math.sqrt(Math.max(t, 0)); } else L[i][j] = t / L[j][j]; } return piv[3]; };
  assert.equal(shifted(0.004).toFixed(3), '-0.067'); assert.equal(shifted(0.008).toFixed(3), '0.030');
  const pat = ch9.lowerListsSecD(A4);
  assert.equal(ch9.machinePartialSecD(A4, pat.lstart, pat.lcol, 0.004), null);
  const l8 = ch9.machinePartialSecD(A4, pat.lstart, pat.lcol, 0.008); assert.equal((l8[pat.lstart[4] - 1] ** 2).toFixed(3), '0.030');
  assert.ok(job.hints[1].includes('negative (&minus;0.067),\nand 0.8 % more makes it 0.030'));
  for (const [name, broke] of [['truss 1', true], ['truss 2', true], ['truss 3', true], ['truss 4', false], ['truss 5', true], ['wide truss 6 × 14', false]]) {
    assert.equal(naive.decks.find((d) => d.name === name).fault?.kind === 'sqrt-negative', broke, name);
  }
  const composed = runJob(job, job.solutions.intended.sources, { library: bureauLibrary });
  composed.decks.forEach((d, i) => assert.equal(decks[i].cycleCap, Math.ceil(d.cycles / 0.7 / 100) * 100, d.name));
  // memo 1 quotes the machine's 6-digit pivots (4.7, 1.29575, 4.48724, −0.16783), seen at the sqrt in partial
  for (const s of ['sqrt(-0.167830)', '0.14', '1.29575, 4.48724', '0.760', '-0.167853'.replace('-', '&minus;'), 'c = 0.008', 'needs 0.256', '0.008 to 0.032']) assert.ok(job.hints.join(' ').includes(s), s);
  for (const s of ['1,700', '2,300', '227,700', '1,176,500']) assert.ok(cardText(job.brief).includes(s), s);
});

test('BREAKDOWN: check case 1 is no truss; check case 2 defeats every fixed c; the card describes the generator\'s bars', () => {
  const job = byId.breakdown, decks = decksOf(job);
  // a pin-jointed bar between joints p and q adds −k·u·uᵀ to their (symmetric) cross block; check case 1's is not symmetric
  const A4 = listDeck(decks[0]), cross = [[A4[0][2], A4[0][3]], [A4[1][2], A4[1][3]]];
  assert.notEqual(cross[0][1], cross[1][0]);
  assert.match(cardText(job.brief), /two\nsmall check cases, which are not trusses|two small check cases, which are not trusses/);
  assert.deepEqual(listDeck(decks[1]), [[6, 3, 4, -1], [3, 3.5, 0, -3], [4, 0, 5, 2], [-1, -3, 2, 3.5]]);
  // check case 2 needs each A[i, i] at least 19.3 % heavier (to 6 digits)
  const A2 = listDeck(decks[1]), p2 = ch9.lowerListsSecD(A2);
  assert.equal(ch9.machinePartialSecD(A2, p2.lstart, p2.lcol, 0.192), null); assert.ok(ch9.machinePartialSecD(A2, p2.lstart, p2.lcol, 0.194));
  // a fixed c large enough for check case 2 takes truss 4 over its limit
  const fixed = runJob(job, job.solutions['always c = 0.2'].sources, { library: referenceLibrary });
  assert.ok(fixed.decks[1].ok); assert.equal(fixed.decks.find((d) => d.name === 'truss 4').fault?.kind, 'cycle-cap');
  // the generator's sections (trussSecD's stiff()): 1 or 30 on trusses 1 to 5, 10^(−1.5…1.5) on the wide truss; a bar's stiffness is section / length
  assert.match(cardText(job.brief), /sections 30 times stiffer than\nthe other bars|sections 30 times stiffer than the other bars/);
  assert.match(cardText(job.brief), /sections range from 0\.03 to 30/);
});

test('BREAKDOWN: memo 2 claims only what is true of a heavier diagonal; room for the factor done column by column', () => {
  const job = byId.breakdown;
  // the review's case: a small addition lowers the last pivot of the partial factor; a large one makes every pivot most of its diagonal
  const B = [[2, 2, 0, 2, 1], [-2, -1, 1, 0, 1]], d = [0.1, 0.1, 0.1, 0.1, 1];
  const A = d.map((di, i) => d.map((_, j) => B[0][i] * B[0][j] + B[1][i] * B[1][j] + (i === j ? di : 0)));
  const pivots = (c) => { const L = ch9.zeros(5), piv = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++) { if (A[i][j] === 0 && i !== j) continue; let t = i === j ? (1 + c) * A[i][i] : A[i][j];
      for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; if (i === j) { piv.push(t / ((1 + c) * A[i][i])); L[i][i] = Math.sqrt(t); } else L[i][j] = t / L[j][j]; } return piv; };
  assert.equal(A[2][3], 0);
  assert.ok(pivots(0.01)[4] < pivots(0)[4], 'a 1 % addition leaves a smaller share of the last diagonal');
  assert.ok(pivots(10).every((p) => p > 0.9), 'c = 10 leaves every pivot above 90 % of its diagonal');
  assert.doesNotMatch(job.hints[1], /the heavier the diagonal/);
  assert.ok(job.hints[1].includes('A small addition\nneed not raise every pivot'));
  assert.ok(job.limits.stepsPerTest >= 2e7, 'the factor done column by column took 7.2 M steps on truss 5');
});

// ============================================================================ end of SECTION D tests

// ============================================================================ SECTION E tests (9.10–9.12)

/** Method names of section E's jobs, beyond METHOD_NAMES: only in the last memo and the accepted-panel note. */
const METHOD_NAMES_E = [/jacobian/i, /graph/i, /greedy/i, /dangling/i, /power (method|iteration)/i, /brin/i, /\bpage\b/i, /damping/i, /teleport/i];

test('section E: no method named in a title, card, early memo, syntax box or tip', () => {
  for (const id of ['three-probes', 'probes-by-pattern', 'ranking']) {
    const job = byId[id];
    const early = [job.title, cardBefore(job.brief), ...job.hints.slice(0, -1),
      ...(job.notes?.syntax || []).map((s) => s.html), ...(job.notes?.tips || []).map((t) => t.html)];
    for (const re of METHOD_NAMES_E) early.forEach((text, k) => assert.ok(!re.test(text), `${id}: text ${k} names ${re}`));
  }
});

test('THREE PROBES: every deck is inside the card (2 ≤ n ≤ 90, three nonzero diagonals in 1e-3..1e3, not symmetric)', () => {
  const job = byId['three-probes'];
  const decks = decksOf(job);
  for (const d of decks) {
    const n = d.dims.n;
    assert.ok(n >= 2 && n <= 90, `'${d.name}': n ${n}`);
    assert.ok(d.td.length === n && d.tlo.length === n && d.tup.length === n, `'${d.name}': diagonal lengths`);
    const entries = [...d.td, ...d.tlo.slice(1), ...d.tup.slice(0, -1)];
    for (const v of entries) assert.ok(Math.abs(v) >= 1e-3 && Math.abs(v) <= 1e3 && v === ch9.r6(v), `'${d.name}': ${v}`);
    for (let i = 0; i + 1 < n; i++) assert.notEqual(d.tup[i], d.tlo[i + 1], `'${d.name}': T[${i}, ${i + 1}] = T[${i + 1}, ${i}]`);
  }
  assert.ok(decks.some((d) => ['lo', 'd', 'up', 'v', 'y'].every((k) => d.inputs[k]?.every((x) => x === 9))), 'a deck with old numbers everywhere');
  assert.ok(decks.some((d) => Math.max(...d.td.map(Math.abs)) > 100 && Math.min(...d.td.map(Math.abs)) < 0.01), 'a deck over the whole range');
  // round 5: a size above 2 whose last group of columns 3 apart has two columns (n = 5), so a program that reads only
  // the first column of a short last group fails there and nowhere else
  assert.ok(decks.some((d) => d.dims.n > 2 && d.dims.n % 3 === 2), 'a deck with n ≡ 2 (mod 3) above 2');
  const tail = runJob(job, job.solutions['a last group of two gets one column'].sources, { library: referenceLibrary });
  assert.deepEqual(tail.decks.filter((d) => !d.ok).map((d) => d.name), ['five']);
});

test('THREE PROBES: the memos give the engine\'s figures', () => {
  const job = byId['three-probes'];
  const four = decksOf(job).find((d) => d.name === 'four');
  // memo 1: T[i, j] = i + 1 + (j + 1)/10 on the three diagonals, so T[2, 1] = 3.2
  for (let i = 0; i < 4; i++) {
    assert.equal(four.td[i], ch9.r6(i + 1 + (i + 1) / 10));
    if (i > 0) assert.equal(four.tlo[i], ch9.r6(i + 1 + i / 10));
    if (i < 3) assert.equal(four.tup[i], ch9.r6(i + 1 + (i + 2) / 10));
  }
  assert.equal(four.tlo[2], 3.2);
  const naive = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  assert.ok(naive.decks[0].ok && naive.decks[1].ok, 'one vector per column passes two and three');
  const f = naive.decks.find((d) => d.name === 'four').fault;
  assert.equal(f?.kind, 'call-quota');
  assert.ok(job.hints[0].replace(/\s+/g, ' ').includes(f.message), f.message);
  // memo 1: after the first call only y[0] and y[1] are nonzero; memo 2: v[0] = v[3] = 1 reads both columns
  const s = session(job, { recover: 'v[:] = 0\nv[0] = 1\napply(v, y)\nv[0] = 1\nv[3] = 1\napply(v, d)\n' });
  const run = s.startDeck(s.decks.findIndex((d) => d.name === 'four'), { tracing: false }); run.run();
  const m = run.snapshot();
  assert.deepEqual(m.y, [1.1, 2.1, 0, 0]);
  assert.deepEqual(m.d, [four.td[0], four.tlo[1], four.tup[2], four.td[3]]);
  // the card: apply costs 5·n, three calls on every deck
  const ok = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
  ok.decks.forEach((d, i) => assert.equal(d.cycles, 3 * 5 * decksOf(job)[i].dims.n, `'${d.name}'`));
  ok.decks.forEach((d) => assert.deepEqual(d.calls, { apply: 3 }));
  // the card: apply works each entry out to about 16 digits, then rounds it to 6 (2.1 − 4.4 + 2.3 is not 0 there)
  const s2 = session(job, { recover: 'v[:] = 0\nv[0] = 1\nv[1] = -2\nv[2] = 1\napply(v, y)\n' });
  const run2 = s2.startDeck(s2.decks.findIndex((d) => d.name === 'four'), { tracing: false }); run2.run();
  const y1 = run2.snapshot().y[1];
  assert.ok(y1 !== 0 && Math.abs(y1) < 1e-15, String(y1));
  assert.match(cardText(job.brief).replace(/\s+/g, ' '), /working each entry out to about 16 digits and then rounding it to 6/);
});

/** Row lists of a PROBES BY PATTERN deck, sorted. */
const pbpRowsE = (d) => Array.from({ length: d.dims.n }, (_, i) => d.inputs.col.slice(d.inputs.rowstart[i], d.inputs.rowstart[i + 1]).sort((a, b) => a - b));

test('PROBES BY PATTERN: every deck is inside the card, and its quota is greedy grouping in natural order', () => {
  const job = byId['probes-by-pattern'];
  const decks = decksOf(job);
  assert.deepEqual(decks.map((d) => d.name), Object.keys(ch9.PBP_QUOTAS));
  for (const d of decks) {
    const { rowstart, col } = d.inputs, n = d.dims.n;
    assert.ok(n <= 100 && d.dims.nz <= 1000 && col.length === d.dims.nz && rowstart.length === n + 1 && rowstart[0] === 0 && rowstart[n] === d.dims.nz, `'${d.name}'`);
    const rows = pbpRowsE(d), at = new Map();
    rows.forEach((cols, i) => {
      assert.ok(cols.length <= 9 && cols.includes(i) && new Set(cols).size === cols.length, `'${d.name}': row ${i}`);
      for (let k = rowstart[i]; k < rowstart[i + 1]; k++) at.set(`${i},${col[k]}`, d.sealed[k]);
    });
    for (const [key, a] of at) {
      const [i, j] = key.split(',').map(Number);
      assert.ok(Math.abs(a) >= 1e-3 && Math.abs(a) <= 1e3 && a === ch9.r6(a), `'${d.name}': A[${i}, ${j}] = ${a}`);
      assert.ok(at.has(`${j},${i}`), `'${d.name}': A[${i}, ${j}] listed, A[${j}, ${i}] not`);
      if (i !== j) assert.notEqual(Math.abs(a), Math.abs(at.get(`${j},${i}`)), `'${d.name}': A[${i}, ${j}] and A[${j}, ${i}]`);
    }
    assert.ok(d.inputs.group.every((g) => g === -1), `'${d.name}': group starts at −1`);
    assert.equal(d.calls.apply, ch9.greedyProbes(rows), `'${d.name}'`);
    assert.equal(d.calls.apply, ch9.PBP_QUOTAS[d.name], `'${d.name}'`);
    assert.ok(cardText(job.brief).includes(`${d.calls.apply} on <em>${d.name}</em>`), `'${d.name}': quota on the card`);
  }
  assert.ok(decks.some((d) => d.inputs.val?.every((x) => x === 9)), 'a deck with old numbers in val');
});

test('PROBES BY PATTERN: the memos give the engine\'s figures', () => {
  const job = byId['probes-by-pattern'];
  const plate = decksOf(job).find((d) => d.name === 'plate 10 × 10'), rows = pbpRowsE(plate);
  // memo 1: row 11 lists columns 1, 10, 11, 12 and 21; rows reach 10 columns either side; stride 21; quota 7
  assert.deepEqual(rows[11], [1, 10, 11, 12, 21]);
  assert.equal(Math.max(...rows.flatMap((cols, i) => cols.map((c) => Math.abs(c - i)))), 10);
  const naive = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  assert.ok(naive.decks[0].ok && naive.decks[1].ok, 'the stride passes the first two decks');
  const f = naive.decks.find((d) => d.name === 'plate 10 × 10').fault;
  assert.equal(f?.kind, 'call-quota'); assert.match(f.message, /apply may be called 7 times on this deck; this was call 8/);
  // memo 2: column 0 shares a row with columns 1, 2, 10, 11 and 20 only
  const partners = new Set(rows.filter((cols) => cols.includes(0)).flat()); partners.delete(0);
  assert.deepEqual([...partners].sort((a, b) => a - b), [1, 2, 10, 11, 20]);
  // tip: on five diagonals, columns 0 and 3 both have entries in rows 1 and 2
  const five = pbpRowsE(decksOf(job).find((d) => d.name === 'five diagonals, n = 20'));
  assert.deepEqual(five.map((cols, i) => (cols.includes(0) && cols.includes(3) ? i : -1)).filter((i) => i >= 0), [1, 2]);
  // memo 3: the grouping it describes meets each quota exactly, and the picture shows its groups
  const ok = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
  ok.decks.forEach((d) => assert.equal(d.calls.apply, d.quotas.apply, `'${d.name}'`));
  const s = session(job), k = s.decks.indexOf(s.decks.find((d) => d.name === 'plate 10 × 10'));
  const run = s.startDeck(k, { tracing: false }); run.run();
  const view = run.viewData(0);
  assert.ok(view.ok && view.data.groups.length === 100 && view.data.caption === 'columns in 7 groups', JSON.stringify(view.data?.caption));
});

test('PROBES BY PATTERN: rows of at most 3 entries need not be three diagonals; the step limit is on the card', () => {
  const job = byId['probes-by-pattern'];
  const d = decksOf(job).find((x) => x.name === 'chain, renumbered'), rows = pbpRowsE(d);
  assert.ok(rows.every((cols) => cols.length <= 3));
  // columns j % 3 share a row, so j % 3 cannot be read straight off; first fit needs the deck's quota
  assert.ok(rows.some((cols) => cols.some((a) => cols.some((b) => a < b && a % 3 === b % 3))));
  const shortcut = runJob(job, job.solutions['j % 3 when rows are short'].sources, { library: referenceLibrary });
  assert.deepEqual(shortcut.decks.filter((x) => !x.ok).map((x) => x.name), ['chain, renumbered'], 'the shortcut passes every other deck');
  // the step limit: stated, the intended well inside it, and first fit testing pairs row by row (the tip's 14 million) fits
  assert.ok(job.limits.stepsStated && cardText(job.brief).includes(`at most ${job.limits.stepsPerTest.toLocaleString('en-US')} steps on each`));
  const ok = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
  ok.decks.forEach((x) => assert.ok(x.steps <= 0.7 * job.limits.stepsPerTest && x.stepCap === job.limits.stepsPerTest, `'${x.name}'`));
  const pairs = `ng = 0
for j in range(n):
    work[:] = 0
    for c in range(j):
        share = 0
        for i in range(n):
            a = 0
            b = 0
            for k in range(rowstart[i], rowstart[i + 1]):
                if col[k] == j:
                    a = 1
                if col[k] == c:
                    b = 1
            if a == 1 and b == 1:
                share = 1
        if share == 1:
            work[group[c]] = 1
    g = 0
    while work[g] == 1:
        g += 1
    group[j] = g
    if g + 1 > ng:
        ng = g + 1
for g in range(ng):${job.solutions.intended.sources.recoverall.split('for g in range(ng):')[1]}`;
  const s = session(job, { recoverall: pairs }), k = s.decks.findIndex((x) => x.name === 'nine-point plate 10 × 10');
  const run = s.startDeck(k, { tracing: false }); run.run();
  assert.ok(run.result.ok && run.result.steps > 13.5e6 && run.result.steps < 14.5e6, `${run.result.steps} steps`);
  assert.match(job.notes.tips.find((t) => t.id === 'steps').html.replace(/\s+/g, ' '), /about 14 million steps on <em>nine-point plate 10 × 10<\/em>, which fits/);
});

test('PROBES BY PATTERN: one pattern falls apart, so first fit that only follows shared rows out from column 0 fails there', () => {
  const job = byId['probes-by-pattern'];
  // the parts of each deck's pattern (columns joined when they share a row)
  const parts = (d) => {
    const rows = pbpRowsE(d), seen = new Array(d.dims.n).fill(false);
    let count = 0;
    for (let s = 0; s < d.dims.n; s++) {
      if (seen[s]) continue;
      count++; seen[s] = true;
      const todo = [s];
      while (todo.length) for (const c of rows[todo.pop()]) if (!seen[c]) { seen[c] = true; todo.push(c); }
    }
    return count;
  };
  const decks = decksOf(job);
  assert.deepEqual(decks.filter((d) => parts(d) > 1).map((d) => d.name), ['two networks, n = 40']);
  const r = runJob(job, job.solutions['first fit, out from column 0'].sources, { library: referenceLibrary });
  assert.deepEqual(r.decks.filter((x) => !x.ok).map((x) => x.name), ['two networks, n = 40']);
  assert.ok(!r.decks.at(-1).fault && r.decks.at(-1).error >= 1e5, 'it leaves the second part unread');
});

test('RANKING: every deck is inside the card (n ≤ 1,000, nz ≤ 5,000, no self or repeated citation, cited ≤ 200 times)', () => {
  const job = byId.ranking;
  const decks = decksOf(job);
  for (const d of decks) {
    const { rowstart, col } = d.inputs, n = d.dims.n, cited = new Array(n).fill(0);
    assert.ok(n <= 1000 && d.dims.nz <= 5000 && col.length === d.dims.nz && rowstart.length === n + 1 && rowstart[0] === 0, `'${d.name}'`);
    for (let i = 0; i < n; i++) {
      const cs = col.slice(rowstart[i], rowstart[i + 1]);
      assert.ok(new Set(cs).size === cs.length && !cs.includes(i) && cs.every((c) => Number.isInteger(c) && c >= 0 && c < n), `'${d.name}': paper ${i}`);
      for (const c of cs) cited[c]++;
    }
    assert.ok(Math.max(...cited) <= 200, `'${d.name}': a paper cited ${Math.max(...cited)} times`);
    // the true shares solve the task as the card states it: sum 1, s[j] − 0.85 × (share passed to j) the same for every j
    const truth = ch9.rankingShares(rowstart, col), passed = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let k = rowstart[i]; k < rowstart[i + 1]; k++) passed[col[k]] += truth[i] / (rowstart[i + 1] - rowstart[i]);
    const left = truth.map((x, j) => x - 0.85 * passed[j]);
    assert.ok(Math.abs(truth.reduce((a, b) => a + b, 0) - 1) < 1e-12 && Math.max(...left) - Math.min(...left) < 1e-12, `'${d.name}'`);
  }
  assert.ok(decks.some((d) => d.inputs.s?.every((x) => x === 9) && d.inputs.t?.every((x) => x === 9)), 'a deck with old numbers in s and t');
});

test('RANKING: the memos give the engine\'s figures', () => {
  const job = byId.ranking;
  const decks = decksOf(job), k = decks.findIndex((d) => d.name === 'papers citing nothing'), d = decks[k];
  const empty = [0, 1, 2, 3, 4, 5].filter((i) => d.inputs.rowstart[i + 1] === d.inputs.rowstart[i]);
  assert.deepEqual(empty, [0, 4]);
  // memo 1: the program that drops the lost share passes the first deck, sums to 0.2818 here, and the total falls every round
  const naive = runJob(job, job.solutions.naive.sources, { library: referenceLibrary });
  assert.ok(naive.decks[0].ok);
  assert.match(naive.decks[k].message, /your shares sum to 0\.2818;/); assert.match(job.hints[0], /sum to 0\.2818, not 1/);
  const totals = [];
  for (let rounds = 1; rounds <= 12; rounds++) {
    const src = job.solutions.naive.sources.shares.replace('range(200)', `range(${rounds})`);
    const run = session(job, { shares: src }).startDeck(k, { tracing: false }); run.run();
    totals.push(run.snapshot().s.reduce((a, b) => a + b, 0));
  }
  assert.deepEqual(totals.map((t) => t.toFixed(4)), ['0.7167', '0.4959', '0.3253', ...new Array(9).fill('0.2818')]);
  assert.match(job.hints[0].replace(/\s+/g, ' '), /0\.7167, 0\.4959 and 0\.3253 after the first three rounds, then 0\.2818 from the fourth/);
  // memo 3: the intended program stops after 10 to 57 rounds (it records the round in t[0] here)
  const counting = job.solutions.intended.sources.shares.replace('    s[:] = t\n', '    s[:] = t\n    t[0] = it + 1\n');
  const s = session(job, { shares: counting });
  const rounds = s.decks.map((_, i) => { const run = s.startDeck(i, { tracing: false }); run.run(); return run.snapshot().t[0]; });
  assert.equal(Math.min(...rounds), 10); assert.equal(Math.max(...rounds), 57);
  assert.match(job.hints[2], /10 to 57 rounds/);
  // memo 2: from a total of 1 the first round drops by 0.85 × 2/6 = 0.2833, leaving 0.7167 (totals above)
  assert.match(job.hints[1].replace(/\s+/g, ' '), /0\.85 &times; 2\/6 = 0\.2833 in the first round, which leaves 0\.7167/);
  assert.equal((0.85 * 2 / 6).toFixed(4), '0.2833'); assert.equal(totals[0].toFixed(4), '0.7167');
  // memo 3: the errors added up over all papers fall each round to at most 0.85 of what they were, by just
  // that factor on the long chain (its first 20 rounds) and faster on papers citing nothing (every round)
  const l1 = (name, maxRounds) => {
    const at = decks.findIndex((x) => x.name === name), { rowstart, col } = decks[at].inputs, truth = ch9.rankingShares(rowstart, col), errs = [];
    for (let r = 1; r <= maxRounds; r++) {
      const run = session(job, { shares: job.solutions.intended.sources.shares.replace('range(200)', `range(${r})`) }).startDeck(at, { tracing: false }); run.run();
      errs.push(run.snapshot().s.reduce((a, x, j) => a + Math.abs(x - truth[j]), 0));
    }
    return errs.slice(1).map((e, i) => e / errs[i]);
  };
  for (const q of l1('a long chain', 20)) assert.ok(Math.abs(q - 0.85) < 0.002, `chain ratio ${q}`);
  for (const q of l1('papers citing nothing', 11)) assert.ok(q <= 0.85, `ratio ${q}`);
  assert.match(job.hints[2].replace(/\s+/g, ' '), /at most 0\.85 of what they were/);
});

test('RANKING: the step limit is on the card, and no sweep order follows the long chain', () => {
  const job = byId.ranking;
  assert.ok(job.limits.stepsStated && cardText(job.brief).includes(`at most ${job.limits.stepsPerTest.toLocaleString('en-US')} steps on each deck`));
  const ok = runJob(job, job.solutions.intended.sources, { library: referenceLibrary });
  ok.decks.forEach((d) => assert.ok(d.steps <= 0.7 * job.limits.stepsPerTest && d.stepCap === job.limits.stepsPerTest, `'${d.name}'`));
  // the chain: one paper cites nothing, every other cites one paper, every paper but one is cited once, and its
  // order along the chain is neither rising nor falling numbers
  const d = decksOf(job).find((x) => x.name === 'a long chain'), { rowstart, col } = d.inputs, n = d.dims.n;
  const cites = (i) => col.slice(rowstart[i], rowstart[i + 1]);
  const head = [...Array(n).keys()].filter((i) => cites(i).length === 0);
  assert.equal(head.length, 1);
  const citedBy = new Map(); for (let i = 0; i < n; i++) for (const c of cites(i)) citedBy.set(c, i);
  const order = [head[0]]; while (citedBy.has(order.at(-1))) order.push(citedBy.get(order.at(-1)));
  assert.equal(order.length, n);
  const ups = order.slice(1).filter((x, t) => x > order[t]).length;
  assert.ok(ups > n / 3 && ups < (2 * n) / 3, `${ups} rises along the chain`);
  // the steps tip's 89 million (every list gone through once for each paper, every round, on random, n = 1000) is a
  // pilot figure (notes-e/r4/steps_pilot.mjs: 88,903,063 steps), too slow to rerun here
  assert.match(job.notes.tips.find((t) => t.id === 'steps').html.replace(/\s+/g, ' '), /takes 89 million steps on <em>random, n = 1000<\/em>\. Instead, go through each list once a round/);
});

test('RANKING: one deck has citations in a ring and a paper citing nothing, where taking papers out in turn stops short', () => {
  const job = byId.ranking;
  // a ring: following citations from some paper comes back to it; and a paper that cites nothing
  const hasBoth = (d) => {
    const { rowstart, col } = d.inputs, n = d.dims.n;
    const cites = (i) => col.slice(rowstart[i], rowstart[i + 1]);
    const state = new Array(n).fill(0);
    let ring = false;
    const visit = (i) => { state[i] = 1; for (const c of cites(i)) { if (state[c] === 1) ring = true; else if (state[c] === 0) visit(c); } state[i] = 2; };
    for (let i = 0; i < n; i++) if (state[i] === 0) visit(i);
    return ring && [...Array(n).keys()].some((i) => cites(i).length === 0);
  };
  const decks = decksOf(job);
  assert.deepEqual(decks.filter(hasBoth).map((d) => d.name), ['two cite each other']);
  const r = runJob(job, job.solutions['papers taken out in turn, rounds only if none can be'].sources, { library: referenceLibrary });
  assert.deepEqual(r.decks.filter((d) => !d.ok).map((d) => d.name), ['two cite each other']);
  // Codex's figures: paper 2's true share is 3/43, and the program gives it about 1/3, 377.78 % high
  const d = r.decks.find((x) => x.name === 'two cite each other');
  assert.ok(Math.abs(ch9.rankingShares([0, 1, 2, 2], [1, 0])[2] - 3 / 43) < 1e-15);
  assert.ok(Math.abs(d.error * 1e-2 - 3.7778) < 1e-3, String(d.error));
});

// ============================================================================ end of SECTION E tests
