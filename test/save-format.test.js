// The save (src/ui/save-format.js, src/ui/store.js): version 4, a version-3 save migrated through
// migrateV3toV4 (step B's module), older versions refused, hints opened and the board's chapter kept.
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { blank, blankJob, normalize, VERSION } from '../src/ui/save-format.js';

const KEY = 'machine-epsilon.save.v4', KEY3 = 'machine-epsilon.save.v3';
const data = new Map();
const writes = [];
const reads = [];
const events = new Map();
globalThis.localStorage = {
  getItem(key) { reads.push(key); return data.get(key) ?? null; },
  setItem(key, value) { writes.push(key); data.set(key, value); },
};
globalThis.window = { addEventListener(name, fn) { events.set(name, fn); } };
const store = await import('../src/ui/store.js');
const P = await import('../src/ui/progress.js');
const owner = { id: 'inner', chapter: 0, order: 0, routines: [{ name: 'inner' }], reference: { inner: 'return 0' } };
const caller = { id: 'caller', chapter: 1, order: 0, routines: [{ name: 'run' }], library: ['inner'] };
const info = { prefixes: {}, removed: [] };

/** A version-3 save as the previous release wrote it (notes, view, archived pins, unlock settings). */
function v3Save() {
  const job = () => ({ slot: 0, slots: [0, 1, 2].map(() => ({ sources: null, result: null })), solved: false, skipped: false,
    ran: false, notes: { hints: 0, steps: 0, tips: [] }, view: { deck: 0, checked: '' } });
  const s = { version: 3, settings: { sound: true, view: 'drift', showAll: true, guided: false, theme: 'dark' },
    ui: { reached: 4, unlocked: ['step', 'tape'], seenSyntax: ['for'], chapterSeen: [1] },
    jobs: { caller: job(), inner: job() }, library: {}, archivedLibrary: {}, last: 'caller' };
  const r = s.jobs.caller;
  r.solved = true; r.ran = true; r.notes.hints = 2;
  r.slots[0] = { sources: { run: 's = 0\nreturn s\n' }, result: { passed: true, time: 61, size: 2, error: 0.1, hash: 'h', libVersions: { inner: 7 }, at: 1 } };
  r.accepted = { slot: 0, time: 61, size: 2, error: 0.1, libVersions: { inner: 7 }, at: 1 };
  s.library.inner = { sources: { inner: 's = 0\n' }, slot: 0, version: 7, from: 'player', at: 1, figures: { time: 4, size: 1, error: 0 } };
  return s;
}

beforeEach(() => {
  store.flush();
  data.clear();
  writes.length = 0;
  reads.length = 0;
  store.init(info);
  P.initCampaign([{ number: 0 }, { number: 1 }], [owner, caller]);
});
afterEach(() => store.flush());

test('a blank save is version 4 with no unlock, tutorial or notes state', () => {
  assert.equal(VERSION, 4);
  const s = blank();
  assert.equal(s.version, 4);
  assert.deepEqual(s.settings, { sound: false, view: 'value', indices: false, theme: 'auto' });
  assert.deepEqual(s.ui, { reached: -1, chapter: null });
  assert.deepEqual(Object.keys(blankJob()).sort(), ['hints', 'skipped', 'slot', 'slots', 'solved']);
});

test('version 3 goes through the migration: hints opened, figures and acceptance survive; old state is dropped', () => {
  const input = v3Save(), original = structuredClone(input);
  const s = normalize(input, info);
  assert.equal(s.version, 4);
  assert.deepEqual(input, original, 'normalizing does not modify the input');
  const r = s.jobs.caller;
  assert.equal(r.hints, 2);
  assert.equal(r.solved, true);
  assert.equal(r.slots[0].result.time, 61);
  assert.equal(r.accepted.time, 61);
  for (const k of ['notes', 'view', 'ran']) assert.ok(!(k in r), k);
  assert.ok(!('archivedLibrary' in s));
  assert.deepEqual(s.ui, { reached: 4, chapter: null });
  assert.deepEqual(s.settings, { sound: true, view: 'drift', indices: false, theme: 'dark' });
  assert.equal(s.last, 'caller');
  assert.deepEqual(normalize(s, info), s, 'a version-4 save normalizes to itself');
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s)), info), s, 'and survives JSON');
});

test('versions 1 and 2, and broken structures, are refused', () => {
  for (const input of [null, [], { version: 1, jobs: {} }, { version: 2, jobs: {} }, { version: 5, jobs: {} }, { version: 4 },
    { version: 4, jobs: { caller: { slots: [] } } }, { version: 4, jobs: {}, library: { inner: { version: '7', sources: {} } } },
    { version: 4, jobs: { caller: { ...blankJob(), slots: [{ sources: { run: 3 } }, {}, {}] } } }]) {
    assert.throws(() => normalize(input), /not a usable/, JSON.stringify(input));
  }
});

test('storage reads version 4, falls back to version 3 once, writes only version 4 and leaves the old save', () => {
  data.set(KEY3, JSON.stringify(v3Save()));
  reads.length = 0; writes.length = 0;
  store.init(info);
  assert.deepEqual(reads, [KEY, KEY3]);
  assert.deepEqual(writes, [KEY]);
  assert.equal(JSON.parse(data.get(KEY)).version, 4);
  assert.equal(JSON.parse(data.get(KEY3)).version, 3);
  assert.equal(store.last(), 'caller');
  reads.length = 0; writes.length = 0;
  store.init(info);
  assert.deepEqual(reads, [KEY]);
  assert.deepEqual(writes, []);
});

