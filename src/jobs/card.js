// card.js — the job card as structured data (docs/rework/INTERFACES.md §1).
// No imports: the UI imports this module directly, without loading the campaign.

/** Fields card() accepts. Every value except `reference` is an HTML string. */
const REQUIRED = ['from', 'body', 'given', 'ret', 'accept'];
const OPTIONAL = ['acceptPlain', 'budget', 'note', 'acceptedNote', 'reference'];
const V2_REQUIRED = ['summary', 'task'];
const V2_OPTIONAL = ['accept', 'limit', 'inputs', 'detail', 'reference'];
/** Text fields in the order STYLE.md §2.2 puts them on the card (used by cardText). */
const TEXT_ORDER = ['ret', 'budget', 'given', 'accept', 'acceptPlain', 'note', 'from', 'body', 'acceptedNote'];

/**
 * Build a job card. Argument names are the card's field names.
 * @param {{summary:string, task:string, accept?:string, limit?:string, inputs?:string, detail?:string, reference?:object} | {from: string, body: string, given: string, ret: string, accept: string,
 *   acceptPlain?: string, budget?: string, note?: string, acceptedNote?: string,
 *   reference?: Object<string, Object<string, (number|string)>>}} fields
 * @returns {Card} a frozen v1 or v2 card (docs/redesign/INTERFACES.md §3)
 */
export function card(fields) {
  const v2 = Object.hasOwn(fields, 'summary') || (Object.hasOwn(fields, 'task') && !Object.hasOwn(fields, 'ret'));
  const required = v2 ? V2_REQUIRED : REQUIRED;
  const optional = v2 ? V2_OPTIONAL : OPTIONAL;
  const keys = [...required, ...optional];
  for (const k of Object.keys(fields)) if (!keys.includes(k)) throw new Error(`card(): unknown field '${k}'`);
  for (const k of required) if (typeof fields[k] !== 'string') throw new Error(`card(): '${k}' must be a string`);
  for (const k of optional) {
    if (fields[k] === undefined || k === 'reference') continue;
    if (typeof fields[k] !== 'string') throw new Error(`card(): '${k}' must be a string`);
  }
  if (v2 && ([...fields.summary].length > 60 || /\.\s*$/.test(fields.summary))) {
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
    value() { throw new Error('a job card is an object: use cardToHtml(card) or cardText(card)'); },
  });
  return Object.freeze(c);
}

/** True for an object made by card(). A legacy brief is a plain HTML string. */
export const isCardV2 = (x) => !!x && typeof x.summary === 'string' && typeof x.task === 'string';
export const isCard = (x) => isCardV2(x) || (!!x && typeof x === 'object' && typeof x.ret === 'string' && typeof x.accept === 'string');

/**
 * Legacy adapter: the card as the HTML the old card() produced, byte for byte. Fields the old
 * card did not have (acceptPlain, budget, acceptedNote, reference) are not rendered. A string brief
 * (dev fixture) is returned unchanged; a missing brief gives ''.
 */
export function cardToHtml(brief) {
  if (brief == null) return '';
  if (typeof brief === 'string') return brief;
  if (isCardV2(brief)) {
    const rows = ['inputs', 'accept', 'limit'].filter((k) => brief[k])
      .map((k) => `<dt>${k[0].toUpperCase() + k.slice(1)}</dt><dd>${brief[k]}</dd>`);
    return [`<p>${brief.task}</p>`, rows.length && `<dl class="card-contract">${rows.join('')}</dl>`,
      brief.detail && `<details><summary>Details</summary>${brief.detail}</details>`].filter(Boolean).join('\n');
  }
  const { from, body, given, ret, accept, note } = brief;
  return [
    `<p class="card-from">${from}</p>`,
    body,
    '<dl class="card-contract">',
    `<dt>Given</dt><dd>${given}</dd>`,
    `<dt>Return</dt><dd>${ret}</dd>`,
    `<dt>Accepted when</dt><dd>${accept}</dd>`,
    '</dl>',
    note ? `<p class="card-note">${note}</p>` : '',
  ].join('\n');
}

/**
 * Every player-facing string on the card, joined with newlines, still as HTML (for searching
 * and tests: e.g. "no method named in a brief"). Includes acceptPlain, budget, note, acceptedNote and
 * the reference values; excludes nothing a player can read. A string brief is returned unchanged.
 */
export function cardText(brief) {
  if (brief == null) return '';
  if (typeof brief === 'string') return brief;
  const order = isCardV2(brief) ? [...V2_REQUIRED, ...V2_OPTIONAL] : TEXT_ORDER;
  const parts = order.map((k) => brief[k]).filter((s) => typeof s === 'string');
  for (const [deck, outs] of Object.entries(brief.reference || {})) {
    for (const [name, v] of Object.entries(outs)) parts.push(`${deck}: ${name} = ${v}`);
  }
  return parts.join('\n');
}
