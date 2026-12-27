import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../src/ui/save-format.js';

const key = 'machine-epsilon.save.v5';
let data, locks, quota, tabCount = 0;
beforeEach(() => {
  data = new Map();
  quota = Infinity;
  globalThis.localStorage = {
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => data.delete(k),
    setItem(k, value) {
      const others = [...data].reduce((n, [other, text]) => n + (other === k ? 0 : text.length), 0);
      if (others + value.length > quota) throw new DOMException('Full', 'QuotaExceededError');
      data.set(k, value);
    },
  };
  let tail = Promise.resolve();
  locks = {
    request(name, action) {
      assert.equal(name, key);
      const next = tail.then(action);
      tail = next.catch(() => {});
      return next;
    },
  };
  globalThis.window = { navigator: { locks }, addEventListener() {} };
});

async function tab(info = null) {
  const store = await import(`../src/ui/store.js?tab=${++tabCount}`);
  await store.init(info);
  return store;
}

test('two queued saves commit both slots, including an edit made while waiting', async () => {
  data.set(key, JSON.stringify(blank()));
  const a = await tab(), b = await tab();
  a.setSlotSource('triangle', 0, 'backsolve', 'first');
  b.setSlotSource('triangle', 1, 'backsolve', 'second');
  const writes = Promise.all([a.flush(), b.flush()]);
  a.setSlotSource('triangle', 0, 'backsolve', 'latest');
  assert.deepEqual(JSON.parse(data.get(key)).jobs, {}, 'writes wait for the lock');
  assert.deepEqual(await writes, [true, true]);
  const slots = JSON.parse(data.get(key)).jobs.triangle.slots;
  assert.deepEqual(slots.slice(0, 2).map(s => s.sources.backsolve), ['latest', 'second']);
});

test('a routine conflict keeps local code active and includes the other text as comments', async () => {
  const a = await tab(), b = await tab();
  const changes = [];
  a.onChange((remote) => changes.push(remote));
  b.setSlotSource('add', 0, 'add', 'a = 1\nb = 2');
  await b.flush();
  a.syncFromStorage();
  assert.equal(a.jobRec('add').slots[0].sources.add, 'a = 1\nb = 2');
  assert.deepEqual(changes[0], { conflicts: [] });
  a.setSlotSource('add', 0, 'add', 'a = 1\nb = 4');
  b.setSlotSource('add', 0, 'add', 'a = 3\nb = 2');
  await b.flush();
  await a.flush(); // the lock callback discovers B's change before any storage event
  assert.deepEqual(changes[1].conflicts, ['ADD slot A (add)']);
  const saved = JSON.parse(data.get(key)).jobs.add.slots[0].sources.add;
  assert.equal(saved, 'a = 1\nb = 4\n\n# Version from the other tab\n# a = 3\n# b = 2');
  assert.equal(a.jobRec('add').slots[0].sources.add, saved);
  b.syncFromStorage();
  assert.equal(b.jobRec('add').slots[0].sources.add, saved);
});

test('a failed migration retries against the save another tab committed', async () => {
  const legacy = JSON.stringify({ version: 3, jobs: { triangle: { slots: [{ sources: { backsolve: 'x = 0' } }, {}, {}] } } });
  const key3 = 'machine-epsilon.save.v3';
  data.set(key3, legacy);
  quota = legacy.length;
  const a = await tab(), b = await tab();
  assert.equal(data.get(key3), legacy);
  assert.equal(data.has(key), false);
  quota = Infinity;
  b.setSlotSource('triangle', 0, 'backsolve', 'x = 1');
  await b.flush();
  a.setSlotSource('add', 0, 'add', 'a = 2');
  await a.flush();
  const { jobs } = JSON.parse(data.get(key));
  assert.equal(jobs.triangle.slots[0].sources.backsolve, 'x = 1');
  assert.equal(jobs.add.slots[0].sources.add, 'a = 2');
  assert.equal(data.has(key3), false);
});

for (const action of ['erase', 'import']) {
  test(`${action} reclaims unreadable legacy keys and rolls back if the replacement fails`, async () => {
    const old = new Map([['machine-epsilon.save.v1', 'abc'], ['machine-epsilon.save.v3', 'broken'.repeat(500)]]);
    data = new Map(old);
    quota = 3003;
    const a = await tab();
    a.setSlotSource('add', 0, 'add', 'session edit');
    const replacement = { ...blank(), last: 'imported' };
    const replace = () => action === 'erase' ? a.resetAll() : a.importJSON(JSON.stringify(replacement));
    const generation = a.saveGeneration();
    const set = localStorage.setItem;
    localStorage.setItem = (k, value) => {
      if (k === key) throw new DOMException('Full', 'QuotaExceededError');
      set(k, value);
    };
    assert.equal(await replace(), false);
    assert.deepEqual(data, old, 'all original keys restored byte for byte');
    assert.equal(a.saveGeneration(), generation);
    assert.equal(JSON.parse(a.exportJSON()).jobs.add.slots[0].sources.add, 'session edit');
    localStorage.setItem = set;
    assert.equal(await replace(), true);
    assert.deepEqual([...data.keys()], [key]);
    assert.deepEqual(JSON.parse(data.get(key)), action === 'erase' ? blank() : replacement);
    assert.equal(a.saveGeneration(), generation + 1);
    await a.flush();
  });
}

test('a lock holder waits for Chromium’s storage cache to receive the preceding write', async () => {
  const current = { ...blank(), last: 'other tab' };
  let receipt = JSON.stringify(current);
  window.SharedWorker = class {
    port = { postMessage(text, [reply]) {
      if (text !== null) receipt = text;
      reply.postMessage(text === null ? receipt : true);
      reply.close();
    } };
  };
  const store = await tab();
  let deliver;
  const waiting = new Promise(ready => {
    window.addEventListener = (event, fn) => { if (event === 'storage') { deliver = fn; ready(); } };
    window.removeEventListener = () => {};
  });
  store.setSlotSource('triangle', 1, 'backsolve', 'x = 1');
  const saving = store.flush();
  await waiting;
  assert.equal(data.has(key), false, 'the stale reader has not written');
  data.set(key, receipt);
  deliver();
  assert.equal(await saving, true);
  const saved = JSON.parse(data.get(key));
  assert.equal(saved.last, 'other tab');
  assert.equal(saved.jobs.triangle.slots[1].sources.backsolve, 'x = 1');
  assert.equal(receipt, data.get(key));
});
