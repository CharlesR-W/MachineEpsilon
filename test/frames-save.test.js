// The Frames half of the save (docs/frames/SAVES.md): migration of real version-3 and version-4
// saves, the program hash, pinned tiles and re-check marks, two tabs, files.
// The fixtures were written by the released version-3 and version-4 code, playing four jobs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blank, normalize, VERSION } from '../src/ui/save-format.js';
import { hashSources } from '../src/ui/sheet-hash.js';

const KEY = 'machine-epsilon.save.v5', KEY4 = 'machine-epsilon.save.v4', KEY3 = 'machine-epsilon.save.v3';
const fixture = (n) => readFileSync(new URL(`./fixtures/save-v${n}.json`, import.meta.url), 'utf8');
const ACCEPTED = ['lower', 'refine', 'small-pivot', 'triangle'];
let data, quota, tabs = 0, version;
const DEPENDS = { refine: ['solve'], solve: ['backsolve'], other: [] };
const info = { prefixes: {}, removed: [], dependsOn: (id) => DEPENDS[id] || [], versionOf: (id) => version[id] ?? 1 };

beforeEach(() => {
  data = new Map(); quota = Infinity; version = {};
  globalThis.localStorage = {
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => data.delete(k),
    setItem(k, text) {
      const others = [...data].reduce((n, [other, t]) => n + (other === k ? 0 : t.length), 0);
      if (others + text.length > quota) throw new DOMException('Full', 'QuotaExceededError');
      data.set(k, text);
    },
  };
  globalThis.window = { addEventListener() {} };
});
async function tab(options) {
  const store = await import(`../src/ui/store.js?frames=${++tabs}`);
  await store.init(info, options);
  return store;
}
const program = (name, value) => ({ [name]: [{ kind: 'step', text: `x = ${value}` }] });
/** Write a program into a slot, run it and record the result. */
function play(store, id, value, { slot = 0, passed = true, ...more } = {}) {
  const p = program(id, value), { stamp } = store.tilesFor(id);
  store.setProgram(id, slot, p);
  return store.recordFramesCheck(id, { slot, program: p, tiles: stamp, result: { passed, time: 9, size: 1, error: 0 }, ...more });
}
const chain = (store) => ['backsolve', 'solve', 'refine', 'other'].map((id) => play(store, id, 1));

// ------------------------------------------------------------- migration
test('a real version-4 save: typed programs, results and pins are kept, nothing is accepted in Frames', async () => {
  data.set(KEY4, fixture(4));
  const old = JSON.parse(fixture(4)), store = await tab();
  const now = JSON.parse(data.get(KEY));
  assert.equal(now.version, VERSION);
  assert.deepEqual({ jobs: now.jobs, library: now.library, last: now.last, settings: now.settings },
    { jobs: old.jobs, library: old.library, last: old.last, settings: old.settings });
  assert.deepEqual(now.frames, blank().frames);
  assert.equal(data.get(KEY4), fixture(4), 'the version-4 text stays as a backup');
  for (const id of ACCEPTED) {
    assert.deepEqual(store.acceptance({ id, frames: true }), { accepted: false, old: true, recheck: null }, id);
    assert.deepEqual(store.acceptance({ id, frames: false }), { accepted: true, old: true, recheck: null }, id);
    assert.equal(store.tileState(id).from, 'bureau', 'a typed pin is no Frames tile');
  }
  assert.equal(store.acceptance({ id: 'length', frames: false }).accepted, false);
  const { sources, result } = store.jobRec('triangle').slots[1];
  assert.equal(result.hash, store.hashSources(sources), 'old results are still those of their programs');
});

test('a real version-3 save arrives at the same place', async () => {
  data.set(KEY3, fixture(3));
  const store = await tab();
  const old = JSON.parse(fixture(3)), now = JSON.parse(data.get(KEY));
  assert.equal(now.version, VERSION);
  for (const [id, job] of Object.entries(old.jobs)) {
    assert.equal(now.jobs[id].solved, job.solved, id);
    assert.deepEqual(now.jobs[id].slots.map((s) => s.sources), job.slots.map((s) => s.sources), id);
  }
  assert.deepEqual([...store.acceptedIds(ACCEPTED.concat('length').map((id) => ({ id })))].sort(), ACCEPTED);
  assert.deepEqual(now.frames, blank().frames);
  assert.equal(data.has(KEY3), false);
});

