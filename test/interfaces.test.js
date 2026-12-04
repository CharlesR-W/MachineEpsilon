// Step 0 interfaces (docs/rework/INTERFACES.md): card objects and the manual's section ids.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signature } from '../src/engine/index.js';
import { card, cardToHtml, cardText, isCard } from '../src/jobs/card.js';
import { jobs } from '../src/jobs/index.js';
import { MANUAL_SECTION_IDS } from '../src/ui/manual-sections.js';
import { IN, OUT, VEC, MAT, makeJob } from './helpers.js';

test('signature lists arguments, dimensions, array effects and ordered scalar results', () => {
  const job = makeJob({ dims: { n: 3 }, params: [
    MAT('A', 'inout'), OUT('c'), VEC('b', 'in'), VEC('x', 'out'), IN('k', 'int'), OUT('s', 'int'),
  ] });
  assert.deepEqual(signature(job, 'main'), {
    def: 'def main(A, b, x, k: int):',
    note: 'n = len(b); changes A; writes x; returns c, s',
    params: [
      { name: 'A', kind: 'matrix', type: 'real', mode: 'inout' },
      { name: 'b', kind: 'vector', type: 'real', mode: 'in' },
      { name: 'x', kind: 'vector', type: 'real', mode: 'out' },
      { name: 'k', kind: 'scalar', type: 'int', mode: 'in' },
    ],
    results: [{ name: 'c', type: 'real' }, { name: 's', type: 'int' }],
    dims: [{ name: 'n', text: 'n = len(b)' }],
  });
});

// The flattened markup the pre-rework card() produced; cardToHtml must match it exactly.
function legacyCard({ from, body, given, ret, accept, note }) {
  return [
    `<p class="card-from">${from}</p>`, body, '<dl class="card-contract">',
    `<dt>Given</dt><dd>${given}</dd>`, `<dt>Return</dt><dd>${ret}</dd>`, `<dt>Accepted when</dt><dd>${accept}</dd>`,
    '</dl>', note ? `<p class="card-note">${note}</p>` : '',
  ].join('\n');
}

test('card: structured, frozen, validated', () => {
  const c = card({ from: 'F', body: '<p>B</p>', given: 'G', ret: 'R', accept: 'A', acceptPlain: 'AP', budget: 'BU',
    acceptedNote: 'AN', reference: { 'one deck': { s: '107.5' } } });
  assert.ok(isCard(c) && Object.isFrozen(c) && Object.isFrozen(c.reference['one deck']));
  assert.deepEqual(Object.keys(c), ['from', 'body', 'given', 'ret', 'accept', 'acceptPlain', 'budget', 'acceptedNote', 'reference']);
  assert.throws(() => card({ from: 'F', body: '', given: 'G', ret: 'R', accept: 'A', task: 'T' }), /unknown field 'task'/);
  assert.throws(() => card({ from: 'F', body: '', given: 'G', accept: 'A' }), /'ret' must be a string/);
  assert.throws(() => card({ from: 'F', body: '', given: 'G', ret: 'R', accept: 'A', reference: { d: 3 } }), /reference/);
  assert.throws(() => `${c}`, /cardToHtml/);
  assert.equal(cardToHtml(c), legacyCard(c));
  assert.match(cardText(c), /AP/); assert.match(cardText(c), /BU/); assert.match(cardText(c), /AN/); assert.match(cardText(c), /one deck: s = 107.5/);
  assert.equal(cardToHtml('<p>x</p>'), '<p>x</p>');
  assert.equal(cardToHtml(undefined), '');
  assert.equal(isCard('<p>x</p>'), false);
});

test('card: every campaign brief renders exactly as before', () => {
  for (const j of jobs) {
    assert.ok(isCard(j.brief), j.id);
    assert.equal(cardToHtml(j.brief), legacyCard(j.brief), j.id);
  }
});

test('manual: exported section ids match the manual', () => {
  const src = readFileSync(new URL('../src/ui/manual.js', import.meta.url), 'utf8');
  const ids = [...src.matchAll(/\{ id: '([a-z-]+)', title:/g)].map((m) => m[1]);
  assert.ok(src.includes("id: 'm-bulletins'"));
  assert.deepEqual([...ids, 'bulletins'], [...MANUAL_SECTION_IDS]);
});
