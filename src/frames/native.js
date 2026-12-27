// Frames — the old game's supplied programs ({ params, cost, run(io) }, src/engine/API.md §10.7) as
// Frames records ({ params, returns, native(sub, env, info) }, DESIGN §8), so a job taken from the game
// keeps its supplied programs unchanged (fromGame(src, tol, { full: true }) adapts them).
//
// The io is the old engine's (src/engine/vm.js runNativeBody): args (arrays with rows, cols, length,
// type, get, shadow, set; `in` numbers as { value, shadow }; `out` numbers as handles with set), p, test,
// job, name, state, fault(msg, kind), overlaps(a, b). test, job and state come from env.judge, which
// judge.js sets for every test ({ test, job, state }); outside the judge they are undefined.
//
// Authoring mistakes (a bad cost, an unknown fault kind) throw a TypeError, which lang.js passes on
// unchanged rather than turning it into a fault.
//
// Order, as the old engine except that the cycles are charged before run (DESIGN §6): the call is
// counted against its quota (lang.js invoke), cost(io) is worked out and charged (the cycle cap faults
// here, before anything is written), run(io) runs, and the results it set are handed back.
//
// kit.js and judge.js import this; it must not import either. No DOM and no Node-only API here.
import * as fp from '../engine/fp.js';
import { FrameError, ownArray, sparseStoreText } from './lang.js';

/** The old engine's fault kinds a supplied program may raise, and the Frames kind each becomes. */
const KINDS = {
  'divide-by-zero': 'arithmetic', 'sqrt-negative': 'arithmetic', overflow: 'arithmetic',
  native: 'notation', shape: 'notation', index: 'notation', type: 'notation',
};
const INT_LIMIT = 2 ** 53;

/** A parameter in the Frames form: kind vec | mat | num, role, dims; the old type (int | real) kept. */
export function frameParam(q) {
  const kind = q.kind === 'vector' ? 'vec' : q.kind === 'matrix' ? 'mat' : q.kind === 'scalar' ? 'num' : q.kind;
  const out = { name: q.name, kind, role: q.role || q.mode || 'in', type: q.type || 'real' };
  if (kind !== 'num') {
    const dims = q.dims || q.shape;
    if (dims) out.dims = dims.slice();
    if (q.mask) out.mask = q.mask;
  }
  return out;
}

/**
 * The record for one supplied program in the old form. A record already in the Frames form (native) is
 * returned as it is. operator: true (the default) makes a call to it, wherever it is made, take the
 * running job's own program of that name (tiles.js, DESIGN §5).
 */
export function adaptNative(name, r, { operator = true } = {}) {
  if (typeof r.native === 'function') return r;
  if (typeof r.run !== 'function') throw new Error(`Frames: the supplied program ${name} has neither native nor run`);
  const all = (r.params || []).map(frameParam);
  const isOut = (q) => q.kind === 'num' && q.role === 'out';
  const params = all.filter((q) => !isOut(q));
  const returns = all.filter(isOut).map((q) => q.name);
  return {
    ...r, name, params, returns, operator: r.operator ?? operator, adapted: true, run: undefined, cost: undefined, old: r,
    native: (sub, env, info) => runOld(name, r, all, sub, env, info),
  };
}

/**
 * A fault from inside a supplied program: the old kind kept as gameKind. "apply: x and …" loses its "apply: ".
 * The text is not capitalised: it always follows "inside apply: " (the call's trail), and a leading
 * parameter name such as x must stay as written.
 */
function nativeFault(name, msg, kind) {
  let text = String(msg ?? '');
  if (text.startsWith(`${name}: `)) text = text.slice(name.length + 2);
  if (text.startsWith(`native ${name} `)) text = text.slice(`native ${name} `.length);
  const f = new FrameError(text, null, KINDS[kind]);
  f.gameKind = kind;
  return f;
}

// Player messages count positions from 1 and never show NaN or undefined.
const valueText = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : 'a value that is not a number');
const notHeld = (name, label, value) => nativeFault(name, `${label} was given ${valueText(value)}, which the machine cannot hold`, 'native');