test('the version-4 backup gives way when the browser is full', async () => {
  data.set(KEY4, fixture(4));
  quota = JSON.stringify(normalize(JSON.parse(fixture(4)), info)).length + 200;
  const store = await tab();
  assert.equal(data.has(KEY4), false);
  assert.equal(JSON.parse(data.get(KEY)).last, 'length');
  assert.equal(store.jobRec('triangle').solved, true);
});

test('files of versions 3 and 4 can be loaded, and a Frames save survives export and import', async () => {
  const a = await tab();
  for (const n of [3, 4]) {
    await a.importJSON(fixture(n));
    assert.equal(a.jobRec('refine').solved, true, `version ${n}`);
  }
  chain(a);
  a.setProgram('solve', 1, program('solve', 5));
  a.setFramesHints('solve', 2);
  const text = a.exportJSON();
  await a.resetAll();
  assert.equal(a.framesJob('solve').accepted, null);
  await a.importJSON(text);
  assert.deepEqual(JSON.parse(a.exportJSON()), JSON.parse(text));
  assert.equal(a.framesJob('solve').slots[0].current, true);
  assert.deepEqual(a.framesJob('solve').slots[1].program, program('solve', 5));
  assert.equal(a.tileState('solve').from, 'player');
});

test('a damaged or foreign file is refused with a plain message and changes nothing', async () => {
  const store = await tab();
  chain(store);
  const good = store.exportJSON();
  const broken = (change) => { const s = JSON.parse(good); change(s); return JSON.stringify(s); };
  for (const [text, why] of [
    [good.slice(0, 200), /the file is damaged or something else/],
    ['{"name": "a package", "version": "1.0"}', /the file is something else/], ['[]', /something else/], ['null', /something else/],
    [broken((s) => { s.version = 6; }), /newer version of the game/],
    [broken((s) => { s.version = 2; }), /too old to read/],
    [broken((s) => { delete s.frames; }), /no records of the Frames jobs/],
    [broken((s) => { s.frames.jobs.solve.slots[0].program = { solve: 'x = 1' }; }), /Frames job solve slot 0/],
    [broken((s) => { s.frames.jobs.solve.slots.pop(); }), /Frames job solve/],
    [broken((s) => { s.frames.library.solve.program = [1]; }), /Frames library entry solve/],
  ]) {
    assert.throws(() => store.importJSON(text), (e) => /^not a usable MACHINE EPSILON save: /.test(e.message) && why.test(e.message), String(why));
    assert.equal(store.exportJSON(), good);
  }
});

test('a pin whose program was changed inside the file asks for a re-check', async () => {
  const store = await tab();
  chain(store);
  const s = JSON.parse(store.exportJSON());
  s.frames.library.solve.program = program('solve', 99);
  await store.importJSON(JSON.stringify(s));
  assert.equal(store.tileState('solve').from, 'bureau');
  assert.equal(store.tileState('solve').recheck.definition, true);
  assert.deepEqual(store.recheckList(), ['refine']);
});

// ------------------------------------------------------------------ hash
test('the hash follows what a program says, not how it is written down', () => {
  const step = (text) => hashSources({ run: [{ kind: 'step', text }] });
  assert.equal(hashSources({ a: [{ kind: 'loop', from: 1, to: 'n' }], b: [] }), hashSources({ b: [], a: [{ to: 'n', from: 1, kind: 'loop' }] }));
  assert.equal(step('x = y + 2'), step(' x=y+2 '));
  assert.notEqual(step('x = 1'), step('x = 2'));
  assert.notEqual(step('x + = 1'), step('x += 1'));
  assert.notEqual(step('not x'), step('notx'));
  const of = (block) => hashSources({ run: [block] });
  assert.notEqual(of({ n: 1 }), of({ n: 2 }));
  assert.notEqual(of({ n: 1 }), of({ n: '1' }));
  assert.notEqual(of({ body: [{ k: 1 }] }), of({ body: [{ k: 1 }, {}] }));
  assert.notEqual(hashSources({ a: [{ k: 1 }], b: [] }), hashSources({ a: [], b: [{ k: 1 }] }));
  assert.notEqual(hashSources({ run: 'x = 1' }), hashSources({ run: 'x=1' }), 'typed text counts exactly, as before');
});

