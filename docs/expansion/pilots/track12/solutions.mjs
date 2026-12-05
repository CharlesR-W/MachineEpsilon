// Track 12 programs in the engine's current (old, 1-indexed) syntax.
export const NEAR = {
  intended: 't = 1.0 - a\nx = 1.0 + t * (1.0 + t * (1.0 + t))\n',
  naive: 'x = 2.0 - a\n',
  'two terms': 't = 1.0 - a\nx = 1.0 + t * (1.0 + t)\n',
  'powers in a loop': 't = 1.0 - a\np = 1.0\nx = 1.0\nfor k = 1 to 6\n  p = p * t\n  x = x + p\n',
  'two corrections': 'x = 2.0 - a\nfor k = 1 to 2\n  x = x * (2.0 - a * x)\n',
  'halving search (control)': 'lo = 0.9\nhi = 1.12\nfor k = 1 to 11\n  m = (lo + hi) * 0.5\n  if a * m < 1\n    lo = m\n  else\n    hi = m\nx = (lo + hi) * 0.5\n',
};
const PIECES = ['g = 0.1048', 'if a < 1.222', '  g = 0.9', 'else if a < 1.494', '  g = 0.7364', 'else if a < 1.826', '  g = 0.6025', 'else if a < 2.231', '  g = 0.493',
  'else if a < 2.727', '  g = 0.4033', 'else if a < 3.333', '  g = 0.33', 'else if a < 4.074', '  g = 0.27', 'else if a < 4.979', '  g = 0.2209', 'else if a < 6.085', '  g = 0.1808',
  'else if a < 7.437', '  g = 0.1479', 'else if a < 9.09', '  g = 0.121'].join('\n') + '\n';
export const RECIP = {
  intended: 'x = 0.5466 - 0.04969 * a\nfor k = 1 to 4\n  x = x * (2.0 - a * x)\n',
  naive: NEAR.intended,
  'guess, then the near-one series': PIECES + 'b = a * g\nnear(b, y)\nx = g * y\n',
  'small correction added last': 'x = 0.5466 - 0.04969 * a\nfor k = 1 to 4\n  x = x + x * (1.0 - a * x)\n',
  'from 0.1, seven corrections': 'x = 0.1\nfor k = 1 to 7\n  x = x * (2.0 - a * x)\n',
  'until unchanged': 'x = 0.1\ny = x * (2.0 - a * x)\nwhile y != x\n  x = y\n  y = x * (2.0 - a * x)\n',
  'until unchanged, from 1': 'x = 1.0\ny = x * (2.0 - a * x)\nwhile y != x\n  x = y\n  y = x * (2.0 - a * x)\n',
  'halving search (control)': 'lo = 0.1\nhi = 1.0\nfor k = 1 to 14\n  m = (lo + hi) * 0.5\n  if a * m < 1\n    lo = m\n  else\n    hi = m\nx = (lo + hi) * 0.5\n',
};
const CORE = (stop) => ['if b < 10', '  x = 1.5 + 0.1667 * b', 'else', '  x = 5.0 + 0.05 * b',
  ...(stop === 'fixed' ? ['for k = 1 to 4', '  x = min(max(x, 1.0), 10.0)', '  recip(x, w)', '  x = 0.5 * (x + b * w)']
    : stop === 'until' ? ['y = 0', 'while y != x', '  y = x', '  recip(x, w)', '  x = 0.5 * (x + b * w)']
    : ['recip(x, w)', 'x = 0.5 * (x + b * w)', 'y = x + 1', 'while x < y', '  y = x', '  x = min(max(x, 1.0), 10.0)', '  recip(x, w)', '  x = 0.5 * (x + b * w)', 'x = y'])].join('\n') + '\n';
