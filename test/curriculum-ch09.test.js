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
  assert.ok(A.every((r, i) => r[i] !== 0), `'${d.name}': a zero diagonal entry`);
  assert.ok(ch9.dominance(A) >= 1.01, `'${d.name}': dominance ${ch9.dominance(A)}`);
  for (const v of [...d.inputs.val, ...d.inputs.b]) assert.ok(Math.abs(v) >= 1e-3 && Math.abs(v) <= 1e3, `'${d.name}': ${v}`);
  assert.ok(secBLevels(secBLinks(d.inputs), 0).every((l) => l >= 0), `'${d.name}': not connected`);
  return A;
}
const secBIdentity = (n) => Array.from({ length: n }, (_, i) => i);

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
  }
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
  const fits = { far: [1, 1, 1, 1, 1, 1], farFewest: [1, 1, 1, 1, 1, 1], fewestStart: [1, 1, 1, 1, 1, 0], forward: [1, 0, 1, 1, 0, 0] };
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
  assert.match(text, /at most 50,000,000 steps on each deck/);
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
  // the wheel: the hub is unknown 0 with 8 neighbours; hub first creates 20 new entries, a rim station first 1
  const wheel = decks.find((d) => d.name === 'wheel of 8').inputs, nb = secBLinks(wheel);
  assert.equal(nb[0].length, 8); assert.ok(nb.slice(1).every((a) => a.length === 3));
  const rim = secBIdentity(9).slice(1);
  assert.equal(ch9.freshPerStep(wheel, [0, ...rim])[0], 20); assert.equal(ch9.freshPerStep(wheel, [...rim, 0])[0], 1);
  assert.equal(nb.slice(1).reduce((s, a) => s + a.filter((j) => j !== 0).length, 0) / 2, 8, '8 of the 28 pairs are joined already');
  assert.match(job.hints[1], /creates 20 new entries \(8&middot;7\/2 = 28 pairs, 8 of them joined\s+already\)/);
  assert.ok(ch9.tariffOf(wheel, secBIdentity(9)) > 588, 'the wheel as given (hub first) is over its limit');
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
// ============================================================================ end of SECTION C tests

// ============================================================================ SECTION D tests (9.7–9.9)
// ============================================================================ end of SECTION D tests

// ============================================================================ SECTION E tests (9.10–9.12)
// ============================================================================ end of SECTION E tests