// ------------------------------------------------- tiles: refine -> solve -> backsolve
test('the first accepted program becomes the tile and reaches the jobs above it', async () => {
  const store = await tab();
  assert.deepEqual(store.tilesFor('refine'), { programs: {}, stamp: { solve: '1:bureau', backsolve: '1:bureau' } });
  assert.deepEqual(play(store, 'backsolve', 1), { firstAccept: true, pinned: true, canPin: false, recheck: [] });
  play(store, 'solve', 1);
  const { programs } = store.tilesFor('refine');
  assert.deepEqual(programs, { solve: program('solve', 1), backsolve: program('backsolve', 1) });
  programs.solve.solve.length = 0;
  assert.equal(store.tilesFor('refine').programs.solve.solve.length, 1, 'a copy');
  assert.deepEqual(play(store, 'other', 1, { earnsTile: false }).pinned, false);
  assert.equal(store.tileState('other').from, 'bureau');
});

test('editing a pinned program leaves the tile alone; pinning another marks all that used it', async () => {
  const store = await tab();
  chain(store);
  store.setProgram('backsolve', 0, program('backsolve', 2));
  assert.equal(store.tileState('backsolve').edited, true);
  assert.deepEqual(store.recheckList(), []);
  assert.deepEqual(store.pinTile('backsolve', 0), { pinned: false, recheck: [] }, 'not accepted yet');
  assert.deepEqual(play(store, 'backsolve', 2), { firstAccept: false, pinned: false, canPin: true, recheck: [] });
  assert.deepEqual(store.pinTile('backsolve', 0).recheck.sort(), ['refine', 'solve']);
  const { accepted, recheck } = store.acceptance({ id: 'refine', frames: true });
  assert.equal(accepted, true, 'a mark, not a loss');
  assert.deepEqual(recheck, { definition: false, tiles: ['backsolve'], failed: false });
  assert.equal(store.framesJob('solve').slots[0].current, false);
  assert.equal(store.acceptance({ id: 'other', frames: true }).recheck, null);
  // Running them again settles it, one at a time.
  assert.equal(play(store, 'solve', 1).pinned, true);
  assert.deepEqual(store.recheckList(), ['refine']);
  play(store, 'refine', 1);
  assert.deepEqual(store.recheckList(), []);
});

test('putting the first pin back, or unpinning, needs no more than it must', async () => {
  const store = await tab();
  chain(store);
  play(store, 'backsolve', 2, { slot: 1 });
  store.pinTile('backsolve', 1);
  assert.deepEqual(store.recheckList().sort(), ['refine', 'solve']);
  store.pinTile('backsolve', 0);
  assert.deepEqual(store.recheckList(), []);
  assert.deepEqual(store.unpinTile('solve'), { recheck: ['refine'] });
  assert.equal(store.tilesFor('refine').stamp.solve, '1:bureau');
  assert.equal(play(store, 'solve', 1).pinned, false, 'it stays unpinned until the player pins it');
});

test('a changed job definition takes the pin out of service and marks the chain, over a reload', async () => {
  const a = await tab();
  chain(a);
  a.flush();
  version.backsolve = 2;
  const store = await tab();
  assert.deepEqual(store.recheckList().sort(), ['backsolve', 'refine', 'solve']);
  assert.deepEqual(store.acceptance({ id: 'backsolve', frames: true }).recheck, { definition: true, tiles: [], failed: false });
  assert.equal(store.tileState('backsolve').from, 'bureau');
  assert.deepEqual(store.tilesFor('solve'), { programs: {}, stamp: { backsolve: '2:bureau' } });
  // The same program passes the new definition: the tile is back, and the jobs above still need their run.
  assert.equal(play(store, 'backsolve', 1).pinned, true);
  assert.equal(store.tileState('backsolve').from, 'player');
  assert.deepEqual(store.recheckList().sort(), ['refine', 'solve']);
});

test('a pin that fails its re-check is replaced by the stand-in; a stopped run changes nothing', async () => {
  const store = await tab();
  chain(store);
  version.solve = 2;
  const p = program('solve', 1), tiles = store.tilesFor('solve').stamp;
  const run = (result) => store.recordFramesCheck('solve', { program: p, tiles, result });
  run({ passed: false, complete: false });
  assert.equal(store.tileState('solve').recheck.failed, false);
  run({ passed: false });
  assert.deepEqual(store.tileState('solve').recheck, { definition: true, tiles: [], failed: true });
  assert.equal(store.tileState('solve').from, 'bureau');
  assert.deepEqual(store.recheckList().sort(), ['refine', 'solve']);
  assert.equal(store.acceptance({ id: 'solve', frames: true }).accepted, true);
  play(store, 'solve', 7);
  assert.equal(store.pinTile('solve', 0).pinned, true);
  assert.equal(store.tileState('solve').recheck, null);
});

