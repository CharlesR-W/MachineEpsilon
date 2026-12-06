// manual.js — the manual (PLAN §2.5): one sheet in three parts, with a jump list. The words are
// in manual-text.js; the keyboard table comes from keys.js.
import { h } from './format.js';
import { MANUAL } from './manual-text.js';
import { MANUAL_SECTION_IDS, partOf } from './manual-sections.js';
import { keysTableHtml } from './keys.js';

export { MANUAL_SECTION_IDS };

/** Open the manual over the current screen, at part (or older section id) `at` if given. */
export function showManual(app, at) {
  const toc = h('nav', { class: 'toc', 'aria-label': 'Parts' });
  const doc = h('div', { class: 'doc' });
  const links = [];
  const jump = (id) => (e) => { e.preventDefault(); doc.querySelector(`#m-${id}`).scrollIntoView({ block: 'start' }); };
  MANUAL.forEach((part, k) => {
    const a = h('a', { href: `#m-${part.id}`, onclick: jump(part.id) }, h('span', { class: 'sec' }, String(k + 1)), part.title);
    toc.append(a); links.push([part.id, a]);
    const sec = h('section', { id: `m-${part.id}` }, h('h2', {}, h('span', { class: 'sec' }, String(k + 1)), part.title), h('div', { html: part.html }));
    if (part.id === 'rules') sec.append(h('h3', {}, 'Keys'), h('div', { html: keysTableHtml() }));
    doc.append(sec);
  });
  const mark = () => {
    let cur = links[0] && links[0][1];
    for (const [id, a] of links) { const el = doc.querySelector(`#m-${id}`); if (el && el.offsetTop - doc.scrollTop < 80) cur = a; }
    for (const [, a] of links) a.classList.toggle('on', a === cur);
  };
  doc.addEventListener('scroll', mark);
  const sheet = h('div', { class: 'sheet manual', role: 'dialog', 'aria-label': 'Manual' },
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Manual'), h('span', { class: 'sp' }), app.closeBtn()),
    h('div', { class: 'sheet-body' }, toc, doc));
  app.overlay(sheet);
  const to = partOf(at);
  if (to) { doc.style.scrollBehavior = 'auto'; doc.querySelector(`#m-${to}`)?.scrollIntoView({ block: 'start' }); doc.style.scrollBehavior = ''; }
  mark();
}
