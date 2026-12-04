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

/** ERROR figure: null/Infinity → ∞ */
export function fmtErr(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (x >= 100) return x.toExponential(1).replace('e+', 'e');
  return x < 0.001 ? x.toExponential(1) : x.toPrecision(2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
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
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'NaN (diverged)' : (x > 0 ? '+∞ (diverged)' : '−∞ (diverged)');
  return String(Number(x.toPrecision(12)));
}
/** finite-safe for JSON */
export const finiteOrNull = (x) => (Number.isFinite(x) ? x : null);

/** correct digits implied by a drift d */
export function digitsOk(d, p) {
  if (Number.isNaN(d)) return 'diverged';
  if (d === 0) return `all ${p}`;
  const k = Math.max(0, Math.min(p, Math.floor(-Math.log10(d))));
  return `≈ ${k} of ${p}`;
}

export function toast(msg, ms = 1800) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
