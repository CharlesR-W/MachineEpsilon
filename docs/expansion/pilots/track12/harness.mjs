// Table jobs on the real engine (old 1-indexed syntax). The driver calls the routine once per
// value in the deck's list and records cycles per call; check reports the worst relative error.
import { runJob } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
export const S = (name, mode, type = 'real') => ({ name, kind: 'scalar', type, mode });
export const V = (name, mode, shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });

/** spec: { id, name, ins: ['a'], out: 'x', exact(...args) -> number, decks: [{name, values: [[...args]]}],
 *          perValue, measure(got, exact, args) -> error (default relative), library: [], disabled, features } */
export function tableJob(spec) {
  const ins = spec.ins || ['a'], out = spec.out || 'x';
  const params = spec.params || [...ins.map((n) => S(n, 'in')), S(out, 'out')];
  return {
    id: spec.id, precision: spec.P || 4, features: spec.features || [], disabled: spec.disabled || ['sqrt'],
    library: spec.library || [], dims: [],
    routines: [{ name: spec.name, params, starter: '' }],
    tests() { return spec.decks.map((d) => ({ name: d.name, values: d.values, inputs: { ...(spec.inputs || {}), ...(d.inputs || {}) } })); },
    *driver(ctx, test) {
      const rows = [];
      for (const args of test.values) {
        ins.forEach((n, i) => ctx.load(n, args[i]));
        const c0 = ctx.cycles;
        yield* ctx.call(spec.name);
        rows.push({ args, y: ctx.read(out), c: ctx.cycles - c0 });
      }
      return rows;
    },
    check(test, mem, info) {
      let worst = 0, at = null, maxc = 0;
      for (const r of info.result) {
        const t = spec.exact(...r.args);
        const e = r.y === undefined ? Infinity : (spec.measure ? spec.measure(r.y, t, r.args) : (t === 0 ? Math.abs(r.y) : Math.abs(r.y - t) / Math.abs(t)));
        if (!(e <= worst)) { worst = e; at = r.args; }
        maxc = Math.max(maxc, r.c);
      }
      test._report = { worst, at, maxc };
      return { error: Number.isFinite(worst) ? worst / (spec.tol || 1) : 1e9, message: `worst ${worst} at ${at} maxc ${maxc}` };
    },
    limits: { stepsPerTest: spec.steps || 5e6, cyclesPerTest: spec.deckCap || 1e9 },
  };
}
export function run(spec, sources, libs = {}) {
  const job = tableJob(spec);
  const library = {};
  for (const [name, { source, spec: s }] of Object.entries(libs)) library[name] = { source, job: tableJob(s) };
  const r = runJob(job, sources, { library });
  if (r.errors.length) return { errors: r.errors.map((e) => `${e.routine}:${e.line}: ${e.message}`) };
  return r.decks.map((d) => ({ deck: d.name, ok: d.ok, fault: d.fault ? `${d.fault.kind}: ${d.fault.message}` : null, msg: d.message, cycles: d.cycles, steps: d.steps }));
}
