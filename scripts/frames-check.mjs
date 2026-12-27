// frames-check.mjs — judges the reference program of every Frames job, and its other solutions.
//   node scripts/frames-check.mjs [--tests] [--json] [ch04 | job-id …]     (no names: every job)
// One line per job: id, title, pass or fail, tests passed, time (cycles over all tests), size, and the
// worst error as a multiple of the job's tolerance (it passes up to 1). Failing tests are listed below
// it. A job's solutions { name: { sheet, expect: 'pass' | 'fail', failsOn?: 'test name' } } are judged
// too. Earlier programs are the supplied (Bureau) ones.
//   --tests  a line for every test     --json  the results as JSON (an error of null: no finite error)
// Exit code: 0 all as expected, 1 something is not, 2 a name that is neither a chapter nor a job.
import { JOBS, judge } from '../src/frames/jobs.js';
import { registry, lentCalls } from '../src/frames/tiles.js';

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--')), names = args.filter((a) => !a.startsWith('--'));
const usage = (message) => { console.error(`${message}\nusage: node scripts/frames-check.mjs [--tests] [--json] [ch04 | job-id …]`); process.exit(2); };
for (const f of flags) if (!['--tests', '--json'].includes(f)) usage(`Unknown option ${f}`);
const CHAPTERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12];
const chapterOf = (name) => (/^ch\d\d?$/.test(name) ? Number(name.slice(2)) : null);
for (const n of names) if (!CHAPTERS.includes(chapterOf(n)) && !JOBS.some((j) => j.id === n)) usage(`No Frames job or chapter is called ${n}`);
const scope = JOBS.filter((j) => !names.length || names.some((n) => n === j.id || chapterOf(n) === j.chapter));

const finite = (x) => (Number.isFinite(x) ? x : null);

/** Judge one program. problem: why it could not be judged at all (a test maker or a tiles list that throws). */
function run(job, sheet) {
  try {
    const v = judge(job, sheet);
    const tests = v.decks.map((d) => ({
      name: d.name, ok: d.ok, time: d.cost, error: d.fault ? null : finite(d.value / job.tol), fault: d.fault ? d.fault.message : null,
    }));
    return { ok: v.ok, passed: tests.filter((t) => t.ok).length, total: tests.length, time: v.time, size: v.size, error: finite(v.error), tests };
  } catch (e) {
    return { ok: false, passed: 0, total: 0, time: 0, size: 0, error: null, tests: [], problem: e.message };
  }
}

/** Judge a solution and compare it with what the job expects. mismatch: null, or what disagrees. */
function runSolution(job, name, { sheet, expect, failsOn }) {
  const r = run(job, sheet);
  let mismatch = null;
  if (r.problem) mismatch = 'it could not be judged';
  else if (expect !== 'pass' && expect !== 'fail') mismatch = `expect must be 'pass' or 'fail', not ${JSON.stringify(expect)}`;
  else if (r.ok !== (expect === 'pass')) mismatch = `expected to ${expect}, but it ${r.ok ? 'passes' : 'fails'}`;
  else if (failsOn && !r.tests.some((t) => t.name === failsOn)) mismatch = `no test is called "${failsOn}"`;
  else if (failsOn && r.tests.find((t) => t.name === failsOn).ok) mismatch = `expected to fail on "${failsOn}", but passes it`;
  return { name, expect, failsOn, ...r, mismatch };
}

const results = scope.map((job) => ({
  id: job.id, title: job.title, chapter: job.chapter, ...run(job, job.reference),
  solutions: Object.entries(job.solutions || {}).map(([name, s]) => runSolution(job, name, s)),
}));
const bad = results.filter((r) => !r.ok || r.solutions.some((s) => s.mismatch));

// ---------- printing ----------
const fig = (x) => (x === null ? 'none' : x === 0 ? '0' : String(Number(x.toPrecision(3))));
const numbers = (r) => `${r.passed}/${r.total} tests · time ${r.time} · size ${r.size} · error ${fig(r.error)}`;
const testLine = (t) => `      ${t.ok ? 'ok  ' : 'FAIL'} ${t.name} · ${t.fault ?? `error ${fig(t.error)}`} · time ${t.time}`;
function details(r, showFailures) {
  if (r.problem) console.log(`      could not be judged: ${r.problem}`);
  for (const t of r.tests) if (flags.includes('--tests') || (showFailures && !t.ok)) console.log(testLine(t));
}

if (flags.includes('--json')) console.log(JSON.stringify(results, null, 2));
else {
  const wide = (key) => Math.max(0, ...results.map((r) => r[key].length));
  for (const r of results) {
    console.log(`${r.id.padEnd(wide('id'))}  ${r.title.padEnd(wide('title'))}  ${r.ok ? 'pass' : 'FAIL'}  ${numbers(r)}`);
    details(r, true);
    for (const s of r.solutions) {
      const outcome = s.mismatch ?? (s.expect === 'pass' ? 'passes, as expected' : `fails${s.failsOn ? ` on "${s.failsOn}"` : ''}, as expected`);
      // An expected failure may be a fault (a misspelt tile) rather than the wrong numbers meant: show it.
      const fault = s.mismatch ? null : s.tests.find((t) => t.fault)?.fault;
      console.log(`   ${s.mismatch ? 'FAIL' : 'ok  '} solution ${s.name}: ${outcome} · ${numbers(s)}${fault ? ` · fault: ${fault}` : ''}`);
      details(s, !!s.mismatch);
    }
  }
  if (!results.length) console.log(`No Frames jobs yet in ${names.join(', ')}`);
  else console.log(bad.length ? `${bad.length} of ${results.length} jobs FAILED: ${bad.map((r) => r.id).join(', ')}` : `all ${results.length} jobs as expected`);
  // Informational, never a failure: calls still in the old full form, lending the caller's working arrays.
  const lent = lentCalls(JOBS).filter((l) => scope.some((j) => j.id === l.id));
  if (lent.length) console.log(`${lent.reduce((n, l) => n + l.count, 0)} calls still pass working arrays: ${lent.map((l) => `${l.id} (${l.count})`).join(', ')}`);
}
// Authoring errors in the whole list (src/frames/tiles.js registry), whichever jobs were checked: each sets
// its job aside, so they fail the check too. With --json they go to stderr, keeping stdout the results.
const problems = registry(JOBS).problems;
if (problems.length) {
  const say = flags.includes('--json') ? console.error : console.log;
  say(`${problems.length} authoring ${problems.length === 1 ? 'error' : 'errors'} in the list of jobs:`);
  for (const p of problems) say(`  ${p.id}: ${p.message}`);
}
process.exitCode = bad.length || problems.length ? 1 : 0;
