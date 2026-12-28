// frames-ui-contrast.mjs — WCAG contrast of what the Frames screen shows, measured from computed colours in the page.
// Text: its colour (times the opacity of it and its ancestors) against the effective background, the fills of it and its
// ancestors composited from the first opaque one down. A mark (mark: true): its fill or border, whichever stands out more,
// against the background of its parent. Gradients and images are not seen. Used by frames-ui-check-fields.mjs.
export const CONTRAST_FN = (list) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + bot[i] * (1 - a)).concat(1); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // the background behind el: its own and its ancestors' fills, composited from the first opaque one down
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 0.999) break;
    }
    let base = stack.length && stack[stack.length - 1][3] >= 0.999 ? stack.pop() : [255, 255, 255, 1];
    while (stack.length) base = over(stack.pop(), base);
    return base;
  };
  const opac = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return list.map(({ sel, min, mark }) => {
    const els = [...document.querySelectorAll(sel)].filter(visible).slice(0, 60);
    let worst = null;
    for (const e of els) {
      const cs = getComputedStyle(e);
      let fg, bg;
      if (mark) {
        bg = bgOf(e.parentElement);
        const fill = rgba(cs.backgroundColor), bc = rgba(cs.borderTopColor), bw = parseFloat(cs.borderTopWidth) || 0;
        const cands = [fill[3] > 0 ? over(fill, bg) : null, bw > 0 && bc[3] > 0 ? over(bc, bg) : null].filter(Boolean);
        if (!cands.length) continue;
        fg = cands.reduce((a, b) => (ratio(a, bg) >= ratio(b, bg) ? a : b));
      } else {
        if (!e.textContent.trim()) continue;
        bg = bgOf(e);
        const c = rgba(cs.color); c[3] *= opac(e);
        fg = over(c, bg);
      }
      const r = ratio(fg, bg);
      if (!worst || r < worst.ratio) worst = { ratio: r, fg: hex(fg), bg: hex(bg), text: e.textContent.trim().slice(0, 24) };
    }
    return { sel, min, n: els.length, ...(worst || { ratio: null }) };
  });
};
/** list: [{ sel, min, mark? }] → [{ sel, min, n, ratio, fg, bg, text }], the worst of the visible matches (ratio null: none shown). */
export const contrastIn = (page, list) => page.evaluate(`(${CONTRAST_FN.toString()})(${JSON.stringify(list)})`);
