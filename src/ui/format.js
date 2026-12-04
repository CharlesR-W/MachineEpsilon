// format.js — small DOM and number helpers.

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/**
 * A measured quantity for the player, to `sig` significant digits, never in e-notation:
 * numbers below 0.001 or above 99 999 are written as 3.1 × 10⁻⁴ (ONBOARDING §6.2).
 */
export function fmtNum(x, sig = 2) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return '0';
  const a = Math.abs(x), neg = x < 0 ? '−' : '';
  if (a < 0.001 || a > 99999) {
    const [m, e] = a.toExponential(Math.max(0, sig - 1)).split('e');
    return `${neg}${Number(m)} × 10${[...String(Number(e))].map((c) => SUP[c]).join('')}`;
  }
  const t = String(Number(a.toPrecision(sig)));
  return neg + (a >= 10000 ? t.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : t);
}
/**
 * The ERROR figure: (the job's measure) / (allowed), 2 significant digits; 1 or less passes. A
 * value above 1 that would round to 1 is shown as "> 1", so the figure never contradicts the
 * verdict. No figure (a fault, or no run yet) is a dash.
 */
export function fmtErr(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  if (x > 1 && Number(x.toPrecision(2)) <= 1) return '> 1';
  return fmtNum(x, 2);
}
export function fmtInt(x) {
  if (x === null || x === undefined) return '—';
  if (!Number.isFinite(x)) return '∞';
  return Math.round(x).toLocaleString('en-US').replace(/,/g, ' ');
}
/** a float64 for tooltips and quantities: 4 significant digits */
export function fmtSci(x, d = 3) {
  if (x === null || x === undefined) return '—';
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? '+∞' : '−∞';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e-3 && a < 1e5) return String(Number(x.toPrecision(d + 1)));
  return x.toExponential(d).replace('e+', 'e');
}
export function fmtShadow(x) {
  if (x === null || x === undefined) return '—';
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'not a number' : (x > 0 ? '+∞' : '−∞');
  return String(Number(x.toPrecision(12)));
}
/** finite-safe for JSON */
export const finiteOrNull = (x) => (Number.isFinite(x) ? x : null);

/** correct digits implied by a drift d */
export function digitsOk(d, p) {
  if (Number.isNaN(d)) return 'no comparison';
  if (d === 0) return `all ${p}`;
  const k = Math.max(0, Math.min(p, Math.floor(-Math.log10(d))));
  return `≈ ${k} of ${p}`;
}

export function toast(msg, ms = 1800) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