const SCALE100 = 'b = a\nf = 1.0\nwhile b >= 100\n  b = b * 0.01\n  f = f * 10\nwhile b < 1\n  b = b * 100\n  f = f * 0.1\n';
export const ROOT = {
  intended: 'if a == 0\n  r = 0\n  return\n' + SCALE100 + CORE('fixed') + 'r = x * f\n',
  naive: 'b = a\n' + CORE('fixed') + 'r = x\n',
  'until unchanged, no scaling': 'b = a\n' + CORE('until') + 'r = x\n',
  'stop when no longer smaller': 'if a == 0\n  r = 0\n  return\n' + SCALE100 + CORE('notsmaller') + 'r = x * f\n',
  'scaled, no zero test': SCALE100 + CORE('fixed') + 'r = x * f\n',
  'scaled by 10, 3.162 per step': 'if a == 0\n  r = 0\n  return\nb = a\nf = 1.0\nwhile b >= 10\n  b = b * 0.1\n  f = f * 3.162\nwhile b < 1\n  b = b * 10\n  f = f * 0.3162\n' + CORE('fixed') + 'r = x * f\n',
  'halving search (control)': 'if a == 0\n  r = 0\n  return\n' + SCALE100 + 'lo = 1.0\nhi = 10.0\nfor k = 1 to 13\n  m = (lo + hi) * 0.5\n  if m * m < b\n    lo = m\n  else\n    hi = m\nr = (lo + hi) * 0.5 * f\n',
};
const MAXV = 'm = 0\nfor i = 1 to n\n  m = max(m, abs(v[i]))\n';
export const LENGTH = {
  intended: MAXV + 'if m == 0\n  s = 0\n  return\nf = 1.0\ng = 1.0\nwhile m >= 10\n  m = m * 0.1\n  f = f * 0.1\n  g = g * 10\nwhile m < 1\n  m = m * 10\n  f = f * 10\n  g = g * 0.1\nt = 0\nfor i = 1 to n\n  w = v[i] * f\n  t = t + w * w\nroot(t, s)\ns = s * g\n',
  naive: 't = 0\nfor i = 1 to n\n  t = t + v[i] * v[i]\nroot(t, s)\n',
  'divide by the largest (via recip)': MAXV + 'if m == 0\n  s = 0\n  return\nb = m\nh = 1.0\nwhile b >= 10\n  b = b * 0.1\n  h = h * 0.1\nwhile b < 1\n  b = b * 10\n  h = h * 10\nrecip(b, q)\nq = q * h\nt = 0\nfor i = 1 to n\n  w = v[i] * q\n  t = t + w * w\nroot(t, s)\ns = s * m\n',
  'scaled, no zero test': MAXV + 'f = 1.0\ng = 1.0\nwhile m >= 10\n  m = m * 0.1\n  f = f * 0.1\n  g = g * 10\nwhile m < 1\n  m = m * 10\n  f = f * 10\n  g = g * 0.1\nt = 0\nfor i = 1 to n\n  w = v[i] * f\n  t = t + w * w\nroot(t, s)\ns = s * g\n',
};
const NEGFIX = 'if x < 0\n  m = 0\n  while y >= 10\n    y = y * 0.1\n    m = m + 1\n  recip(y, w)\n  for k = 1 to m\n    w = w * 0.1\n  y = w\n';
export const GROWTH = {
  intended: 'z = abs(x)\ny = c[41]\nfor k = 40 downto 1\n  y = y * z + c[k]\n' + NEGFIX,
  naive: 'y = c[1]\np = 1.0\nfor k = 1 to 40\n  p = p * x\n  y = y + c[k+1] * p\n',
  'nested, 40 terms': 'y = c[41]\nfor k = 40 downto 1\n  y = y * x + c[k]\n',
  'positive and negative terms apart': 'u = c[1]\nq = 0\np = 1.0\nfor k = 1 to 40\n  p = p * x\n  t = c[k+1] * p\n  if t > 0\n    u = u + t\n  else\n    q = q + t\ny = u + q\n',
  'powers summed, then reciprocal': 'z = abs(x)\ny = c[1]\np = 1.0\nfor k = 1 to 40\n  p = p * z\n  y = y + c[k+1] * p\n' + NEGFIX,
  'quarter, then square twice': 'z = x * 0.25\ny = c[21]\nfor k = 20 downto 1\n  y = y * z + c[k]\nfor k = 1 to 2\n  y = y * y\n',
  'sixteenth, then square four times': 'z = x * 0.0625\ny = c[11]\nfor k = 10 downto 1\n  y = y * z + c[k]\nfor k = 1 to 4\n  y = y * y\n',
};
const SCALEK = 'if k > 0\n  for j = 1 to k\n    y = y * 10\nelse\n  for j = 1 to -k\n    y = y * 0.1\n';
const KER = 'y = c[9]\nfor j = 8 downto 1\n  y = y * r + c[j]\n';
const KLOOP = (C) => `t = x\nk = 0\nwhile t > 1.151\n  t = t - ${C}\n  k = k + 1\nwhile t < -1.151\n  t = t + ${C}\n  k = k - 1\n`;
export const TENK = {
  intended: 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.3\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\n' + KER + SCALEK,
  naive: GROWTH.intended,
  'one constant, subtracted in the loop': KLOOP('2.303') + 'r = t\n' + KER + SCALEK,
  'one constant, times k': KLOOP('2.303') + 'r = x - k * 2.303\n' + KER + SCALEK,
  'two parts, first too long': KLOOP('2.303') + 'r = x - k * 2.302\nr = r - k * 0.000585\n' + KER + SCALEK,
  'two parts, k from 2.303': KLOOP('2.303') + 'r = x - k * 2.3\nr = r - k * 0.002585\n' + KER + SCALEK,
  'halve 7 times, square 7 times': 'r = x * 0.0078125\n' + KER + 'for j = 1 to 7\n  y = y * y\n',
  'powers of 2.718': 'n = 0\nr = x\nwhile r > 0.5\n  r = r - 1\n  n = n + 1\nwhile r < -0.5\n  r = r + 1\n  n = n - 1\n' + KER + 'if n > 0\n  for j = 1 to n\n    y = y * 2.718\nelse\n  for j = 1 to -n\n    y = y * 0.3679\n',
};
// sine: kernel sin r for |r| <= 1.6 from the 1/k! table, odd terms to r^11
const SKER = 'z = r * r\nq = 0 - c[12]\nq = q * z + c[10]\nq = q * z - c[8]\nq = q * z + c[6]\nq = q * z - c[4]\ns = r + r * (z * q)\nif mod(k, 2) == 1\n  s = 0 - s\n';
const SIGN = 'if x < 0\n  s = 0 - s\n';
const KPI = 'u = abs(x)\nt = u\nk = 0\nwhile t > 1.571\n  t = t - 3.142\n  k = k + 1\n';
export const ANGLE = {
  intended: KPI + 'r = u - k * 3.1\nr = r - k * 0.04\nr = r - k * 0.001593\n' + SKER + SIGN,
  naive: 'u = x\nz = u * u\ns = 0\np = u\nfor j = 1 to 20\n  if mod(j, 2) == 1\n    s = s + c[2*j] * p\n  else\n    s = s - c[2*j] * p\n  p = p * z\n',
  'one constant 3.142': KPI + 'r = t\n' + SKER + SIGN,
  'two parts, as in TEN TO THE K': KPI + 'r = u - k * 3.1\nr = r - k * 0.04159\n' + SKER + SIGN,
  'two parts, 3.14 first': KPI + 'r = u - k * 3.14\nr = r - k * 0.001593\n' + SKER + SIGN,
  'four parts': KPI + 'r = u - k * 3.1\nr = r - k * 0.04\nr = r - k * 0.0015\nr = r - k * 0.00009265\n' + SKER + SIGN,
};
export const EVEN = {
  intended: 'k[1] = 0.9999\nk[2] = -0.166\nk[3] = 0.007603\n',
  naive: 'k[1] = 1.0\nk[2] = -0.1667\nk[3] = 0.008333\n',
  'last coefficient tuned': 'k[1] = 1.0\nk[2] = -0.1667\nk[3] = 0.007903\n',
  'first kept at 1, two tuned': 'k[1] = 1.0\nk[2] = -0.1661\nk[3] = 0.00765\n',
  'Taylor to x^7, x^7 folded in': 'k[1] = 0.9997\nk[2] = -0.1656\nk[3] = 0.007477\n',
};
export const PAIRS = {
  intended: 'top = 0\nfor i = 1 to n\n  t = v[i]\n  c = i\n  while mod(c, 2) == 0\n    t = w[top] + t\n    top = top - 1\n    c = div(c, 2)\n  top = top + 1\n  w[top] = t\ns = w[top]\nfor j = top - 1 downto 1\n  s = w[j] + s\n',
  naive: 's = 0\nfor i = 1 to n\n  s = s + v[i]\n',
  'carried correction (LEDGER)': 's = 0\nc = 0\nfor i = 1 to n\n  y = v[i] - c\n  t = s + y\n  c = (t - s) - y\n  s = t\n',
  'blocks of 32, then the block sums': 's = 0\nnb = 0\ni = 1\nwhile i <= n\n  t = 0\n  for j = i to min(i + 31, n)\n    t = t + v[j]\n  nb = nb + 1\n  w[nb] = t\n  i = i + 32\nfor j = 1 to nb\n  s = s + w[j]\n',
  'copy, then halve the list repeatedly': 'for i = 1 to n\n  w[i] = v[i]\nm = n\nwhile m > 1\n  h = div(m, 2)\n  for i = 1 to h\n    w[i] = w[2*i-1] + w[2*i]\n  if mod(m, 2) == 1\n    w[h+1] = w[m]\n    h = h + 1\n  m = h\ns = w[1]\n',
  'two running totals': 'a = 0\nb = 0\nfor i = 1 to n\n  if mod(i, 2) == 0\n    a = a + v[i]\n  else\n    b = b + v[i]\ns = a + b\n',
};
// Under the proposed `convert` rule a computed counter cannot enter real arithmetic, so the
// reduction loops keep a real count q beside the integer k (1 cycle per pass).
const realCount = (src) => src.replace(/^(\s*)k = 0$/m, '$1k = 0\n$1q = 0.0').replace(/^(\s*)k = k \+ 1$/gm, '$1k = k + 1\n$1q = q + 1.0')
  .replace(/^(\s*)k = k - 1$/gm, '$1k = k - 1\n$1q = q - 1.0').replace(/k \* /g, 'q * ');
