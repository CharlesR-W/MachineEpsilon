// The campaign: chapters and jobs in campaign order.
// Each job is a definition per src/engine/API.md plus { id, chapter, order, title, optional?,
// brief, hints, par, solutions }. `par` is the intended solution's { cycles, size, error }.
import * as ch0 from './ch00-orientation.js';
import * as ch1 from './ch01-triangles.js';
import * as ch2 from './ch02-structure.js';
import * as ch3 from './ch03-trust.js';
import * as ch4 from './ch04-right-angles.js';
import * as ch5 from './ch05-resonance.js';
import * as ch6 from './ch06-fields.js';
import * as ch7 from './ch07-compression.js';
import * as ch10 from './ch10-drum.js';
import * as ch12 from './ch12-small-routines.js';
import * as ch8 from './ch08-subspaces.js';
import * as ch9 from './ch09-patterns.js';

// One line per chapter, so parallel chapter branches merge without conflicts.
// Order here does not matter: chapters are sorted by number.
const modules = [
  ch0,
  ch1,
  ch2,
  ch3,
  ch4,
  ch5,
  ch6,
  ch7,
  ch10,
  ch12,
  ch8,
  ch9,
].sort((a, b) => a.chapter.number - b.chapter.number);

export const chapters = modules.map((m) => m.chapter);

export const jobs = modules.flatMap((m) => m.jobs);

// Input families for the deck-range test (test/curriculum.test.js): a chapter file may export
// `family = { jobId: [maxN, minSize, maxSize] }` instead of editing the shared test.
export const families = Object.assign({}, ...modules.map((m) => m.family ?? {}));

export const jobById = Object.fromEntries(jobs.map((j) => [j.id, j]));
