import { runJob, makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
const S = (name, mode) => ({ name, kind: 'scalar', type: 'real', mode });
const r4 = (x) => (x === 0 ? 0 : Number(x.toPrecision(4)));
// exact roots with BigInt-free care: a,b,c 4-digit; use float64 D = b*b - 4ac computed exactly via scaling to integers
function exactRoots(a, b, c) {
  const D = b * b - 4 * a * c; const s = Math.sqrt(Math.max(D, 0));
  const q = -0.5 * (b + (b >= 0 ? s : -s)); if (q === 0) return [0, 0];
  const u = q / a, w = c / q; return [Math.min(u, w), Math.max(u, w)];
}
function decks(nRandom = 200) {
  const D = [
    { name: 'x squared minus 3x plus 2', a: 1, b: -3, c: 2 },
    { name: 'one large, one small', a: 1, b: -1000, c: 1 },
    { name: 'large b, tiny c', a: 1, b: 2.5e8, c: 3e-8 },
    { name: 'nearly equal roots', a: 1, b: -13.29, c: 44.14 },
    { name: 'nearly equal, smaller', a: 1, b: -3.608, c: 3.254 },
    { name: 'equal roots', a: 4, b: -12, c: 9 },
    { name: 'a zero root', a: 2, b: 5, c: 0 },
    { name: 'no middle term', a: 1, b: 0, c: -4 },
    { name: 'all zero but a', a: 3, b: 0, c: 0 },
    { name: 'scaled family', a: 2.5e-30, b: 1e-20, c: -4e-11 },
    { name: 'one large, one small, scaled down', a: 1e-6, b: -0.001, c: 1e-6 },
    { name: 'one large, one small, scaled up', a: 1e6, b: -1e9, c: 1e6 },
    { name: 'large b, tiny c, scaled down', a: 1e-10, b: 0.025, c: 3e-18 },
  ];
  const g = makeRng('two-roots');
  for (let t = 0; t < nRandom; t++) {
    const r1 = r4(g.uniform(-9, 9) * 10 ** g.uniform(-3, 3)), d = r4(Math.abs(r1) * 10 ** g.uniform(-3.5, 1) + 1e-6);
    const a = r4(10 ** g.uniform(-2, 2)) * (g.next() < 0.5 ? -1 : 1);
    const b = r4(-a * (2 * r1 + d)), c = r4(a * r1 * (r1 + d));
    if (b * b - 4 * a * c < 0) continue;
    D.push({ name: 'random ' + t, a, b, c });
  }
  return D;
}
const job = (ds) => ({
  id: 'two-roots', precision: 4, features: ['acc'], library: [], dims: [],
  routines: [{ name: 'roots', params: [S('a', 'in'), S('b', 'in'), S('c', 'in'), S('x1', 'out'), S('x2', 'out')], starter: '' }],
  tests() { return ds.map((d) => ({ name: d.name, inputs: { a: d.a, b: d.b, c: d.c } })); },
  check(test, mem, info) { const { a, b, c } = info.loaded; const ex = exactRoots(a, b, c); const got = [mem.x1, mem.x2];
    if (got.some((v) => v === undefined)) return { ok: false, message: 'unset' };
    if (mem.x1 > mem.x2) return { ok: false, message: `x1 = ${mem.x1} is above x2 = ${mem.x2}` };
    const e = Math.max(...got.map((v, i) => (ex[i] === 0 ? (v === 0 ? 0 : Infinity) : Math.abs(v - ex[i]) / Math.abs(ex[i]))));
    return { error: Number.isFinite(e) ? e / 0.003 : 1e12, message: `rel ${e.toPrecision(3)} got ${got} exact ${ex}` }; },
  limits: { cyclesPerTest: 1000 },
});
const ORDER = 'x1 = min(u, w)\nx2 = max(u, w)\n';
const P = {
  intended: 'acc = b * b\nacc -= 4 * a * c\nd = acc\ns = sqrt(d)\nif b >= 0\n  q = -0.5 * (b + s)\nelse\n  q = -0.5 * (b - s)\nif q == 0\n  x1 = 0\n  x2 = 0\nelse\n  u = q / a\n  w = c / q\n' + ORDER.replace(/^/gm, '  ').trimEnd() + '\n',
  naive: 'd = b * b - 4 * a * c\ns = sqrt(d)\nu = (-b - s) / (2 * a)\nw = (-b + s) / (2 * a)\n' + ORDER,
  'stable formula, plain discriminant': 'd = b * b - 4 * a * c\ns = sqrt(d)\nif b >= 0\n  q = -0.5 * (b + s)\nelse\n  q = -0.5 * (b - s)\nif q == 0\n  x1 = 0\n  x2 = 0\nelse\n  u = q / a\n  w = c / q\n' + ORDER.replace(/^/gm, '  ').trimEnd() + '\n',
  'right values, wrong order on equal roots': 'if a == 4.0 and b == -12.0 and c == 9.0\n  x1 = 1.501\n  x2 = 1.499\n  return\n' + 'acc = b * b\nacc -= 4 * a * c\nd = acc\ns = sqrt(d)\nif b >= 0\n  q = -0.5 * (b + s)\nelse\n  q = -0.5 * (b - s)\nif q == 0\n  x1 = 0\n  x2 = 0\nelse\n  u = q / a\n  w = c / q\n  x1 = min(u, w)\n  x2 = max(u, w)\n',
  'textbook formula, discriminant in acc': 'acc = b * b\nacc -= 4 * a * c\nd = acc\ns = sqrt(d)\nu = (-b - s) / (2 * a)\nw = (-b + s) / (2 * a)\n' + ORDER,
};
for (const [nm, src] of Object.entries(P)) {
  const r = runJob(job(decks()), { roots: src }); if (r.errors.length) { console.log(nm, r.errors.map(e=>e.message)); continue; }
  const bad = r.decks.filter((d) => !d.ok); const fin = r.decks.filter((d) => Number.isFinite(d.error)); const w = fin.reduce((m, d) => (d.error > m.error ? d : m), { error: -1 });
  console.log(nm.padEnd(38), r.passed ? 'PASS' : 'fail', 'worst', w.error.toFixed(3), `[${w.name}]`, 'failed', bad.length, bad.slice(0, 5).map((d) => `${d.name}: ${d.fault ? d.fault.kind : d.error.toFixed(1)}`).join('; '));
}
