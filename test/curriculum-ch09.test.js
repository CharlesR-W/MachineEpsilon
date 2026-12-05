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

test('LISTS, OTHER WAY: every deck is inside the card (n ≤ 400, nz ≤ 4000, ≤ 20 a row and a column, sizes 1e-6 to 1e6)', () => {
  for (const id of ['lists', 'other-way']) {
    for (const d of decksOf(byId[id])) {
      const A = listDeck(d), n = d.dims.n;
      assert.ok(n <= 400 && d.dims.nz <= 4000, `${id} '${d.name}'`);
      const { row, col } = ch9.degrees(A);
      assert.ok(row <= 20 && col <= 20, `${id} '${d.name}': ${row} a row, ${col} a column`);
      for (const v of [...d.inputs.val, ...d.inputs.x]) assert.ok(v === 0 || (Math.abs(v) >= 1e-6 && Math.abs(v) <= 1e6), `${id} '${d.name}': ${v}`);
      assert.ok(d.inputs.val.every((v) => v !== 0), `${id} '${d.name}': a listed zero`);
    }
  }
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

test('LISTS: the empty row and old numbers in y catch both half-repairs', () => {
  const job = byId.lists;
  const d = decksOf(job).find((x) => x.name === 'old numbers in y');
  assert.deepEqual(d.inputs.y, [7, 7, 7, 7]);
  assert.equal(d.inputs.rowstart[2], d.inputs.rowstart[3], 'row 2 has no entries');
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
    if (n <= 10) assert.equal(d.dims.ns, (n * (n + 1)) / 2, `'${d.name}'`);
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
  assert.ok(packed.decks.slice(0, 4).every((d) => d.ok), 'the packed triangle passes the decks with n ≤ 10');
  const sweep = runJob(job, job.solutions['copy A, sweep in the solve'].sources, { library: referenceLibrary });
  assert.match(sweep.decks[0].message, /w does not hold the factor/);
});

test('ENVELOPE: the Bureau stand-ins fit every deck\'s cycle limit', () => {
  const job = byId.envelope;
  const r = runJob(job, job.reference, { library: bureauLibrary });
  assert.ok(r.passed, r.failures.join('; '));
});

// ============================================================================ SECTION B tests (9.4, 9.5)
// ============================================================================ end of SECTION B tests

// ============================================================================ SECTION C tests (9.6)
// ============================================================================ end of SECTION C tests

// ============================================================================ SECTION D tests (9.7–9.9)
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
});

// ============================================================================ end of SECTION E tests
