// Chapter 12: small routines. The job format is described in ../kit.js.
import { length } from '../../jobs/ch12-small-routines.js';
import { V, N, once, fromGame } from '../kit.js';

export const jobs = [
  {
    ...fromGame(length, 0.006), routine: 'norm', maxCost: 5000, // cycleCap on each LENGTH test
    params: [V('v'), N('s', 'out')],
    task: 'Put the length of v in s: the square root of the sum of the squares of its entries. Entries can be as large as 10²⁰⁰ or as small as 10⁻²⁰⁰ in magnitude. Squaring them directly can overflow or give zero.',
    does: 'Returns the length of a column: the square root of the sum of the squares of its entries.',
    fresh: 'max(abs(v)) gives the largest magnitude in v. In a Once block, stop if ends the program when the comparison holds.',
    accept: 's is within 0.6% of the exact length. The zero vector must give zero.',
    words: { off: 's is off by', of: 'of the exact length' },
    loops: ['once', 'entries'], signs: ['+=', 'stop if'], funcs: ['abs', 'max', 'sqrt'], parts: [],
    reference: [once('s = max(abs(v))', 'stop if s = 0', "s = s * sqrt((v / s)' * (v / s))")],
  },
];
