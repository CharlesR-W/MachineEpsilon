// Chapter 8 · Subspaces: every test lies in the family its card states, the figures the hints quote
// are what the engine gives, every picture draws from a real run, and no method is named too early.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJob, JobSession, ref } from '../src/engine/index.js';
import { referenceLibrary } from '../src/jobs/library.js';
import { cardText, isCardV2 } from '../src/jobs/card.js';
import { jobs as CH8, chapter as CH8_CHAPTER, operatorOf, plateOf, bestFamily, chainFamily } from '../src/jobs/ch08-subspaces.js';

const job = Object.fromEntries(CH8.map((j) => [j.id, j]));
const decksOf = (j) => new JobSession(j, j.solutions.intended.sources, { library: referenceLibrary }).decks;
const run = (j, sources) => runJob(j, sources, { library: referenceLibrary });
const deckResult = (r, name) => r.decks.find((d) => d.name === name);

const METHOD_NAMES = [/krylov/i, /arnoldi/i, /lanczos/i, /gmres/i, /minres/i, /\bGCR\b/, /bicg/i, /conjugate/i, /\bCG\b/,
  /rayleigh/i, /ritz/i, /\bgram\b/i, /schmidt/i, /reorthogonali[sz]/i, /residual replacement/i,
  /saad/i, /paige/i, /greenbaum/i, /van der vorst/i, /elman/i];

const dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
const norm = (v) => Math.sqrt(dot(v, v));
/** 3 significant digits at most. */
const threeDigits = (x) => x === 0 || Number(x.toPrecision(3)) === x;
/** The part of v outside the span of the columns C, as a fraction of |v| (float64, two passes). */
function outsideShare(v, C) {
  const O = [];
  for (const c of C) {
    let r = c.slice();
    for (let p = 0; p < 2; p++) for (const q of O) { const d = dot(q, r); r = r.map((x, i) => x - d * q[i]); }
    const s = norm(r);
    if (s > 1e-14 * norm(c)) O.push(r.map((x) => x / s));
  }
  let r = v.slice();
  for (let p = 0; p < 2; p++) for (const q of O) { const d = dot(q, r); r = r.map((x, i) => x - d * q[i]); }
  return norm(r) / norm(v);
}
/** Float64 step ratios of the Krylov sequence of (A, b): the new part of each response. */
function steps(A, b, count) {
  const Q = [b.map((x) => x / norm(b))], out = [];
  for (let j = 0; j < count; j++) {
    const w = A.map((row) => dot(row, Q[j]));
    const share = outsideShare(w, Q);
    out.push(share);
    if (!(share > 1e-12)) break;
    let r = w.slice();
    for (let p = 0; p < 2; p++) for (const q of Q) { const d = dot(q, r); r = r.map((x, i) => x - d * q[i]); }
    Q.push(r.map((x) => x / norm(r)));
  }
  return out;
}
/** The deck run of the given sources, finished, with its memory and samples. */
function finished(j, sources, name) {
  const s = new JobSession(j, sources, { library: referenceLibrary });
  const i = s.decks.findIndex((d) => d.name === name);
  assert.ok(i >= 0, `${j.id}: no deck '${name}'`);
  const r = s.startDeck(i, { tracing: false });
  r.run();
  const mem = Object.fromEntries(r.memory().arrays.map((a) => [a.name, a.toPlain()]));
  for (const sc of r.memory().scalars) mem[sc.name] = sc.value;
  return { r, mem, samples: r.samples(), test: s.decks[i] };
}
/** The job with its call quotas and cycle caps lifted, to count what a program needs. */
const unlimited = (j) => ({ ...j, limits: { cyclesPerTest: 1e9, calls: { apply: 10000 } }, tests: () => j.tests().map((t) => ({ ...t, calls: undefined, cycleCap: undefined })) });

