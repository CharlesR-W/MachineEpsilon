// manual-text.js — the words of the manual (PLAN §2.5). PLACEHOLDER: the text agent (step E)
// replaces the contents of MANUAL; manual.js only lays it out.
//
// Export shape (keep it):
//   export const MANUAL = [{ id, title, html }, …]
//     id     'machine' | 'python' | 'rules', in that order; link targets for showManual(app, id)
//     title  plain text, the part's heading and its entry in the jump list
//     html   trusted HTML for the part's body: <p>, <h3>, <table>, <pre>, <code>, <kbd>.
//            `<span class="c">…</span>` inside a <pre> is a grey comment.
// manual.js appends the keyboard table (from keys.js) to the end of the 'rules' part.

const c = (t) => `<span class="c">${t}</span>`;

export const MANUAL = [
  { id: 'machine', title: 'The machine', html: `
<p>Every real number has p significant decimal digits: 3 in the first chapters, more later. The board shows p for each chapter. Each +, −, ×, ÷ and <code>sqrt</code> is computed exactly and then rounded to the nearest p-digit number; a tie goes to the even last digit.</p>
<pre>1.23 × 4.56  = 5.6088  → 5.61
1.00 + 0.005 = 1.005   → 1.00   ${c('tie: 1.00 has the even last digit')}</pre>
<p>Integers are exact, between −10<sup>9</sup> and 10<sup>9</sup>. An integer becomes a real when it meets one; a real never becomes an integer.</p>
<h3>Drift</h3>
<p>The game runs your program a second time without rounding. A number's <b>drift</b> is how far its machine value is from that unrounded value, relative to its size. About 10<sup>−p</sup> is one rounding; near 1, no digit can be trusted. The Drift view colours memory by it.</p>
<h3>Cost</h3>
<table><tr><th>operation</th><th>cycles</th></tr>
<tr><td>real + − ×, a comparison involving a real</td><td>1</td></tr>
<tr><td>real ÷</td><td>4</td></tr>
<tr><td><code>sqrt</code></td><td>8</td></tr>
<tr><td><code>dot(u, v)</code>, <code>u @ v</code> on n entries</td><td>2n − 1</td></tr>
<tr><td>whole-vector statements, <code>sum</code>, <code>A @ x</code></td><td>what the loop would cost</td></tr>
<tr><td>integer work, indexing, loops, calls</td><td>0</td></tr></table>` },

  { id: 'python', title: 'Python on this machine', html: `
<p>You write the body of each routine in Python. The <code>def</code> line above the editor is fixed by the job.</p>
<table><tr><th>what</th><th>forms</th></tr>
<tr><td>numbers</td><td><code>k = 3</code> (integer), <code>t = 0.5</code> (real)</td></tr>
<tr><td>arithmetic</td><td><code>+ - * /</code>, <code>//</code> and <code>%</code> on integers, <code>abs</code>, <code>sign</code>, <code>max</code>, <code>min</code>, <code>sqrt</code></td></tr>
<tr><td>arrays</td><td><code>v[i]</code>, <code>A[i, j]</code>, <code>v[-1]</code>, slices <code>v[a:b]</code>, <code>A[i, :]</code>, <code>A.T</code></td></tr>
<tr><td>sizes</td><td><code>len(v)</code>, <code>len(A)</code> (rows), <code>m, n = A.shape</code></td></tr>
<tr><td>vectors</td><td><code>y[:] = A @ x</code>, <code>dot(x, y)</code>, <code>x[:] = [b[i] / d[i] for i in range(n)]</code>, <code>sum(…)</code></td></tr>
<tr><td>loops</td><td><code>for i in range(n):</code>, <code>for x in v:</code>, <code>enumerate</code>, <code>zip</code>, <code>while</code>, <code>break</code>, <code>continue</code></td></tr>
<tr><td>choice</td><td><code>if</code>, <code>elif</code>, <code>else</code>, <code>and</code>, <code>or</code>, <code>not</code></td></tr>
<tr><td>calls</td><td><code>s = total(v)</code> on its own line; library routines are listed in the Library tab</td></tr></table>
<h3>Differences from Python</h3>
<table>
<tr><td>no new arrays</td><td>use the arrays on the <code>def</code> line; <code>[0] * n</code> and <code>np.zeros</code> do not exist</td></tr>
<tr><td>no <code>int()</code>, <code>round()</code>, <code>**</code></td><td>write <code>x * x</code>; count with an integer</td></tr>
<tr><td>out of range</td><td>an index or slice bound past the end is a fault, not clamped</td></tr>
<tr><td>conditions</td><td>must be comparisons: <code>if x != 0:</code>, not <code>if x:</code></td></tr>
<tr><td>not available</td><td>strings, <code>print</code>, <code>def</code>, <code>class</code>, <code>import</code>, <code>lambda</code>, <code>try</code></td></tr></table>` },

  { id: 'rules', title: 'Rules and scoring', html: `
<p>These hold for every job; a card says only what differs.</p>
<ul>
<li>The inputs are as described. In an acceptance rule, <code>A</code> and <code>b</code> are the inputs as sent.</li>
<li>Any method that passes is accepted.</li>
<li>An array not listed as changed is read-only; writing to it is a fault. A program cannot create arrays.</li>
<li>Results are checked in ordinary double precision against the inputs as loaded.</li>
<li>ERROR is the measure ÷ the tolerance. ERROR ≤ 1 meets the numerical tolerance.</li>
<li>TIME is cycles summed over all tests, library calls included. SIZE is the number of statements.</li>
</ul>
<p>Each job has three slots, A, B and C, for separate versions. An accepted routine goes into your library, and later jobs can call it. Any job can be opened at any time; where your routine is missing, the Bureau's own stands in.</p>` },
];
