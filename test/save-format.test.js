import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { blank, blankJob, normalize, VERSION } from '../src/ui/save-format.js';

const notice = '# Written in the old order code, which counted from 1. Kept as comments; write the routine below.';
const keys = [1, 2, 3].map((v) => `machine-epsilon.save.v${v}`);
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
const info = { order: ['inner', 'caller'], syntax: {} };

function oldSave(version = 2) {
  const s = { ...blank(), version };
  delete s.archivedLibrary;
  const r = s.jobs.caller = blankJob();
  r.solved = true;
  r.ran = true;
  r.slots[0] = {
    sources: { run: 's = 0\n\n  s += 1\n', helper: '# old comment\rreturn\r\n' },
    result: { passed: true, time: 61, size: 3, error: 0.1, hash: 'h', libVersions: { inner: 7 }, at: 1 },
  };
  r.slots[1].sources = { run: '', helper: ' \t\r\n' };
  r.slots[1].result = { passed: false, time: 2, hash: 'empty', libVersions: {} };
  r.slots[2].sources = { run: 'return' };
  r.accepted = { slot: 0, time: 61, size: 3, error: 0.1, libVersions: { inner: 7 }, at: 1 };
  r.view = { deck: 2, checked: 'h' };
  s.jobs.inner = blankJob();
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

test('v2 migration comments every nonblank routine, preserves figures and acceptance, and archives pins', () => {
  const input = oldSave();
  const original = structuredClone(input);
  const s = normalize(input, info);
  assert.equal(VERSION, 3);
  assert.equal(s.version, 3);
  const r = s.jobs.caller;
  assert.deepEqual(r.slots[0].sources, {
    run: notice + '\n# s = 0\n#\n#   s += 1\n#\n\n',
    helper: notice + '\n# # old comment\n# return\n#\n\n',
  });
  assert.deepEqual(r.slots[1].sources, original.jobs.caller.slots[1].sources);
  assert.equal(r.slots[2].sources.run, notice + '\n# return\n\n');
  assert.deepEqual(s.jobs.inner.slots[0], { sources: null, result: null });
  for (const k of [0, 1]) assert.deepEqual(r.slots[k].result, { ...original.jobs.caller.slots[k].result, oldCode: true });
  assert.deepEqual(r.accepted, { ...original.jobs.caller.accepted, oldCode: true });
  assert.equal(r.solved, true);
  assert.equal(s.jobs.inner.solved, false);
  assert.deepEqual(r.view, { deck: 2, checked: '' });
  assert.deepEqual(s.library, {});
  assert.deepEqual(s.archivedLibrary, original.library);
  assert.deepEqual(input, original, 'normalizing does not modify the input');
  assert.deepEqual(normalize(s, info), s, 'migration is idempotent');
});

test('v1 migration runs through v3; comment-only drafts do not count as typed code', () => {
  const s = normalize(oldSave(1), info);
  assert.equal(s.version, 3);
  assert.equal(s.jobs.add.solved, true);
  assert.equal(s.jobs.caller.accepted.oldCode, true);
  assert.ok(s.jobs.caller.slots[0].sources.run.startsWith(notice));
  assert.deepEqual(s.library, {});
  assert.equal(s.archivedLibrary.inner.version, 7);
  assert.deepEqual(normalize(s, info), s);
  const fresh = { version: 1, jobs: { inner: blankJob() } };
  fresh.jobs.inner.slots[0].sources = { inner: '  # only a comment\r\n# another\n' };
  assert.equal(normalize(fresh, info).ui.reached, -1);
  assert.equal(normalize(fresh, info).jobs.add, undefined);
});

test('v3 round-trips active and archived pins, oldCode flags, code and checked hashes', () => {
  const s = normalize(oldSave(), info);
  s.library.inner = { ...s.archivedLibrary.inner, version: 8, sources: { inner: 'return 1' } };
  s.jobs.inner.slots[0] = { sources: { inner: 'return 1' }, result: { passed: true, oldCode: false } };
  s.jobs.inner.view.checked = 'new-hash';
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s)), info), s);
  const malformedFlag = structuredClone(s);
  malformedFlag.jobs.caller.accepted.oldCode = 'false';
  assert.equal(normalize(malformedFlag).jobs.caller.accepted.oldCode, false);
});

test('broken save structure and malformed archives are refused', () => {
  for (const input of [null, { version: 4, jobs: {} }, { version: 3 }, { version: 3, jobs: { caller: { slots: [] } } }]) {
    assert.throws(() => normalize(input), /not a usable/);
  }
  for (const archive of [[], null, { inner: { version: 7, sources: { inner: 42 } } }, { inner: { version: '7', sources: {} } }]) {
    assert.throws(() => normalize({ ...blank(), archivedLibrary: archive }), /archivedLibrary/);
  }
});

