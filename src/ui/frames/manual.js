// frames/manual.js — the Frames game's manual: one short page (menu and F1), closed like the other
// sheets. src/frames/NOTATION.md is the full notation; this page is what a player needs to start, in the
// words of docs/rework/STYLE.md. Its one live picture is a 4 × 4 matrix cut at a loop's position, drawn
// with the arrays view's own classes (fa-grid, fa-c, here, cross) so that it looks like the real stage.
import { h } from '../format.js';
import { keyList } from '../keys.js';
import { partAt, partRect, partWords } from '../frames-adapter.js';

const A = [[4, 1, 2, 0], [1, 5, 3, 1], [2, 3, 6, 2], [0, 1, 2, 7]];
const ARR = { kind: 'mat', r: 4, c: 4 };
// the three ways a loop cuts a square matrix it runs over; `noun` names the position as the game does
const CUTS = [
  { mode: 'both', label: 'Diagonal', noun: 'diagonal entry' },
  { mode: 'rows', label: 'Rows', noun: 'row' },
  { mode: 'cols', label: 'Columns', noun: 'column' },
];
// the parts a cell can be in (the joined ones, such as hereDown, are two of these together)
const PLAIN = { both: ['here', 'left', 'right', 'above', 'below', 'aboveLeft', 'aboveRight', 'belowLeft', 'belowRight'], rows: ['above', 'here', 'below'], cols: ['left', 'here', 'right'] };
const code = (s) => `<code>${s}</code>`;

/** The live example: pick how the loop runs and move its position; each cell says which part it is in. */
function cutPicture() {
  let cut = CUTS[0], k = 1, lit = null;
  const seg = h('span', { class: 'seg fm-seg', role: 'group', 'aria-label': 'How the loop runs' });
  const pos = h('span', { class: 'fm-pos' });
  const prev = h('button', { class: 'btn sm', 'data-fm': 'prev', 'aria-label': 'Previous position' }, '‹');
  const next = h('button', { class: 'btn sm', 'data-fm': 'next', 'aria-label': 'Next position' }, '›');
  const grid = h('div', { class: 'fa-grid', 'data-fm': 'grid', style: '--fa-chars: 1' });
  const chips = h('div', { class: 'fm-parts', 'data-fm': 'parts' });
  const say = h('p', { class: 'fm-say', 'aria-live': 'polite' });
  const rect = (part) => partRect(ARR, cut.mode, part, k);
  const isIn = (r, i, j) => r && i >= r.r0 && i < r.r1 && j >= r.c0 && j < r.c1;
  const sayPart = (part) => {
    const r = rect(part), n = (r.r1 - r.r0) * (r.c1 - r.c0);
    say.innerHTML = `${code(`A.${part}`)}: ${partWords(cut.mode, part)}${n ? '' : ' (empty at this position)'}`;
  };
  const light = (part) => {
    lit = part;
    const r = part ? rect(part) : null;
    for (const c of grid.children) c.classList.toggle('lit', isIn(r, +c.dataset.i, +c.dataset.j));
    for (const b of chips.children) b.classList.toggle('on', b.dataset.part === part);
    if (part) sayPart(part); else say.textContent = 'Point at a cell or a part name to see which cells it holds.';
  };
  function draw() {
    const { mode } = cut;
    // the arrays view's layout: a gap of --fa-gap either side of the current row and column
    const split = { r: mode !== 'cols', c: mode !== 'rows' };
    const track = (on) => { const t = []; for (let i = 0; i < 4; i++) { if (on && i === k && i > 0) t.push('var(--fa-gap)'); t.push(on === 'c' ? 'var(--fa-cw)' : 'var(--fa-rh)'); if (on && i === k && i < 3) t.push('var(--fa-gap)'); } return t.join(' '); };
    const at = (i, on) => (!on ? i + 1 : i + 1 + (i >= k && k > 0 ? 1 : 0) + (i > k ? 1 : 0));
    grid.style.gridTemplateColumns = track(split.c && 'c');
    grid.style.gridTemplateRows = track(split.r && 'r');
    grid.replaceChildren();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const part = partAt(ARR, mode, i, j, k);
      let cls = 'fa-c';
      if (part === 'here' && mode === 'both') cls += ' here';
      else if (part === 'here' || (mode === 'both' && ['left', 'right', 'above', 'below'].includes(part))) cls += ' cross';
      grid.append(h('div', { class: cls, style: `grid-row:${at(i, split.r)};grid-column:${at(j, split.c)}`, 'data-i': i, 'data-j': j, 'data-part': part,
        onmouseenter: () => light(part), onclick: () => light(part) }, h('span', {}, String(A[i][j]))));
    }
    chips.replaceChildren(...PLAIN[mode].map((p) => h('button', { class: 'fa-chip', 'data-part': p, onmouseenter: () => light(p), onfocus: () => light(p), onclick: () => light(p) }, `A.${p}`)));
    for (const b of seg.children) b.classList.toggle('on', b.dataset.mode === mode);
    pos.textContent = `${cut.noun} ${k + 1} of 4`;
    prev.disabled = k === 0; next.disabled = k === 3;
    light(lit && PLAIN[mode].includes(lit) ? lit : null);
  }
  for (const c of CUTS) seg.append(h('button', { 'data-mode': c.mode, onclick: () => { cut = c; draw(); } }, c.label));
  prev.onclick = () => { if (k > 0) { k--; draw(); } };
  next.onclick = () => { if (k < 3) { k++; draw(); } };
  grid.onmouseleave = () => light(null);
  draw();
  return h('figure', { class: 'fm-live', 'data-fm': 'live' },
    h('div', { class: 'fm-ctl' }, h('span', { class: 'fm-lab' }, 'Loop over:', seg), h('span', { class: 'fm-step' }, prev, pos, next)),
    h('div', { class: 'fa-big fm-stage' }, h('div', { class: 'fa-arr' }, h('div', { class: 'fa-aname' }, h('b', {}, 'A')), grid)),
    chips, say);
}