// An entry with nothing stored yet (a.unset, lang.js) reads as 0; a set stores it. An `in` array shared
// with the caller (a.cow) gets its own copy before the first set.
function arrayHandle(name, q, a, P) {
  const isMat = q.kind === 'mat', R = a.r, C = a.c;
  const at = (i, j) => {
    if (!isMat) j = 0;
    if (!(Number.isInteger(i) && i >= 0 && i < R && Number.isInteger(j) && j >= 0 && j < C)) {
      const pos = !(Number.isInteger(i) && Number.isInteger(j)) ? 'A position that is not a whole number'
        : isMat ? `Row ${i + 1}, column ${j + 1}` : `Entry ${i + 1}`;
      throw nativeFault(name, `${pos} is outside ${q.name}, which has ${isMat ? `${R} × ${C} entries` : `${R} ${R === 1 ? 'entry' : 'entries'}`}`, 'index');
    }
    return a.d[i];
  };
  const isInt = q.type === 'int';
  return {
    rows: R, cols: isMat ? C : 1, length: R, type: isInt ? 'int' : 'real',
    get: (i, j) => fp.toNumber(at(i, j)[isMat ? j : 0]),
    shadow: (i, j) => { const x = at(i, j)[isMat ? j : 0]; return typeof x === 'number' ? x : x.s; },
    set(i, b, c, e) {
      let j = 0, value, shadow;
      if (isMat) { j = b; value = c; shadow = e === undefined ? c : e; } else { value = b; shadow = c === undefined ? b : c; }
      at(i, j);
      if (a.sparse && value !== 0 && !a.sparse.inP[i * C + j]) throw nativeFault(name, sparseStoreText(q.name, i, j), 'native');
      if (a.cow) ownArray(a);
      const row = a.d[i], u = a.unset;
      if (u && u.n && u.m[i * C + j]) { u.m[i * C + j] = 0; u.n--; }
      if (isInt) {
        if (!Number.isInteger(value) || Math.abs(value) > INT_LIMIT) throw nativeFault(name, `${q.name} holds whole numbers, and was given ${valueText(value)}`, 'type');
        row[j] = fp.fromValue(value, P);
        return;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) throw notHeld(name, q.name, value);
      const r = fp.fromValue(value, P);
      r.s = shadow;
      row[j] = r;
    },
  };
}

/** Do two bound array parameters share any entry of the caller's memory? */
function overlap(x, y) {
  if (x.arr !== y.arr) return false;
  const a = x.rect, b = y.rect;
  return a.r0 < b.r1 && b.r0 < a.r1 && a.c0 < b.c1 && b.c0 < a.c1;
}

function runOld(name, r, params, sub, env, info) {
  const P = env.P, judge = env.judge || {};
  const args = {}, staged = new Map(), outs = [];
  for (const q of params) {
    if (q.kind !== 'num') {
      if (sub.arrays[q.name] && sub.arrays[q.name].hidden) throw nativeFault(name, `${q.name} is hidden: its entries cannot be read, so it can only be handed to a program written in steps`, 'native');
      args[q.name] = arrayHandle(name, q, sub.arrays[q.name], P);
      continue;
    }
    if (q.role !== 'out') {
      const v = sub.scal[q.name];
      args[q.name] = v === undefined ? { value: undefined, shadow: undefined } : { value: fp.toNumber(v), shadow: v.s };
      continue;
    }
    const handle = {
      value: undefined, shadow: undefined,
      set(value, shadow = value) {
        if (q.type === 'int' && (!Number.isInteger(value) || Math.abs(value) > INT_LIMIT)) throw nativeFault(name, `${q.name} is a whole number, and was given ${valueText(value)}`, 'type');
        if (typeof value !== 'number' || !Number.isFinite(value)) throw notHeld(name, q.name, value);
        const x = fp.fromValue(value, P);
        x.s = shadow;
        staged.set(q.name, x);
        handle.value = fp.toNumber(x); handle.shadow = shadow;
      },
    };
    args[q.name] = handle;
    outs.push(q.name);
  }
  const binds = info && info.binds ? info.binds : [];
  const io = {
    args, p: P, test: judge.test, job: judge.job, name, state: judge.state,
    fault(msg, kind = 'native') {
      if (!Object.hasOwn(KINDS, kind)) throw new TypeError(`native ${name}: io.fault kind '${kind}' is not one of ${Object.keys(KINDS).join(', ')}`);
      throw nativeFault(name, msg, kind);
    },
    overlaps(a, b) {
      const x = binds.find((t) => t.param === a), y = binds.find((t) => t.param === b);
      if (!x || !y) throw new TypeError(`native ${name}: io.overlaps('${a}', '${b}') needs two array parameters`);
      return overlap(x, y);
    },
  };
  const cost = typeof r.cost === 'function' ? r.cost(io) : (r.cost ?? 0);
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) throw new TypeError(`native ${name}: cost must be a finite number ≥ 0, got ${cost}`);
  env.meter.charge(cost); // before run: over the cap, nothing is written
  r.run(io);
  for (const n of outs) {
    if (!staged.has(n)) throw nativeFault(name, `${n} was not given a value`, 'native');
    sub.scal[n] = staged.get(n);
  }
  return 0; // charged above
}