test('chapter 8: no method named in a title, card, intro or early hint', () => {
  for (const j of CH8) {
    const intro = (j.intro || []).map((i) => `${i.name} ${i.text} ${i.code}`).join('\n');
    for (const re of METHOD_NAMES) {
      assert.ok(!re.test(j.title) && !re.test(cardText(j.brief)) && !re.test(intro), `${j.id}: title, card or intro names ${re}`);
      j.hints.slice(0, -1).forEach((h, i) => assert.ok(!re.test(h), `${j.id}: hint ${i + 1} names ${re}`));
    }
  }
});

/** Plain text of an HTML string. */
const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ');
/** Sentences in a hint: full stops, question and exclamation marks before a space or the end, outside numbers. */
const sentences = (h) => plain(h).trim().split(/(?<=[.?!])\s+(?=[A-Z<(])/).filter(Boolean).length;
const ALL_TESTS = new Set(CH8.flatMap((j) => decksOf(j).map((d) => d.name)));

test('chapter 8: card v2, intro items that compile, short hints that name real tests', () => {
  assert.ok(plain(CH8_CHAPTER.intro).split(/(?<=\.)\s+/).length <= 2, 'chapter intro is more than two sentences');
  for (const j of CH8) {
    assert.ok(isCardV2(j.brief), `${j.id}: not a v2 card`);
    assert.equal(j.notes, undefined, `${j.id}: notes are replaced by intro`);
    const names = decksOf(j).map((d) => d.name);
    assert.equal(new Set(names).size, names.length, `${j.id}: two tests share a name`);
    for (const sol of Object.values(j.solutions)) if (sol.failsOn) assert.ok(names.includes(sol.failsOn), `${j.id}: failsOn '${sol.failsOn}'`);
    // the player's words: no deck, rig, Bureau or Office, and calls of apply are not "tests"
    const text = [cardText(j.brief), ...(j.intro || []).flatMap((i) => [i.name, i.text, i.code]), ...j.hints,
      ...j.views.flatMap((v) => [v.title, v.about || ''])].join('\n');
    assert.ok(!/\b(deck|decks|rig|Bureau|Office|Board|chain|notes?)\b/.test(text), `${j.id}: player text uses a retired word`);
    assert.ok(!/tests? (of the rig|made)|by tests/.test(text), `${j.id}: calls of apply called tests`);
    for (const it of j.intro || []) {
      assert.deepEqual(Object.keys(it).sort(), ['code', 'name', 'text'], `${j.id}: intro keys`);
      assert.ok(it.code.split('\n').length <= 4, `${j.id}: intro '${it.name}' example is longer than 4 lines`);
      // an example is a fragment: give it the routine's return so that it compiles alone, then run it
      const r = j.routines[0], result = r.params.find((p) => p.kind === 'scalar' && p.mode === 'out');
      const body = it.code + (result ? `\nreturn 1` : '');
      const s = new JobSession(j, { [r.name]: body }, { library: referenceLibrary });
      assert.deepEqual(s.errors.map((e) => e.message), [], `${j.id}: intro '${it.name}' does not compile`);
      const d = s.startDeck(0, { tracing: false });
      d.run();
      assert.equal(d.fault, null, `${j.id}: intro '${it.name}' faults: ${d.fault?.message}`);
    }
    assert.ok(j.hints.length <= 3, `${j.id}: more than three hints`);
    j.hints.forEach((h, i) => {
      assert.ok(sentences(h) <= 2, `${j.id}: hint ${i + 1} has ${sentences(h)} sentences`);
      for (const [, em] of h.matchAll(/<em>([^<]*)<\/em>/g)) assert.ok(ALL_TESTS.has(em.replace(/\s+/g, ' ')), `${j.id}: hint ${i + 1} names test '${em}'`);
      for (const [, pic] of h.matchAll(/<i>([^<]*)<\/i>/g)) {
        assert.ok(CH8.some((k) => k.views.some((v) => v.title === pic.replace(/\s+/g, ' '))), `${j.id}: hint ${i + 1} names picture '${pic}'`);
      }
    });
  }
});

// ---------------------------------------------------------------------------- families (jobs 1–4)

/** Card claims shared by the sealed symmetric operators. */
function sealedClaims(id, d, { lamMax = [1e-2, 1e2] } = {}) {
  const g = operatorOf(d), A = g.A, n = A.length, lam = g.lam, l1 = lam[n - 1];
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) assert.equal(A[i][k], A[k][i], `${id} '${d.name}': A not symmetric`);
  assert.ok(lam[0] >= -1e-12 * l1, `${id} '${d.name}': eigenvalue ${lam[0]} below 0`);
  assert.ok(l1 >= lamMax[0] && l1 <= lamMax[1], `${id} '${d.name}': largest eigenvalue ${l1}`);
  const b = d.inputs.b;
  assert.equal(b.length, n);
  assert.ok(b.every(threeDigits), `${id} '${d.name}': b has more than 3 digits`);
  const big = Math.max(...b.map(Math.abs));
  assert.ok(big >= 1e-2 && big <= 1e2, `${id} '${d.name}': largest |b| ${big}`);
  return { g, A, n, lam, l1 };
}

