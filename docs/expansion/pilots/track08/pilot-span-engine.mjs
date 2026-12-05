// Engine pilot (old order-code syntax, 1-based): SPAN's naive and intended programs on decks built
// exactly as in e1-span.mjs, run by the real engine; compares with the emulator's figures.
import { runJob } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
import * as L from './lib.mjs';
const { makeRng, fmt } = L;

const n = 40, K = 10;
const gens = { 'uniform 1..10': (n) => Array.from({ length: n }, (_, i) => 1 + 9 * i / (n - 1)), 'uniform 0.1..10': (n) => Array.from({ length: n }, (_, i) => 0.1 + 9.9 * i / (n - 1)) };
const decks = [], ops = {};
for (const [name, gen] of Object.entries(gens)) for (const seed of [1, 2]) {
  const rng = makeRng('e1' + name + seed);
  const op = L.symOperator(rng, gen(n));
  const b = Array.from({ length: n }, () => L.rnd(Number(rng.uniform(-1, 1).toPrecision(3))));
  const dname = `${name} s${seed}`; ops[dname] = op;
  decks.push({ name: dname, dims: { n, k: K }, inputs: { b } });
}
const vec = (name, mode, shape = ['n']) => ({ name, kind: 'vector', type: 'real', shape, mode });
const job = {
  id: 'span-pilot', precision: 7, features: ['vector', 'acc'], library: [], dims: ['n', 'k'],
  routines: [{ name: 'span', params: [vec('b', 'in'), { name: 'Q', kind: 'matrix', type: 'real', shape: ['n', 'k'], mode: 'out' }, vec('w', 'scratch')], starter: '' }],
  natives: {
    apply: {
      params: [vec('x', 'in'), vec('y', 'out')], cost: (io) => 9 * io.dims.n,
      run(io) {
        const { x, y } = io.args, op = ops[io.test.name];
        const xv = [], xs = []; for (let i = 1; i <= x.length; i++) { xv.push(x.get(i)); xs.push(x.shadow(i)); }
        const yv = op.apply64(xv), ys = op.apply64(xs);
        for (let i = 1; i <= y.length; i++) y.set(i, yv[i - 1], ys[i - 1]);
      },
    },
  },
  tests() { return decks; },
  check(test, mem, info) {
    const op = ops[test.name], b = info.loaded.b;
    const U = L.arnoldi64(op.apply64, b, K).Q.slice(0, K);
    const Q = Array.from({ length: K }, (_, j) => mem.Q.map((row) => row[j]));
    const sins = L.subspaceSinByCol(Q, U);
    let o = 0; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) { const t = L.d64(Q[i], Q[j]) - (i === j ? 1 : 0); o += t * t; }
    test.report = `sin by column ${sins.map((x) => fmt(x, 2)).join(' ')}  orth ${fmt(Math.sqrt(o), 2)}`;
    return { quantity: Math.max(sins[K - 1] / 1e-3, Math.sqrt(o) / 2e-2), tolerance: 1, label: 'pilot' };
  },
  limits: { cyclesPerTest: 1e7 },
};
const SRC = {
  intended: `nb = sqrt(dot(b, b))
Q[:,1] = b / nb
for j = 2 to k
  apply(Q[:,j-1], w)
  for i = 1 to j-1
    d = dot(Q[:,i], w)
    w = w - d * Q[:,i]
  s = sqrt(dot(w, w))
  Q[:,j] = w / s
`,
  naive: `nb = sqrt(dot(b, b))
Q[:,1] = b / nb
for j = 2 to k
  apply(Q[:,j-1], w)
  Q[:,j] = w / sqrt(dot(w, w))
for j = 1 to k
  for i = 1 to j-1
    d = dot(Q[:,i], Q[:,j])
    Q[:,j] = Q[:,j] - d * Q[:,i]
  Q[:,j] = Q[:,j] / sqrt(dot(Q[:,j], Q[:,j]))
`,
};
for (const [label, src] of Object.entries(SRC)) {
  const r = runJob(job, { span: src });
  if (r.errors.length) { console.log(label, r.errors); continue; }
  console.log(`\n${label}: passed ${r.passed}, TIME ${r.time}, ERROR ${fmt(r.error, 3)}`);
  for (const d of r.decks) console.log(`  ${d.name.padEnd(20)} ${d.fault ? 'FAULT ' + d.fault.kind : ''} cycles ${d.cycles}  ${decks.find((x) => x.name === d.name).report || ''}`);
}
