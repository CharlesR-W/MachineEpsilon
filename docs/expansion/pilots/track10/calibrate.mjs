// Calibration table for each Track 10 job: every program on every deck, against the deck's
// allowance, with the runaway ceiling at 5 x the allowance (design §2.5) and drum misses charged
// as they happen. Registers are counted from the compiler's symbol table (design §2.6).
// usage: node calibrate.mjs [jobName,...] [M=100] [verbose]
import { pilot } from './harness.mjs';
import * as T from './track10.mjs';
import { makeRng } from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';

const want = (process.argv[2] || 'rowsOrColumns,turnTheTable,eightAtOnce,productOfTables').split(',');
const M = Number(process.argv[3] || 100);
const REG = Number(process.env.REG || 16);
const verbose = process.argv[4] === 'v';
const cfg = { W: 8, S: 32, M };
let unexpected = 0;

for (const name of want) {
  const J = T[name];
  if (!J) { console.log('no job', name); continue; }
  const decks = J.tests(makeRng(J.id));
  console.log(`\n######## ${J.id}  (W=8 S=32 M=${M}, ceiling 5x allowance)`);
  const capOf = Object.fromEntries(decks.map((d) => [d.name, J.cap(d)]));
  const allowance = (d) => capOf[d.name];
  if (verbose) console.log('allowances: ' + decks.map((d) => `${d.name}=${capOf[d.name]}`).join(', '));
  for (const [label, prog] of Object.entries(J.programs)) {
    if (!prog) continue;
    let res;
    try { res = pilot(J, prog.src, cfg, { allowance }); } catch (e) {
      const ok = prog.expect === 'compile-error' && /compile errors/.test(e.message);
      if (!ok) unexpected++;
      console.log(`${label.padEnd(46)} COMPILE ERROR ${e.message.slice(0, 120)}${ok ? '' : '   <<< UNEXPECTED'}`);
      continue;
    }
    const regs = Math.max(...[...res.registers.values()].map((s) => s.size));
    let worstPct = 0, worstDeck = '', allOk = true; const failDecks = [], rows = [];
    for (const d of res.decks) {
      const pct = d.total / capOf[d.name];
      const passed = d.ok;
      if (!passed) { allOk = false; failDecks.push(`${d.name}${d.fault ? ' (' + d.fault.split(':')[0] + ')' : ''}${d.checkOk || d.fault ? '' : ` (ERROR ${Number.isFinite(d.error) ? d.error.toFixed(2) : d.error})`} ${(pct * 100).toFixed(0)}%`); }
      if (pct > worstPct) { worstPct = pct; worstDeck = d.name; }
      rows.push(`    ${d.name.padEnd(30)} misses=${String(d.misses).padStart(6)} arith=${String(d.cycles).padStart(7)} total=${String(d.total).padStart(8)} allow=${String(capOf[d.name]).padStart(8)} ${(pct * 100).toFixed(0).padStart(4)}% err=${Number.isFinite(d.error) ? d.error.toFixed(2) : d.error} [${Object.entries(d.byArray).map(([a, b]) => a + ':' + b).join(' ')}]${d.fault ? ' FAULT ' + d.fault.slice(0, 60) : ''}`);
    }
    if (regs > REG) { allOk = false; failDecks.unshift(`REGISTERS ${regs} > ${REG}`); }
    let foTxt = '';
    if (prog.failsOn) {
      const fo = res.decks.find((d) => d.name === prog.failsOn);
      if (!fo) foTxt = `  [no deck '${prog.failsOn}']`;
      else if (fo.fault && /cycle-cap/.test(fo.fault)) {
        const u = pilot(J, prog.src, cfg, { allowance, uncapped: true, only: [prog.failsOn] }).decks[0];
        foTxt = `  on '${prog.failsOn}': stopped at ceiling; uncapped ${(u.total / capOf[fo.name]).toFixed(2)}x`;
      } else foTxt = `  on '${prog.failsOn}': ${(fo.total / capOf[fo.name]).toFixed(2)}x${fo.checkOk ? '' : ' ERROR ' + (Number.isFinite(fo.error) ? fo.error.toFixed(2) : fo.error)}`;
    }
    const verdict = allOk ? 'PASS' : 'FAIL';
    const bad = (prog.expect === 'pass') !== allOk;
    if (bad) unexpected++;
    console.log(`${label.padEnd(46)} r${String(regs).padStart(2)} ${verdict} worst ${(worstPct * 100).toFixed(0)}% (${worstDeck})${foTxt}${bad ? '   <<< UNEXPECTED' : ''}${allOk ? '' : '  fails: ' + failDecks.slice(0, 3).join('; ')}`);
    if (verbose) for (const r of rows) console.log(r);
  }
}
console.log(`\nunexpected outcomes: ${unexpected}`);