test('SPAN: every deck lies in its card', () => {
  for (const d of decksOf(job.span)) {
    const { A, n, lam, l1 } = sealedClaims('span', d);
    const k = d.dims.k;
    assert.ok(n >= 3 && n <= 60 && k >= 2 && k <= 10 && k <= n, `'${d.name}': n ${n}, k ${k}`);
    for (const l of lam) assert.ok(Math.abs(l) <= 1e-12 * l1 || l >= 1e-6 * l1, `'${d.name}': eigenvalue ${l / l1} of the largest`);
    for (const [j, s] of steps(A, d.inputs.b, k - 1).entries()) assert.ok(s < 1e-9 || s >= 0.05, `'${d.name}': step ${j} adds ${s}`);
    const Ab = A.map((row) => dot(row, d.inputs.b));
    assert.ok(norm(Ab) >= 1e-6 * l1 * norm(d.inputs.b), `'${d.name}': |A·b| is ${norm(Ab) / (l1 * norm(d.inputs.b))} of λmax·|b|`);
  }
});

test('BEST IN SPAN: every deck lies in its card', () => {
  for (const d of decksOf(job['best-in-span'])) {
    const { n, lam, l1 } = sealedClaims('best-in-span', d);
    assert.deepEqual(d.calls, { apply: d.dims.k });
    if (d.name === 'in the plane') {
      assert.equal(d.dims.k, 2);
      assert.deepEqual(operatorOf(d).A, [[2, 1, 0], [1, 2, 0], [0, 0, 0.5]]);
      continue;
    }
    const f = bestFamily(d);
    assert.ok(d.dims.k === 10 && n >= 40 && n <= 60, `'${d.name}': n ${n}`);
    assert.ok(lam[n - 2] <= 0.8 * l1, `'${d.name}': next eigenvalue ${f.ratio}`);
    assert.ok(f.cos >= 0.12 && f.cos <= 0.3, `'${d.name}': part of b along the top ${f.cos}`);
    assert.ok(f.minStep >= 0.05, `'${d.name}': step promise ${f.minStep}`);
  }
});

test('THREE VECTORS: every deck lies in its card', () => {
  for (const d of decksOf(job['three-vectors'])) {
    const { n, lam, l1 } = sealedClaims('three-vectors', d);
    assert.ok(n === 150 && d.dims.k === 30);
    const f = chainFamily(d);
    assert.ok(lam[n - 2] <= 0.95 * l1, `'${d.name}': next eigenvalue ${lam[n - 2] / l1}`);
    assert.ok(f.cos(0) >= 0.05, `'${d.name}': part of b along the top ${f.cos(0)}`);
    assert.ok(f.minStep >= 0.05, `'${d.name}': step promise ${f.minStep}`);
  }
});

