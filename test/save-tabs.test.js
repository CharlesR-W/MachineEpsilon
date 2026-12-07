import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../src/ui/save-format.js';

const key = 'machine-epsilon.save.v4';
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
      tail = tail.then(action);
      return tail;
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
