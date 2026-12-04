// manual.js — the in-fiction manual: the only place the order code is taught.
import * as P from './progress.js';
import { h } from './format.js';
import { MANUAL_SECTION_IDS } from './manual-sections.js';
import { keysTableHtml } from './keys.js';

export { MANUAL_SECTION_IDS };

const c = (t) => `<span class="c">${t}</span>`;

const SECTIONS = [
  { group: 'The machine' },
  { id: 'intro', title: 'To the new coder', html: `
<p>This manual describes the EPSILON computer as fitted at the Bureau and the order code in which it is programmed. Read Sections 1 to 6 before submitting your first job. The remaining sections may be consulted as required.</p>
<p>The Bureau receives job cards from clients. Each card states what is wanted and how the answer will be checked. It does not say how the answer is to be obtained. That is your work. A routine is accepted when it passes every test deck on the card. It is then entered in your library, and later jobs may call it.</p>
<p>EPSILON is a decimal machine. It holds a fixed number of significant digits, three on the Mark I. Every result is rounded to that length as soon as it is formed. Most of your difficulties will come from this, and this manual returns to it often.</p>` },

  { id: 'numbers', title: '1. Numbers', html: `
<h3>Reals</h3>
<p>A real is a decimal number of <b>p significant digits</b>, where p is fixed by the machine assigned to the job: Mark I 3, Mark II 4, Mark III 6, Mark IV 7. Every real operation is computed exactly and then rounded once to p digits, to the nearest. When the exact result lies exactly half-way, the machine takes the neighbour whose last digit is even.</p>
<pre>1.23 × 4.56  = 5.6088   → 5.61
1.00 + 0.005 = 1.005    → 1.00     ${c('half-way: the even neighbour')}
1.00 + 0.015 = 1.015    → 1.02     ${c('half-way: the even neighbour')}
1.00 / 3     = 0.333333… → 0.333</pre>
<p>Values are always displayed with all p digits, so <code>1.20</code> is a stored 1.20 and not an abbreviation. Magnitudes from 10<sup>−300</sup> to just under 10<sup>300</sup> are held. A result above that range is a fault. A result below it is replaced by zero.</p>
<h3>Integers</h3>
<p>Integers are exact and cost nothing. They are used for indices, counters and dimensions. An integer may not exceed 10<sup>9</sup> in magnitude, and neither may any intermediate result; a larger one stops the machine with an <i>integer overflow</i>.</p>
<h3>Literals</h3>
<p>A number written with a decimal point or an exponent is a real: <code>0.5</code>, <code>2.</code>, <code>1e-3</code>. It is rounded to p digits when the routine is read in. A number written without either is an integer: <code>3</code>, <code>100</code>.</p>
<pre>h = 0.1234    ${c('stored as 0.123 on the Mark I')}
k = 7         ${c('an integer')}
t = 7.        ${c('a real')}</pre>` },

  { id: 'shadow', title: '2. The shadow and drift', html: `
<p>Alongside every real, the Bureau's monitoring equipment carries a <b>shadow</b>. This is the same quantity computed by the same operations, but without the rounding to p digits. The shadow of an input is its rounded value as loaded, so the shadow measures only the rounding your routine commits.</p>
<p>The shadow is used for display only. It is never consulted by the program, and every comparison and branch follows the machine value. Where the machine's rounded values send a loop one way, the shadow follows the same path.</p>
<p>The <b>drift</b> of a cell is the distance between machine value and shadow, relative to the size of the shadow:</p>
<pre>drift = |machine − shadow| / max(|shadow|, 10^−p × largest |shadow| in the array)</pre>
<p>A drift of 10<sup>−p</sup> is a single rounding. A drift near 1 means no digit of the machine value can be trusted. Drift does not tell you the answer is right. A wrong method that rounds nothing has zero drift. It tells you how much of what you see is rounding.</p>
<p>Should the shadow become meaningless (for example, the square root of a shadow that has gone negative while the machine value has not), the cell is drawn hatched as <b>diverged</b>. The machine itself is not affected.</p>` },

  { group: 'The order code' },
  { id: 'sheet', title: '3. The coding sheet', html: `
<p>Each job names the routines you are to write, with their parameters. You write the <b>body</b> only. The heading is fixed by the card and shown above the editor. A job may require more than one routine, in which case each has its own tab.</p>
<p>One statement is written per line. A <code>#</code> begins a remark that runs to the end of the line. Blocks are shown by indentation: the lines governed by a <code>for</code>, <code>while</code>, <code>if</code> or <code>else</code> are indented further than it, all by the same amount.</p>
<pre>${c('# sum of x')}
s = 0
for i = 1 to n
  s = s + x[i]       ${c('governed by the for')}
${c('# nothing indented here belongs to the loop')}</pre>
<p><b>SIZE</b> is the number of statements in your routines. Each assignment, <code>for</code>, <code>while</code>, <code>if</code>, <code>else if</code>, <code>swap</code>, <code>break</code>, <code>return</code> and call counts one. An <code>else</code> line, a blank line and a remark count nothing.</p>` },

  { id: 'names', title: '4. Names, values and assignment', html: `
<p>Names are letters, digits and <code>_</code>, beginning with a letter. Capitals are distinct from small letters: <code>A</code> and <code>a</code> are different names.</p>
<p>The parameters are already named in the heading. The dimensions of the job (<code>n</code>, <code>m</code>, …) are available as integers and may not be assigned. Any other name becomes a variable of the routine when it is first assigned. It is local to that call and holds an integer or a real, whichever was last stored in it.</p>
<pre>s = 0            ${c('s is an integer')}
s = s + x[1]     ${c('s is now a real')}</pre>
<p>Assignment is <code>=</code>. The compound forms <code>+=</code>, <code>-=</code>, <code>*=</code>, <code>/=</code> are shorthand: <code>b[i] -= m * b[k]</code> means <code>b[i] = b[i] - m * b[k]</code>.</p>
<p>To exchange two values in one statement, write <code>swap</code>. It costs nothing.</p>
<pre>swap x[i], x[j]
swap A[k, j], A[p, j]</pre>` },

  { id: 'arith', title: '5. Arithmetic', html: `
<p>The operators are <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code> and unary <code>-</code>, with the usual precedence. Parentheses group. There is no power operator; multiply.</p>
<p>Integer <code>+ - *</code> integer gives an integer. <code>/</code> always gives a real, even between integers. When an integer meets a real, the integer is first converted to a real of p digits (free of charge, but rounded if it has more than p digits).</p>
<pre>h = 1 / n          ${c('a real')}
k = (n + 1) * n    ${c('an integer')}
y = 2 * x[i]       ${c('a real: 2 is converted')}</pre>
<p>Every real operation is rounded as it happens. The order of operations therefore matters: <code>(a + b) + c</code> need not equal <code>a + (b + c)</code>.</p>` },

  { id: 'arrays', title: '6. Arrays', html: `
<p>Vectors and matrices are numbered from 1. An element of a vector is <code>v[i]</code>. An element of a matrix is <code>A[i, j]</code>, row first. Indices must be integers, and an index outside the array is a fault.</p>
<pre>for i = 1 to n
  for j = 1 to n
    y[i] = y[i] + A[i, j] * x[j]</pre>
<p>Programs cannot create arrays. Every array that exists, including scratch space, is listed under MEMORY on the job card, with its shape and mode:</p>
<table><tr><th>mode</th><th>meaning</th></tr>
<tr><td><code>in</code></td><td>loaded by the deck; read only. Storing into it is refused by the compiler or faults.</td></tr>
<tr><td><code>out</code></td><td>your result. Read by the acceptance test.</td></tr>
<tr><td><code>inout</code></td><td>loaded by the deck; you may overwrite it.</td></tr>
<tr><td><code>scratch</code></td><td>working space, initially zero.</td></tr></table>
<p>Some matrices store only one triangle (<i>lower</i>: i ≥ j, or <i>upper</i>: i ≤ j). The other triangle does not exist, and touching it is a fault. Integer arrays hold whole numbers only, such as a record of row exchanges.</p>` },

  { id: 'control', title: '7. Control', html: `
<h3>for</h3>
<pre>for i = 1 to n         ${c('i = 1, 2, …, n')}
for i = n downto 1     ${c('i = n, n−1, …, 1')}</pre>
<p>The bounds are integers, worked out once on entry. If the range is empty the body is not executed at all. Each pass stores the next value in the counter, and assigning to the counter inside the body does not alter the passes. After the loop the counter keeps the last value it was given.</p>
<h3>while</h3>
<pre>while abs(r) > 0.001
  …</pre>
<h3>if, else if, else</h3>
<pre>if A[i, k] == 0
  …
else if abs(A[i, k]) > big
  …
else
  …</pre>
<p>Comparisons are <code>&lt; &lt;= &gt; &gt;= == !=</code>. Conditions may be joined with <code>and</code>, <code>or</code>, <code>not</code>. The right side of <code>and</code>/<code>or</code> is not examined when the left side decides. A comparison may only appear in a condition. It cannot be stored or used as a number. Comparisons use machine values, and a comparison involving a real costs one cycle.</p>
<h3>break, return</h3>
<p><code>break</code> leaves the innermost loop. <code>return</code> leaves the routine.</p>` },

  { id: 'builtins', title: '8. Functions', html: `
<table><tr><th>function</th><th>value</th><th>cycles</th></tr>
<tr><td><code>sqrt(x)</code></td><td>square root, rounded to p digits; a negative argument faults</td><td>8</td></tr>
<tr><td><code>abs(x)</code></td><td>magnitude</td><td>0</td></tr>
<tr><td><code>sign(x)</code></td><td>the integer 1 or −1; <code>sign(0)</code> is 1</td><td>0</td></tr>
<tr><td><code>max(a, b)</code>, <code>min(a, b)</code></td><td>the larger / smaller, by machine value</td><td>1 for reals</td></tr>
<tr><td><code>dot(u, v)</code></td><td>inner product of two vectors, added left to right in p digits (vector unit only)</td><td>2n − 1</td></tr></table>
<pre>r = sqrt(a * a + b * b)
s = sign(x[1]) * r</pre>
<p>Functions are used inside expressions only. Some jobs disable a function; the card says so.</p>` },

  { id: 'calls', title: '9. Routines and the library', html: `
<p>A routine is called as a statement of its own, with its arguments in the order of its heading. Routines return their results through their parameters. They do not return a value to an expression.</p>
<pre>backsolve(A, b, x)</pre>
<ul>
<li>Arrays are passed <b>by reference</b>: the routine works on your array itself, at no cost. With the vector unit you may also pass a part of an array, such as a row, a column or a block.</li>
<li>An <code>in</code> scalar is passed by value. An expression is allowed.</li>
<li>An <code>out</code> scalar must be given a plain variable name. The routine must assign it, and the value is written back on return.</li>
<li>The routine's dimensions are taken from the shapes of the arrays you pass. Shapes that do not agree are a fault.</li>
<li>A routine may not call itself, directly or through another. Calls may nest 32 deep.</li></ul>
<h3>The library</h3>
<p>When a job is accepted, its routines are entered in your library under their own names, as you wrote them. Later jobs list the library routines they may call. A library call runs your accepted source at the precision of the job in hand, and its cycles and its rounding are charged to the job in hand. If the routine is slow or inaccurate, every job that calls it is too.</p>
<p>The first accepted program of a job is entered automatically. If you later improve it, the score card offers to <b>pin</b> the new version in its place. Jobs that were accepted with the old version are then marked <b>stale</b> on the wall chart until they are verified again.</p>
<p>A job that has been <b>requisitioned</b> has a sealed Bureau routine in the library in place of yours. It works, but you cannot read it.</p>` },

  { id: 'vector', title: '10. The vector unit', feature: 'vector', html: `
<p>Fitted to machines from Chapter 2. The vector unit handles parts of arrays as single quantities. It saves statements. It does not save time: every element costs exactly what the equivalent loop would.</p>
<h3>Slices</h3>
<pre>v[a:b]         ${c('elements a … b of v')}
A[i, a:b]      ${c('part of row i')}
A[a:b, j]      ${c('part of column j')}
A[i, :]        ${c('the whole of row i')}
A[a:b, c:d]    ${c('a block: only as an argument to a routine')}</pre>
<p>A slice with b &lt; a is empty, and an empty slice is never out of range. Where a vector is expected, the bare name <code>v</code> means the whole vector.</p>
<h3>Vector arithmetic</h3>
<pre>A[i, k:n] -= m * A[k, k:n]    ${c('one statement for the inner loop')}
x = x + r                     ${c('lengths must agree, else a shape fault')}
y[1:n] = 0                    ${c('fill')}
swap A[k, :], A[p, :]         ${c('exchange two rows')}
s = dot(A[i, 1:i-1], x[1:i-1])</pre>
<p>Allowed forms are <code>u + v</code>, <code>u - v</code>, <code>s * v</code>, <code>v * s</code>, <code>v / s</code>, <code>-v</code>, with the compound assignments. The right side is worked out in full before anything is stored, so overlapping slices behave as copies.</p>` },

  { id: 'acc', title: '11. The double-length accumulator', feature: 'acc', html: `
<p>Fitted to machines from Chapter 3. The register <code>acc</code> holds <b>2p digits</b>. A statement that assigns to <code>acc</code> is computed entirely at 2p digits. The product of two p-digit numbers is therefore exact there.</p>
<pre>acc = b[i]
for j = 1 to n
  acc -= A[i, j] * x[j]     ${c('every product exact; sums to 2p digits')}
r[i] = acc                  ${c('rounded to p digits on the way out')}</pre>
<p>In any other statement, reading <code>acc</code> gives its value rounded to p digits. The rounding is free and appears on the tape. Each call of a routine has its own <code>acc</code>, starting at zero. It cannot be swapped, used as a loop counter, or passed as an <code>out</code> argument. Statements on <code>acc</code> cost the same cycles as ordinary ones.</p>` },

  { id: 'timing', title: '12. Timing', html: `
<p><b>TIME</b> is reckoned in cycles, summed over every deck, including the cycles of library routines called.</p>
<table><tr><th>operation</th><th>cycles</th></tr>
<tr><td>real + − ×, real comparison, real max/min</td><td>1</td></tr>
<tr><td>real ÷</td><td>4</td></tr>
<tr><td>sqrt</td><td>8</td></tr>
<tr><td>integer arithmetic and comparison, conversion, abs, unary −, sign, assignment, swap, indexing, slicing, control, calls</td><td>0</td></tr>
<tr><td>black-box routines supplied with a job</td><td>as stated on the card</td></tr></table>
<p>Division and roots are dear. Multiplying by a stored reciprocal is faster, at the price of one more rounding.</p>
<p>Separately from TIME, the operator counts <i>steps</i> (statements, loop tests, calls, vector elements). A deck that runs past the operator's limit is stopped as a precaution against endless loops. Some decks also carry a cycle cap, shown on the console.</p>` },

  { id: 'faults', title: '13. Faults', html: `
<p>A fault stops the deck at once and fails it. The console shows the routine, the line and the cause, and can replay the deck to the statement before the fault.</p>
<table><tr><th>fault</th><th>cause</th></tr>
<tr><td>division by zero</td><td>a real divided by zero</td></tr>
<tr><td>square root of a negative</td><td><code>sqrt</code> of a negative machine value</td></tr>
<tr><td>overflow</td><td>a result of 10<sup>300</sup> or more</td></tr>
<tr><td>integer overflow</td><td>an integer beyond ±10<sup>9</sup></td></tr>
<tr><td>index</td><td>an index or slice outside its array, or a cell outside a stored triangle</td></tr>
<tr><td>type</td><td>a real used as an index or loop bound; a real stored in an integer array</td></tr>
<tr><td>shape</td><td>vectors of unequal length; arguments whose shapes disagree</td></tr>
<tr><td>read-only</td><td>storing into an <code>in</code> array</td></tr>
<tr><td>unassigned</td><td>a variable read before it is set; an <code>out</code> scalar never set</td></tr>
<tr><td>cycle cap</td><td>the deck's cycle cap exceeded</td></tr>
<tr><td>stopped by operator</td><td>the step limit exceeded (an endless loop, as a rule)</td></tr>
<tr><td>call depth</td><td>calls nested more than 32 deep</td></tr></table>
<p>Errors in the writing of a routine are reported before anything runs, under the line and column concerned.</p>` },

  { group: 'The console' },
  { id: 'console', title: '14. Operating the console', html: `
<table><tr><th>control</th><th>keys</th><th>action</th></tr>
<tr><td>STEP</td><td><kbd>F10</kbd> <kbd>Alt+S</kbd> <kbd>Ctrl+Enter</kbd></td><td>execute one statement</td></tr>
<tr><td>RUN</td><td><kbd>F5</kbd> <kbd>Alt+R</kbd></td><td>execute continuously at the set speed, with the panel animated</td></tr>
<tr><td>FAST</td><td><kbd>F6</kbd> <kbd>Alt+F</kbd></td><td>execute at full speed</td></tr>
<tr><td>STOP</td><td><kbd>Esc</kbd></td><td>halt; the machine stays where it is</td></tr>
<tr><td>RESET</td><td><kbd>F8</kbd> <kbd>Alt+X</kbd></td><td>reload the deck from fresh inputs</td></tr>
<tr><td>VERIFY</td><td><kbd>F9</kbd> <kbd>Alt+V</kbd></td><td>run every deck and score the program</td></tr>
<tr><td>views</td><td><kbd>V</kbd> <kbd>D</kbd> <kbd>L</kbd></td><td>memory as VALUE, DRIFT or LOG</td></tr>
<tr><td>decks</td><td><kbd>1</kbd> … <kbd>9</kbd></td><td>select a deck</td></tr>
<tr><td>manual</td><td><kbd>F1</kbd></td><td>this document</td></tr></table>
<p>Any change to the program stops the machine and reloads the deck. Click a line number to set a <b>breakpoint</b>. RUN and FAST halt before that line.</p>
<h3>Decks</h3>
<p>The lights at the foot of the console are the job's test decks. Hand-made decks carry the point of the job. Random decks check that the routine is general. A light turns teal when its deck is accepted and red when it fails. After a VERIFY the first failing deck is selected and its fault or its acceptance figure is shown, with a button to watch it happen.</p>
<h3>Memory</h3>
<p>Small arrays show their exact digits. Large ones are drawn as a picture, one square per cell, and some vectors are drawn as a two-dimensional field. A cell flashes teal when it is read and amber when it is written. Hold the pointer over a cell for its machine value, shadow and drift.</p>
<table><tr><th>view</th><th>shading</th></tr>
<tr><td>VALUE</td><td>sign and size: amber positive, teal negative</td></tr>
<tr><td>DRIFT</td><td>dark where exact, through teal and amber, to red where no digit is trustworthy; hatched where diverged</td></tr>
<tr><td>LOG</td><td>order of magnitude, to show tiny pivots and growth</td></tr></table>
<p>The REGISTERS panel shows the variables of the routine being executed, the accumulator, and the call stack. Click a caller to inspect its variables.</p>
<h3>The tape</h3>
<p>While stepping, every real operation is printed with its operands, its exact result and what was stored:</p>
<pre>L4  1.23 × 4.56 = 5.6088 → 5.61   1c</pre>
<h3>The immediate line</h3>
<p>Below the tape. Type one statement or expression and press Enter. It is executed at once against the paused machine, in the routine being executed, without charge.</p>
<pre>› A[2,2] * 3
› t = sqrt(2.)
› x[1:3]</pre>
<p>A run that the immediate line has altered is marked <i>tampered</i> and does not count. VERIFY always starts from fresh decks.</p>
<h3>The acceptance figure</h3>
<p>The console shows the job's own acceptance quantity for the selected deck (a residual, an error, an orthogonality defect) against its tolerance. It is worked out afresh whenever the machine pauses.</p>` },

  { id: 'scoring', title: '15. Scoring, slots and memos', html: `
<p>A program is scored on three figures:</p>
<table><tr><th>figure</th><th>meaning</th></tr>
<tr><td>TIME</td><td>cycles over all decks, library calls included</td></tr>
<tr><td>SIZE</td><td>statements in your own routines</td></tr>
<tr><td>ERROR</td><td>the worst deck's acceptance quantity divided by its tolerance. 1 or less passes.</td></tr></table>
<p>The score card shows the current program beside your other slots, the limits on the card, and the Bureau's own figures for comparison. Each job has three <b>slots</b> (A, B, C) for separate programs. Use the ⋯ menu to copy one to another.</p>
<p>Each job comes with sealed <b>memos</b> from the senior analyst, each franker than the last. Opening one costs nothing. The score card notes how many were read.</p>
<p>Any job may be <b>requisitioned</b> from its card if you are stuck. The job is marked skipped, a sealed Bureau routine is issued to your library, and the next job opens. A chapter opens when every unstarred job of the previous chapter is accepted or requisitioned. Starred (★) jobs are optional.</p>
<p>All records are kept in this browser. EXPORT and IMPORT on the wall chart move them elsewhere.</p>` },
];

