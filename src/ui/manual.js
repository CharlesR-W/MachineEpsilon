// manual.js — the manual: the full reference for the order code and the console.
// Job notes teach syntax first; their syntax boxes link to sections here by id.
import * as P from './progress.js';
import { h } from './format.js';
import { MANUAL_SECTION_IDS } from './manual-sections.js';
import { keysTableHtml } from './keys.js';

export { MANUAL_SECTION_IDS };

const c = (t) => `<span class="c">${t}</span>`;

const SECTIONS = [
  { group: 'The machine' },
  { id: 'bureau', title: 'The Bureau, 1958', html: `
<p class="story">It is 1958. The Bureau of Computation occupies the top floor of an old ministry building, and for thirty years it has done arithmetic for anyone with a form and a reason: the Royal Observatory, the Ordnance Survey, the Admiralty, the Bridge Office, the Stores Department down the corridor. Until this spring the work was done by hand, by a room of <i>computers</i> (the word was a job title then) with desk calculators, seven-figure tables and a second clerk to check every sheet.</p>
<p class="story">Then EPSILON arrived: a decimal drum computer, six cabinets long, installed along the east wall where the filing used to be. It is fast, it never tires, and it does exactly what it is told. It also keeps only three significant digits, because the drum is small and the Bureau could not afford a bigger one, and it rounds after every operation it performs.</p>
<p class="story">You are the Bureau's newest coder. Jobs arrive as cards. Each card says what the client wants and how the answer will be checked; how to get it is your affair. The old hands will tell you that a method which is perfectly sound on paper can fall apart on a machine that rounds, though not always why. Bigger machines with more digits are promised for later in the year. The habits you learn on this one will still matter there.</p>` },

  { id: 'intro', title: 'About this manual', html: `
<p>This manual is the reference for EPSILON, the Bureau's computer, and for its <b>order code</b>, the language you write routines in. You do not need to read it before you start. Each job's notes introduce the syntax that job needs, with a short example and a link to the section here that gives the full rules. Sections 3 to 11 are the language reference.</p>
<h3>How a job works</h3>
<p>The job card says what your routine must compute, what it is given, and how the result is checked. You write the routine in the editor and press RUN. A <b>test deck</b> (or deck) is one set of test inputs, and most jobs have several. RUN runs the deck in memory, then checks every other deck. The job is accepted when every deck passes and the program is within any TIME or SIZE limit the card sets. Accepted routines go into your library, and later jobs can call them.</p>
<h3>Rounding</h3>
<p>EPSILON is a decimal machine that keeps a fixed number of significant digits: 3 in Chapters 0 and 1, more in later chapters. It rounds the result of every arithmetic operation to that many digits (section 1). Most of the work in this game is keeping that rounding from spoiling the answer.</p>
<h3>Controls</h3>
<p>Controls appear a few at a time, in the jobs that first need them. Sections 14 and 15 describe all of them. To see every control from the start, turn on Menu → Settings → <i>Show all controls</i>.</p>` },

  { id: 'numbers', title: '1. Numbers', html: `
<pre>h = 0.1234    ${c('a real: stored as 0.123 when the machine keeps 3 digits')}
k = 7         ${c('an integer')}
t = 7.        ${c('a real')}</pre>
<h3>Reals</h3>
<p>A real is a decimal number with p significant digits. The job's chapter sets p: 3 in Chapters 0 and 1 (Mark I), 4 in Chapters 2 and 3 (Mark II), 6 in Chapter 4 (Mark III), 7 from Chapter 5 (Mark IV). The digits label under memory shows p for the current job.</p>
<p>The machine computes each real operation exactly, then rounds the result to the nearest number with p digits. When the exact result lies halfway between two such numbers, it takes the one whose last digit is even. With p = 3:</p>
<pre>1.23 × 4.56  = 5.6088    → 5.61
1.00 + 0.005 = 1.005     → 1.00     ${c('halfway: 1.00 has the even last digit')}
1.00 + 0.015 = 1.015     → 1.02     ${c('halfway: 1.02 has the even last digit')}
1.00 / 3     = 0.333333… → 0.333</pre>
<p>Reals are always shown with all p digits, so <code>1.20</code> means the stored number is 1.20. Reals range in size from 1.00 × 10<sup>−300</sup> to 9.99 × 10<sup>300</sup> (with p = 3). A result whose size rounds to 10<sup>301</sup> or more stops the machine with an <i>overflow</i> fault. A nonzero result that rounds to less than 10<sup>−300</sup> is replaced by zero.</p>
<h3>Integers</h3>
<p>Integers are exact, and integer arithmetic costs no cycles. Use them for indices, counters and sizes. An integer, and every intermediate result of integer arithmetic, must stay between −10<sup>9</sup> and 10<sup>9</sup>. A value outside that range stops the machine with an <i>integer overflow</i> fault.</p>
<h3>Literals</h3>
<p>A number written with a decimal point or an exponent is a real: <code>0.5</code>, <code>2.</code>, <code>1e-3</code>. It is rounded to p digits when the program is compiled (to 2p digits in a statement that assigns to <code>acc</code>, section 11). A number written with neither is an integer: <code>3</code>, <code>100</code>.</p>` },

  { id: 'shadow', title: '2. Drift', html: `
<pre>drift = |machine value − unrounded value| / max(|unrounded value|, 10^−p × largest |unrounded value| in the array)</pre>
<p>Alongside your program, the console runs the same program a second time with about 16 significant digits instead of p. Against p = 3 to 7 digits this is close enough to no rounding at all, so the game calls it the unrounded run. Every real gets an <b>unrounded value</b>: the result of the same operations on the same inputs in that run. The inputs themselves are taken as loaded, already rounded to p digits. So the difference between the two runs is the rounding done by your program alone.</p>
<p>The unrounded run is for display only. Your program never sees it. Every comparison and every branch uses the machine value, and the unrounded run follows the same branches.</p>
<p>The <b>drift</b> of a number is given by the formula above: the distance between the machine value and the unrounded value, relative to the size of the unrounded value. The second term in <code>max</code> stops entries near zero from showing huge drift; for a variable outside an array it uses the variable's own size. A drift of about 10<sup>−p</sup> is one rounding. A drift near 1 means no digit of the machine value can be trusted.</p>
<p>Drift measures rounding only. A wrong method that rounds nothing has zero drift. The acceptance check on the job card measures whether the answer is right.</p>
<p>The unrounded run can break down where the machine run does not: for example, when it takes the square root of an unrounded value that has gone negative while the machine value has not. That cell is drawn hatched and labelled <i>diverged</i>. The machine run is not affected.</p>` },

  { group: 'The order code' },
  { id: 'sheet', title: '3. Routines and lines', html: `
<pre>${c('# s = x[1] + x[2] + … + x[n]')}
s = 0
for i = 1 to n
  s = s + x[i]       ${c('indented: inside the for')}
y = s / n            ${c('not indented: runs once, after the loop')}</pre>
<p>Each job names the routines you write and their parameters. The heading, such as <code>total(in x, out s)</code>, is fixed by the job and shown above the editor. You write the body only. When a job has more than one routine, each has its own tab.</p>
<p>Write one statement per line. A <code>#</code> starts a comment, which runs to the end of the line.</p>
<p>Indentation marks blocks. The lines that belong to a <code>for</code>, <code>while</code>, <code>if</code> or <code>else</code> are indented further than it, all by the same amount. The block ends at the first line indented less. There is no <code>:</code>, <code>{ }</code>, <code>end</code> or <code>then</code>.</p>
<p><b>SIZE</b> is the number of statements in your routines. Each assignment, <code>for</code>, <code>while</code>, <code>if</code>, <code>else if</code>, <code>swap</code>, <code>break</code>, <code>return</code> and routine call counts as 1. An <code>else</code> line, a blank line and a comment count as 0.</p>` },

  { id: 'names', title: '4. Variables and assignment', html: `
<pre>s = 0            ${c('s is now an integer')}
s = s + x[1]     ${c('s is now a real')}
s += x[2]        ${c('the same as s = s + x[2]')}
swap x[1], x[2]</pre>
<p>A name is made of letters, digits and <code>_</code>, and starts with a letter or <code>_</code>. Capitals and small letters are different: <code>A</code> and <code>a</code> are two names.</p>
<p>The parameters in the heading already exist. The sizes of the job's arrays (<code>n</code>, <code>m</code>, …) are integers that you can read but not assign to. Any other name becomes a variable of the routine the first time you assign to it. You do not declare variables. A variable is local to one call of the routine. It holds an integer or a real, whichever was stored in it last. Reading a variable before any value has been stored in it stops the machine with an <i>unassigned</i> fault, so set totals and counters (for example <code>s = 0</code>) before a loop adds to them.</p>
<p>Assignment is <code>=</code>. Equality comparison is <code>==</code>, and is allowed only in conditions (section 7). The compound forms <code>+=</code>, <code>-=</code>, <code>*=</code> and <code>/=</code> are shorthand: <code>b[i] -= m * b[k]</code> means <code>b[i] = b[i] - m * b[k]</code>.</p>
<p><code>swap a, b</code> exchanges two variables or two array entries in one statement. It costs no cycles.</p>` },

  { id: 'arith', title: '5. Arithmetic', html: `
<pre>h = 1 / n          ${c('a real: / always gives a real')}
k = (n + 1) * n    ${c('an integer')}
y = 2 * x[i]       ${c('a real: the integer 2 is converted first')}
q = x[i] * x[i]    ${c('x[i] squared: there is no power operator')}</pre>
<p>The operators are <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code> and unary <code>-</code>, with the usual precedence: <code>*</code> and <code>/</code> before <code>+</code> and <code>-</code>. Parentheses group expressions. There is no power operator, so write <code>x * x</code> for x². For whole-number division and remainder, use <code>div</code> and <code>mod</code> (section 8).</p>
<p>Using <code>+</code>, <code>-</code> or <code>*</code> on two integers gives an integer. <code>/</code> always gives a real, even between two integers: <code>7 / 2</code> is 3.50. When an operation combines an integer and a real, the integer is first converted to a real with p digits. The conversion costs no cycles, but an integer with more than p digits is rounded.</p>
<p>Every real operation is rounded as it happens, so the order of operations can change the result: <code>(a + b) + c</code> can differ from <code>a + (b + c)</code>.</p>` },

  { id: 'arrays', title: '6. Arrays', html: `
<pre>for i = 1 to m
  y[i] = 0
  for j = 1 to n
    y[i] = y[i] + A[i, j] * x[j]</pre>
<p>Vectors and matrices are indexed from 1. The first entry of a vector <code>v</code> is <code>v[1]</code> and the last is <code>v[n]</code>. A matrix entry is <code>A[i, j]</code>: row i, column j. Indices must be integers. An index outside the array stops the machine with an <i>index</i> fault.</p>
<p>Your program cannot create arrays. Every array it can use is a parameter in the routine's heading, and memory shows each one. Each parameter has a mode:</p>
<table><tr><th>mode</th><th>meaning</th></tr>
<tr><td><code>in</code></td><td>Loaded by the deck. Your routine may read it but not change it.</td></tr>
<tr><td><code>out</code></td><td>Your result, read by the acceptance check. It is not cleared before your routine runs: a deck may load old numbers into it, so write every entry.</td></tr>
<tr><td><code>inout</code></td><td>Loaded by the deck. You may read it and overwrite it.</td></tr>
<tr><td><code>scratch</code></td><td>Working space for your routine. It is set to zero at the start of each deck.</td></tr></table>
<p>Some matrices store only one triangle: <i>lower</i> (entries with i ≥ j) or <i>upper</i> (i ≤ j). Memory draws the other triangle as missing cells. Reading or writing one of them is an <i>index</i> fault.</p>
<p>Integer arrays hold whole numbers only, for example a record of which rows were exchanged. Storing a real in one is a <i>type</i> fault. An entry of an integer array can be used as an index: <code>x[p[k]]</code>.</p>` },

  { id: 'control', title: '7. Loops and conditions', html: `
<h3>for</h3>
<pre>for i = 1 to n         ${c('i = 1, 2, …, n')}
  s = s + x[i]
for i = n downto 1     ${c('i = n, n − 1, …, 1')}
  x[i] = b[i] / U[i, i]</pre>
<p>The bounds are integers, worked out once when the loop starts. If the range is empty (for example <code>for i = 1 to 0</code>), the body does not run at all. Each pass sets the loop variable to the next value, so assigning to it inside the body does not change which passes run. After the loop, the variable keeps the last value it was given.</p>
<h3>while</h3>
<pre>k = 0
while abs(r) > 0.001 and k < 100
  …
  k = k + 1</pre>
<p>The body repeats while the condition is true. The condition is tested before each pass. A counter like <code>k</code> above stops the loop if the condition never becomes false.</p>
<h3>if, else if, else</h3>
<pre>if A[i, k] == 0
  …
else if abs(A[i, k]) > big
  …
else
  …</pre>
<h3>Conditions</h3>
<p>The comparisons are <code>&lt;</code>, <code>&lt;=</code>, <code>&gt;</code>, <code>&gt;=</code>, <code>==</code> and <code>!=</code>. Join conditions with <code>and</code>, <code>or</code> and <code>not</code>. The right side of <code>and</code> or <code>or</code> is not evaluated when the left side already decides the result. Comparisons cannot be chained: write <code>a &lt; b and b &lt; c</code>. A comparison can appear only in an <code>if</code>, <code>else if</code> or <code>while</code> (or on the immediate line, which prints true or false). It cannot be stored or used as a number. Comparisons use machine values. A comparison involving a real costs 1 cycle.</p>
<h3>break and return</h3>
<p><code>break</code> leaves the innermost loop. <code>return</code> leaves the routine at once. It takes no value: a routine passes back its results through its parameters (section 9). A routine also ends after its last line, so most routines need no <code>return</code>.</p>` },

  { id: 'builtins', title: '8. Functions', html: `
<pre>r = sqrt(a * a + b * b)
s = sign(x[1]) * r
big = max(big, abs(A[i, k]))
q = div(k, 2)     ${c('7 div 2 is 3')}</pre>
<table><tr><th>function</th><th>value</th><th>cycles</th></tr>
<tr><td><code>sqrt(x)</code></td><td>square root, rounded to p digits. A negative x is a fault.</td><td>8</td></tr>
<tr><td><code>abs(x)</code></td><td>size of x, without its sign</td><td>0</td></tr>
<tr><td><code>sign(x)</code></td><td>the integer 1 if x ≥ 0, −1 if x &lt; 0. <code>sign(0)</code> is 1.</td><td>0</td></tr>
<tr><td><code>max(a, b)</code>, <code>min(a, b)</code></td><td>the larger or smaller of a and b, by machine value</td><td>1 if either is real, else 0</td></tr>
<tr><td><code>div(a, b)</code></td><td>integer quotient, rounded down: <code>div(7, 2)</code> is 3, <code>div(-7, 2)</code> is −4. Integers only; b = 0 is a fault.</td><td>0</td></tr>
<tr><td><code>mod(a, b)</code></td><td>remainder, with the sign of b: <code>mod(7, 2)</code> is 1, <code>mod(-7, 2)</code> is 1. Always a = b × div(a, b) + mod(a, b).</td><td>0</td></tr>
<tr><td><code>dot(u, v)</code></td><td>u[1] × v[1] + … + u[n] × v[n], added left to right with p digits. Needs the vector unit (section 10).</td><td>2n − 1 (0 for empty vectors)</td></tr></table>
<p>Functions give a value inside an expression. They cannot be used as statements on their own. If a job disables a function, its card says so.</p>` },

  { id: 'calls', title: '9. Calling routines', html: `
<pre>backsolve(U, b, x)          ${c('x now holds the solution')}
norm2(r, s)                 ${c('s is an out scalar: pass a variable name')}</pre>
<p>A call is a statement on its own line: the routine's name, then its arguments in the order of its heading. A routine passes back its results by writing to its parameters. It does not return a value, so <code>y = backsolve(U, b, x)</code> is an error.</p>
<ul>
<li>Arrays are passed by reference: the routine works on your array itself, and passing it costs no cycles. With the vector unit you may also pass part of an array, such as a row, a column or a block (section 10).</li>
<li>An <code>in</code> scalar is passed by value. Any expression is allowed.</li>
<li>An <code>out</code> scalar needs a plain variable name. The called routine must assign to it; its value is copied into your variable when the routine ends.</li>
<li>The called routine's sizes (its <code>n</code> and so on) come from the shapes of the arrays you pass. Shapes that do not agree are a <i>shape</i> fault.</li>
<li>A routine may not call itself, directly or through another routine. Calls may be nested at most 32 deep.</li></ul>
<h3>The library</h3>
<p>When a job is accepted, its routines go into your library under their own names. A later job's card lists the library routines it may call, under <i>You may call</i>. Click a name to read that routine. A library call runs the source you wrote, with the current job's number of digits. Its cycles count towards this job's TIME and its rounding towards this job's ERROR, so a slow or inaccurate routine makes every job that calls it slow or inaccurate too.</p>
<p>The first accepted version of a routine goes into the library automatically. If a different version is accepted later, the result panel offers to <b>pin</b> the new version in its place. Jobs that call the routine are then marked <i>stale</i> on the job board until you run them again.</p>
<p>Until a job is accepted, the Bureau's own routine stands in for yours wherever a later job calls it. The card says so: <i>Bureau routine: you have not solved 1.1 TRIANGLE yet</i>. The Bureau's routine is correct but plain, usually slower than a good one of your own, and you cannot read it. Once your routine is accepted it takes the Bureau's place, and jobs accepted with the Bureau's routine are marked <i>stale</i> until you run them again.</p>` },

  { id: 'vector', title: '10. The vector unit', feature: 'vector', html: `
<pre>A[i, k:n] -= m * A[k, k:n]    ${c('replaces a loop over j = k to n')}
s = dot(A[i, 1:i-1], x[1:i-1])</pre>
<p>Machines have the vector unit from Chapter 2. It lets one statement work on part of an array. It makes programs shorter (SIZE), but not faster (TIME): each entry costs the same cycles as in the loop it replaces.</p>
<h3>Slices</h3>
<pre>v[a:b]         ${c('entries a to b of v')}
A[i, a:b]      ${c('part of row i')}
A[a:b, j]      ${c('part of column j')}
A[i, :]        ${c('all of row i')}
A[a:b, c:d]    ${c('a block; allowed only as an argument to a routine')}</pre>
<p>A slice with b &lt; a is empty, and an empty range is never out of range (the other index of a matrix slice must still be in range). Where a vector is expected, the bare name <code>v</code> means the whole vector.</p>
<h3>Vector statements</h3>
<pre>x = x + r                     ${c('lengths must match, or it is a shape fault')}
y[1:n] = 0                    ${c('sets every entry to 0')}
swap A[k, :], A[p, :]         ${c('exchanges two rows')}</pre>
<p>The allowed forms are <code>u + v</code>, <code>u - v</code>, <code>s * v</code>, <code>v * s</code>, <code>v / s</code> and <code>-v</code>, where u and v are vectors and s is a number, plus the compound assignments. Two vectors cannot be multiplied entry by entry; use <code>dot</code> for the dot product. The right side is computed in full before anything is stored, so overlapping slices behave as copies.</p>` },

  { id: 'acc', title: '11. The double-length accumulator', feature: 'acc', html: `
<pre>acc = b[i]
for j = 1 to n
  acc -= A[i, j] * x[j]     ${c('each product exact; the sum kept to 2p digits')}
r[i] = acc                  ${c('rounded to p digits here')}</pre>
<p>Machines have the accumulator from Chapter 3. <code>acc</code> is a register that holds <b>2p digits</b>. A statement that assigns to <code>acc</code> is computed entirely with 2p digits, so the product of two p-digit numbers is exact.</p>
<p>In any other statement, reading <code>acc</code> gives its value rounded to p digits. That rounding costs no cycles and appears on the tape. Each call of a routine has its own <code>acc</code>, which starts at zero. <code>acc</code> cannot be swapped, used as a loop variable, or passed as an <code>out</code> argument. Statements that use <code>acc</code> cost the same cycles as ordinary ones.</p>` },

  { id: 'timing', title: '12. Cycles and TIME', html: `
<table><tr><th>operation</th><th>cycles</th></tr>
<tr><td>real + − ×, real comparison, real max or min</td><td>1</td></tr>
<tr><td>real ÷</td><td>4</td></tr>
<tr><td>sqrt</td><td>8</td></tr>
<tr><td>integer + − × and comparisons, div, mod, conversion, abs, sign, unary −, assignment, swap, indexing, slicing, loops, conditions, calls</td><td>0</td></tr>
<tr><td>a Bureau routine supplied with a job</td><td>as stated on the card</td></tr></table>
<p><b>TIME</b> is the number of cycles summed over every deck, including the cycles of the library routines your program calls.</p>
<p>Division and square roots are expensive. To divide many numbers by the same d, compute <code>r = 1 / d</code> once and multiply by <code>r</code>: this is faster, but each result is rounded one more time.</p>
<p>Some jobs limit the cycles per deck; the card states the limit, and a deck that goes over it fails. Separately, every deck has a step limit (5 000 000 steps unless the job sets another). A step is one statement, one loop test, one call or one vector entry. A deck that goes over the step limit is stopped. The usual cause is an endless loop.</p>` },

  { id: 'faults', title: '13. Faults and compile errors', html: `
<p>A <b>fault</b> stops the deck at once, and the deck fails. The result line shows the fault, the routine and the line. The deck stays loaded as it was when it stopped, so you can look at memory and the tape.</p>
<table><tr><th>fault</th><th>cause</th></tr>
<tr><td>division by zero</td><td>a real divided by zero, or <code>div</code>/<code>mod</code> by zero</td></tr>
<tr><td>square root of a negative</td><td><code>sqrt</code> of a negative machine value</td></tr>
<tr><td>overflow</td><td>a real result whose size rounds to 10<sup>301</sup> or more</td></tr>
<tr><td>integer overflow</td><td>an integer result beyond ±10<sup>9</sup></td></tr>
<tr><td>index</td><td>an index or slice outside its array, such as <code>v[0]</code>; or an entry outside a stored triangle</td></tr>
<tr><td>type</td><td>a real used as an index or loop bound; a real stored in an integer array</td></tr>
<tr><td>shape</td><td>vectors of different lengths in one statement; call arguments whose shapes do not agree</td></tr>
<tr><td>read-only</td><td>writing to an <code>in</code> array</td></tr>
<tr><td>unassigned</td><td>a variable read before it has a value; an <code>out</code> scalar that the routine never assigned to</td></tr>
<tr><td>cycle limit</td><td>the deck used more cycles than the card allows</td></tr>
<tr><td>step limit</td><td>the deck ran more steps than its step limit, usually because of an endless loop</td></tr>
<tr><td>call depth</td><td>calls nested more than 32 deep</td></tr></table>
<p>A <b>compile error</b> is a mistake in how the program is written, such as a missing <code>=</code> or an unknown name. Compile errors are found before anything runs. Each is shown under its line, with a caret at the column, and most say how to fix the error. RUN does nothing until every compile error is fixed.</p>` },

  { group: 'The console' },
  { id: 'console', title: '14. The console', html: `
<h3>Running a program</h3>
<table><tr><th>control</th><th>keys</th><th>what it does</th></tr>
<tr><td>RUN</td><td><kbd>Ctrl+Enter</kbd> <kbd>F5</kbd></td><td>runs the deck in memory with animation, then checks every other deck without animation</td></tr>
<tr><td>STEP</td><td><kbd>Ctrl+Shift+Enter</kbd> <kbd>F10</kbd></td><td>runs one statement of the deck in memory, then pauses</td></tr>
<tr><td>FAST</td><td><kbd>F6</kbd> <kbd>F9</kbd></td><td>does what RUN does, without animation</td></tr>
<tr><td>STOP</td><td><kbd>Esc</kbd></td><td>pauses the machine where it is (RUN becomes STOP while running)</td></tr>
<tr><td>previous / next deck</td><td><kbd>Alt+↑</kbd> <kbd>Alt+↓</kbd></td><td>loads another deck</td></tr>
<tr><td>VALUE / DRIFT / LOG</td><td><kbd>Alt+V</kbd> <kbd>Alt+D</kbd> <kbd>Alt+L</kbd></td><td>switches how memory is coloured</td></tr>
<tr><td>Manual</td><td><kbd>F1</kbd></td><td>opens this manual</td></tr></table>
<p>Every shortcut works while the editor has focus. Menu → Keyboard lists them.</p>
<p>RUN starts from fresh inputs. If the machine is paused (after STEP, a breakpoint or STOP), RUN continues from where it is instead. When the deck in memory finishes and passes, RUN checks the other decks. If every deck passes, the job is accepted and the result panel appears. If a deck fails, RUN loads that deck as it was when it failed and the result line says why. A deck finished with STEP is reported on its own (“Deck passed. RUN checks the others.”) and is not scored.</p>
<p>To start the deck in memory again from its inputs, choose <i>Restart this deck</i> on the result line or in the ⋯ menu.</p>
<p>Click a line number to set a <b>breakpoint</b> there; click it again to remove it. RUN pauses before that line. FAST ignores breakpoints, and RUN ignores them while checking the other decks.</p>
<h3>Decks</h3>
<p>The deck list, under the notes, shows the job's decks with their names. Hand-made decks test the specific case the job is about; their names say what is in them. Random decks are named by their size (<i>random, n = 12</i>) and check that the routine works in general. Each deck is marked passed, failed or not checked; hover over one for the reason. Click a deck to load its inputs into memory without running anything.</p>
<h3>Memory</h3>
<p>Memory shows every array and variable of the routine as cells. Small arrays show their digits; large ones are drawn smaller. Use − and + to change the size. Some vectors are drawn as a two-dimensional plate. A cell flashes when it is read or written. Hover over a cell to see its machine value, its unrounded value and its drift.</p>
<table><tr><th>view</th><th>colour shows</th></tr>
<tr><td>VALUE</td><td>sign and size of each number</td></tr>
<tr><td>DRIFT</td><td>drift (section 2): pale where the machine value is close to the unrounded value, red where no digit can be trusted, hatched where diverged</td></tr>
<tr><td>LOG</td><td>order of magnitude, so a tiny number among large ones stands out</td></tr></table>
<p>An <code>out</code> scalar shows its current value with a small <i>out</i> tag. While a called routine runs, the line above memory shows where it was called from (“in backsolve, called from eliminate line 7”). Click that line to see the caller's variables. When the job has <code>acc</code>, memory shows it too, and the digits label gives its length.</p>
<h3>The tape</h3>
<p>While the machine runs with animation or when you use STEP, the tape prints each real +, −, ×, ÷ and sqrt: the operands, the exact result, the number stored, and the cycles it cost.</p>
<pre>L4  1.23 × 4.56 = 5.6088 → 5.61   1c</pre>
<h3>The immediate line</h3>
<p>The immediate line is under the tape. Type one statement or expression and press Enter. It runs at once, in the paused routine, and costs no cycles.</p>
<pre>› A[2, 2] * 3
› t = sqrt(2.)
› x[1:3]</pre>
<p>Only clean runs are scored. If you change memory or a variable from the immediate line while the machine is paused, RUN still finishes the deck, but then checks it again from its inputs, without animation. Editing the program is different: any edit stops the run, the deck in memory goes back to its inputs, and the result line says <i>Ready</i>.</p>
<h3>The result line and panel</h3>
<p>The result line under the editor is the one place that shows the machine's state: <i>Ready</i>, running, paused, a fault, or why a deck failed. A fresh job is Ready and nothing has run. When every deck passes, the result panel covers memory. It shows the acceptance figures, your routine's outputs for the deck in memory, and <i>Next job ▸</i>.</p>
<p>From Chapter 5, while the machine is paused, the result line also shows what ERROR would be if the routine stopped at that point. It is shown in grey and is not a verdict. If an <code>out</code> scalar has no value yet, it says it is waiting for that scalar instead.</p>` },

  { id: 'scoring', title: '15. Scores, slots, hints and the Menu', html: `
<h3>Scores</h3>
<table><tr><th>figure</th><th>meaning</th></tr>
<tr><td>ERROR</td><td>the job's acceptance measure on the worst deck, divided by what the card allows. 1 or less passes. Hover over a deck in the deck list, or read the result panel, to see one deck's measure and its ERROR, for example “… is 0.47; allowed 2. ERROR for this deck (the measure ÷ the allowed amount) is 0.23”.</td></tr>
<tr><td>TIME</td><td>cycles over all decks, library calls included (section 12)</td></tr>
<tr><td>SIZE</td><td>statements in your own routines (section 3)</td></tr></table>
<p>ERROR is shown to 2 significant digits. A value above 1 that would round to 1.0 is shown as “&gt; 1”. A deck that faults shows the fault instead of an ERROR figure. Most jobs set no limit on TIME or SIZE. Under TIME and SIZE the result panel shows a target: the figures of a good solution the Bureau knows of (not of its own stand-in routine, which is slower). It also shows the limit when the job has one.</p>
<h3>Slots</h3>
<p>Each job has three <b>slots</b>, A, B and C, each holding a separate version of the program. Use the ⋯ menu to copy one slot to another, clear a slot, or restart the deck. Your first accepted version goes into the library. When a different version is accepted later, you can press <i>Pin this version</i> on the result panel to put it in the library instead (section 9).</p>
<h3>Hints</h3>
<p>From job 0.1 on, each job has hints from the senior analyst in its notes. Each hint is more specific than the one before, and the last one describes the method. Hint 2 opens only after hint 1. Opening a hint costs nothing, and hints are not counted in any score.</p>
<h3>Leaving a job for later</h3>
<p>Every job is open from the start, so nothing has to be finished before you move on. If you are stuck, use the link under the last hint to go to the next job, or pick any job on the job board. Where a later job calls a routine from a job you have not solved, the Bureau's own routine stands in for yours. You can come back to any job at any time.</p>
<h3>The job board</h3>
<p>◂ Jobs opens the job board, which lists every chapter and its jobs. All of them can be opened. The outlined job is the next one in order: the first job you have not solved, leaving aside the optional jobs marked ★. The jobs build on each other, so that order is the easiest one.</p>
<h3>The Menu</h3>
<p>The Menu, top right, holds <i>Manual</i> (this manual, also <kbd>F1</kbd>), <i>Keyboard</i> (the list of shortcuts) and <i>Settings</i>:</p>
<table><tr><th>setting</th><th>what it does</th></tr>
<tr><td>Show all controls</td><td>shows every control immediately, instead of waiting for jobs to introduce them. Turning it off returns to the controls of the jobs you have opened.</td></tr>
<tr><td>Guided steps and tips</td><td>shows the step-by-step instructions on the first jobs, and tips after common mistakes. Hints, syntax notes and notes on new controls are not affected.</td></tr>
<tr><td>Sound</td><td>turns sound on or off</td></tr>
<tr><td>Save to file… / Load from file…</td><td>moves your records to another browser or computer</td></tr>
<tr><td>Reset progress…</td><td>deletes all records, after asking</td></tr></table>
<p>Choosing <i>Skip the introduction</i> on the title screen turns on <i>Show all controls</i>, turns off <i>Guided steps and tips</i>, and starts at job 0.1. Your records are saved in this browser automatically.</p>` },
];
export function showManual(app, at) {
  const toc = h('nav', { class: 'toc' });
  const doc = h('div', { class: 'doc' });
  doc.append(h('h1', {}, 'EPSILON order code manual'),
    h('div', { class: 'imprint' }, 'Bureau of Computation · Programming Division · Issue 3'));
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