test('COPIES: every deck lies in its card', () => {
  for (const d of decksOf(job.copies)) {
    const { n, lam, l1 } = sealedClaims('copies', d);
    assert.ok(n === 100 && d.dims.k === 40);
    const top = lam.slice(-5).reverse(), rest = lam.slice(0, n - 5);
    assert.ok(top[1] >= 0.6 * l1 && top[1] <= 0.7 * l1, `'${d.name}': λ2/λ1 = ${top[1] / l1}`);
    for (let i = 0; i < 4; i++) assert.ok(top[i] - top[i + 1] >= 0.03 * l1, `'${d.name}': gap ${i}`);
    assert.ok(rest.every((l) => l < top[4] - 0.03 * l1), `'${d.name}': bulk reaches λ5`);
    assert.ok(rest.filter((l) => l < l1 / 4).length >= n / 4, `'${d.name}': a quarter below λ1/4`);
    assert.ok(new Set(lam).size === n, `'${d.name}': repeated eigenvalue`);
    const f = chainFamily(d);
    for (let i = 0; i < 4; i++) assert.ok(f.cos(i) >= 0.02, `'${d.name}': part of b along eigenvector ${i + 1} is ${f.cos(i)}`);
    assert.ok(f.minStep >= 0.05, `'${d.name}': step promise ${f.minStep}`);
  }
});

// ---------------------------------------------------------------------------- families (plates, jobs 5–8)

/** The player's A as a dense matrix, from the rig. */
function denseRig(d) {
  const { apply } = plateOf(d), n = 144, A = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const y = apply(e); for (let i = 0; i < n; i++) A[i][j] = y[i]; }
  return A;
}
const PLATE_JOBS = { 'claimed-and-true': 'symmetric', 'one-way-flow': 'flow', 'short-memory': 'flow', 'many-shifts': 'symmetric' };

for (const [id, kind] of Object.entries(PLATE_JOBS)) {
  test(`${job[id].title}: every plate lies in its card`, () => {
    for (const d of decksOf(job[id])) {
      assert.equal(d.dims.n, 144);
      const f = d.inputs.f;
      assert.ok(f.length === 144 && f.some((x) => x !== 0), `'${d.name}': f`);
      assert.ok(f.every((x) => x === 0 || (Math.abs(x) >= 0.5 && Math.abs(x) <= 5)), `'${d.name}': f entries`);
      const A = denseRig(d);
      assert.ok(A.every((row) => row.filter((x) => x !== 0).length <= 5), `'${d.name}': more than 5 numbers in a row`);
      const sym = A.map((row, i) => row.map((x, j) => (x + A[j][i]) / 2));
      const low = Math.min(...ref.symEig(sym).values);
      assert.ok(low > 0, `'${d.name}': x·A·x is not positive (${low})`);
      const symmetric = A.every((row, i) => row.every((x, j) => x === A[j][i]));
      assert.equal(symmetric, kind === 'symmetric', `'${d.name}': symmetric ${symmetric}`);
      // the cells reach the player in a hidden order: neighbours of cell 0 are not just 1 and 12
      assert.ok(A.some((row, i) => row.some((x, j) => x !== 0 && Math.abs(i - j) > 12)), `'${d.name}': numbering not shuffled`);
    }
  });
}

test('plates: the stated conductances, strip strengths and stream speeds hold', () => {
  for (const d of decksOf(job['claimed-and-true'])) {
    const { plate } = d.spec;
    assert.ok(plate.kind === 'plain' || (plate.kind === 'strips' && plate.c >= 1 && plate.c <= 1e4), d.name);
  }
  for (const [id, eddy] of [['one-way-flow', 6], ['short-memory', 2]]) {
    for (const d of decksOf(job[id])) {
      const { plate } = d.spec;
      if (plate.kind === 'stream') assert.ok(Math.hypot(plate.vx, plate.vy) <= 4, d.name);
      else assert.ok(plate.kind === 'eddy' && plate.c <= eddy, d.name);
    }
  }
  for (const d of decksOf(job['many-shifts'])) {
    assert.ok(['plain', 'copper4', 'halves13'].includes(d.spec.plate.kind), d.name);
    assert.deepEqual(d.inputs.s, [0, 0.02, 0.1, 0.5, 2, 8]);
  }
});

// ---------------------------------------------------------------------------- what the memos quote

