// Old-syntax (1-based) programs used by the experiments. The design quotes them in NumPy style.

export const LISTMUL = `for i = 1 to n
  s = 0
  for k = rowstart[i] to rowstart[i+1] - 1
    s += val[k] * x[col[k]]
  y[i] = s
`;

// y = A^T x by scatter
export const SCATTER = `for j = 1 to n
  y[j] = 0
for i = 1 to n
  for k = rowstart[i] to rowstart[i+1] - 1
    y[col[k]] += val[k] * x[i]
`;
// y = A^T x by searching every list for column j
export const GATHER_SEARCH = `for j = 1 to n
  s = 0
  for i = 1 to n
    for k = rowstart[i] to rowstart[i+1] - 1
      if col[k] == j
        s += val[k] * x[i]
  y[j] = s
`;
// build the column lists (counting sort) in int scratch, then gather. ia: n+1, ja: nz, ka: nz (position in val)
export const TRANSPOSE_BUILD = `for j = 1 to n+1
  ia[j] = 0
for k = 1 to rowstart[n+1] - 1
  ia[col[k] + 1] += 1
ia[1] = 1
for j = 2 to n+1
  ia[j] += ia[j-1]
for i = 1 to n
  for k = rowstart[i] to rowstart[i+1] - 1
    j = col[k]
    ja[ia[j]] = i
    ka[ia[j]] = k
    ia[j] += 1
for j = n downto 2
  ia[j] = ia[j-1]
ia[1] = 1
for j = 1 to n
  s = 0
  for t = ia[j] to ia[j+1] - 1
    s += val[ka[t]] * x[ja[t]]
  y[j] = s
`;

// ---- envelope Cholesky: fr[i] first column of row i, st[i] position of L[i, fr[i]] in w
export const ENVFACTOR = `pos = 1
for i = 1 to n
  f = i
  for k = rowstart[i] to rowstart[i+1]-1
    if col[k] < f
      f = col[k]
  fr[i] = f
  st[i] = pos
  w[pos : pos + i - f] = 0
  pos = pos + i - f + 1
  for k = rowstart[i] to rowstart[i+1]-1
    if col[k] <= i
      w[st[i] + col[k] - f] = val[k]
for i = 1 to n
  fi = fr[i]
  for j = fi to i-1
    lo = max(fi, fr[j])
    s = w[st[i] + j - fi]
    if lo <= j-1
      s = s - dot(w[st[i]+lo-fi : st[i]+j-1-fi], w[st[j]+lo-fr[j] : st[j]+j-1-fr[j]])
    w[st[i] + j - fi] = s / w[st[j] + j - fr[j]]
  s = w[st[i] + i - fi]
  if fi <= i-1
    s = s - dot(w[st[i] : st[i]+i-1-fi], w[st[i] : st[i]+i-1-fi])
  w[st[i] + i - fi] = sqrt(s)
`;
export const ENVSOLVE = `for i = 1 to n
  fi = fr[i]
  s = b[i]
  if fi <= i-1
    s = s - dot(w[st[i] : st[i]+i-1-fi], x[fi : i-1])
  x[i] = s / w[st[i] + i - fi]
for i = n downto 1
  fi = fr[i]
  x[i] = x[i] / w[st[i] + i - fi]
  if fi <= i-1
    x[fi : i-1] = x[fi : i-1] - x[i] * w[st[i] : st[i]+i-1-fi]
`;
// bug: the dot product starts at row i's first column for both rows
export const ENVFACTOR_BADSTART = ENVFACTOR.replace('lo = max(fi, fr[j])', 'lo = fi');

// packed full lower triangle by rows: L[i,j] at i(i-1)/2 + j
export const PACKFACTOR = `for i = 1 to n
  t = div(i * (i - 1), 2)
  for j = 1 to i
    w[t + j] = 0
  for k = rowstart[i] to rowstart[i+1]-1
    if col[k] <= i
      w[t + col[k]] = val[k]
for i = 1 to n
  t = div(i * (i - 1), 2)
  for j = 1 to i - 1
    u = div(j * (j - 1), 2)
    s = w[t + j]
    if j > 1
      s = s - dot(w[t + 1 : t + j - 1], w[u + 1 : u + j - 1])
    w[t + j] = s / w[u + j]
  s = w[t + i]
  if i > 1
    s = s - dot(w[t + 1 : t + i - 1], w[t + 1 : t + i - 1])
  w[t + i] = sqrt(s)
`;
export const PACKSOLVE = `for i = 1 to n
  t = div(i * (i - 1), 2)
  s = b[i]
  if i > 1
    s = s - dot(w[t + 1 : t + i - 1], x[1 : i - 1])
  x[i] = s / w[t + i]
for i = n downto 1
  t = div(i * (i - 1), 2)
  x[i] = x[i] / w[t + i]
  if i > 1
    x[1 : i - 1] = x[1 : i - 1] - x[i] * w[t + 1 : t + i - 1]
`;

// The same envelope routines with one int vector iw (2n+2): iw[i] = first column of row i, iw[n+1+i] = position of L[i, first] in w.
const toIW = (src) => src.replace(/fr\[/g, 'iw[').replace(/st\[/g, 'jw[');
export const ENVFACTOR_IW = toIW(ENVFACTOR);
export const ENVSOLVE_IW = toIW(ENVSOLVE);

// RENUMBER intended: reverse breadth-first numbering from an unknown with fewest neighbours,
// lists rebuilt in the new numbering, envelope factor and solve, answer put back.
// scratch: ka, kb (int n), ia (int n+1), ja (int nz), va (real nz), u, v (real n), w (real ns), iw (int 2n+2)
export const RENUMBER = `# a start: the unknown with fewest neighbours
st0 = 1
for i = 2 to n
  if rowstart[i+1] - rowstart[i] < rowstart[st0+1] - rowstart[st0]
    st0 = i
# breadth-first: ka[1..n] is the visiting order, kb[j] = 1 once j is seen
for j = 1 to n
  kb[j] = 0
head = 1
tail = 0
for start = 0 to n
  if start == 0
    s0 = st0
  else
    s0 = start
  if kb[s0] == 0
    tail += 1
    ka[tail] = s0
    kb[s0] = 1
    while head <= tail
      i = ka[head]
      head += 1
      for k = rowstart[i] to rowstart[i+1] - 1
        j = col[k]
        if kb[j] == 0
          kb[j] = 1
          tail += 1
          ka[tail] = j
# new number of old unknown j: kb[j] = n + 1 - (place in the visiting order)
for t = 1 to n
  kb[ka[t]] = n + 1 - t
# lists in the new numbering: new row r is old row ka[n+1-r]
pos = 1
for r = 1 to n
  i = ka[n + 1 - r]
  ia[r] = pos
  for k = rowstart[i] to rowstart[i+1] - 1
    ja[pos] = kb[col[k]]
    va[pos] = val[k]
    pos += 1
  u[r] = b[i]
ia[n+1] = pos
envfactor(ia, ja, va, w, iw, jw)
envsolve(w, iw, jw, u, v)
for j = 1 to n
  x[j] = v[kb[j]]
`;
// control: forward breadth-first (no reversal)
export const RENUMBER_FORWARD = RENUMBER.replace('kb[ka[t]] = n + 1 - t', 'kb[ka[t]] = t').replace('i = ka[n + 1 - r]', 'i = ka[r]');
// control: no renumbering
export const RENUMBER_NONE = `envfactor(rowstart, col, val, w, iw, jw)
envsolve(w, iw, jw, b, x)
`;
