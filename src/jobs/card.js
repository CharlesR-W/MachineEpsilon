// card.js — the job card as structured data (docs/redesign/INTERFACES.md §3).
// No imports: the UI imports this module directly, without loading the campaign.

const REQUIRED = ['summary', 'task'];
const OPTIONAL = ['accept', 'limit', 'inputs', 'detail', 'reference'];

/**
 * Build a job card. `summary` is plain text (≤ 60 characters, no trailing period); `task`,
 * `accept`, `limit`, `inputs` and `detail` are HTML strings; `reference` maps test names to
 * { output: number | string }.
 * @param {{summary:string, task:string, accept?:string, limit?:string, inputs?:string, detail?:string,
 *   reference?: Object<string, Object<string, (number|string)>>}} fields
 * @returns {Readonly<object>} the frozen card
 */
export function card(fields) {
  const keys = [...REQUIRED, ...OPTIONAL];
  for (const k of Object.keys(fields)) if (!keys.includes(k)) throw new Error(`card(): unknown field '${k}'`);
  for (const k of REQUIRED) if (typeof fields[k] !== 'string') throw new Error(`card(): '${k}' must be a string`);
  for (const k of OPTIONAL) {
    if (fields[k] === undefined || k === 'reference') continue;
    if (typeof fields[k] !== 'string') throw new Error(`card(): '${k}' must be a string`);
  }
  if ([...fields.summary].length > 60 || /\.\s*$/.test(fields.summary)) {
    throw new Error('card(): give a summary of at most 60 characters without a trailing period');
  }
  if (fields.reference !== undefined) {
    const r = fields.reference;
    const bad = !r || typeof r !== 'object' || Object.values(r).some((outs) => !outs || typeof outs !== 'object'
      || Object.values(outs).some((v) => typeof v !== 'number' && typeof v !== 'string'));
    if (bad) throw new Error("card(): 'reference' must map deck names to { output: number | string }");
  }
  const c = {};
  for (const k of keys) if (fields[k] !== undefined) c[k] = fields[k];
  if (c.reference) c.reference = Object.freeze(Object.fromEntries(Object.entries(c.reference).map(([d, o]) => [d, Object.freeze({ ...o })])));
  // Implicit string conversion is almost always a bug (a regex test silently seeing
  // "[object Object]", or HTML rendering it); make it loud.
  Object.defineProperty(c, 'toString', {
    enumerable: false,
    value() { throw new Error('a job card is an object: read its fields, or use cardText(card)'); },
  });
  return Object.freeze(c);
}

/** True for an object made by card(). */
export const isCard = (x) => !!x && typeof x.summary === 'string' && typeof x.task === 'string';

/**
 * Every player-facing string on the card, joined with newlines, still as HTML (for searching
 * and tests: e.g. "no method named in a brief"): summary, task, accept, limit, inputs, detail,
 * then the reference values.
 */
export function cardText(brief) {
  if (brief == null) return '';
  const parts = [...REQUIRED, ...OPTIONAL].map((k) => brief[k]).filter((s) => typeof s === 'string');
  for (const [deck, outs] of Object.entries(brief.reference || {})) {
    for (const [name, v] of Object.entries(outs)) parts.push(`${deck}: ${name} = ${v}`);
  }
  return parts.join('\n');
}