test('SPAN memos: the powers climb from 10⁻⁷ to 0.15, and carry 4·10⁻⁵ and 10⁻⁵ that is new', () => {
  const j = job.span;
  const naive = finished(j, j.solutions.naive.sources, 'bridge, k = 10 (40)');
  const plot = naive.r.viewData(0);
  assert.equal(plot.ok, true);
  const y = plot.data.series[0].y;
  assert.ok(y[0] < 1e-6 && y[0] > 1e-9, `column 0: ${y[0]}`);
  assert.ok(y[8] > 0.1 && y[8] < 0.2, `column 8: ${y[8]}`);
  const powersOnly = j.solutions.naive.sources.span.split('\nfor j in range(1, k):\n    for t')[0] + '\nreturn k\n';
  const { mem } = finished(j, { span: powersOnly }, 'bridge, k = 10 (40)');
  const cols = Array.from({ length: 10 }, (_, c) => mem.Q.map((row) => row[c]));
  const s8 = outsideShare(cols[8], cols.slice(0, 8)), s9 = outsideShare(cols[9], cols.slice(0, 9));
  assert.ok(s8 > 3e-5 && s8 < 6e-5, `column 8: ${s8}`);
  assert.ok(s9 > 0.7e-5 && s9 < 1.5e-5, `column 9: ${s9}`);
});

test('BEST IN SPAN memo 1: power steps give 2 and 2.8 on the plane', () => {
  const r = run(job['best-in-span'], job['best-in-span'].solutions.naive.sources);
  const d = deckResult(r, 'in the plane');
  assert.ok(Math.abs(d.error * 1e-5 - 0.2 / 3) < 1e-6, `error ${d.error}`);
});

test('THREE VECTORS memo 2: BEST IN SPAN\'s small matrix is a chain up to rounding', () => {
  const j = job['best-in-span'];
  for (const name of decksOf(j).filter((d) => d.dims.k === 10).map((d) => d.name)) {
    const { mem } = finished(j, j.solutions.intended.sources, name);
    const S = mem.S;
    let far = 0, near = Infinity;
    for (let i = 0; i < 10; i++) for (let k = i + 1; k < 10; k++) {
      if (k === i + 1) near = Math.min(near, Math.abs(S[i][k]));
      else far = Math.max(far, Math.abs(S[i][k]));
    }
    assert.ok(far < 1e-4 * near * 10 && far > 0, `${name}: far ${far}, near ${near}`);
  }
});

test('COPIES memo 1: THREE VECTORS\' program finds the top note four times on copies 1', () => {
  const j = job.copies;
  const { r, test: d } = finished(j, j.solutions.naive.sources, 'copies 1');
  const ticks = r.viewData(0);
  const top = operatorOf(d).lam.slice(-2).reverse();
  const marks = ticks.data.marks.slice().sort((a, b) => b - a);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(marks[i] - 1) < 1e-5, `note ${i + 1}: ${marks[i]} of the largest`);
  assert.equal(Number((top[1] / top[0]).toFixed(2)), 0.66);
});

test('CLAIMED AND TRUE memo 1: r says 2.9·10⁻⁶, the Office measures 3.9·10⁻⁵, and the lines part near test 77', () => {
  const j = job['claimed-and-true'];
  const { samples } = finished(j, j.solutions.naive.sources, 'strips 1/10000, rivet');
  const pts = samples.points, last = pts[pts.length - 1];
  assert.equal(Number(last.y[0].toPrecision(2)), 2.9e-6);
  assert.equal(Number(last.y[1].toPrecision(2)), 3.9e-5);
  const part = pts.find((p) => p.y[1] > 2 * p.y[0]);
  assert.ok(part && part.calls.apply >= 70 && part.calls.apply <= 85, `the lines part at test ${part?.calls.apply}`);
});

