import { grid } from './m.mjs';
export const logspace = (lo, hi, n) => Array.from({ length: n }, (_, i) => Number((lo * (hi / lo) ** (i / (n - 1))).toPrecision(4)));
export const nearSpec = { id: 'near-one', name: 'near', exact: (a) => 1 / a, tol: 0.002, decks: [] };
export const NEAR = 't = 1.0 - a\nx = 1.0 + t * (1.0 + t * (1.0 + t))\n';
export const recipSpec = { id: 'no-divider', name: 'recip', exact: (a) => 1 / a, tol: 0.002, library: ['near'], decks: [] };
export const RECIP = 'x = 0.5466 - 0.04969 * a\nfor k = 1 to 4\n  x = x * (2.0 - a * x)\n';
export const RECIP_CORR = 'x = 0.5466 - 0.04969 * a\nfor k = 1 to 4\n  x = x + x * (1.0 - a * x)\n';
export const RECIP_NEAR = [ // 12 pieces then near(a*g)*g
  'g = 0.1048', 'if a < 1.222', '  g = 0.9', 'else if a < 1.494', '  g = 0.7364', 'else if a < 1.826', '  g = 0.6025', 'else if a < 2.231', '  g = 0.493',
  'else if a < 2.727', '  g = 0.4033', 'else if a < 3.333', '  g = 0.33', 'else if a < 4.074', '  g = 0.27', 'else if a < 4.979', '  g = 0.2209', 'else if a < 6.085', '  g = 0.1808',
  'else if a < 7.437', '  g = 0.1479', 'else if a < 9.09', '  g = 0.121', 'b = a * g', 'near(b, y)', 'x = g * y', ''].join('\n');
export const libs = { near: { source: NEAR, spec: nearSpec }, recip: { source: RECIP, spec: recipSpec } };
export const rootSpec = { id: 'root', name: 'root', ins: ['a'], out: 'r', exact: (a) => Math.sqrt(a), tol: 0.003, library: ['recip'], decks: [] };
export const ROOT_CORE = (stop) => [
  'if b < 10', '  x = 0.75 + 0.25 * b', 'else', '  x = 2.5 + 0.07 * b',
  ...(stop === 'fixed' ? ['for k = 1 to 4', '  recip(x, w)', '  x = 0.5 * (x + b * w)']
    : stop === 'until' ? ['y = 0', 'while y != x', '  y = x', '  recip(x, w)', '  x = 0.5 * (x + b * w)']
    : ['recip(x, w)', 'x = 0.5 * (x + b * w)', 'y = x + 1', 'while x < y', '  y = x', '  recip(x, w)', '  x = 0.5 * (x + b * w)', 'x = y'])].join('\n') + '\n';
export const ROOT = 'if a == 0\n  r = 0\n  return\nb = a\nf = 1.0\nwhile b >= 100\n  b = b * 0.01\n  f = f * 10\nwhile b < 1\n  b = b * 100\n  f = f * 0.1\n' + ROOT_CORE('fixed') + 'r = x * f\n';
export const libs2 = { recip: { source: RECIP, spec: recipSpec }, near: { source: NEAR, spec: nearSpec }, root: { source: ROOT, spec: rootSpec } };