test('a run judged with tiles that changed meanwhile is not current', async () => {
  const store = await tab();
  play(store, 'backsolve', 1);
  const p = program('solve', 1), { stamp } = store.tilesFor('solve');
  store.setProgram('solve', 0, p);
  store.unpinTile('backsolve');
  store.recordFramesCheck('solve', { slot: 0, program: p, tiles: stamp, result: { passed: true } });
  assert.deepEqual(store.recheckList(), ['solve']);
  assert.equal(store.framesJob('solve').slots[0].current, false);
});

// -------------------------------------------------------------- two tabs
test('two tabs edit one program: mine stays, the other is kept as a copy, and either can be taken', async () => {
  const a = await tab(), b = await tab(), seen = [];
  a.onChange((remote) => remote && seen.push(remote));
  a.setProgram('solve', 0, program('solve', 1));
  a.flush(); b.syncFromStorage();
  a.setProgram('solve', 0, program('solve', 2));
  b.setProgram('solve', 0, program('solve', 3));
  b.flush(); a.flush(); b.syncFromStorage();
  assert.deepEqual(seen, [{ conflicts: [], copies: [{ jobId: 'solve', slot: 0 }] }]);
  for (const t of [a, b]) {
    const s = t.framesJob('solve').slots[0];
    assert.deepEqual(s.program, program('solve', 2));
    assert.deepEqual(s.copies.map((c) => c.program), [program('solve', 3)]);
  }
  const id = a.framesJob('solve').slots[0].copies[0].id;
  assert.equal(a.takeCopy('solve', 0, id), true);
  const s = a.framesJob('solve').slots[0];
  assert.deepEqual([s.program, s.copies[0].program], [program('solve', 3), program('solve', 2)]);
  a.dropCopy('solve', 0, s.copies[0].id);
  a.flush(); b.syncFromStorage();
  assert.deepEqual(b.framesJob('solve').slots[0].copies, []);
});

test('tabs that edit different slots, routines or jobs need no copy; nor do equal edits', async () => {
  const a = await tab(), b = await tab();
  a.setProgram('two', 0, { f: [{ v: 1 }], g: [{ v: 1 }] });
  a.flush(); b.syncFromStorage();
  a.setProgram('two', 0, { f: [{ v: 2 }], g: [{ v: 1 }] });
  b.setProgram('two', 0, { f: [{ v: 1 }], g: [{ v: 2 }] });
  b.setProgram('two', 1, { f: [], g: [] });
  a.setProgram('same', 0, program('same', 4));
  b.setProgram('same', 0, program('same', 4));
  b.flush(); a.flush();
  const { slots } = a.framesJob('two');
  assert.deepEqual(slots[0], { program: { f: [{ v: 2 }], g: [{ v: 2 }] }, result: null, copies: [], current: false });
  assert.deepEqual(slots[1].program, { f: [], g: [] });
  assert.deepEqual(a.framesJob('same').slots[0].copies, []);
});

test('two tabs pin different programs: neither program is lost', async () => {
  const a = await tab(), b = await tab();
  play(a, 'solve', 1);
  play(b, 'solve', 2);
  b.flush(); a.flush();
  const s = a.framesJob('solve').slots[0];
  assert.deepEqual(a.tileState('solve').pin.program, program('solve', 1));
  assert.deepEqual([s.program, ...s.copies.map((c) => c.program)], [program('solve', 1), program('solve', 2)]);
});

test('Frames work counts as a started game, and a malformed program is refused', async () => {
  const store = await tab();
  assert.equal(store.isFresh(), true);
  assert.throws(() => store.setProgram('solve', 0, { solve: 'x = 1' }), TypeError);
  store.setProgram('solve', 0, program('solve', 1));
  assert.equal(store.isFresh(), false);
});

test('a tab still running the previous release is pointed out', async () => {
  const events = {}, notices = [];
  globalThis.window = { addEventListener(name, fn) { events[name] = fn; } };
  const store = await tab();
  store.onSaveNotice((text) => notices.push(text));
  events.storage({ key: KEY4, newValue: null });
  assert.equal(notices.at(-1), '');
  events.storage({ key: KEY4, newValue: '{}' });
  assert.match(notices.at(-1), /older version of the game is open in another tab/);
});
