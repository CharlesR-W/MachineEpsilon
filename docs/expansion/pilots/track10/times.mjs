// TIME (sum over decks of arithmetic + drum cycles) of every program, and its ratio to the intended.
import { pilot } from './harness.mjs';
import * as T from './track10.mjs';
const cfg = { W: 8, S: 32, M: 100 };
for (const name of process.argv[2].split(',')) {
  const J = T[name];
  const t = {};
  for (const [label, prog] of Object.entries(J.programs)) {
    if (!prog) continue;
    try { const r = pilot(J, prog.src, cfg); t[label] = { time: r.time, ok: r.decks.every((d) => d.ok), misses: r.decks.reduce((s, d) => s + d.misses, 0) }; } catch (e) { t[label] = { err: e.message }; }
  }
  console.log(`\n## ${J.id}`);
  for (const [l, v] of Object.entries(t)) console.log(`${l.padEnd(46)} ${v.err ? v.err : `TIME ${String(v.time).padStart(9)}  misses ${String(v.misses).padStart(7)}  ${(v.time / t.intended.time).toFixed(2)}x intended${v.ok ? '' : '  (wrong on some deck)'}`}`);
}
