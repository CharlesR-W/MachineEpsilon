// After reviewing an intentional change to core job results (including message wording),
// regenerate test/fixtures/platform-baseline.json from the repository root with
//   node test/platform-fingerprint.js > test/fixtures/platform-baseline.json
// The track platform (API.md §10) is opt-in: for the core jobs, which set none of its fields, every
// result must be exactly what it was before the platform was built. test/fixtures/
// platform-baseline.json holds fingerprints of every listed solution's and every Bureau source's
// whole Verify result, of each deck run's result with tracing on, and of the memory each deck
// leaves (see test/platform-fingerprint.js). The jobs are split over the platform-baseline-*.test.js
// files so that node runs the shards in parallel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jobs } from '../src/jobs/index.js';
import { fingerprintJob } from './platform-fingerprint.js';

const BASE = JSON.parse(readFileSync(new URL('./fixtures/platform-baseline.json', import.meta.url)));

// Deliberate differences, by job id, each with its reason (API.md §10, opening paragraph). Keep
// empty unless a difference is a stated change.
const EXCEPTIONS = {};

export const SHARDS = 4;

export function runShard(k) {
  jobs.forEach((job, i) => {
    if (i % SHARDS !== k) return;
    const skip = !BASE[job.id] ? 'no frozen baseline: the job was added after the platform was built'
      : EXCEPTIONS[job.id] || false;
    test(`platform baseline: ${job.id}`, { skip }, () => {
      const base = BASE[job.id], now = fingerprintJob(job);
      assert.deepEqual(now.par, base.par, 'par');
      assert.deepEqual(Object.keys(now.solutions).sort(), Object.keys(base.solutions).sort(), 'listed solutions');
      const cmp = (label, a, b) => {
        assert.equal(a.verify, b.verify, `${label}: Verify result (time, size, errors, failures, limits)`);
        assert.equal(a.decks.length, b.decks.length, `${label}: number of decks`);
        a.decks.forEach((h, d) => assert.equal(h, b.decks[d], `${label}, deck ${d}: Verify deck result`));
        a.runs.forEach((h, d) => assert.equal(h, b.runs[d], `${label}, deck ${d}: traced deck run result`));
        a.memory.forEach((h, d) => assert.equal(h, b.memory[d], `${label}, deck ${d}: memory left behind`));
        assert.equal(a.runs.length, b.runs.length, `${label}: number of deck runs`);
      };
      for (const name of Object.keys(base.solutions)) cmp(`${job.id}/${name}`, now.solutions[name], base.solutions[name]);
      cmp(`${job.id}/bureau`, now.bureau, base.bureau);
    });
  });
}
