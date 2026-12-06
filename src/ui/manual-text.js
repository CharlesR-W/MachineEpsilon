// manual-text.js — the words of the manual (PLAN §2.5); manual.js only lays it out.
//
// Export shape (keep it):
//   export const MANUAL = [{ id, title, html }, …]
//     id     'machine' | 'python' | 'rules', in that order; link targets for showManual(app, id)
//     title  plain text, the part's heading and its entry in the jump list
//     html   trusted HTML for the part's body: <p>, <h3>, <table>, <pre>, <code>, <kbd>.
//            `<span class="c">…</span>` inside a <pre> is a grey comment.
// manual.js appends the keyboard table (from keys.js) to the end of the 'rules' part.
//
// Every claim here was checked by running the engine (src/engine); keep it that way.

const c = (t) => `<span class="c">${t}</span>`;

export const MANUAL = [
  { id: 'machine', title: 'The machine', html: `
<p>A real number has p significant digits: 3 at first, more in later chapters (the board and the Memory header give p). Each operation on reals is worked out exactly, then rounded to p digits; inputs and literals are rounded the same way. A tie goes to the even digit.</p>
<pre>1.23 * 4.56     ${c('# 5.6088 → 5.61')}
7.50 + 100      ${c('# 107.5  → 108')}
1.00 + 0.025    ${c('# 1.025  → 1.02')}</pre>
<p>Integers are exact, within ±10<sup>9</sup>. An integer used with a real becomes a real; a real never becomes an integer.</p>
<p>Every run is repeated in double precision, along the same path. A number's <b>drift</b> is how far it is from its double-precision twin, as a fraction of its size (or of 10<sup>−p</sup> × its array's largest entry, if that is bigger): about 10<sup>−p</sup> after one rounding, near 1 when no digit is right. The Drift view colours memory by it.</p>
<h3>Cycles</h3>
<table>
<tr><td>real <code>+ - *</code>, a comparison involving a real, <code>max(a, b)</code> or <code>min(a, b)</code> of reals</td><td>1</td></tr>
<tr><td>real <code>/</code></td><td>4</td></tr>
<tr><td><code>sqrt</code></td><td>8</td></tr>
<tr><td><code>dot(u, v)</code> or <code>u @ v</code>, n entries</td><td>2n − 1</td></tr>
<tr><td><code>A @ x</code>, m rows, n columns</td><td>m(2n − 1)</td></tr>
<tr><td><code>sum</code>, <code>max</code>, <code>min</code> of n entries</td><td>n − 1 operations</td></tr>
<tr><td>a vector statement, like <code>x[:] = x - t * y</code></td><td>as the loop</td></tr>
<tr><td>a routine you call</td><td>its own cycles, or the cost in the Library tab</td></tr>
<tr><td>integer arithmetic, <code>abs</code>, <code>sign</code>, <code>len</code>, indexing, assignment, swaps, loops, <code>if</code>, calls</td><td>0</td></tr></table>` },

  { id: 'python', title: 'Python on this machine', html: `
<p>You write the body of each routine; the <code>def</code> line is fixed. A number result is returned with <code>return s</code>; an array result is written into the array given for it.</p>
<table>
<tr><td>numbers</td><td><code>k = 3</code> is an integer; <code>t = 3.0</code>, <code>1e-3</code> are reals</td></tr>
<tr><td>built in</td><td><code>abs</code>, <code>sign</code>, <code>sqrt</code>, <code>max(a, b)</code>, <code>min(a, b)</code>, <code>dot(u, v)</code>; <code>//</code> and <code>%</code> on integers</td></tr>
<tr><td>indexing</td><td><code>A[i, j]</code>, <code>v[-1]</code>, <code>v[a:b]</code> (no step), <code>A[i, :]</code>, <code>A[:, j]</code>, <code>A.T</code></td></tr>
<tr><td>sizes</td><td>none predefined: <code>n = len(v)</code>, <code>len(A)</code> (rows), <code>m, n = A.shape</code></td></tr>
<tr><td>vectors</td><td><code>y[:] = A @ x</code>, <code>x[:] = 0</code>, <code>x += t * y</code>, <code>u @ v</code></td></tr>
<tr><td>reductions</td><td>left to right: <code>sum(v)</code>, <code>max(v)</code>, <code>min(v)</code>, <code>sum(a * b for a, b in zip(u, v))</code></td></tr>
<tr><td>comprehensions</td><td><code>x[:] = [b[i] / d[i] for i in range(n)]</code></td></tr>
<tr><td>loops</td><td><code>range</code>, <code>for x in v</code>, <code>enumerate</code>, <code>zip</code> (equal lengths), <code>while</code>, <code>break</code>, <code>continue</code></td></tr>
<tr><td>swaps</td><td><code>a, b = b, a</code>; <code>A[k, :], A[q, :] = A[q, :], A[k, :]</code> exchanges rows</td></tr>
<tr><td>calls</td><td><code>backsolve(U, b, x)</code>, <code>c, s = turn(x, y, k)</code>: see the Library tab</td></tr>
<tr><td><code>acc</code></td><td>where a job has it: a register of 2p digits, starting at 0. A statement that assigns to <code>acc</code>, like <code>acc += a * b</code>, is worked out to 2p digits; <code>acc</code> read anywhere else is rounded to p.</td></tr></table>
<h3>Differences from Python</h3>
<ul>
<li>No new arrays: use the ones on the <code>def</code> line. A variable holds one number: copy an array with <code>x[:] = y</code>, and store a comprehension into a slice or reduce it.</li>
<li>A call to a library routine is a statement of its own: <code>c, s = turn(x, y, k)</code>, then use <code>c</code> and <code>s</code>.</li>
<li><code>/</code> always gives a real. There is no <code>int()</code> or <code>round()</code>, so indices are worked out with integers.</li>
<li>An index or slice bound past the end is a fault, not clamped.</li>
<li>A condition is a comparison, <code>if x != 0:</code>, not <code>if x:</code>. Join comparisons with <code>and</code>: <code>0 &lt;= i and i &lt; n</code>.</li>
<li>No <code>u * v</code> of vectors: <code>dot(u, v)</code> sums the products, a comprehension keeps them. No <code>v + 1</code> in an expression: <code>v += 1</code> works. No matrix <code>@</code> matrix, no <code>**</code> (<code>x * x</code>). <code>sign(0)</code> is 1.</li>
<li>One statement per line. No strings, <code>print</code>, <code>def</code>, <code>import</code>, <code>try</code> or <code>True</code>.</li>
</ul>` },

  { id: 'rules', title: 'Rules and scoring', html: `
<p>These hold for every job unless its card says otherwise.</p>
<ul>
<li>The inputs are as the card describes. In an acceptance rule, <code>A</code>, <code>b</code> and the like are the inputs as loaded into memory.</li>
<li>Any method that passes is accepted.</li>
<li>Results are checked in ordinary double precision.</li>
<li>Writing to an array the routine may not change does not compile.</li>
</ul>
<table>
<tr><td>TIME</td><td>cycles over all tests, including those spent in routines you call</td></tr>
<tr><td>SIZE</td><td>statements, not counting comments, <code>else:</code>, <code>pass</code> or a final top-level <code>return</code> of variables</td></tr>
<tr><td>ERROR</td><td>the worst test's error ÷ the error allowed; 1 or less is within tolerance</td></tr></table>
<p>A job is accepted when every test passes and TIME and SIZE are within any limits on the card. A test fails on a fault, an error over 1, or a per-test limit stated on the card. Run stops at the first test that fails.</p>
<p>The first accepted version of a routine goes into your library; later jobs that call it spend its cycles and inherit its errors. To put a later version there, press Use in library. Until you solve a job, later jobs use the Bureau's routine for it.</p>
<p>Click a line number to set a breakpoint. While paused, Try evaluates what you type, like <code>v[0]</code>, in the test on screen. Run always starts from fresh inputs, so changes made in Try do not count.</p>` },
];
