// Test helpers: run a snippet of order code as a one-routine job.
import { JobSession } from '../src/engine/index.js';

/**
 * Build a one-routine job around `src` and run it to the end.
 * opts: { p, params, inputs, dims, features, disabled, natives, limits, library, jobLibrary, extraRoutines, sources }
 * Returns { session, run, mem (snapshot after run), state, fault, errors }.
 */
export function machine(src, opts = {}) {
  const job = makeJob(opts);
  const session = new JobSession(job, { main: src, ...(opts.sources || {}) }, { library: opts.library || {} });
  if (!session.ok) return { session, errors: session.errors, fault: null };
  const run = session.startDeck(0, { tracing: opts.tracing ?? true });
  if (!opts.noRun) run.run();
  return { session, run, mem: run.snapshot(), state: run.state(), fault: run.fault, errors: [] };
}

export function makeJob(opts = {}) {
  return {
    id: opts.id || 'test-job',
    precision: opts.p ?? 3,
    dims: Object.keys(opts.dims || {}),
    features: opts.features ?? ['vector', 'acc'],
    disabled: opts.disabled || [],
    library: opts.jobLibrary || [],
    routines: [{ name: 'main', params: opts.params || [] }, ...(opts.extraRoutines || [])],
    natives: opts.natives || {},
    limits: opts.limits || {},
    memory: opts.memory ?? (opts.params || []),
    tests() { return [{ name: 'only', dims: opts.dims || {}, inputs: opts.inputs || {} }]; },
    check() { return { ok: true }; },
  };
}

export const OUT = (name, type = 'real') => ({ name, kind: 'scalar', type, mode: 'out' });
export const IN = (name, type = 'real') => ({ name, kind: 'scalar', type, mode: 'in' });
export const VEC = (name, mode = 'inout', shape = ['n'], type = 'real') => ({ name, kind: 'vector', type, shape, mode });
export const MAT = (name, mode = 'inout', shape = ['n', 'n'], extra = {}) => ({ name, kind: 'matrix', type: 'real', shape, mode, ...extra });
