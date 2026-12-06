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
<p>This rule, round to nearest with ties to even, is the only rounding the machine does. It never chops digits off. The same rule applies to <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code> and <code>sqrt</code>, to a number read from a deck, to a literal in your program, and to an integer converted to a real.</p>
<p>Reals are always shown with all p digits, so <code>1.20</code> means the stored number is 1.20. Reals range in size from 1.00 × 10<sup>−300</sup> to 9.99 × 10<sup>300</sup> (with p = 3). A result whose size rounds to 10<sup>301</sup> or more stops the machine with an <i>overflow</i> fault. A nonzero result that rounds to less than 10<sup>−300</sup> is replaced by zero.</p>
<h3>Integers</h3>
<p>Integers are exact, and integer arithmetic costs no cycles. Use them for indices, counters and sizes. An integer, and every intermediate result of integer arithmetic, must stay between −10<sup>9</sup> and 10<sup>9</sup>. A value outside that range stops the machine with an <i>integer overflow</i> fault.</p>
<p>An integer becomes a real when it meets one (section 5), but a real never becomes an integer. The order code has no <code>int</code>, <code>round</code> or <code>floor</code>. A real used where a whole number is required (an index, a slice bound, a <code>range</code> argument, an operand of <code>//</code> or <code>%</code>, an entry of an integer array) is a <i>type</i> fault, even when its value is whole, such as 2.00. To get the whole part of a real t from 0 up to, but not including, 10<sup>p</sup> (1000 with p = 3), count up to it with an integer:</p>
<pre>k = 0
while k + 1 &lt;= t:    ${c('comparing an integer with a real costs 1 cycle')}
    k = k + 1        ${c('with t = 2.75: k ends at 2')}</pre>
<p>From 10<sup>p</sup> up this count goes wrong: <code>k + 1</code> then has more than p digits and is rounded when it is compared with t (section 5), so with p = 3 and t = 1000 the loop stops at 1005.</p>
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
<p>The order code reads like Python, with arrays indexed like NumPy's (<code>A[i, j]</code>), cut down to what the machine does. It has integers, reals, the job's arrays, and the statements in sections 4 to 11. It has no strings, lists or modules, and the job declares every routine. Indices count from 0. The table at the end of this section lists the Python habits that run differently here or are rejected.</p>
<pre>def total(v):        # given: n = len(v); returns s
s = 0                ${c('line 1')}
for i in range(n):
    s = s + v[i]     ${c('indented: inside the for')}
return s             ${c('not indented: runs once, after the loop')}</pre>
<h3>The def line</h3>
<p>Each job names the routines you write. Above the editor is a read-only <b>def line</b>, such as <code>def total(v):</code> in the example above, generated from the job. You write only the body below it. Line 1 is the first line of the body. The def line is not part of your program: it is not saved and not counted in SIZE. When a job has more than one routine, each has its own tab.</p>
<p>The def line lists the routine's parameters: every array it can use, and any number passed in, such as <code>k</code> in <code>def turn(x, y, k: int):</code>. <code>: int</code> marks an integer parameter or an integer array. The note after the def line says the rest:</p>
<table><tr><th>note</th><th>meaning</th></tr>
<tr><td><code>given: n = len(b)</code></td><td>a dimension: n is already set to the number of entries of b before your routine starts. Do not type this line. <code>m = len(A)</code> is the number of rows of A, and <code>n = columns of A</code> the number of columns. A bare name, as in <code>given: n = len(b), m</code>, is a dimension set by the deck. Dimensions are integers you can read but not assign to.</td></tr>
<tr><td><code>changes A, b</code></td><td>A and b are loaded by the deck, and your routine may overwrite them</td></tr>
<tr><td><code>writes x</code></td><td>x is a result, read by the acceptance check. It is not cleared before your routine runs and may hold old numbers, so write every entry.</td></tr>
<tr><td><code>scratch w</code></td><td>working space for your routine. It is not cleared either: store into an entry before you read it.</td></tr>
<tr><td><code>returns s</code></td><td>the routine hands back a number with <code>return s</code> (below)</td></tr></table>
<p>An array that the note does not name is loaded by the deck, and your routine may only read it.</p>
<h3>Results</h3>
<p>A routine whose note says <code>returns s</code> hands back its result with <code>return</code> and the value, usually as its last line: <code>return s</code>. <code>returns c, s</code> means two results: <code>return c, s</code>. If the routine reaches its last line without returning, the machine stops with an <i>unassigned</i> fault. Another routine gets the results by calling it on a line of its own: <code>s = total(v)</code> (section 9). While the routine runs, its result does not exist yet. If its last line is <code>return s</code>, memory shows the current value of s as a provisional result, tagged <i>result so far</i> (section 14). The value that counts is the one returned.</p>
<h3>Lines and blocks</h3>
<p>Write one statement per line, and fit each statement on one line. A <code>#</code> starts a comment, which runs to the end of the line.</p>
<p>A <code>for</code>, <code>while</code>, <code>if</code>, <code>elif</code> or <code>else</code> line ends with a colon. The lines below it that are indented further belong to it, all by the same amount. The block ends at the first line indented less. A block needs at least one statement; <code>pass</code> is a statement that does nothing. The body's first line may start in any column, and every line outside a block must start in that same column.</p>
<p><b>SIZE</b> is the number of statements in your routines. Each assignment, swap, call, <code>for</code>, <code>while</code>, <code>if</code>, <code>elif</code>, <code>break</code>, <code>continue</code> and <code>return</code> counts as 1. These count as 0: an <code>else:</code> line, <code>pass</code>, a blank line, a comment, and a <code>return</code> that is the routine's last line, outside any block, and returns only variable names (such as <code>return s</code> above).</p>
<h3>Differences from Python</h3>
<table><tr><th>Python or NumPy</th><th>the order code</th></tr>
<tr><th colspan="2">Runs, with a different result</th></tr>
<tr><td>integers have no size limit</td><td>integers stay within ±10<sup>9</sup> (<i>integer overflow</i> fault)</td></tr>
<tr><td>floats are binary, about 16 digits</td><td>reals are decimals with p digits, every result rounded (section 1)</td></tr>
<tr><td><code>np.sign(0)</code> is 0</td><td><code>sign(0)</code> is 1</td></tr>
<tr><td><code>//</code> and <code>%</code> work on floats</td><td>integers only (<i>type</i> fault on a real)</td></tr>
<tr><td>slice bounds past the end are clamped</td><td><i>index</i> fault</td></tr>
<tr><td><code>A[0, :], A[1, :] = A[1, :], A[0, :]</code> leaves both rows equal</td><td>exchanges the rows</td></tr>
<tr><td><code>i, x[i] = x[i], i</code> stores i first, then writes x at the new i</td><td>both addresses are taken before anything is stored</td></tr>
<tr><td>any value can be a condition</td><td>a condition is a comparison</td></tr>
<tr><th colspan="2">Rejected, with what to write instead</th></tr>
<tr><td><code>x[-1]</code></td><td><code>x[len(x) - 1]</code>; a negative index is an <i>index</i> fault when it runs</td></tr>
<tr><td><code>x[:-1]</code></td><td><code>x[:len(x) - 1]</code>; also an <i>index</i> fault when it runs</td></tr>
<tr><td><code>x = y</code>, <code>x = 0</code> (x an array)</td><td><code>x[:] = y</code>, <code>x[:] = 0</code> (vector unit), or one entry at a time</td></tr>
<tr><td><code>y = x</code> (x an array, y a variable)</td><td>a variable holds one number; <code>z[:] = x</code> copies x into the array z</td></tr>
<tr><td><code>x, y = y, x</code> (arrays)</td><td><code>x[:], y[:] = y[:], x[:]</code></td></tr>
<tr><td><code>[0] * n</code>, <code>[1, 2]</code>, <code>np.zeros(n)</code>, <code>np.array(…)</code></td><td>arrays cannot be created; use the def line's arrays, scratch included</td></tr>
<tr><td><code>A[i][j]</code></td><td><code>A[i, j]</code></td></tr>
<tr><td><code>A[i]</code> (A a matrix)</td><td><code>A[i, j]</code>, or <code>A[i, :]</code> for row i (vector unit)</td></tr>
<tr><td><code>x[a:b:c]</code>, <code>x[::-1]</code></td><td>slices have no step: write a loop</td></tr>
<tr><td><code>x ** 2</code>, <code>x ^ 2</code>, <code>pow(x, 2)</code></td><td><code>x * x</code></td></tr>
<tr><td><code>A @ x</code></td><td>write the loop</td></tr>
<tr><td><code>w[:] = v + 1</code> (vector plus number)</td><td>a loop: <code>w[i] = v[i] + 1</code>; or <code>v[:] += 1</code> to change v itself</td></tr>
<tr><td><code>a &lt; b &lt; c</code></td><td><code>a &lt; b and b &lt; c</code></td></tr>
<tr><td><code>if x:</code>, <code>while k:</code></td><td><code>if x != 0:</code></td></tr>
<tr><td><code>True</code>, <code>False</code>, <code>None</code></td><td>a comparison; truth values cannot be stored</td></tr>
<tr><td><code>else if</code></td><td><code>elif</code></td></tr>
<tr><td><code>for x in v:</code>, <code>enumerate</code>, <code>zip</code></td><td><code>for i in range(len(v)):</code>, then <code>v[i]</code></td></tr>
<tr><td><code>for … else</code>, <code>while … else</code></td><td>not available</td></tr>
<tr><td><code>a, b = 1, 2</code>; <code>a = b = 0</code></td><td>one assignment per line (two targets only in a swap or for a call's results)</td></tr>
<tr><td><code>k //= 2</code>, <code>k %= 2</code>, <code>x **= 2</code></td><td><code>k = k // 2</code>, <code>k = k % 2</code>, <code>x = x * x</code></td></tr>
<tr><td><code>int(x)</code>, <code>float(k)</code>, <code>round(x)</code></td><td>an integer becomes a real when combined with a real; a real never becomes an integer</td></tr>
<tr><td><code>sum(v)</code>, <code>max(v)</code>, <code>min(a, b, c)</code></td><td>a loop; <code>max</code> and <code>min</code> take exactly two numbers</td></tr>
<tr><td><code>x.shape</code>, <code>np.dot(u, v)</code>, <code>math.sqrt(x)</code></td><td><code>len(x)</code> or n, <code>dot(u, v)</code>, <code>sqrt(x)</code></td></tr>
<tr><td><code>print(s)</code></td><td>memory shows every variable and array as the program runs</td></tr>
<tr><td>strings</td><td>not available</td></tr>
<tr><td><code>def</code>, <code>class</code>, <code>import</code>, <code>from</code>, <code>lambda</code>, <code>global</code>, <code>try</code>, <code>with</code>, <code>assert</code>, <code>del</code>, <code>yield</code>, <code>raise</code>, <code>is</code></td><td>not available</td></tr>
<tr><td><code>;</code>, <code>\\</code> at the end of a line, a bracket left open at the end of a line</td><td>one statement per line, on one line</td></tr>
<tr><td><code>if x &gt; 0: y = 1</code></td><td>put the block on the next line, indented</td></tr>
<tr><td><code>return</code> with no value where the note says <code>returns s</code></td><td><code>return s</code></td></tr>
<tr><td><code>return x</code> in a routine that returns nothing</td><td><code>return</code>; its results are in the arrays it writes</td></tr>
<tr><td><code>y = 2 * f(x)</code>, <code>f(x)</code> with its results unused</td><td><code>t = f(x)</code> on its own line, then <code>y = 2 * t</code></td></tr>
<tr><td><code>f(x=1)</code></td><td>arguments in the order of the def line</td></tr>
<tr><td><code>div(a, b)</code>, <code>mod(a, b)</code> (the earlier order code)</td><td><code>a // b</code>, <code>a % b</code></td></tr></table>
<p>Every rejected form is a compile error whose message says what to write, except negative indices and <code>//</code> or <code>%</code> on a real, which are faults when they run.</p>` },

  { id: 'names', title: '4. Variables and assignment', html: `
<pre>s = 0                      ${c('s is now an integer')}
s = s + b[0]               ${c('s is now a real')}
s += b[1]                  ${c('the same as s = s + b[1]')}
x[0], x[1] = x[1], x[0]    ${c('exchanges x[0] and x[1]')}</pre>
<p>A name is made of letters, digits and <code>_</code>, and starts with a letter or <code>_</code>. Capitals and small letters are different: <code>A</code> and <code>a</code> are two names. These cannot be names of variables: the words of the order code (<code>if elif else while for in break continue pass return and or not</code>), Python words it does not use (such as <code>def</code>, <code>lambda</code>, <code>True</code>, <code>None</code>), the functions of section 8, <code>range</code>, <code>acc</code>, and the names of routines the job lets you call.</p>
<p>The parameters in the def line already exist. The dimensions (<code>n</code>, <code>m</code>, …) are integers that you can read but not assign to. Any other name becomes a variable of the routine the first time you assign to it. You do not declare variables. A variable is local to one call of the routine. It holds one number, never an array: an integer or a real, whichever was stored in it last. Reading a variable before any value has been stored in it stops the machine with an <i>unassigned</i> fault, so set totals and counters (for example <code>s = 0</code>) before a loop adds to them.</p>
<p>Assignment is <code>=</code>. Equality comparison is <code>==</code>, and is allowed only in conditions (section 7). The compound forms <code>+=</code>, <code>-=</code>, <code>*=</code> and <code>/=</code> are shorthand: <code>b[i] -= m * b[k]</code> means <code>b[i] = b[i] - m * b[k]</code>, with the index worked out once. There is no <code>//=</code> or <code>%=</code>: write <code>k = k // 2</code>. Write one assignment per line: <code>a = b = 0</code> and <code>a, b = 1, 2</code> are errors.</p>
<p><code>a, b = b, a</code> exchanges two variables or two array entries in one statement. The right side must name the same two things as the left, in the other order. It costs no cycles. Both places are found before anything is stored: with <code>i = 0</code>, <code>i, x[i] = x[i], i</code> writes x[0] (Python would store i first and write x at the new i).</p>` },

  { id: 'arith', title: '5. Arithmetic', html: `
<pre>h = 1 / n          ${c('a real: / always gives a real')}
k = (n + 1) * n    ${c('an integer')}
t = 2 * x[0]       ${c('a real: the integer 2 is converted first')}
q = x[0] * x[0]    ${c('x[0] squared: there is no power operator')}</pre>
<p>The operators are <code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>, <code>//</code>, <code>%</code>, and unary <code>-</code> and <code>+</code>, with Python's precedence: <code>*</code>, <code>/</code>, <code>//</code> and <code>%</code> before <code>+</code> and <code>-</code>. Parentheses group expressions. There is no power operator, so write <code>x * x</code> for x². <code>//</code> and <code>%</code> are the whole-number quotient and remainder of two integers (section 8).</p>
<p>Using <code>+</code>, <code>-</code> or <code>*</code> on two integers gives an integer. <code>/</code> always gives a real, even between two integers: <code>7 / 2</code> is 3.50. When an operation combines an integer and a real, the integer is first converted to a real with p digits. The conversion costs no cycles, but an integer with more than p digits is rounded by the rule of section 1: with p = 3, 1235 becomes 1240. The same happens when an integer is stored in a real array. Nothing converts a real back to an integer (section 1).</p>
<p>Every real operation is rounded as it happens, to the nearest number with p digits (section 1), so the order of operations can change the result: <code>(a + b) + c</code> can differ from <code>a + (b + c)</code>.</p>` },

  { id: 'arrays', title: '6. Arrays', html: `
<pre>for i in range(m):
    y[i] = 0
    for j in range(n):
        y[i] = y[i] + A[i, j] * x[j]</pre>
<p>Vectors and matrices are indexed from 0, as in Python. The first entry of a vector <code>v</code> is <code>v[0]</code> and the last is <code>v[n - 1]</code>, where n = <code>len(v)</code>. A matrix entry is <code>A[i, j]</code>: row i, column j, with rows and columns also counted from 0. Write <code>A[i, j]</code>, not <code>A[i][j]</code>. Indices must be integers; a real index is a <i>type</i> fault, so use <code>//</code> rather than <code>/</code> to work one out. An index outside the array stops the machine with an <i>index</i> fault. A negative index is outside the array too: <code>v[-1]</code> is a fault, and the last entry is <code>v[len(v) - 1]</code>.</p>
<p>Your program cannot create arrays. Every array it can use is in the routine's def line, and memory shows each one. The note after the def line says which arrays the routine may change (section 3). Writing to any other array is a compile error.</p>
<p>Some matrices store only one triangle: <i>lower</i> (entries with i ≥ j) or <i>upper</i> (i ≤ j). Memory draws the other triangle as missing cells. Reading or writing one of them is an <i>index</i> fault.</p>
<p>Integer arrays hold whole numbers only, for example a record of which rows were exchanged. The def line marks them <code>: int</code>, as in <code>def factor(A, p: int):</code>. Storing a real in one is a <i>type</i> fault. An entry of an integer array can be used as an index: <code>x[p[k]]</code>. A record of rows holds row numbers counted from 0, so its entries run from 0 to n − 1.</p>` },

  { id: 'control', title: '7. Loops and conditions', html: `
<h3>for</h3>
<pre>s = 0
for i in range(n):                 ${c('i = 0, 1, …, n − 1')}
    s = s + b[i]
for i in range(n - 1, -1, -1):     ${c('i = n − 1, n − 2, …, 0')}
    x[i] = b[i] / U[i, i]</pre>
<p>A <code>for</code> loop counts with <code>range</code>, as in Python. <code>range(stop)</code> gives 0, 1, …, stop − 1. <code>range(start, stop)</code> starts at start instead. <code>range(start, stop, step)</code> goes up or down in steps of step and stops before reaching stop, so <code>range(n - 1, -1, -1)</code> counts down from n − 1 to 0. The arguments are integers, worked out once when the loop starts; a step of 0 is a <i>type</i> fault. If the range is empty (for example <code>range(0)</code> or <code>range(4, 3)</code>), the body does not run at all. Each pass sets the loop variable to the next value, so assigning to it inside the body does not change which passes run. After the loop, the variable keeps the last value it was given. A <code>for</code> loop can only count: to go through a vector, write <code>for i in range(len(v)):</code> and use <code>v[i]</code>.</p>
<h3>while</h3>
<pre>k = 0
while abs(b[0]) > 1.0 and k < 100:
    b[0] = b[0] / 2
    k = k + 1</pre>
<p>The body repeats while the condition is true. The condition is tested before each pass. A counter like <code>k</code> above stops the loop if the condition never becomes false.</p>
<h3>if, elif, else</h3>
<pre>if b[0] == 0:
    c = 0
elif b[0] > 0:
    c = 1
else:
    c = -1</pre>
<p>Each <code>elif</code> condition is tested only if the conditions above it were false. The <code>else:</code> block runs when none was true. Write <code>elif</code>, not <code>else if</code>. To exchange two values, as when two rows change places, write <code>a, b = b, a</code> (section 4).</p>
<h3>Conditions</h3>
<p>The comparisons are <code>&lt;</code>, <code>&lt;=</code>, <code>&gt;</code>, <code>&gt;=</code>, <code>==</code> and <code>!=</code>. Join conditions with <code>and</code>, <code>or</code> and <code>not</code>. The right side of <code>and</code> or <code>or</code> is not evaluated when the left side already decides the result. Comparisons cannot be chained: write <code>a &lt; b and b &lt; c</code>. A condition must be a comparison: write <code>if x != 0:</code>, not <code>if x:</code>. A comparison can appear only in an <code>if</code>, <code>elif</code> or <code>while</code> (or on the immediate line, which prints true or false). It cannot be stored or used as a number, and there is no <code>True</code> or <code>False</code>. Comparisons use machine values. A comparison involving a real costs 1 cycle.</p>
<h3>break, continue, pass and return</h3>
<p><code>break</code> leaves the innermost loop. <code>continue</code> goes straight to the next pass of the innermost loop. <code>pass</code> does nothing; use it for a block that has nothing to do. <code>return</code> leaves the routine at once, even from inside a loop. In a routine that returns results it gives them, as in <code>return s</code> (section 3). In a routine that returns nothing it is written alone, and a routine without results also ends after its last line.</p>` },

  { id: 'builtins', title: '8. Functions', html: `
<pre>r = sqrt(x[0] * x[0] + x[1] * x[1])
s = sign(x[0]) * r
big = max(abs(A[0, 0]), abs(A[1, 0]))
k = len(x)            ${c('the same as n here')}
h = k // 2            ${c('with k = 7: 3')}
odd = k % 2           ${c('with k = 7: 1')}</pre>
<table><tr><th>function or operator</th><th>value</th><th>cycles</th></tr>
<tr><td><code>sqrt(x)</code></td><td>square root, rounded to p digits. A negative x is a fault.</td><td>8</td></tr>
<tr><td><code>abs(x)</code></td><td>size of x, without its sign</td><td>0</td></tr>
<tr><td><code>sign(x)</code></td><td>the integer 1 if x ≥ 0, −1 if x &lt; 0. <code>sign(0)</code> is 1.</td><td>0</td></tr>
<tr><td><code>max(a, b)</code>, <code>min(a, b)</code></td><td>the larger or smaller of a and b, by machine value</td><td>1 if either is real, else 0</td></tr>
<tr><td><code>len(v)</code></td><td>the number of entries of a vector, or the number of rows of a matrix. With the vector unit, also of a slice such as <code>A[i, :]</code>.</td><td>0</td></tr>
<tr><td><code>a // b</code></td><td>integer quotient, rounded down, as in Python: <code>7 // 2</code> is 3, <code>-7 // 2</code> is −4. Integers only; a real is a <i>type</i> fault and b = 0 is a <i>division by zero</i> fault.</td><td>0</td></tr>
<tr><td><code>a % b</code></td><td>remainder, with the sign of b: <code>7 % 2</code> is 1, <code>-7 % 2</code> is 1. Always a = b × (a // b) + a % b.</td><td>0</td></tr>
<tr><td><code>dot(u, v)</code></td><td>u[0] × v[0] + … + u[n − 1] × v[n − 1], added left to right with p digits. Needs the vector unit (section 10).</td><td>2n − 1 (0 for empty vectors)</td></tr></table>
<p>Functions give a value inside an expression. They cannot be used as statements on their own. <code>max</code> and <code>min</code> take exactly two numbers. Python's other functions are not available (section 3 lists what to write instead). If a job disables a function, its card says so.</p>` },

  { id: 'calls', title: '9. Calling routines', html: `
<pre>matvec(A, v, w)      ${c('returns nothing: w now holds A times v')}
lam = inner(v, w)    ${c('returns one result, stored in lam')}
return lam</pre>
<p>A call is a statement on its own line: the routine's name, then its arguments in the order of its def line. A routine that returns nothing passes back its work in the arrays it writes, as <code>matvec</code> writes <code>w</code> above. A routine that returns results must be called with one variable for each result on the left: <code>s = inner(x, y)</code>, or <code>c, s = turn(x, y, k)</code> for two, in the order of its <code>returns</code> note. The variables are assigned when the routine returns. A call cannot be part of a larger expression: write <code>t = inner(x, y)</code>, then <code>y = 2 * t</code>.</p>
<ul>
<li>Arrays are passed by reference: the routine works on your array itself, and passing it costs no cycles. With the vector unit you may also pass part of an array, such as a row, a column or a block (section 10).</li>
<li>A number parameter, such as <code>k</code> in <code>turn(x, y, k: int)</code>, is passed by value. Any expression is allowed. Passing a real to an <code>int</code> parameter is a <i>type</i> fault.</li>
<li>The variables that receive results must be plain variable names, not array entries: write <code>t = inner(x, y)</code>, then <code>v[i] = t</code>.</li>
<li>The called routine's dimensions (its <code>n</code> and so on) come from the shapes of the arrays you pass. Shapes that do not agree are a <i>shape</i> fault.</li>
<li>A routine may not call itself, directly or through another routine. Calls may be nested at most 32 deep.</li></ul>
<h3>The library</h3>
<p>When a job is accepted, its routines go into your library under their own names. A later job's card lists the library routines it may call, under <i>You may call</i>. Click a name to read that routine. A library call runs the source you wrote, with the current job's number of digits. Its cycles count towards this job's TIME and its rounding towards this job's ERROR, so a slow or inaccurate routine makes every job that calls it slow or inaccurate too.</p>
<p>The first accepted version of a routine goes into the library automatically. If a different version is accepted later, the result panel offers to <b>pin</b> the new version in its place. Jobs that call the routine are then marked <i>stale</i> on the job board until you run them again.</p>
<p>Until a job is accepted, the Bureau's own routine stands in for yours wherever a later job calls it. The card says so: <i>Bureau routine: you have not solved 1.1 TRIANGLE yet</i>. The Bureau's routine is correct but plain, usually slower than a good one of your own, and you cannot read it. Once your routine is accepted it takes the Bureau's place, and jobs accepted with the Bureau's routine are marked <i>stale</i> until you run them again.</p>` },

  { id: 'vector', title: '10. The vector unit', feature: 'vector', html: `
<pre>for i in range(1, n):
    m = A[i, 0] / A[0, 0]
    A[i, :] -= m * A[0, :]               ${c('replaces a loop over j in range(n)')}
s = dot(A[n - 1, :n - 1], x[:n - 1])</pre>
<p>Machines have the vector unit from Chapter 2. It lets one statement work on part of an array. It makes programs shorter (SIZE). It does not make them faster (TIME): each entry costs the same cycles as in the loop it replaces.</p>
<h3>Slices</h3>
<pre>v[a:b]         ${c('entries a, a + 1, …, b − 1 of v')}
v[:b], v[a:]   ${c('a is 0 when left out, b is len(v)')}
A[i, a:b]      ${c('part of row i')}
A[a:b, j]      ${c('part of column j')}
A[i, :]        ${c('all of row i')}
A[a:b, c:d]    ${c('a block; allowed only as an argument to a routine')}</pre>
<p>Slices are half-open, as in Python: <code>v[a:b]</code> stops before entry b. Each bound must be an integer from 0 to the length. A bound outside that range is an <i>index</i> fault, even if the slice would be empty; the machine never shortens a slice to fit, as Python does. A negative bound is outside the range too: all but the last entry is <code>v[:len(v) - 1]</code>, not <code>v[:-1]</code>. A slice with b ≤ a is empty. Slices have no step, so <code>v[::-1]</code> is an error. Where a vector is expected, the bare name <code>v</code> means the whole vector. A bare matrix name <code>A</code> is allowed only as an argument to a routine and in <code>len(A)</code>.</p>
<h3>Vector statements</h3>
<pre>x[:] = 0                                 ${c('sets every entry to 0')}
x[:] = b / A[0, 0]                       ${c('lengths must match, or it is a shape fault')}
x -= 0.5 * b                             ${c('changes x in place')}
A[0, :], A[1, :] = A[1, :], A[0, :]      ${c('exchanges rows 0 and 1')}</pre>
<p>The allowed forms are <code>u + v</code>, <code>u - v</code>, <code>s * v</code>, <code>v * s</code>, <code>v / s</code> and <code>-v</code>, where u and v are vectors and s is a number. To store into a whole vector write <code>x[:] = …</code>; <code>x = …</code> with x an array is an error. A compound assignment works on a slice or a bare vector name: <code>x += y</code>, <code>v /= s</code>, <code>x[a:b] += 1.0</code>. Two vectors cannot be multiplied entry by entry; use <code>dot</code> for the dot product. A number cannot be added to a vector (<code>v + 1</code>); use a loop, or <code>v[:] += 1</code> to change v itself. The right side is computed in full before anything is stored, so overlapping slices behave as copies. A swap of two slices exchanges their entries: <code>x[:], y[:] = y[:], x[:]</code> exchanges two vectors. (In NumPy the row swap above would leave both rows equal.)</p>` },

  { id: 'acc', title: '11. The double-length accumulator', feature: 'acc', html: `
<pre>for i in range(m):
    acc = b[i]
    for j in range(n):
        acc -= A[i, j] * x[j]     ${c('each product exact; the sum kept to 2p digits')}
    r[i] = acc                    ${c('rounded to p digits here')}</pre>
<p>Machines have the accumulator from Chapter 3. <code>acc</code> is a register that holds 2p digits. A statement that assigns to <code>acc</code> is computed with 2p digits, so the product of two p-digit numbers is exact. Indices inside such a statement are worked out as usual.</p>
<p>In any other statement, reading <code>acc</code> gives its value rounded to p digits. That rounding costs no cycles and appears on the tape. Each call of a routine has its own <code>acc</code>, which starts at zero. <code>acc</code> cannot be swapped, used as a loop variable, or receive a call's result. It can be passed to a number parameter and returned (<code>return acc</code>); both use it rounded to p digits. Statements that use <code>acc</code> cost the same cycles as ordinary ones.</p>` },

  { id: 'timing', title: '12. Cycles and TIME', html: `
<table><tr><th>operation</th><th>cycles</th></tr>
<tr><td>real + − ×; a comparison, max or min with at least one real in it</td><td>1</td></tr>
<tr><td>real ÷</td><td>4</td></tr>
<tr><td>sqrt</td><td>8</td></tr>
<tr><td><code>dot</code> of two vectors of n entries (section 10)</td><td>2n − 1 (0 for empty vectors)</td></tr>
<tr><td>a statement on whole vectors or slices (section 10)</td><td>what the same loop would cost, entry by entry</td></tr>
<tr><td>integer + − × // %, integer comparisons, max and min of two integers, converting an integer to a real, abs, sign, len, unary −, assignment, swap, indexing, slicing, loops, conditions, calls, return</td><td>0</td></tr>
<tr><td>a Bureau routine supplied with a job</td><td>as stated on the card</td></tr></table>
<p>Nothing else costs a cycle, except a fetch from the drum on the jobs that have one (the last paragraph of this section). Rounding is part of the operation and is not charged separately.</p>
<p><b>TIME</b> is the number of cycles summed over every deck, including the cycles of the library routines your program calls.</p>
<p>Division and square roots are expensive. To divide many numbers by the same d, compute <code>r = 1 / d</code> once and multiply by <code>r</code>: this is faster, but each result is rounded one more time.</p>
<p>Some jobs limit the cycles per deck; the card states the limit, and a deck that goes over it fails. Separately, every deck has a step limit (5 000 000 steps unless the job sets another). A step is one statement, one loop test, one call, or one entry stored into a slice, exchanged by a slice swap or used by <code>dot</code>; <code>pass</code> and a routine's final <code>return s</code> take none. A deck that goes over the step limit is stopped. The usual cause is an endless loop.</p>
<p>On jobs with the <b>drum</b> (the track <i>The drum</i>), every array is kept on a magnetic drum, and the machine computes only with numbers in its fast store of 32 lines. A line is 8 numbers that sit next to each other in one vector or in one row of a matrix. Each vector and each row starts a new line, so a row of 21 numbers fills 3 lines. Reading or writing a number whose line is not in the store costs 100 cycles, which fetch the whole line, and these cycles count in TIME like any others. When the store is full, a fetch sends back the line that has gone longest without use, at no cost. Numbers already in the store, named numbers, counters and integer work cost nothing to reach, as before, but a routine may use at most 16 names. The store is empty at the start of each deck and keeps its lines through every call within the deck; the immediate line does not change it. Each deck of these jobs has an allowance of cycles, stated on the card. A deck over its allowance still runs to its end and then fails; a runaway is stopped after the first statement that takes it past five times its allowance. The job's picture <code>The drum</code> lists the lines in the store, newest first, and counts how often each line has been fetched.</p>` },

  { id: 'faults', title: '13. Faults and compile errors', html: `
<p>A <b>fault</b> stops the deck at once, and the deck fails. The result line shows the fault, the routine and the line. The deck stays loaded as it was when it stopped, so you can look at memory and the tape.</p>
<table><tr><th>fault</th><th>cause</th></tr>
<tr><td>division by zero</td><td>a real divided by zero, or <code>//</code> or <code>%</code> by zero</td></tr>
<tr><td>square root of a negative</td><td><code>sqrt</code> of a negative machine value</td></tr>
<tr><td>overflow</td><td>a real result whose size rounds to 10<sup>301</sup> or more</td></tr>
<tr><td>integer overflow</td><td>an integer result beyond ±10<sup>9</sup></td></tr>
<tr><td>index</td><td>an index or slice bound outside its array, such as <code>v[n]</code>, <code>v[-1]</code> or <code>v[:-1]</code>; or an entry outside a stored triangle</td></tr>
<tr><td>type</td><td>a real used as an index, slice bound or <code>range</code> argument; a <code>range</code> step of 0; <code>//</code> or <code>%</code> on a real; a real stored in an integer array, passed to an <code>int</code> parameter or returned as an integer result</td></tr>
<tr><td>shape</td><td>vectors of different lengths in one statement; call arguments whose shapes do not agree</td></tr>
<tr><td>read-only</td><td>writing to an array the routine may only read</td></tr>
<tr><td>unassigned</td><td>a variable read before it has a value; a routine with results that reached its last line without returning them</td></tr>
<tr><td>cycle limit</td><td>the deck used more cycles than the card allows</td></tr>
<tr><td>step limit</td><td>the deck ran more steps than its step limit, usually because of an endless loop</td></tr>
<tr><td>call depth</td><td>calls nested more than 32 deep</td></tr></table>
<p>A <b>compile error</b> is a mistake in how the program is written, such as a missing colon or an unknown name. Compile errors are found before anything runs. Each is shown under its line, with a caret at the column, and most say how to fix the error. RUN does nothing until every compile error is fixed.</p>` },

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
<p>A routine's result (such as s in <code>returns s</code>) appears in memory once the routine returns it. Until then, memory shows the current value of the variable that the routine's last line returns, tagged <i>result so far</i>. If there is no such variable, or it has no value yet, the result is tagged <i>not returned yet</i>. While a called routine runs, the line above memory shows where it was called from (“in backsolve, called from eliminate line 7”). Click that line to see the caller's variables. When the job has <code>acc</code>, memory shows it too, and the digits label gives its length.</p>
<h3>The tape</h3>
<p>While the machine runs with animation or when you use STEP, the tape prints each real +, −, ×, ÷ and sqrt: the operands, the exact result, the number stored, and the cycles it cost.</p>
<pre>L4  1.23 × 4.56 = 5.6088 → 5.61   1c</pre>
<h3>The immediate line</h3>
<p>The immediate line is under the tape. Type one statement or expression and press Enter. It runs at once, in the paused routine, and costs no cycles. It takes an assignment, a swap, a call with its results assigned (<code>t = inner(x, y)</code>), or an expression, whose value it prints. It does not take loops, <code>if</code> or <code>return</code>. A line that faults changes nothing.</p>
<pre>› A[1, 1] * 3
› t = sqrt(2.0)
› x[0:3]
› len(x)</pre>
<p>Only clean runs are scored. If you change memory or a variable from the immediate line while the machine is paused, RUN still finishes the deck, but then checks it again from its inputs, without animation. Editing the program is different: any edit stops the run, the deck in memory goes back to its inputs, and the result line says <i>Ready</i>.</p>
<h3>The result line and panel</h3>
<p>The result line under the editor is the one place that shows the machine's state: <i>Ready</i>, running, paused, a fault, or why a deck failed. A fresh job is Ready and nothing has run. When every deck passes, the result panel covers memory. It shows the acceptance figures, your routine's outputs for the deck in memory, and <i>Next job ▸</i>.</p>
<p>From Chapter 5, while the machine is paused, the result line also shows what ERROR would be if the routine stopped at that point. It is shown in grey and is not a verdict. For a routine with results, the figure uses their provisional values. If a result has no provisional value yet, the line says it is waiting for that result instead.</p>` },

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
    doc.append(h('h2', { id: 'm-bulletins' }, P.campaign.chapters.some(P.isTrack) ? 'Chapter and track introductions' : 'Chapter introductions'));
    for (const ch of open) doc.append(h('div', { class: 'bulletin' }, h('h3', {}, [`${P.isTrack(ch) ? "Track" : "Chapter"} ${ch.number} · ${ch.title}`, ch.machine, `${ch.precision} significant digits`].filter(Boolean).join(' · ')), h('div', { html: ch.intro })));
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