for (const S of [TENK, ANGLE]) for (const nm of Object.keys(S)) if (/k \* /.test(S[nm])) S[nm] = realCount(S[nm]);
LENGTH.intended = LENGTH.intended.replace('m = 0\n', 'm = 0.0\n').replace('t = 0\n', 't = 0.0\n');

// ---- revisions after review round 1
// NO DIVIDER: the 13-piece table seed (ratio 1.2) that keeps near's argument inside 0.9..1.1
RECIP['guess, then the near-one series'] = (() => { const b = []; let lo = 1; while (lo < 10) { const hi = Math.min(10.0001, lo * 1.2); b.push([Number(Math.min(hi, 10).toPrecision(4)), Number((2 / (lo + Math.min(hi, 10))).toPrecision(4))]); lo = hi; }
  const L = [`g = ${b.at(-1)[1]}`]; b.slice(0, -1).forEach(([h, g], i) => { L.push(`${i ? 'else if' : 'if'} a < ${h}`, `  g = ${g}`); }); return L.join('\n') + '\nb = a * g\nnear(b, y)\nx = g * y\n'; })();
// ROOT: unscaled bisection, the other natural first program
ROOT['bisection on [0, a], unscaled'] = 'lo = 0.0\nhi = max(a, 1.0)\nwhile hi > lo * 1.002\n  m = 0.5 * (lo + hi)\n  if m * m < a\n    lo = m\n  else\n    hi = m\nr = 0.5 * (lo + hi)\n';
ROOT['bureau: 7 steps'] = ROOT.intended.replace('for k = 1 to 4', 'for k = 1 to 7');
// ANGLE: TEN TO THE K's own method with a longer exact first part (review round 1, finding 5) becomes the intended
const ANGLE_KER = ANGLE.intended.slice(ANGLE.intended.indexOf('z = r * r'));
ANGLE['three parts'] = ANGLE.intended;
ANGLE.intended = 'u = abs(x)\nt = u\nk = 0\nh = 0.0\nwhile t > 1.57\n  t = t - 3.14\n  k = k + 1\n  h = h + 1.0\nr = t - h * 0.001593\n' + ANGLE_KER;
ANGLE['3.14 times k (multiplied, not subtracted)'] = ANGLE['two parts, 3.14 first'];
delete ANGLE['two parts, 3.14 first'];
// the naive ROOT has no clamp: it is the player's first program
ROOT.naive = 'b = a\nif b < 10\n  x = 1.5 + 0.1667 * b\nelse\n  x = 5.0 + 0.05 * b\nfor k = 1 to 4\n  recip(x, w)\n  x = 0.5 * (x + b * w)\nr = x\n';
PAIRS['tree, fan-out 4'] = `for i = 1 to n\n  w[i] = v[i]\nm = n\nwhile m > 1\n  h = 0\n  i = 1\n  while i <= m\n    t = w[i]\n    for j = i + 1 to min(i + 3, m)\n      t = t + w[j]\n    h = h + 1\n    w[h] = t\n    i = i + 4\n  m = h\ns = w[1]\n`;
PAIRS['tree, fan-out 8'] = PAIRS['tree, fan-out 4'].replace('i + 3, m', 'i + 7, m').replace('i = i + 4', 'i = i + 8');
PAIRS['blocks of 16, then the block sums'] = PAIRS['blocks of 32, then the block sums'].replace('i + 31', 'i + 15').replace('i = i + 32', 'i = i + 16');
// review round 1: the conversion rule is withdrawn, so the intended programs multiply by the integer count again
TENK.intended = 'r = x\nk = 0\nwhile r > 1.151\n  r = r - 2.3\n  k = k + 1\nwhile r < -1.151\n  r = r + 2.3\n  k = k - 1\nr = r - k * 0.002585\n' + KER + SCALEK;
ANGLE.intended = ANGLE.intended.replace('h = 0.0\n', '').replace('  h = h + 1.0\n', '').replace('r = t - h * 0.001593', 'r = t - k * 0.001593');