/** An example as the program card draws it: steps outside a loop, then a loop over the entries of x. It is no
 *  job's answer (a running sum of x into y); its SIZE, 4, is quoted under "Time, size and error". */
const EXAMPLE = `<div class="fm-prog" aria-label="An example program">
<div class="fr-block k-once"><div class="fr-bhead"><b class="fr-glyph" aria-hidden="true">·</b><span class="fr-bwords">steps outside a loop</span></div>
<div class="fr-bbody"><div class="fr-step"><span class="fr-no">1</span><span class="fr-tx">${code('s = 0')}</span></div></div></div>
<div class="fr-block k-loop"><div class="fr-bhead"><b class="fr-glyph" aria-hidden="true">↓</b><span class="fr-bwords">loop over the entries of x</span></div>
<div class="fr-bbody"><div class="fr-step"><span class="fr-no">1</span><span class="fr-tx">${code('s += x.here')}</span></div>
<div class="fr-step"><span class="fr-no">2</span><span class="fr-tx">${code('y.here = s')}</span></div></div></div></div>`;

// The words. Each section is one topic, in the order the brief gives; the live picture goes after "parts".
const TEXT = {
  loops: `<p>Your program is a list of <b>blocks</b>, run from top to bottom. Each block holds steps, which run in order. A block of steps outside a loop runs once. A <b>loop</b> runs its steps once for each position in an array: each row of a matrix A, each column, each diagonal entry, or each entry of a column x. The ${code('⇄')} button on a loop makes it run from the last position to the first. "+ block here" puts a new block before the next one, and the ↑ and ↓ buttons on a block move it.</p>`,
  parts: `<p>Inside a loop, each array that shares a size with the looped array is <b>cut</b> at the loop's position into <b>parts</b>. You write a part as the array's name, a dot and the part's name: ${code('A.here')}, ${code('A.below')}, ${code('x.above')}. ${code('here')} is the piece at the position itself. At an edge a part can be empty: at the last row, ${code('A.below')} holds nothing, and storing into it does nothing.</p>`,
  partsAfter: `<p>While you write a step, clicking a cell of an array on the job screen puts its part into the step.</p>`,
  steps: `<p>A <b>step</b> is one line: a name or a part, a sign, and a formula. ${code('t = 2 * s')} works out 2 × s and stores it in t. ${code('s += f')} is short for ${code('s = s + (f)')}, and ${code('-=')}, ${code('*=')} and ${code('/=')} work the same way. Which products × may take grows job by job. From DOT on, a row × a column is one number, and ${code("'")} (drawn ᵀ) turns a column into a row, so ${code("x' * y")} is the dot product of x and y. The × tile's help says what the job allows. This program stores the running sums of x in y:</p>`,
  stepsAfter: `<p>Type a step, or build it from the palette. The step bar says what is wrong with a step as you type it, and Enter adds it. A selected step has buttons to change it, move it up or down, or delete it.</p>`,
  tiles: `<p>Many jobs earn a <b>tile</b> when they are accepted: your program for that job, which later jobs call by name, as in ${code('backsolve(A, b, x)')}. Until yours is accepted, the tile runs the Bureau's stand-in, a program it lends you. The call itself costs nothing, and the tile's steps count in the time of the job that calls it. On the job that earns a tile, "Use this program for the tile" picks which of your programs is called.</p>
<p>Point at a tile in the palette to read what it does. On a touch screen, press ${code('?')} and then the tile: while ${code('?')} is on, a tile shows its help and puts nothing in.</p>`,
  figures: `<p>Run all tests runs your program on every test and shows three figures:</p>
<table><tbody>
<tr><th>TIME</th><td>cycles over all tests: 1 for an addition, subtraction or multiplication, 4 for a division, 8 for a square root</td></tr>
<tr><th>SIZE</th><td>the steps in the program, plus one for each loop or repeat. The program above has SIZE 4: three steps and one loop</td></tr>
<tr><th>ERROR</th><td>the largest error on any test, as a multiple of what the job allows, such as 0.4×; a test passes at 1× or less</td></tr>
</tbody></table>
<p>Each test's line starts with Passed or Failed. Large numbers have commas: 1,510 cycles. A job may set a limit on TIME or SIZE, and its card says so.</p>`,
  rounding: `<p>The machine keeps P significant digits and rounds the result of every operation to P digits. Each job shows its P beside its title, as "3 significant digits" ("3 digits" on a phone). With P = 3, ${code('2 / 3')} gives 0.667, and ${code('1 + 0.0004')} gives 1.00. In jobs where rounding matters, a Drift button on the arrays colours each entry by how far it is from the number it would hold without rounding. Some jobs offer ${code('wide(f)')}, which works out f with 2P digits and rounds to P digits once, at the end.</p>`,
  look: `<p>The arrays card replays a test step by step with its arrow buttons and slider, and shows what each step read and wrote. Point at or tap an entry that a step wrote to see the arithmetic that gave it. Where a job has a Machine operations button, it lists every operation of the step and how its result was rounded. Pick a test on the Tests card to replay it.</p>`,
};

