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
<p>A real number has p significant digits: 3 at first, more in later chapters (the board and the Memory header give p). Each operation on reals is worked out exactly, then rounded to p digits. A tie goes to the even digit.</p>
<pre>1.23 * 4.56     ${c('# 5.6088 → 5.61')}
7.50 + 100      ${c('# 107.5  → 108')}
1.00 + 0.025    ${c('# 1.025  → 1.02')}</pre>
<p>Integers are exact, within ±10<sup>9</sup>. An integer used with a real becomes a real; a real never becomes an integer.</p>
<p>Every run is repeated in double precision, along the same path. A number's <b>drift</b> is how far it is from its double-precision twin, as a fraction of its size: about 10<sup>−p</sup> after one rounding, near 1 when no digit is right. The Drift view colours memory by it.</p>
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
<p>You write the body of each routine; the <code>def</code> line is fixed. What there is:</p>
<table>
<tr><td>numbers</td><td><code>k = 3</code> is an integer; <code>t = 3.0</code>, <code>1e-3</code> are reals</td></tr>
<tr><td>built in</td><td><code>abs</code>, <code>sign</code>, <code>sqrt</code>, <code>max(a, b)</code>, <code>min(a, b)</code>, <code>dot(u, v)</code>; <code>//</code> and <code>%</code> on integers</td></tr>
<tr><td>indexing</td><td><code>A[i, j]</code>, <code>v[-1]</code>, <code>v[a:b]</code>, <code>A[i, :]</code>, <code>A[:, j]</code>, <code>A.T</code></td></tr>
<tr><td>sizes</td><td><code>len(v)</code>, <code>len(A)</code> (rows), <code>m, n = A.shape</code></td></tr>
<tr><td>vectors</td><td><code>y[:] = A @ x</code>, <code>x[:] = 0</code>, <code>x += t * y</code>, <code>u @ v</code></td></tr>
<tr><td>reductions</td><td><code>sum(v)</code>, <code>max(v)</code>, <code>min(v)</code>, <code>sum(a * b for a, b in zip(u, v))</code></td></tr>
<tr><td>comprehensions</td><td><code>x[:] = [b[i] / d[i] for i in range(n)]</code></td></tr>
<tr><td>loops</td><td><code>range</code>, <code>for x in v</code>, <code>enumerate</code>, <code>zip</code>, <code>while</code>, <code>break</code>, <code>continue</code></td></tr>
<tr><td>swaps</td><td><code>a, b = b, a</code>; <code>A[k, :], A[q, :] = A[q, :], A[k, :]</code> exchanges rows</td></tr>
<tr><td>calls</td><td><code>backsolve(U, b, x)</code>, <code>t = norm(v)</code>: see the Library tab</td></tr>
<tr><td><code>acc</code></td><td>where a job has it: a register of 2p digits. <code>acc += a * b</code> keeps the product and the sum to 2p digits; <code>acc</code> read anywhere else is rounded to p.</td></tr></table>
<h3>Differences from Python</h3>
<ul>
<li>No new arrays: use the ones on the <code>def</code> line. A variable holds one number, so <code>x = y</code> with arrays is <code>x[:] = y</code>, and a comprehension goes into a slice or a reduction.</li>
<li>A call to a library routine is a statement of its own: <code>t = norm(v)</code>, then use <code>t</code>.</li>
<li><code>/</code> always gives a real. There is no <code>int()</code> or <code>round()</code>, so indices are worked out with integers.</li>
<li>An index or slice bound past the end is a fault, not clamped.</li>
<li>A condition is a comparison: <code>if x != 0:</code>, not <code>if x:</code>.</li>
<li>No <code>u * v</code> of vectors (use <code>dot</code>), no vector + number, no matrix <code>@</code> matrix, no <code>**</code> (<code>x * x</code>). <code>sign(0)</code> is 1.</li>
<li>One statement per line. No strings, <code>print</code>, <code>def</code>, <code>import</code>, <code>try</code> or <code>True</code>.</li>
</ul>` },

  { id: 'rules', title: 'Rules and scoring', html: `
<p>These hold for every job unless its card says otherwise.</p>
<ul>
<li>The inputs are as the card describes. In an acceptance rule, <code>A</code>, <code>b</code> and the like are the inputs as sent.</li>
<li>Any method that passes is accepted.</li>
<li>Results are checked in ordinary double precision against the inputs.</li>
<li>Writing to an array the routine may not change does not compile.</li>
</ul>
<table>
<tr><td>TIME</td><td>cycles over all tests, including those spent in routines you call</td></tr>
<tr><td>SIZE</td><td>statements, not counting comments, <code>else:</code>, <code>pass</code> or a final <code>return</code></td></tr>
<tr><td>ERROR</td><td>the worst test's error ÷ the error allowed; 1 or less is within tolerance</td></tr></table>
<p>A job is accepted when every test passes and TIME and SIZE are within any limits on the card. A test fails on a fault, an error over 1, or a limit of its own the card states.</p>
<p>The first accepted version goes into your library; later jobs that call it spend its cycles and inherit its errors. Until you solve a job, the Bureau's routine stands in.</p>
<p>Click a line number to set a breakpoint. While paused, Try runs one statement in the paused test; only a fresh Run grades the job.</p>` },
];