test('archived pins never resolve; new pins exceed both active and archived versions', () => {
  store.importJSON(JSON.stringify(oldSave()));
  assert.equal(store.libEntry(owner.id), null);
  assert.deepEqual(P.libraryEntry(owner).sources, owner.reference);
  assert.equal(P.libraryEntry(owner).version, 0);
  assert.equal(P.libraryFor(caller).map.inner.source, 'return 0');
  assert.equal(P.versionsCurrent({ inner: 7 }), false);
  assert.equal(P.isOldCode(caller), true);
  assert.equal(P.isStale(caller), true);
  assert.equal(P.isDone(caller), true);
  assert.equal(P.jobState(caller), 'solved');
  assert.equal(P.chapterOpen(1), true);
  P.pinSlot(owner, 0, { inner: 'return 1' }, null);
  assert.equal(store.libEntry(owner.id).version, 8);
  assert.equal(P.versionsCurrent({ inner: 7 }), false);
  assert.equal(P.versionsCurrent({ inner: 8 }), true);
  P.pinSlot(owner, 0, { inner: 'return 2' }, null);
  assert.equal(store.libEntry(owner.id).version, 9);
  const s = JSON.parse(store.exportJSON());
  s.library.inner.version = 2;
  store.importJSON(JSON.stringify(s));
  P.pinSlot(owner, 0, { inner: 'return 3' }, null);
  assert.equal(store.libEntry(owner.id).version, 8);
});

test('a new check replaces old slot figures; only a passing check replaces accepted figures', () => {
  store.importJSON(JSON.stringify(oldSave()));
  const sources = { run: 'return' };
  const result = { passed: false, time: 12, size: 1, error: 2, libraryUsed: ['inner'] };
  P.recordCheck(caller, 0, sources, result);
  assert.equal(store.jobRec(caller.id).slots[0].result.oldCode, undefined);
  assert.equal(P.isOldCode(caller), true);
  P.recordCheck(caller, 0, sources, { ...result, passed: true, error: 0 });
  assert.equal(P.isOldCode(caller), false);
  assert.equal(P.isStale(caller), false);
  assert.equal(P.isDone(caller), true);
});

test('storage prefers v3, then v2, then v1, writes only v3 and leaves old saves intact', () => {
  for (const version of [1, 2, 3]) {
    data.clear();
    for (let v = 1; v <= version; v++) {
      const s = v === 3 ? normalize(oldSave(), info) : oldSave(v);
      s.last = `version-${v}`;
      data.set(keys[v - 1], JSON.stringify(s));
    }
    const originals = new Map(data);
    reads.length = 0;
    writes.length = 0;
    store.init(info);
    assert.equal(store.last(), `version-${version}`);
    assert.equal(JSON.parse(data.get(keys[2])).version, 3);
    assert.deepEqual(writes, version === 3 ? [] : [keys[2]]);
    assert.deepEqual(reads, keys.slice(version - 1).reverse());
    for (const [key, value] of originals) assert.equal(data.get(key), value);
  }
});

test('fixture migration uses only fixture keys and switches back to campaign keys', () => {
  const fixtureOld = 'machine-epsilon.fixture-save.v2';
  const fixtureNew = 'machine-epsilon.fixture-save.v3';
  data.set(keys[2], JSON.stringify({ ...blank(), last: 'campaign' }));
  data.set(fixtureOld, JSON.stringify(oldSave()));
  reads.length = 0;
  store.init(info, { fixture: true });
  assert.deepEqual(reads, [fixtureNew, fixtureOld]);
  assert.deepEqual(writes, [fixtureNew]);
  assert.equal(JSON.parse(data.get(fixtureNew)).version, 3);
  store.init(info);
  assert.equal(store.last(), 'campaign');
});

test('cross-tab events only adopt v3 saves and preserve unsaved local changes', () => {
  const notify = events.get('storage');
  const original = store.exportJSON();
  data.set(keys[2], JSON.stringify({ ...blank(), last: 'remote' }));
  notify({ key: keys[0] });
  notify({ key: keys[1] });
  assert.equal(store.exportJSON(), original);
  notify({ key: keys[2] });
  assert.equal(store.last(), 'remote');
  store.setLast('local');
  notify({ key: keys[2] });
  assert.equal(store.last(), 'local');
});

test('imports accept v1/v2/v3; broken imports preserve the current save', () => {
  for (const s of [oldSave(1), oldSave(2), normalize(oldSave(), info)]) {
    store.importJSON(JSON.stringify(s));
    assert.deepEqual(JSON.parse(store.exportJSON()), normalize(s, info));
  }
  const before = store.exportJSON();
  const generation = store.saveGeneration();
  for (const text of ['{', '{"version":3,"jobs":null}', JSON.stringify({ ...blank(), archivedLibrary: [] })]) {
    assert.throws(() => store.importJSON(text));
    assert.equal(store.exportJSON(), before);
    assert.equal(store.saveGeneration(), generation);
  }
  assert.ok(writes.every((key) => key === keys[2]));
});
