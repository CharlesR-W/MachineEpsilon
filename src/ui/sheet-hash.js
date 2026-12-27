// sheet-hash.js — one text for one program, and a short hash of it. A typed program is a map of
// strings; a Frames program is a map of sheets (arrays of blocks), treated here as plain JSON.

// Spaces in a step ("x = 2", "x=2") mean nothing, except between two words or numbers, inside what
// would become one sign ("+ =" is not "+="), and in what would become one number ("1e - 5").
const WORD = /[\p{L}\p{N}_.]/u;
function tighten(text) {
  return text.trim().replace(/[ \t]+/g, (gap, i, s) => {
    const before = s.slice(0, i), left = before.at(-1), right = s[i + gap.length];
    if (WORD.test(left) && WORD.test(right)) return ' ';
    if (right === '=' && !WORD.test(left) && !/[)\]'\s]/.test(left)) return ' ';
    if (/\de$/i.test(before) || /\de *[+-]$/i.test(before)) return ' ';
    return '';
  });
}

/** JSON with sorted keys. `tight` also ignores the spaces in strings that change no meaning. */
export function canonical(value, tight = false) {
  if (typeof value === 'string') return JSON.stringify(tight ? tighten(value) : value);
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v, tight)).join()}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k], tight)}`).join()}}`;
}

/**
 * Short stable hash of a program (has a slot changed since its last check?). Typed text is hashed
 * exactly as in save version 4, so the results and pins of older saves stay current.
 */
export function hashSources(src) {
  const t = Object.keys(src).sort()
    .map((k) => k + '\u0000' + (typeof src[k] === 'string' ? src[k] : '\u0002' + canonical(src[k], true))).join('\u0001');
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