export function showManual(app, at) {
  const toc = h('nav', { class: 'toc' });
  const doc = h('div', { class: 'doc' });
  doc.append(h('h1', {}, 'EPSILON order code manual'),
    h('div', { class: 'imprint' }, 'Computation Bureau · Programming Division · Issue 3'));
  const links = [];
  const jump = (id) => (e) => { e.preventDefault(); doc.querySelector(`#m-${id}`).scrollIntoView({ block: 'start' }); };
  for (const s of SECTIONS) {
    if (s.group) { toc.append(h('div', { class: 'grp' }, s.group)); continue; }
    const a = h('a', { href: `#m-${s.id}`, onclick: jump(s.id) }, s.title);
    toc.append(a); links.push([s.id, a]);
    const [num, ...rest] = s.title.split('. ');
    const title = rest.length ? h('h2', { id: `m-${s.id}` }, h('span', { class: 'sec' }, num), rest.join('. '), s.feature ? h('span', { class: 'feature' }, `feature: ${s.feature}`) : null)
      : h('h2', { id: `m-${s.id}` }, s.title);
    doc.append(title, h('div', { html: s.html }));
    // the shortcuts come from the one table in keys.js, limited to the controls on screen
    if (s.id === 'console') doc.append(h('h3', {}, 'Keyboard'), h('div', { html: keysTableHtml(P.visible) }));
  }
  // introductions of open chapters
  const open = P.campaign.chapters.filter((ch) => P.chapterOpen(ch.number) && ch.intro);
  if (open.length) {
    toc.append(h('div', { class: 'grp' }, 'Chapters'));
    const a = h('a', { href: '#m-bulletins', onclick: jump('bulletins') }, 'Chapter introductions');
    toc.append(a); links.push(['bulletins', a]);
    doc.append(h('h2', { id: 'm-bulletins' }, 'Chapter introductions'));
    for (const ch of open) doc.append(h('div', { class: 'bulletin' }, h('h3', {}, [`Chapter ${ch.number} · ${ch.title}`, ch.machine, `${ch.precision} significant digits`].filter(Boolean).join(' · ')), h('div', { html: ch.intro })));
  }
  doc.addEventListener('scroll', () => {
    let cur = null;
    for (const [id, a] of links) { const el = doc.querySelector(`#m-${id}`); if (el && el.offsetTop - doc.scrollTop < 80) cur = a; }
    for (const [, a] of links) a.classList.toggle('on', a === cur);
  });
  const sheet = h('div', { class: 'sheet manual', role: 'dialog', 'aria-label': 'Manual' },
    h('div', { class: 'sheet-head' }, h('h2', {}, 'Manual'), h('span', { class: 'sp' }), app.closeBtn()),
    h('div', { class: 'sheet-body' }, toc, doc));
  app.overlay(sheet);
  if (at) { doc.style.scrollBehavior = 'auto'; doc.querySelector(`#m-${at}`)?.scrollIntoView({ block: 'start' }); doc.style.scrollBehavior = ''; }
}
