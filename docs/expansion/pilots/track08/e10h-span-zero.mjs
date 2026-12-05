// E10h (round 3): SPAN's A q = 0 case (reviewer's A = diag(0, 1, 1), b = e0, k = 2) under the fixed checker.
import * as L from './lib.mjs';
import { check, asYouGo } from './e10a-span-backward.mjs';
const ap = (x) => [0, x[1], x[2]], A = (x) => ap(x).map(L.rnd), b = [1, 0, 0];
const r = asYouGo(A, b, 2, 2);
console.log('intended: m', r.m, JSON.stringify(check(ap, b, r.Q, r.m, 2)));
console.log('Q = [e0, e1], m = 2:', JSON.stringify(check(ap, b, [[1, 0, 0], [0, 1, 0]], 2, 2)));
console.log('m = 0:', JSON.stringify(check(ap, b, r.Q, 0, 2)));