test('ONE-WAY FLOW memos: 3·10⁻⁵ possible after 26 tests; the previous program is 6 times f and climbing; 0.12 over its own vectors', () => {
  const j = job['one-way-flow'];
  const name = 'stream 3, edge';
  const prev = finished(j, j.solutions.naive.sources, name);
  const plot = prev.r.viewData(0).data;
  const best = plot.series[1].y[26];
  assert.equal(Number(best.toPrecision(1)), 3e-5, `smallest possible after 26 tests: ${best}`);
  const yours = plot.series[0].y;
  assert.equal(Math.round(yours[25]), 6, `after 25 tests: ${yours[25]}`);
  assert.ok(yours[25] > yours[23] && yours[23] > yours[21], 'climbing');
  // the best u from the vectors the previous program sent to the rig in its first 26 tests
  const sent = [];
  const watched = { ...j, samples: { before: ['apply'], args: ['x'], channels: ['x'], measure(t, m, info, e) { if (e.kind === 'before') sent.push(e.args.x.slice()); return 0; } } };
  finished(watched, j.solutions.naive.sources, name);
  const { f, apply } = plateOf(prev.test);
  const AX = sent.slice(0, 26).map((x) => Array.from(apply(x)));
  const share = outsideShare(Array.from(f), AX);
  assert.equal(Number(share.toFixed(2)), 0.12, `best over its own vectors: ${share}`);
});

test('SHORT MEMORY memo 1: the smallest residual along r needs about 300 tests on eddy 2', () => {
  const j = job['short-memory'];
  const r = run(unlimited(j), j.solutions.naive.sources);
  const n = deckResult(r, 'eddy 2, rivet').calls.apply;
  assert.ok(n >= 280 && n <= 340, `${n} tests`);
});

test('MANY SHIFTS memo 1: six separate runs need about 180 tests, warm starts save about 30', () => {
  const j = job['many-shifts'];
  const sep = deckResult(run(unlimited(j), j.solutions.naive.sources), 'halves 1/3, rivet').calls.apply;
  const warm = deckResult(run(unlimited(j), j.solutions['warm start from the last rate'].sources), 'halves 1/3, rivet').calls.apply;
  assert.ok(sep >= 170 && sep <= 190, `separate: ${sep}`);
  assert.ok(sep - warm >= 20 && sep - warm <= 40, `saved: ${sep - warm}`);
});

// ---------------------------------------------------------------------------- pictures

test('chapter 8: every picture draws on every deck of the intended run, and history pictures are not empty', () => {
  for (const j of CH8) {
    const s = new JobSession(j, j.solutions.intended.sources, { library: referenceLibrary });
    s.decks.forEach((d, i) => {
      const r = s.startDeck(i, { tracing: false });
      r.run();
      j.views.forEach((v, k) => {
        const out = r.viewData(k);
        assert.equal(out.ok, true, `${j.id} '${d.name}' view ${v.title}: ${out.error}`);
        assert.ok(out.data !== null, `${j.id} '${d.name}' view ${v.title} is empty`);
      });
    });
  }
});

// ---------------------------------------------------------------------------- checks at their edges (review round 1)

/** Whether a check's verdict accepts (the engine's rule: ok unless false, and quantity within tolerance). */
const accepts = (v) => v.ok !== false && v.quantity <= v.tolerance;

test('chain checks: a huge entry in another block neither hides a wrong note nor spoils a right one', () => {
  for (const j of [job['three-vectors'], job.copies]) {
    const d = decksOf(j)[0], k = d.dims.k, top = operatorOf(d).lam.slice(-4).reverse();
    const want = j === job.copies ? top : top.slice(0, 1);
    const chain = (wrong) => {
      const dd = new Array(k).fill(0), ee = new Array(k - 1).fill(0);
      dd[k - 1] = -1e25;
      want.forEach((v, i) => { dd[2 * i] = wrong ? v : 0; ee[2 * i] = wrong ? 2 * v : v; });
      return { d: dd, e: ee };
    };
    assert.equal(accepts(j.check(d, chain(true), { loaded: d.inputs })), false, `${j.id}: a wrong chain passes`);
    assert.equal(accepts(j.check(d, chain(false), { loaded: d.inputs })), true, `${j.id}: a right chain fails`);
  }
});