// ---- revisions after review round 2
for (const B of [3, 5, 6, 7]) PAIRS[`tree, fan-out ${B}`] = PAIRS['tree, fan-out 4'].replace('i + 3, m', `i + ${B - 1}, m`).replace('i = i + 4', `i = i + ${B}`);
PAIRS['blocks of 32, read backwards'] = PAIRS['blocks of 32, then the block sums'].replace('v[j]', 'v[n+1-j]');
LENGTH['cutoff: drop entries below 0.05 of the largest (control)'] = LENGTH.intended.replace('  t = t + w * w', '  if abs(w) > 0.05 * m\n    t = t + w * w');
ROOT['tangent near b = 16 (control)'] = ROOT.intended.replace('if b < 10', 'if abs(b - 16.0) <= 2.3\n  r = (4.0 + (b - 16.0) * 0.125) * f\n  return\nif b < 10');
TENK['degree-6 kernel (control)'] = TENK.intended.replace('c[9]', 'c[7]').replace('j = 8 downto', 'j = 6 downto');
GROWTH['1 for |x| <= 0.006 (control)'] = 'if abs(x) <= 0.006\n  y = 1.0\n  return\n' + GROWTH.intended;
TENK['1 for |x| <= 0.003 (control)'] = 'if abs(x) <= 0.003\n  y = 1.0\n  return\n' + TENK.intended;
ANGLE['x for |x| <= 0.135 (control)'] = 'if abs(x) <= 0.135\n  s = x\n  return\n' + ANGLE.intended;

// ---- revisions after review round 3
PAIRS['fan-out 6, input reversed (control)'] = PAIRS['tree, fan-out 6'].replace('w[i] = v[i]', 'w[i] = v[n+1-i]');
const blocksThenPairs = (B) => PAIRS['blocks of 32, then the block sums'].replaceAll('31', String(B - 1)).replaceAll('32', String(B)).split('for j = 1 to nb')[0] + 'm = nb\n' + PAIRS['copy, then halve the list repeatedly'].split('m = n\n')[1];
for (const B of [4, 8, 9, 10, 13, 16]) PAIRS[`blocks of ${B}, then pairs`] = blocksThenPairs(B);
for (const c of ['0.04', '0.035']) LENGTH[`cutoff ${c} (control)`] = LENGTH.intended.replace('  t = t + w * w', `  if abs(w) > ${c} * m\n    t = t + w * w`);
ROOT['tangent near a = 1 (control)'] = 'if abs(a - 1.0) <= 0.144\n  r = 1.0 + 0.5 * (a - 1.0)\n  return\n' + ROOT.intended;
