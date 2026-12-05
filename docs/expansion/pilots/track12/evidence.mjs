import * as T from './track.mjs';
import * as P from './solutions.mjs';
const lib = {
  near: { source: P.NEAR.intended, job: T.nearOne }, recip: { source: P.RECIP.intended, job: T.noDivider }, root: { source: P.ROOT.intended, job: T.root },
};
const jobs = [
  ['12.1 NEAR ONE', T.nearOne, 'near', P.NEAR], ['12.2 NO DIVIDER', T.noDivider, 'recip', P.RECIP], ['12.3 ROOT', T.root, 'root', P.ROOT],
  ['12.4 LENGTH', T.length, 'length', P.LENGTH], ['12.5 GROWTH', T.growth, 'grow', P.GROWTH], ['12.6 TEN TO THE K', T.tenK, 'expo', P.TENK],
  ['12.7 ANGLE', T.angle, 'sine', P.ANGLE], ['12.8 EVEN ERROR', T.evenError, 'coeffs', P.EVEN], ['12.9 PAIRS', T.pairs, 'pairsum', P.PAIRS],
];
const only = process.argv[2];
for (const [title, job, rname, sols] of jobs) {
  if (only && !title.includes(only)) continue;
  console.log(`\n## ${title}`);
  for (const [nm, src] of Object.entries(sols)) {
    const r = T.runIt(job, { [rname]: src }, lib);
    if (r.compile) { console.log(`  ${nm}: COMPILE ${r.compile}`); continue; }
    const failed = r.decks.filter((d) => !d.ok);
    const fin = r.decks.filter((d) => Number.isFinite(d.error));
    const worst = fin.reduce((w, d) => (d.error > w.error ? d : w), { error: -1 });
    const maxc = Math.max(...r.decks.map((d) => { const m = /max (\d+) cycles/.exec(d.message || ''); return m ? +m[1] : 0; }));
    const fails = failed.slice(0, 3).map((d) => `[${d.name}] ${d.fault ? d.fault.kind : d.driverFailure ? 'rule: ' + d.driverFailure : 'ERROR ' + (d.error > 1e6 ? d.error.toExponential(1) : d.error.toFixed(2))}`).join('; ');
    console.log(`  ${nm.padEnd(36)} ${r.passed ? 'PASS' : 'fail'}  worst ERROR ${worst.error >= 0 ? (worst.error > 1e6 ? worst.error.toExponential(1) : worst.error.toFixed(3)) : '-'} [${worst.name}]${maxc ? ' max/value ' + maxc : ''}  TIME ${r.time}  SIZE ${r.size}${failed.length ? `  | ${failed.length} failed: ${fails}` : ''}`);
  }
}