test('BEST IN SPAN: the tolerance is inclusive on the hand deck', () => {
  const j = job['best-in-span'], d = decksOf(j)[0];
  for (const lam of [3.00003, 2.99997]) assert.equal(accepts(j.check(d, { lam }, { loaded: d.inputs })), true, `${lam}`);
  for (const lam of [3.000031, 2.999969]) assert.equal(accepts(j.check(d, { lam }, { loaded: d.inputs })), false, `${lam}`);
});

test('plate jobs: the intended programs stop cleanly when one test already gives the answer', () => {
  for (const id of ['one-way-flow', 'short-memory', 'many-shifts']) {
    const j = job[id], d0 = decksOf(j)[0], shifts = id === 'many-shifts';
    const spec = shifts ? d0.spec : { ...d0.spec, plate: { kind: 'stream', vx: 0.1, vy: 0.1 } };
    const f = plateOf({ spec }).p.map((k) => {
      const i = Math.floor(k / 12), c = k % 12;
      return (i % 2 ? -1 : 1) * ((i + c === 11 ? (shifts ? 0.6 : 0.5) : 0) + (shifts && i === c ? 0.7 : 0));
    });
    const deck = { ...d0, name: 'one test', spec, inputs: { ...d0.inputs, f } };
    const r = runJob({ ...j, tests: () => [deck] }, j.solutions.intended.sources, { library: referenceLibrary });
    const dr = r.decks[0];
    assert.ok(dr.ok && !dr.fault && dr.calls.apply <= 2, `${id}: ${dr.fault ? dr.fault.message : dr.message} after ${dr.calls.apply} tests`);
  }
});

// ---------------------------------------------------------------------------- checks at their edges (review round 2)

const src = (j) => Object.entries(j.solutions.intended.sources)[0];
const runOn = (j, body, deck) => {
  const [name] = src(j);
  return runJob(deck ? { ...j, tests: () => [deck] } : j, { [name]: body }, { library: referenceLibrary });
};

test('SPAN: an exactly computed tiny response is new, and a start just inside 10⁻⁵ passes', () => {
  const j = job.span, b = [1, 2e-6, 0];
  const t = { name: 'probe', dims: { n: 3, k: 2 }, spec: { kind: 'dense', A: [[0, 0, 0], [0, 1, 0], [0, 0, 1]], b }, inputs: { b } };
  const q = 'Q[:, 0] = 0\nQ[0, 0] = 1\nQ[2, 0] = 1e-14\n';
  assert.equal(runOn(j, q + 'Q[:, 1] = 0\nQ[2, 1] = 1\nreturn 2', t).decks[0].ok, true, 'two columns');
  const d = decksOf(j).find((x) => x.name === 'no new direction');
  const r = runOn(j, 'Q[:, 0] = b\nQ[1, 0] = 9.999999e-6\nreturn 1', d).decks[0];
  assert.ok(r.ok, r.message);
});

test('stale arrays catch the initialisation slips of review round 2', () => {
  const [bn, bs] = src(job['best-in-span']);
  assert.ok(bs.includes('v[:] = 0\n'));
  assert.equal(runOn(job['best-in-span'], bs.replace('v[:] = 0\n', '')).passed, false, 'BEST without clearing v');
  const [, ss] = src(job['short-memory']);
  assert.ok(ss.includes('F[:, 0] = f\n'));
  assert.equal(runOn(job['short-memory'], ss.replace('F[:, 0] = f\n', 'F[:, 0] = F[:, 0] + f\n')).passed, false, 'SHORT adding f to F[:, 0]');
});

test('CLAIMED AND TRUE: the intended program stops on a load whose rounding floor is near the limit', () => {
  const j = job['claimed-and-true'], d0 = decksOf(j)[2];
  const deck = { ...d0, name: 'quadrant', inputs: { f: plateOf(d0).p.map((k) => +(k < 72 && k % 12 < 6)) } };
  delete deck.cycleCap;
  const r = runOn(j, src(j)[1], deck).decks[0];
  assert.ok(r.ok && !r.fault, r.fault ? r.fault.message : r.message);
});

// ---------------------------------------------------------------------------- review round 3