test('the fixture keeps its own keys', () => {
  data.set(KEY, JSON.stringify({ ...blank(), last: 'campaign' }));
  reads.length = 0;
  store.init(info, { fixture: true });
  assert.deepEqual(reads, ['machine-epsilon.fixture-save.v4', 'machine-epsilon.fixture-save.v3']);
  assert.equal(store.last(), null);
  store.init(info);
  assert.equal(store.last(), 'campaign');
});

test('another tab: only the version-4 key is adopted, and unsaved local changes win', () => {
  const notify = events.get('storage');
  const original = store.exportJSON();
  data.set(KEY, JSON.stringify({ ...blank(), last: 'remote' }));
  notify({ key: KEY3 });
  assert.equal(store.exportJSON(), original);
  notify({ key: KEY });
  assert.equal(store.last(), 'remote');
  store.setLast('local');
  notify({ key: KEY });
  assert.equal(store.last(), 'local');
});

test('import takes versions 3 and 4; a broken import leaves the save as it was', () => {
  for (const s of [v3Save(), normalize(v3Save(), info)]) {
    store.importJSON(JSON.stringify(s));
    assert.deepEqual(JSON.parse(store.exportJSON()), normalize(s, info));
  }
  const before = store.exportJSON(), generation = store.saveGeneration();
  for (const text of ['{', '{"version":4,"jobs":null}', JSON.stringify({ version: 2, jobs: {} })]) {
    assert.throws(() => store.importJSON(text));
    assert.equal(store.exportJSON(), before);
    assert.equal(store.saveGeneration(), generation);
  }
  assert.ok(writes.every((key) => key === KEY));
});

test('hints opened only go up; the board chapter and the fresh-save test', () => {
  assert.equal(store.isFresh(), true);
  store.setHints('caller', 2);
  store.setHints('caller', 1);
  assert.equal(store.jobRec('caller').hints, 2);
  assert.equal(store.isFresh(), true, 'opening a hint is not progress');
  store.setReached(0);
  assert.equal(store.isFresh(), false);
  assert.equal(store.boardChapter(), null);
  store.setBoardChapter(1);
  assert.equal(store.boardChapter(), 1);
  const s = JSON.parse(store.exportJSON());
  assert.equal(s.ui.chapter, 1);
  assert.equal(s.jobs.caller.hints, 2);
});

test('a check replaces the slot figures; only a passing one accepts, pins first time and offers to pin later', () => {
  const sources = { run: 'return' };
  const fail = P.recordCheck(caller, 0, sources, { passed: false, time: 12, size: 1, error: 2, libraryUsed: [] });
  assert.equal(store.jobRec('caller').slots[0].result.time, 12);
  assert.equal(store.jobRec('caller').solved, false);
  assert.deepEqual(fail, { firstSolve: false, pinned: false, canPin: false });
  const ok = P.recordCheck(caller, 0, sources, { passed: true, time: 9, size: 1, error: 0.5, libraryUsed: [] });
  assert.deepEqual(ok, { firstSolve: true, pinned: true, canPin: false });
  assert.equal(store.jobRec('caller').accepted.time, 9);
  assert.equal(store.libEntry('caller').version, 1);
  const again = P.recordCheck(caller, 1, { run: 'return  ' }, { passed: true, time: 8, size: 1, error: 0.4, libraryUsed: [] });
  assert.deepEqual(again, { firstSolve: false, pinned: false, canPin: true });
  P.pinSlot(caller, 1, { run: 'return  ' }, { time: 8, size: 1, error: 0.4 });
  assert.equal(store.libEntry('caller').version, 2);
  const partial = P.recordCheck(caller, 2, sources, { passed: false, time: 3, size: 1, error: 0, complete: false, libraryUsed: [] });
  assert.equal(partial.firstSolve, false);
  assert.equal(store.jobRec('caller').slots[2].result.complete, false);
});

test('a result carried over from version 3 is stale until the job is run again', () => {
  store.importJSON(JSON.stringify(v3Save()));
  const rec = store.jobRec('caller');
  assert.equal(rec.accepted.stale, true);
  assert.equal(rec.slots[0].result.stale, true);
  assert.equal(P.isStale(caller), true);
  assert.equal(P.isDone(caller), true, 'it stays solved');
  P.recordCheck(caller, 0, { run: 's = 0\nreturn s\n' }, { passed: true, time: 5, size: 2, error: 0.1, libraryUsed: [] });
  assert.equal(P.isStale(caller), false);
});

test('the real table: removed jobs are dropped and old programs get their size lines', async () => {
  const info2 = P.saveInfo();
  assert.deepEqual([...info2.removed].sort(), ['product', 'table', 'total']);
  const s = v3Save();
  s.jobs.total = structuredClone(s.jobs.inner);
  s.jobs.triangle = structuredClone(s.jobs.inner);
  s.jobs.triangle.slots[0].sources = { backsolve: 'x[0] = b[0]\n' };
  s.last = 'total';
  const v = normalize(s, info2);
  assert.ok(!('total' in v.jobs));
  assert.equal(v.last, null);
  assert.equal(v.jobs.triangle.slots[0].sources.backsolve, 'n = len(b)\nx[0] = b[0]\n');
  assert.deepEqual(v.library, {}, 'pins are cleared');
});
