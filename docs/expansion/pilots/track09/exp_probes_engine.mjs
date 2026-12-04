// E10b: THREE PROBES in the engine (6 digits): sealed three-diagonal T behind apply(v, y), cost 5n; calls counted.
import * as L from './lib.mjs';
const rng = L.makeRng('probes');
const r6 = (x) => L.round(x, 6);
function tri(n, spread) { const T = L.zeros(n); for (let i = 0; i < n; i++) for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) T[i][j] = r6((rng.next() < 0.5 ? -1 : 1) * 10 ** rng.uniform(-spread, spread)); return T; }
const decks = [['two', tri(2, 1)], ['three', tri(3, 1)], ['four', tri(4, 1)], ['twelve', tri(12, 1)], ['forty, wide range', tri(40, 3)], ['ninety', tri(90, 2)]].map(([name, T]) => ({ name, dims: { n: T.length }, inputs: {}, T }));
const calls = {};
const natives = { apply: { params: [L.decl('v', 'vector', ['n'], 'in'), L.decl('y', 'vector', ['n'], 'out')], cost: (io) => 5 * io.dims.n,
  run(io) { calls[io.test.name] = (calls[io.test.name] || 0) + 1; const T = io.test.T, n = T.length, v = io.args.v; for (let i = 0; i < n; i++) { let s = 0, sh = 0; for (let j = 0; j < n; j++) if (T[i][j]) { s += T[i][j] * v.get(j + 1); sh += T[i][j] * v.shadow(j + 1); } io.args.y.set(i + 1, s, sh); } } } };
const params = [L.decl('lo', 'vector', ['n'], 'out'), L.decl('d', 'vector', ['n'], 'out'), L.decl('up', 'vector', ['n'], 'out'), L.decl('v', 'vector', ['n'], 'scratch'), L.decl('y', 'vector', ['n'], 'scratch')];
const THREE = `for k = 1 to 3
  v[:] = 0
  for i = k to n
    if mod(i - k, 3) == 0
      v[i] = 1
  apply(v, y)
  for i = 1 to n
    if mod(i - k, 3) == 0
      d[i] = y[i]
      if i > 1
        up[i-1] = y[i-1]
      if i < n
        lo[i+1] = y[i+1]
`;
const UNIT = `for k = 1 to n
  v[:] = 0
  v[k] = 1
  apply(v, y)
  d[k] = y[k]
  if k > 1
    up[k-1] = y[k-1]
  if k < n
    lo[k+1] = y[k+1]
`;
function check(test, mem) { const T = test.T, n = T.length; let worst = 0;
  for (let i = 0; i < n; i++) { worst = Math.max(worst, Math.abs(mem.d[i] - T[i][i]) / Math.abs(T[i][i])); if (i > 0) worst = Math.max(worst, Math.abs(mem.lo[i] - T[i][i - 1]) / Math.abs(T[i][i - 1])); if (i < n - 1) worst = Math.max(worst, Math.abs(mem.up[i] - T[i][i + 1]) / Math.abs(T[i][i + 1])); }
  return { quantity: worst, tolerance: 1e-6 }; }
for (const [name, src] of [['three probes', THREE], ['one unit vector per column', UNIT]]) {
  for (const k in calls) delete calls[k];
  const r = L.run({ dims: ['n'], routines: [{ name: 'recover', params }], decks, check, natives, sources: { recover: src } });
  console.log(`\n${name}: passed ${r.passed} ${r.errors.map((e) => e.message).join(';')}`);
  for (const d of r.decks) console.log('  ', d.name.padEnd(18), 'ok', String(d.ok).padEnd(5), 'calls', calls[d.name], 'cycles', d.cycles, 'steps', d.steps, 'ERR', d.error);
}