test('CLAIMED AND TRUE: on every deck the exact u rounded to 7 digits leaves at most 3·10⁻⁶ of f, as the card says', () => {
  for (const d of decksOf(job['claimed-and-true'])) {
    const P = plateOf(d), f = d.inputs.f, ff = dot(f, f);
    let u = f.map(() => 0), r = f.slice(), p = r.slice(), rr = ff;
    for (let it = 0; it < 3000 && rr > 1e-30 * ff; it++) {
      const w = P.apply(p), a = rr / dot(p, w);
      u = u.map((x, i) => x + a * p[i]); r = r.map((x, i) => x - a * w[i]);
      const rn = dot(r, r); p = r.map((x, i) => x + (rn / rr) * p[i]); rr = rn;
    }
    const u7 = u.map((x) => Number(x.toPrecision(7))), Au = P.apply(u7);
    const res = norm(f.map((x, i) => x - Au[i])) / Math.sqrt(ff);
    assert.ok(res <= 3e-6, `${d.name}: ${res}`);
  }
});

test('chain checks: the notes are those of the decimals written, found exactly, also far from the float64 notes', () => {
  for (const j of [job['three-vectors'], job.copies]) {
    const d0 = decksOf(j)[0], top = operatorOf(d0).lam.slice(j === job.copies ? -4 : -1).reverse();
    const k = d0.dims.k, put = (dd, ee) => {
      const d = new Array(k).fill(0), e = new Array(k - 1).fill(0);
      top.forEach((v, i) => { d[3 + i] = Number(v.toPrecision(7)); });
      Object.entries(dd).forEach(([i, v]) => { d[i] = v; }); Object.entries(ee).forEach(([i, v]) => { e[i] = v; });
      return { d, e };
    };
    // decimal determinant exactly 0, trace negative: no note above 0; binary64 conversion would make one
    assert.equal(accepts(j.check(d0, put({ 0: -1e21, 1: -2.5e22 }, { 0: 5e21 }), { loaded: d0.inputs })), true, `${j.id}: right`);
    // (1, 3, 3) has quotient 7200/19 > 100 ≥ λ1: a note far above the top
    assert.equal(accepts(j.check(d0, put({ 0: -9e25, 1: -1e25 }, { 0: 3e25, 1: 400 }), { loaded: d0.inputs })), false, `${j.id}: wrong`);
  }
  // a note the float64 bisection misses by 15 orders: the reported ERROR and the picture are exact
  const T = job['three-vectors'], d0 = decksOf(T)[0], l1 = Math.max(...operatorOf(d0).lam), k = d0.dims.k;
  const d = new Array(k).fill(0), e = new Array(k - 1).fill(0);
  d[0] = -1e30; d[1] = -1e30; e[0] = 1e30; e[1] = 0.09193554;
  const v = T.check(d0, { d, e }, { loaded: d0.inputs });
  const want = (Math.abs(0.09193554 / Math.SQRT2 - l1) / l1 - 1e-13) / 1e-5;
  assert.ok(Math.abs(v.quantity / v.tolerance - want) < 1e-6, `${v.quantity / v.tolerance} against ${want}`);
});

test('SPAN: a response that cancels to exactly zero is nothing new', () => {
  const v = [1, 2 ** -60, -1, -(2 ** -60), 0];
  const A = v.map((x, i) => v.map((y, j) => (i === 4 && j === 4 ? 2 : x * y)));
  const b = [1, 1, 1, 1, 1e-5];
  const t = { name: 'null', dims: { n: 5, k: 2 }, spec: { kind: 'dense', A, b }, inputs: { b } };
  const q = 'Q[:, 0] = 0.5\nQ[4, 0] = 0\n';
  assert.equal(runOn(job.span, q + 'return 1', t).decks[0].ok, true, 'stop after one column');
  assert.equal(runOn(job.span, q + 'Q[:, 1] = 0\nQ[0, 1] = 0.7071068\nQ[2, 1] = -0.7071068\nreturn 2', t).decks[0].ok, false, 'a spurious column');
});