/** The keys that work on the Frames job screen (the typed game's F10, Alt+V and others do nothing here). */
function keysTable() {
  const rows = [
    [keyList('run'), 'Run all tests, or stop them'],
    [keyList('test-prev'), 'The previous test'],
    [keyList('test-next'), 'The next test'],
    ['Enter', 'On a step: select it; again: change it'],
    ['Alt+↑, Alt+↓', 'On a selected step: move it up or down'],
    ['Delete', 'On a selected step: delete it'],
    ['Esc', 'Close the step bar, or this page'],
    [keyList('manual'), 'Open this page'],
  ];
  return `<table class="fm-keys"><tbody>${rows.map(([k, w]) => `<tr><td><kbd>${k}</kbd></td><td>${w}</td></tr>`).join('')}</tbody></table>`;
}

/** Open the Frames manual over the current screen. */
export function showFramesManual(app) {
  const sec = (id, title, ...body) => h('section', { id: `fm-${id}` }, h('h3', {}, title), ...body);
  const html = (s) => h('div', { html: s });
  const doc = h('div', { class: 'fm-doc' },
    sec('loops', 'Loops', html(TEXT.loops)),
    sec('parts', 'Parts', html(TEXT.parts), cutPicture(), html(TEXT.partsAfter)),
    sec('steps', 'Steps', html(TEXT.steps), html(EXAMPLE), html(TEXT.stepsAfter)),
    sec('tiles', 'Tiles', html(TEXT.tiles)),
    sec('figures', 'Time, size and error', html(TEXT.figures)),
    sec('rounding', 'Rounding', html(TEXT.rounding)),
    sec('look', 'Watching a run', html(TEXT.look)),
    sec('keys', 'Keys', html(keysTable())));
  const sheet = h('div', { class: 'sheet fm-manual', role: 'dialog', 'aria-label': 'Manual', 'data-manual': 'frames' },
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Manual'), h('span', { class: 'sp' }), app.closeBtn()),
    h('div', { class: 'sheet-body' }, doc));
  app.overlay(sheet);
}
