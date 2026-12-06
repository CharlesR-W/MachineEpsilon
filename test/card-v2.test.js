import test from 'node:test';
import assert from 'node:assert/strict';
import { card, cardText, cardToHtml, isCard, isCardV2 } from '../src/jobs/card.js';

test('v2 cards have a board line, optional contract fields and frozen reference values', () => {
  const brief = card({ summary: 'Copy the vector', task: 'Copy <code>v</code>.', inputs: 'Four entries.',
    limit: 'Eight cycles.', accept: 'All entries match.', detail: '<p>One test.</p>', reference: { four: { s: 3 } } });
  assert.ok(isCard(brief) && isCardV2(brief));
  assert.ok(Object.isFrozen(brief.reference.four));
  assert.deepEqual(cardText(brief).split('\n'), [brief.summary, brief.task, brief.accept, brief.limit, brief.inputs, brief.detail, 'four: s = 3']);
  assert.match(cardToHtml(brief), /<details>/);
  assert.equal(cardToHtml(card({ summary: 'Copy', task: 'Copy it.' })), '<p>Copy it.</p>');
  assert.throws(() => card({ summary: 'Copy.', task: 'OK' }), /summary/);
  assert.throws(() => card({ summary: 'x'.repeat(61), task: 'OK' }), /summary/);
  assert.throws(() => card({ summary: 'Copy', task: 'OK', from: 'old' }), /unknown field/);
  assert.throws(() => card({ summary: 'Copy' }), /task/);
});
