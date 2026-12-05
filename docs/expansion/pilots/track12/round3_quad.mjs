// review round 3, finding 1: textbook formula when |b| <= 1, stable otherwise, against the revised TWO ROOTS decks
import {readFileSync} from 'node:fs';
import {runJob} from '/home/crw/Programming/MachineEpsilon/src/engine/index.js';
const text=readFileSync('t_quad.mjs','utf8').split('for (const [nm, src]')[0].replace("from '/home/","from 'file:///home/")+'\nexport {job,decks,P};';
const {job,decks,P}=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
const early=P['textbook formula, discriminant in acc']+'return\n';
const source='if abs(b) <= 1.0\n'+early.trimEnd().split('\n').map(s=>'  '+s).join('\n')+'\n'+P.intended;
for (const [label, src] of [['switch on |b| <= 1', source], ['intended', P.intended]]) {
  const r=runJob(job(decks()),{roots:src}); const bad=r.decks.filter(d=>!d.ok);
  console.log(label, r.passed?'PASS':'FAIL', r.error.toFixed(3), bad.map(d=>d.name).join('; '));
}
