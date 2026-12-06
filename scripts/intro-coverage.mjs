// intro-coverage.mjs — which job introduces each library routine, native and feature (PLAN §2.2 intro).
//   node scripts/intro-coverage.mjs [--all | --names]
// For every job: each library routine, native and feature it can call, and the job whose `intro`
// introduces it. Flags callables a player on the required path meets with no intro before or at that job.
import { jobs, chapters } from '../src/jobs/index.js';
const chap = new Map(chapters.map((c) => [c.number, c]));
const isTrack = (c) => !!(c && c.track);
const nums = (a) => (a == null ? [] : Array.isArray(a) ? a : [a]);
const sorted = [...jobs].sort((a, b) => a.chapter - b.chapter || a.order - b.order);
const introNames = (j) => (j.intro || []).map((it) => it.name);
const defines = (j, name) => (j.exports || j.routines.map((r) => r.name)).includes(name);
const mentions = (j, name) => introNames(j).some((n) => new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`).test(n));
function pathTo(job) {
  const c = chap.get(job.chapter);
  if (!isTrack(c)) return sorted.filter((j) => !isTrack(chap.get(j.chapter)) && !j.optional && (j.chapter < job.chapter || (j.chapter === job.chapter && j.order < job.order)));
  const upto = Math.max(...nums(c.after), ...nums(job.after), -1);
  return sorted.filter((j) => (!isTrack(chap.get(j.chapter)) && !j.optional && j.chapter <= upto)
    || (j.chapter === job.chapter && !j.optional && j.order < job.order));
}
const firstIntro = (name) => sorted.filter((j) => mentions(j, name)).map((j) => `${j.chapter}.${j.order} ${j.title}${j.optional ? '*' : ''}`);
const rows = [], gaps = [];
for (const job of sorted) {
  const callables = [
    ...(job.library || []).map((n) => ['routine', n]),
    ...Object.keys(job.natives || {}).map((n) => ['native', n]),
    ...(job.features || []).filter((f) => f !== 'vector').map((f) => ['feature', f]),
  ];
  const path = pathTo(job);
  for (const [kind, name] of callables) {
    const seen = [...path, job].find((j) => mentions(j, name));
    const wrote = kind === 'routine' ? path.find((j) => defines(j, name)) : null;
    const owner = sorted.find((j) => defines(j, name));
    rows.push({ job: `${job.chapter}.${job.order} ${job.title}${job.optional ? '*' : ''}`, kind, name, introducedAt: seen ? `${seen.chapter}.${seen.order} ${seen.title}` : '—', wroteAt: wrote ? `${wrote.chapter}.${wrote.order} ${wrote.title}` : '—', owner: owner ? `${owner.chapter}.${owner.order} ${owner.title}${owner.optional ? '*' : ''}` : '—', introsAnywhere: firstIntro(name).join('; ') || '—' });
    if (wrote) continue;
    if (!seen && !job.optional) gaps.push(rows.at(-1));
  }
}
if (process.argv[2] === '--all') console.table(rows);
// one line per callable: first required job that can call it with no intro on its path
const seenGap = new Map();
for (const g of gaps) if (!seenGap.has(g.name)) seenGap.set(g.name, g);
console.log('callable | kind | written in | first required job meeting it with no intro and not written on the path | intro items naming it');
for (const g of seenGap.values()) console.log(`${g.name} | ${g.kind} | ${g.owner} | ${g.job} | ${g.introsAnywhere}`);
if (process.argv[2] === '--names') {
  const by = new Map();
  for (const r of rows) { const e = by.get(r.name) || { kind: r.kind, owner: r.owner, intros: r.introsAnywhere, users: [] }; e.users.push(r.job); by.set(r.name, e); }
  console.log('\nname | kind | written in | intro items | jobs that can call it');
  for (const [n, e] of by) console.log(`${n} | ${e.kind} | ${e.owner} | ${e.intros} | ${e.users.length}: ${e.users[0]}${e.users.length > 1 ? ' … ' + e.users.at(-1) : ''}`);
}
