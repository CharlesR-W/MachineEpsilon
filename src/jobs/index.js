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

export const chapters = [ch0.chapter, ch1.chapter, ch2.chapter, ch3.chapter, ch4.chapter, ch5.chapter, ch6.chapter, ch7.chapter];

export const jobs = [...ch0.jobs, ...ch1.jobs, ...ch2.jobs, ...ch3.jobs, ...ch4.jobs, ...ch5.jobs, ...ch6.jobs, ...ch7.jobs];

export const jobById = Object.fromEntries(jobs.map((j) => [j.id, j]));
