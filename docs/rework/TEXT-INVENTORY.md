# Player-facing text inventory

Source snapshot: 4 December 2026. Paths are relative to the repository root; line ranges refer to this snapshot. This is an editorial map, not replacement copy.

The inventory covers all 28 JavaScript modules under `src/`, plus `index.html`. There are **45 campaign jobs with 130 hints**, plus **6 fallback jobs with 8 hints**. `src/engine/API.md` is developer documentation, not loaded by the game, and contributes zero player-facing words.

**Estimated player-facing text: approximately 22,094 words.** This is an authored-occurrence budget: shared text counts once at its source, while independently written duplicates count separately. It includes briefs, chapter bulletins, hints, deck names, acceptance labels/messages, tooltips, UI states, starter comments, manual examples and reachable diagnostics. It excludes HTML markup, interpolation expressions/runtime values, arbitrary player programs, sealed solution programs, developer comments, tests' failure-report prose and structural identifiers. Visible identifiers are still inventoried because changing them requires code work. Counts are approximate; engine counts estimate diagnostic literal and template fragments. This is not the number of distinct words or the sum of every possible screen rendering.

| Area | Approx. words |
|---|---:|
| `src/jobs/` (including shared card helper) | 16,530 |
| `src/ui/` (including manual and fallback) | 4,053 |
| `src/engine/` | 1,499 |
| `index.html` | 12 |
| **Total** | **22,094** |

## Safe rewriting and repeated text

- Job `title`, chapter `title`/`machine`/`intro`, card `from`/`body`/`given`/`ret`/`accept`/`note`, ordered `hints`, deck display names, check `label`/`message` and native `costText` hold authored copy. Most long copy is HTML in JavaScript template literals. Preserve tags/classes, `${…}` expressions, backtick escaping, entities and mathematical contracts. `ret` is rendered as Return; `hints` are called memos in the UI.
- Preserve job/chapter IDs, routine and parameter names, export/library names, dimensions, feature keys, modes, masks, fault kinds, numeric tolerances, limits and executable code. Some appear directly on screen, but also drive compilation, saved progress and test behavior. UI labels embedded in `h(tag, attrs, ...children)` are distinct from tag names, CSS classes, selectors and event names.
- Chapter titles and machine names feed the chart, bulletin dialog and manual; introductions appear in the bulletin dialog and manual. Job titles feed the chart, job card, breadcrumb, score card, confirmations, next-job buttons and SVG link tooltips. Edit the source object once; these are reused renderings, not independent copies. A manual section title likewise supplies both its navigation link and heading.
- Shared `card()` headings in `src/jobs/util.js:50–52` repeat on every card. Acceptance descriptions/helpers are reused within chapters; exact duplicate examples are noted after the job inventory. Fallback TOTAL/PRODUCT/TRIANGLE/ELIMINATE names and some labels duplicate the real campaign but live in separate objects.
- Brand text is independently authored in `index.html:6,18,22`, `main.js:63`, manual cover/imprint at `manual.js:226–227`, and save diagnostics at `store.js:122`. TIME/SIZE/ERROR, acceptance status, requisition/library language, fault descriptions, control names/keys, and VALUE/DRIFT/LOG recur across main, jobscreen, wallchart and manual. Keep prose describing controls consistent with their actual labels and behavior.
- Check messages originate in jobs/helpers and pass through runner results to the live acceptance box, tape/failure bar and score card. Compiler errors originate in `lang.js`/`vm.js`; `editor.js` and the UI display them. Runtime faults can originate in FP, VM, runner or job-native functions. Browser/JSON parsing failures are forwarded at `main.js:228,282`; their implementation-defined wording has no local string to rewrite.
- There are production text dependencies as well as tests: `main.js:210` filters failure strings with the prefix `deck '` emitted by `runner.js:705`; `jobscreen.js:309` recognizes `COMPILE` in the bar tag; `jobscreen.js:681,685` parses tape delimiters ` → ` and ` = `; `manual.js:233` splits numbered titles on `. `. Preserve these fragments or revise their consumers together.
- Deck names are coupled to `solutions.*.failsOn` and direct test lookups listed below. Manual anchors use section IDs, not titles. View names (`value`, `drift`, `log`) and execution modes also double as visible uppercase labels; change display mapping rather than their stored keys.

One extra source outside the requested JS/HTML scope: `styles/main.css:434` generates the client prefix `FROM`; lines 145–146 generate memo disclosure triangles, and line 379 the optional-job star. These are not included in the total. Vendor editor/browser-native menus and browser-generated error prose are also outside the authored source budget.

## Job source inventory

Diagnostic excerpts below use `[runtime value]` for interpolated values; consult the cited source to preserve the original expressions. Counts are authored source occurrences, not every runtime rendering: HTML tags and entities removed, template substitutions omitted; count whitespace-separated tokens containing letters or numbers. Include prose/math, title/machine text, check labels/messages and deck names; exclude executable program sources, routine/schema identifiers, solution-test names and `failsOn` metadata. Shared card headings are counted only in `util.js`.

### src/jobs/ch00-orientation.js — approximately 1,032 words

Chapter 0: **Orientation**, machine **Mark I**. Chapter title/machine line 8–8; introduction 9–14.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `total` | TOTAL | 0 | 2 | 22 | 23–29 | 30–35 | 42–55 | 56–62 |
| `product` | PRODUCT | 0 | 2 | 77 | 78–86 | 87–92 | 99–112 | 113–119 |
| `table` | TABLE | 0 | 2 | 133 | 134–145 | 146–151 | 158–173 | 174–184 |
| `small-difference` | SMALL DIFFERENCE | 0 | 3 | 200 | 201–210 | 211–222 | 229–242 | 243–247 |
| `ledger` | LEDGER | 0 | 3 | 273 | 274–288 | 289–300 | 307–328 | 329–337 |

In every brief, rewrite the strings in `card({ from, body, given, ret, accept, note })`; `note` is optional. `hints` is an array of HTML template literals. Deck names live in `tests()` object `name` fields and strings passed to deck helper functions; the listed test ranges include those generation calls. `check` ranges contain displayed metric labels and structural failure messages, or delegate to helpers.

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: 40–40: "# s = v[1] + v[2] + ... + v[n]\n". Reference solution programs (`SRC`, named program constants, `solutions.intended.sources`, and generated reference source) are sealed after requisition; they are not player-facing copy and are excluded from prose counts.

### src/jobs/ch01-triangles.js — approximately 1,676 words

Chapter 1: **Triangles**, machine **Mark I**. Chapter title/machine line 13–13; introduction 14–18.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `triangle` | TRIANGLE | 1 | 2 | 215 | 216–230 | 231–235 | 238–251 | 252–252 |
| `lower` | LOWER | 1 | 2 | 279 | 280–294 | 295–299 | 302–315 | 316–316 |
| `eliminate` | ELIMINATE | 1 | 3 | 339 | 340–352 | 353–362 | 365–375 | 376–376 |
| `zero` | ZERO | 1 | 3 | 395 | 396–408 | 409–420 | 423–438 | 439–439 |
| `small-pivot` | SMALL PIVOT | 1 | 3 | 460 | 461–472 | 473–484 | 487–500 | 501–501 |
| `standing-order` | STANDING ORDER | 1 | 3 | 526 | 527–544 | 545–557 | 563–575 | 586–591 |
| `scale` | SCALE | 1 | 3 | 623 | 624–638 | 639–648 | 651–667 | 668–668 |

Additional shared copy/check helpers outside those job sections: 8–10. See corresponding string list below.

- 8–9: every equation balances to within [runtime value] of the size of its own terms: \|b[i] &minus; (A[i,1]x[1] + &hellip; + A[i,n]x[n])\| &le; [runtime value] &times; (\|A[i,1]x[1]\| + &hellip; + \|A[i,n]x[n]\| + \|b[i]\|) for every i
- 10–10: worst equation imbalance / its terms

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch02-structure.js — approximately 1,973 words

Chapter 2: **Structure**, machine **Mark II**. Chapter title/machine line 31–31; introduction 32–36.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `band` | BAND | 2 | 3 | 224 | 225–242 | 243–255 | 258–276 | 277–277 |
| `arrow` | ARROW | 2 | 3 | 301 | 302–319 | 320–332 | 335–352 | 353–353 |
| `half` | HALF | 2 | 3 | 435 | 436–461 | 462–476 | 479–490 | 492–492 |
| `no-roots` | NO ROOTS | 2 | 3 | 525 | 526–544 | 545–557 | 560–573 | 575–575 |
| `inverse` | INVERSE | 2 | 3 | 592 | 593–612 | 613–625 | 632–647 | 648–657 |

Additional shared copy/check helpers outside those job sections: 7–10, 397, 415–419. See corresponding string list below.

- 7–9: every equation balances to within [runtime value] of the size of its coefficients times the largest unknown: \|b[i] &minus; (A[i,1]x[1] + &hellip; + A[i,n]x[n])\| &le; [runtime value] &times; ((\|A[i,1]\| + &hellip; + \|A[i,n]\|) &times; (largest \|x[j]\|) + \|b[i]\|) for every i
- 10–10: worst equation imbalance / (its coefficients × largest unknown)
- 397–397: not finished
- 415–415: not finished
- 419–419: worst rescaled equation imbalance / (its coefficients × largest unknown)

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch03-trust.js — approximately 1,433 words

Chapter 3: **Trust**, machine **Mark II**. Chapter title/machine line 8–8; introduction 9–18.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `residue` | RESIDUE | 3 | 3 | 142 | 143–159 | 160–172 | 179–216 | 217–229 |
| `refine` | REFINE | 3 | 3 | 265 | 266–284 | 285–298 | 306–319 | 320–326 |
| `suspect` | SUSPECT | 3 | 3 | 384 | 385–408 | 409–429 | 437–460 | 461–466 |

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch04-right-angles.js — approximately 3,428 words

Chapter 4: **Right angles**, machine **Mark III**. Chapter title/machine line 9–9; introduction 10–13.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `survey` | SURVEY | 4 | 3 | 194 | 195–215 | 216–228 | 232–247 | 248–248 |
| `square-up` | SQUARE UP | 4 | 3 | 303 | 304–321 | 322–333 | 336–349 | 350–350 |
| `nearly-parallel` | NEARLY PARALLEL | 4 | 3 | 379 | 380–395 | 396–409 | 412–426 | 427–427 |
| `curve` | CURVE | 4 | 3 | 474 | 475–497 | 498–514 | 519–535 | 536–536 |
| `mirror` | MIRROR | 4 | 3 | 575 | 576–596 | 597–609 | 612–635 | 636–636 |
| `mirrors` | TRIANGLE BY MIRRORS | 4 | 3 | 783 | 784–811 | 812–827 | 830–843 | 844–844 |
| `turn` | TURN | 4 | 3 | 953 | 954–975 | 976–990 | 1001–1022 | 1023–1023 |
| `staircase` | STAIRCASE | 4 | 3 | 1095 | 1096–1114 | 1115–1125 | 1128–1138 | 1139–1139 |

Additional shared copy/check helpers outside those job sections: 176, 276–282, 450, 562–571, 754–755, 914–925, 1064–1067. See corresponding string list below.

- 176–176: worst \|A[:,j]·(b − Ax)\| / (\|A\|·\|b\|)
- 276–276: \|QᵀQ − I\|
- 276–276: \|A − QR\| / \|A\|
- 279–282: \|Q<sup>T</sup>Q &minus; I\| &le; [runtime value] (Q<sup>T</sup>Q is the table of products Q[:,i]&middot;Q[:,j]; I has 1 on its diagonal and 0 elsewhere) and \|A &minus; Q&middot;R\| &le; [runtime value] &times; \|A\|, from the A loaded and the Q and R returned. \|M\| is the square root of the sum of the squares of all the entries of M.
- 450–450: \|c − best c\| / \|best c\|
- 562–562: alpha and beta must both be given values
- 564–564: v is zero: that is no mirror
- 565–565: \|v[1]\| / \|v\|
- 565–565: v[1] is too small for the computing room to file this mirror
- 571–571: max(\|β·(v·v)/2 − 1\|, \|Hx − αe₁\| / \|x\|)
- 754–754: \|QᵀQ − I\|
- 754–754: \|A − QR\| / \|A\|
- 755–755: \|b − Qᵀb\|
- 755–755: b was all zero, so Qᵀb is all zero
- 755–755: \|b returned − Qᵀb\| / \|b\|
- 914–914: c and s must both be given values
- 922–922: \|c² + s² − 1\|
- 923–923: \|−s·x[k] + c·y[k]\| / \|(x[k], y[k])\|
- 924–924: worst figure of x, y against the turn
- 925–925: worst figure of u, w against the turn
- 1064–1064: \|H − QR\|
- 1064–1064: H was all zero, so Q·R must be all zero
- 1066–1066: \|QᵀQ − I\|
- 1067–1067: \|H − QR\| / \|H\|

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch05-resonance.js — approximately 3,383 words

Chapter 5: **Resonance**, machine **Mark IV**. Chapter title/machine line 9–9; introduction 10–16.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `dominant` | DOMINANT | 5 | 3 | 146 | 147–164 | 165–180 | 187–205 | 206–210 |
| `quotient` | QUOTIENT | 5 | 3 | 299 | 300–319 | 320–334 | 341–355 | 356–360 |
| `nearest` | NEAREST | 5 | 3 | 475 | 476–495 | 496–510 | 513–531 | 532–536 |
| `fast` | FAST | 5 | 3 | 722 | 723–746 | 747–760 | 768–776 | 777–781 |
| `no-shear` | NO SHEAR | 5 | 3 | 822 | 823–841 | 842–857 | 864–883 | 884–890 |
| `spectrum` | SPECTRUM | 5 | 3 | 986 | 987–1000 | 1001–1016 | 1023–1039 | 1040–1042 |
| `three-diagonals` | THREE DIAGONALS | 5 | 3 | 1112 | 1113–1129 | 1130–1145 | 1152–1164 | 1165–1167 |
| `spectrum-larger` | SPECTRUM, LARGER | 5 | 3 | 1243 | 1244–1259 | 1260–1282 | 1289–1302 | 1303–1305 |

Additional shared copy/check helpers outside those job sections: 39–43, 703, 712–715. See corresponding string list below.

- 39–39: \|v\| off 1 by [runtime value] ; \|Av − λv\|/‖A‖ = [runtime value] ; λ off by [runtime value] ‖A‖
- 41–41: worst of the three figures
- 43–43: worst figure / its limit
- 703–703: the desk holds a table of [runtime value] rows; it was sent a column of [runtime value]
- 712–712: the desk cannot solve with this sigma
- 715–715: the desk's answer is too large to write down

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch06-fields.js — approximately 2,552 words

Chapter 6: **Fields**, machine **Mark IV**. Chapter title/machine line 19–19; introduction 20–27.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `relax` | RELAX | 6 | 3 | 211 | 212–228 | 229–242 | 247–257 | 258–258 |
| `in-place` | IN PLACE | 6 | 3 | 309 | 310–329 | 330–342 | 347–347 | 348–348 |
| `overshoot` | OVERSHOOT | 6 | 3 | 375 | 376–388 | 389–400 | 405–405 | 406–406 |
| `downhill` | DOWNHILL | 6 | 3 | 471 | 472–486 | 487–501 | 506–506 | 507–507 |
| `two-directions` | TWO DIRECTIONS | 6 | 3 | 554 | 555–568 | 569–582 | 587–587 | 588–588 |
| `conjugate` | CONJUGATE | 6 | 3 | 621 | 622–635 | 636–652 | 657–657 | 658–658 |
| `precondition` | PRECONDITION | 6 | 3 | 714 | 715–734 | 735–749 | 754–754 | 755–757 |

Additional shared copy/check helpers outside those job sections: 81, 85, 90, 99, 104, 119, 186–191, 290–303, 425–428, 447–453, 460–466, 701–708. See corresponding string list below.

- 81–81: [runtime value] cycles ( [runtime value] a cell)
- 85–85: the desk takes fields of [runtime value] cells
- 90–90: the desk’s answer is too large to write down
- 99–99: [runtime value] cycles
- 104–104: there is no row [runtime value] : the plate has rows 1 to [runtime value]
- 119–119: \|f − A·u\| / \|f\|
- 186–189: a 12 &times; 12 plate, its cells numbered row by row: cell (i, j) is entry (i &minus; 1)&middot;12 + j of a column of n = 144 figures (<code>m</code> = 12 is the side). Every figure of <code>f</code> and of the old <code>u</code> is zero or between 10<sup>&minus;3</sup> and 10 in size
- 190–191: \|f &minus; A&middot;u\| &le; [runtime value] &times; \|f\|, lengths measured straight (square root of the sum of squares), with A the plate's table and f as loaded.
- 290–293: <code>stencil(k, a, j)</code> fetches row k of the table: its diagonal coefficient in a[1] (with j[1] = k), and the coefficients of the four neighbours (north, south, west, east) in a[2] to a[5], with their cell numbers in j[2] to j[5]. For a neighbour beyond the edge the coefficient is 0 and its j is k itself. [runtime value] cycles a call.
- 297–297: one hot rivet
- 298–298: warm edge
- 299–299: the letter E
- 300–300: two plates
- 301–301: last week’s figures
- 303–303: patchwork [runtime value]
- 425–428: The table is symmetric and positive definite: x&middot;(A&middot;x) &gt; 0 for every field x that is not all zero. It is a plate of the kind IN PLACE met, with conductances between 1 and [runtime value] , multiplied by a scale between 10<sup>&minus;2</sup> and 10<sup>2</sup> that the Ministry does not tell us; make-up and scale differ from plate to plate.
- 447–447: one hot rivet
- 448–448: warm edge
- 449–449: the letter E
- 450–450: two plates
- 451–451: last week’s figures
- 453–453: patchwork [runtime value]
- 460–460: one hot rivet
- 461–461: warm edge
- 462–462: the letter E
- 463–463: two plates
- 464–464: last week’s figures
- 466–466: patchwork [runtime value]
- 701–701: units by the column
- 702–702: copper, odd units
- 703–703: mixed units
- 704–704: tidy units
- 705–705: last week’s figures
- 706–706: one cell in large units
- 708–708: patchwork [runtime value]

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/ch07-compression.js — approximately 1,031 words

Chapter 7: **Compression**, machine **Mark IV**. Chapter title/machine line 10–10; introduction 11–14.

| Job id | Title | Chapter | Hints | Title line | Brief/card fields | Hints lines | Deck-name locations | Check location |
|---|---|---:|---:|---|---|---|---|---|
| `rank-one` | RANK ONE | 7 | 3 | 179 | 180–203 | 204–219 | 222–240 | 241–241 |
| `rank-k` | RANK K | 7 | 3 | 299 | 300–323 | 324–336 | 339–354 | 355–355 |

Additional shared copy/check helpers outside those job sections: 166–171, 292–294. See corresponding string list below.

- 166–166: sigma must be given a value
- 169–169: \| \|u\| − 1 \|
- 170–170: \| \|v\| − 1 \|
- 171–171: excess over the best one-layer picture / \|A\|
- 292–292: \|UᵀU − I\|
- 293–293: \|VᵀV − I\|
- 294–294: worst excess of the first j layers over the best j-layer picture / \|A\|

Routine declarations (adjacent to each hints block) expose `name`, parameter names/modes/shapes/types and library names in the UI; these are executable identifiers, not freely editable prose. `starter` strings: all empty.

### src/jobs/index.js — approximately 0 words

No independently authored player text: imports/exports and library assembly only (lines 1–17). Library routes reference program text from the chapter modules.

### src/jobs/library.js — approximately 0 words

No independently authored player text: imports/exports and library assembly only (lines 1–17). Library routes reference program text from the chapter modules.

### src/jobs/util.js — approximately 22 words

Lines 45–55: `card()` HTML template array; shared headings **Given**, **Return**, **Accepted when** (50–52). Lines 67–80: `verdict()` and `sizedError()` failure messages (69,79). Line 38 is the technical generator exception `wellConditioned: no matrix found`; it can reach the JOB DEFINITION bar and adds four words to this file’s budget.

Job-source total: **16,530 words** (45 jobs, 130 hints).

Rare generator diagnostics are also player-reachable through the JOB DEFINITION catch: `ch01-triangles.js:117` (`randZeroCorner: no matrix found`, 4 words); `ch03-trust.js:53` (`randCond: none found`, 3); `ch05-resonance.js:85,433,446,675` (`randDominantSym: none found`, `edgeSpan: none`, `shiftNear: none`, `sketchDeck: none`, 9 total). These and the util exception are included in the per-file figures above; preserve their technical context when rewriting.

Duplication: chapter-one `ACCEPT`/`LABEL` (8–10), chapter-two `ACCEPT`/`LABEL` (7–10), chapter-four `qrAccept` (279–282), chapter-six `PLATE_GIVEN`/acceptance helper (186–191), stencil description (290–293), and plate description (425–428) are reused in multiple cards. `card()` headings render on every card. Repeated failures include “s was never given a value” (ch00:60,117,331), “lambda was never given a value” (ch05:207,357,533,778), “not finished” (ch01:587; ch02:397,415), “c and s must both be given values” (ch04:914; ch05:886). Deck labels such as “figures left on the sheet” recur across chapters; chapter-six “one hot rivet”, “warm edge”, “the letter E”, “two plates”, “last week’s figures”, and `patchwork ${...}` recur in several generators (247–257, 295–305, 445–455, 458–468, 697–710). Job titles and deck names are also mentioned inside hints; update those references together. `solutions.*.failsOn` repeats exact deck names and curriculum tests use it, so renaming a deck needs matching metadata updates.

## UI and HTML inventory

Counts cover authored wording, including alternative states, tooltips and illustrative manual code; they do not multiply a shared string by the number of places it is rendered. Data flowing into these screens is counted at its source in the job inventory. Files with no authored copy are listed explicitly.

| File | Approx. words | Player-facing strings and line ranges |
|---|---:|---|
| `index.html` | 12 | 6 document title `MACHINE EPSILON`; 7 epsilon favicon glyph; 18 boot message `MACHINE EPSILON · warming the drum…`; 22 no-JavaScript message. Ordinary HTML text nodes; preserve elements and script references. |
| `src/ui/main.js` | 230 | 51 locked-job toast; 63–93 brand, chart navigation/tooltips, breadcrumb/machine/precision, slots, last-verify tooltip variants, library pin status, board heading, Manual, sound on/off, Export/Import/Reset and reset confirmation. 100–101 slot copy/clear menu, toast and confirmation. 138 Cancel. 145–147 bulletin heading, machine tag, footer and Noted. 154–211 score-card labels, table headings, metric explanations, verdict wrappers, memo count, replay/next/pin/close buttons and tooltips, pin toast, acceptance/rejection stamp, first-acceptance/library notices, failures and compile-error wrappers. 220 save download filename template (technical filename, excluded from word budget). 228 import success/error toast. 282 startup failure. |
| `src/ui/jobscreen.js` | 610 | Detailed range map below; panel headings, actions, tooltips, card scaffolding, hints/requisition UI, execution feedback, legends, tape, live metrics and registers. |
| `src/ui/manual.js` | 2,890 | Section groups/titles/body HTML at 7–220; section map below. 226–227 manual title and imprint; 234 `feature:` badge; 241–245 bulletin navigation/heading and generated chapter/machine/precision heading; 253 MANUAL, Close, Esc. Titles appear both in navigation and document headings from one source. |
| `src/ui/memory.js` | 45 | 237 canvas empty-state instruction. 292–297 field/int/mode/mask/alias labels; 313 diverged count. 444–458 cell tooltip: row/col, outside-mask notice, machine/shadow/drift/digits-held/type/int, diverged state and explanatory note. Canvas `fillText`, arrays of label/value pairs, and HTML template fragments; numeric cell values at 329–355 come from engine formatting. |
| `src/ui/format.js` | 10 | 20–45 numeric display markers `∞`, `—`, `NaN`, diverged variants; 50–55 `diverged`, `all …`, `≈ … of …`. 58–62 renders supplied toast text, with no additional prose. Preserve numerical formatting semantics. |
| `src/ui/editor.js` | 4 | 137 breakpoint marker `●` and tooltip `breakpoint (click to remove)`. 169–187 displays compiler `e.message` with caret under source lines; wording belongs to engine. Syntax-highlighting keyword regexes at 7–37 and editor key maps are executable configuration, not copy. |
| `src/ui/store.js` | 24 | 6 slot names `A`, `B`, `C`. 122–142 save-validation error prefix and reasons: version expected, missing job records, job/slot/sources and library-entry errors. Shown by main.js import-error toast. JSON parse errors are browser-supplied, not authored here. 36 `save failed` is console-only and excluded. |
| `src/ui/progress.js` | 0 | 19 generates visible job number `chapter.order` with `?` fallback. 58–64 returns state codes, translated to copy in wallchart/jobscreen. 67–90 supplies library names/owners/provenance; no new prose. Preserve IDs, export names and state values. |
| `src/ui/audio.js` | 0 | 1–33 sound generation; event names such as `accept` and `fault` are internal keys, not visible labels. |
| `src/ui/wallchart.js` | 60 | 28–37 WORK IN HAND, accepted/requisitioned totals, fixture warning and legend. 50–53 chapter tooltips and precision suffix; chapter title/machine reused from job modules. 63–68 job title, status labels STALE/ACCEPTED/REQ./OPEN/LOCKED, T/S/E and `issues`. 161 SVG hover title combines routine names and source/destination job titles; no independent title prose. |
| `src/ui/dev-fixture.js` | 180 | Fallback campaign, detailed below. It is reachable with `?fixture` and when campaign import fails or yields no jobs (`main.js:269–275`). |

UI subtotal: approximately **4,053 words**; HTML: **12 words**. Technical identifiers and arbitrary user-entered code are visible but are not included in the editorial word budget.

### Job-screen range map

| Lines in `src/ui/jobscreen.js` | Copy to review |
|---|---|
| 50–87 | Job card, Order code, gutter/breakpoint instructions, immediate-line placeholder (including code examples and history arrows), Tape, operands/exact/stored, clear, VALUE/DRIFT/LOG and their tooltips, Memory, Registers. |
| 96–114 | Step/Run/Fast/Stop/Reset/Verify, key legends and explanatory tooltips, cycles/size/acceptance and speed. The helper `B(label, icon, key, fn, title)` separates display strings from handlers. |
| 160–190 | JOB/CHAPTER, accepted/requisitioned/open/stale states, Brief and no-brief fallback, Routines you write, Memory, triangle/field/type descriptions, units fitted, disabled functions, native black-box cost/costText fallback, cycle cap, TIME/SIZE budget. Routine/parameter names and shapes are rendered from job declarations. |
| 195–226 | Library in use, availability/provenance and open link; Memos from the senior analyst, opened count, Memo numbering, OPENED/SEALED/CLICK TO OPEN and tooltips; requisition explanation/button and skipped-job notice. Actual memo HTML is `job.hints[k]`. |
| 231–236 | Requisition confirmation title/body/action and next-job toast. |
| 245–256 | Routine tabs, error-count mark, `(library, read-only)` and sealed-library editing guidance. |
| 297–329 | JOB DEFINITION errors, COMPILE ERROR(S), routine/line/column wrapper, go to line, loaded-deck tape mark, EMPTY tag and starter instruction. |
| 389, 454 | Fast-mode tape notice and breakpoint toast. |
| 499–519 | WINDING replay message, wound-forward tape marker, NEXT STATEMENT FAULTS instruction and step action. |
| 534–559 | Fix-compile-errors toast, VERIFYING and Esc notice, NOT ACCEPTED / ACCEPTED and score/pin status. |
| 573–586, 603 | VERIFY/DECK header, DECK ACCEPTED, FAULT/NOT ACCEPTED, routine/line wrappers, replay/restart/step/run actions, TAMPERED RUN explanation, dismiss tooltip and ×. |
| 630–646 | Immediate-line cannot-compile instruction, fault/error output, shadow annotation, true/false and done. User input is echoed verbatim; engine supplies other diagnostics. |
| 654, 681–692 | Empty tape instruction; operation display delimiters ` → ` and ` = `, `L` line prefix, `c` cost suffix, truncation notice. |
| 707–723 | Drift/log/value legend labels: diverged, small/large, worst, powers of ten, plus/minus; speed `/s`. |
| 770 | Sealed Bureau routine execution notice with routine/line. |
| 798–824 | Cap/steps, limit/bureau, acceptance fallback, FAULT and fault-kind code, tolerance/ERROR/live, failure message (truncated to 40 characters). |
| 836–845 | Deck tooltip verdict, DECK counter, deck name/dimensions and pass count. |
| 850–858 | Memory compile-failure/tampering overlays and routine-alias `in`. |
| 870–909 | No run, scalar shadow/int/unset tooltips, line/caller/AT THE FAULT, ACC/digits, MEMORY SCALARS, deck finished, CALL STACK, stopped by fault/finished/driver, FAULTED/DONE/PAUSED or uppercase execution mode. |
| 918–924, 937–942 | Verdict fallback words `fault`, `quantity`, `tolerance`, `accepted`, `ERROR`; signature formatting displays name, mode, kind, type, shape and mask. These data tokens are not safe prose renames. |

### Manual section map

`SECTIONS` is an array of `{ group }` and `{ id, title, html, feature? }` objects. The `html` values are multiline HTML templates, with `c('…')` insertions for example annotations. Rewrite text nodes and example comments; preserve HTML structure, escaped comparison operators, executable examples and interpolation expressions. Keep the numbered-title `. ` separator used at line 233, and keep `id`/`feature` values stable.

| Lines | Section / copy |
|---|---|
| 8–12 | The machine group; To the new coder |
| 14–28 | 1. Numbers: reals/integers, rounding examples and annotations |
| 30–36 | 2. The shadow and drift |
| 38–47 | The order code group; 3. The coding sheet |
| 49–57 | 4. Names, values and assignment |
| 59–65 | 5. Arithmetic |
| 67–78 | 6. Arrays; mode/meaning table |
| 80–97 | 7. Control; loops, conditions, break/return |
| 99–108 | 8. Functions; function/value/cycles table |
| 110–122 | 9. Routines and the library |
| 124–139 | 10. The vector unit; slices and vector arithmetic |
| 141–147 | 11. The double-length accumulator |
| 149–158 | 12. Timing; operation/cycles table |
| 160–175 | 13. Faults; fault/cause table |
| 177–209 | The console group; 14. Operating the console; controls/keys/actions, decks, memory, registers, tape, immediate line, acceptance |
| 211–220 | 15. Scoring, slots and memos |
| 226–245, 253 | Cover/imprint, feature badge, dynamically added 16. Bulletins and overlay controls |

### Fallback campaign

`src/ui/dev-fixture.js:5–12` contains three chapter title/machine/intro objects: Orientation / Mark I, Triangles / Mark I and Fields / Mark IV. Briefs/hints are inline HTML strings; deck names are literals or `random ${k + 1}` templates; `check()` returns metric labels/messages. The source of a sealed reference solution is not player-readable. Its executable source strings are excluded from word counts.

| Job id | Title | Chapter | Hints | Title / brief / hints | Other displayed text |
|---|---|---:|---:|---|---|
| `fx-total` | TOTAL | 0 | 2 | 19–21 | 22 starter comment; 24–25 by hand/random decks; 30–31 unset-s failure/relative error |
| `fx-product` | PRODUCT | 0 | 1 | 39–41 | 45 random deck; 51 relative error |
| `fx-triangle` | TRIANGLE | 1 | 3 | 65–67 | 70–72 by hand/random/large decks; 75 scaled residual |
| `fx-eliminate` | ELIMINATE | 1 | 1 | 82–84 | 87–92 zero pivot/small pivot/random decks; 96 scaled residual |
| `fx-relax` | RELAX | 6 | 1 | 105–107 | 127 square source; 135 max residual; 111–123 native name/parameter/cost metadata surfaced by card UI |
| `fx-big` | BIG | 6 | 0 | 144–146 | 148 `256 square`; check at 149 has no authored verdict text |

The fallback adds **6 jobs and 8 hints**. Routine/parameter definitions at 22, 42, 68, 85, 108–112 and 147 are visible signatures and memory names; preserve their identifiers and modes.

## Engine and shared diagnostics

Counts below are approximate static prose words: each authored message occurrence once, interpolation values excluded; repeated alternatives included. Diagnostic templates contain grammar examples and runtime substitutions, so counts are estimates from diagnostic string/template fragments, including conditional wording and quoted syntax examples. Ordinary programming identifiers, numbers rendered at runtime, comments, and tests' own failure descriptions are excluded. Job-definition errors are included because `jobscreen.js:293–297,320–323` exposes caught exceptions; check exceptions become verdict messages (`runner.js:607–618`).

| File | Approx. words | Player-facing locations and structure |
|---|---:|---|
| `src/engine/index.js` | 0 | Re-exports only, lines 1–8. |
| `src/engine/fp.js` | 34 | `MachineFault` prose: 54 overflow, 153/240 division by zero, 173/261 negative square root, 335 malformed number, 363 nonfinite input. Plain quoted strings and interpolated templates. Internal exceptional errors 247 and 470 (`isqrtBig: negative`, `exactText: unknown op`) are not normal player paths; retain as technical diagnostics. |
| `src/engine/ref.js` | 4 | 152 `ref.lu: matrix is singular`; reference/check failure can propagate through `check failed`. Otherwise mathematical routines, no authored UI copy. |
| `src/engine/lang.js` | 763 | 67–70 lexer correction suffixes; 87–100 shared expected/unexpected wording; 126 chained comparisons; 156–182 value/integer/expression errors; 167/190/211 close-parenthesis/argument/index fragments; 206–220 slice/index/target errors; 241–249 indentation; 263–274 loop syntax; 310–328 unmatched else, statement keywords and declaration corrections; 315 swap fragment; 353–371 assignment/statement/indentation; 399 invalid shape declaration; 457–506 feature/name/array/shape/condition diagnostics; 516–579 expressions, operators and built-in arguments; 588–610 assignments/read-only/dimensions; 625–655 storage, loops, swap and break; 659–700 call/self-call/argument diagnostics. Most strings are template literals passed to `err`, `E`, or `LangError`; fragments passed to `expectOp`, `expectEnd`, `needVector`, and scalar-context checks contribute to assembled messages. Preserve quoted syntax examples and `${…}` expressions. |
| `src/engine/vm.js` | 427 | 73–92 index/slice faults; 157 recursion compile error; 221 division-by-zero detail; 230 negative square root; 302–327 memory write/shape faults; 342–424 calls, shapes, dimensions, missing inputs/outputs; 447 native integer output; 466–467 and 507–508 cycle/step caps; 605–619 immediate-line diagnostics; 719 immediate timeout; 746–753 integer arguments/division/overflow; 756–766 operation tape formatting (`acc`, math operators/arrows); 771 missing-value dash; 794 native integer writes; 924 loop bounds; 996–1001 vector assignment; 1049 swap lengths; 1121–1133 slice/triangle access; 1181 literal out-of-range compile error; 1270/1283 vector/dot lengths; 1293 unassigned value. Internal errors at 878,967,1105,1169,1242–1245,1277 can surface through the immediate-line catch, but are implementation diagnostics. Templates passed to `fault(kind,message)`/`LangError`; leave `kind` codes, identifiers, interpolation expressions and operation symbols intact unless changing behavior deliberately. |
| `src/engine/runner.js` | 271 | 24–65 validation problem strings and fragments; 102 memory declaration conflict; 112 missing dimension; 243–255 input shape/type errors; 271–291 invalid verdict messages; 303 definition wrapper; 311 missing-library compile message; 322–323 invalid deck array/fallback `deck N`; 344 cannot-run message; 365 missing deck; 410 `loading inputs:`; 431/436 invalid inputs; 479–520 driver/view/binding errors; 607 `check failed:`; 704–707 aggregate program/deck/fault/acceptance/TIME/SIZE failures. Plain strings/templates and `probs`/`failures` arrays; check `label` and `message` are passed through from jobs, not separate authored copies. |

Engine subtotal: approximately **1,499 words** (shared job utilities are counted in the jobs section).

Duplications: `fp.js` repeats division-by-zero and negative-square-root messages across arithmetic implementations, and `vm.js` adds operand-aware forms of both. VM repeats cycle/step caps, index checks, read-only checks and vector-size checks across execution paths. Language analysis and VM enforce overlapping restrictions with different wording. Runner verdicts pass job text onward; UI wrappers are separate text, not new copies of job messages.

## Assertions coupled to text

This lists content assertions, not strings used only as assertion failure descriptions, test names, program inputs, fault-kind enums, or numeric formatting expectations. Text-dependent deck lookups and browser selectors are included because renaming them breaks checks even when no assertion explicitly compares their wording. Arithmetic tape formatting assertions are included separately.

### `test/lang.test.js`

- Line 76: `assert.equal(e.line, 2); assert.match(e.message, /unexpected indentation/);`
- Line 78: `assert.equal(e.line, 1); assert.match(e.message, /indented block after this 'for'/);`
- Line 80: `assert.match(e.message, /A\[i, j\]/); assert.equal(e.line, 1);`
- Line 82: `assert.match(e.message, /'=='/);`
- Line 84: `assert.match(e.message, /no ':' is needed/);`
- Line 86: `assert.match(e.message, /no power operator/); assert.equal(e.col, 7);`
- Line 88: `assert.match(e.message, /else if/);`
- Line 90: `assert.match(e.message, /for i = a to b/);`
- Line 92: `assert.match(e.message, /expected 'to' or 'downto'/);`
- Line 94: `assert.match(e.message, /cannot be chained/);`
- Line 96: `assert.match(e.message, /too large/);`
- Line 98: `assert.match(e.message, /close the parenthesis/);`
- Line 100: `assert.match(e.message, /without a matching 'if'/);`
- Line 102: `assert.match(e.message, /use '=' to assign/);`
- Line 104: `assert.match(e.message, /blocks end by indentation/);`
- Line 108: `assert.equal(e.col, 7); assert.match(e.message, /unexpected '2'/);`
- Line 122: `assert.deepEqual(errs('y = z + 1', { params }), ['1:unknown name \'z\'']);`
- Line 123: `assert.match(errs('frobnicate(A)', { params })[0], /unknown routine 'frobnicate'/);`
- Line 124: `assert.match(errs('solve(A, b)', { params, callables })[0], /solve takes 3 arguments \(A, b, x\), not 2/);`
- Line 126: `assert.match(errs('norm(x, 2.0)', { params, callables })[0], /out parameter; pass a variable name/);`
- Line 127: `assert.match(errs('norm(A, s)', { params, callables })[0], /must be a vector/);`
- Line 128: `assert.match(errs('y = solve(A, b, x)', { params, callables })[0], /is a routine; call it on its own line/);`
- Line 129: `assert.match(errs('y = b(1)', { params, callables })[0], /square brackets/);`
- Line 130: `assert.match(errs('n = 3', { params })[0], /dimension and cannot be changed/);`
- Line 131: `assert.match(errs('sqrt = 3', { params })[0], /built-in function/);`
- Line 132: `assert.match(errs('break', { params })[0], /only allowed inside a loop/);`
- Line 134: `assert.match(errs('y = A[1]', { params })[0], /index it like A\[i, j\]/);`
- Line 135: `assert.match(errs('y = b[1, 2]', { params })[0], /index it like b\[i\]/);`
- Line 136: `assert.match(errs('if b[1]\n  y = 1', { params })[0], /condition must be a comparison/);`
- Line 137: `assert.match(errs('y = b[1] > 0', { params })[0], /cannot be stored/);`
- Line 138: `assert.match(errs('y = b', { params })[0], /vector cannot be stored in a single number/);`
- Line 139: `assert.match(errs('y = A', { params })[0], /is a matrix/);`
- Line 140: `assert.match(errs('y = sqrt(1, 2)', { params })[0], /takes 1 argument/);`
- Line 141: `assert.match(errs('y = foo(1)', { params })[0], /unknown function/);`
- Line 142: `assert.match(errs('for n = 1 to 3\n  y = 1', { params })[0], /dimension and cannot be a loop variable/);`
- Line 149: `assert.match(errs('y = A[1:2, 1:2]', { params })[0], /sub-matrix .* can only be passed to a routine/);`
- Line 150: `assert.match(errs('x = b * b', { params })[0], /use dot\(u, v\)/);`
- Line 151: `assert.match(errs('x = b + 1', { params })[0], /add a vector and a number/);`
- Line 152: `assert.match(errs('y = dot(x[1], b)', { params })[0], /dot takes two vectors/);`
- Line 153: `assert.match(errs('swap x[1], b', { params })[0], /cannot swap a number with a vector/);`
- Line 154: `assert.match(errs('U[1,1] = 2', { params })[0], /read-only/);`
- Line 155: `assert.match(errs('blk(U)', { params, callables })[0], /'U' is read-only here, but blk may write/);`
- Line 156: `assert.match(errs('A = 0', { params })[0], /whole matrix/);`
- Line 162: `assert.match(errs('x[1:2] = b[1:2]', nov)[0], /needs the vector unit/);`
- Line 163: `assert.match(errs('y = dot(x, b)', nov)[0], /needs the vector unit/);`
- Line 164: `assert.match(errs('x = b', nov)[0], /needs the vector unit/);`
- Line 165: `assert.match(errs('y = b', nov)[0], /is an array; use an element/);`
- Line 166: `assert.match(errs('acc = 1', nov)[0], /accumulator 'acc' is not available/);`
- Line 167: `assert.match(errs('y = acc', nov)[0], /accumulator 'acc' is not available/);`
- Line 168: `assert.match(errs('y = sqrt(2.0)', { params, disabled: ['sqrt'] })[0], /'sqrt' is disabled in this job/);`
- Line 170: `assert.match(errs('swap acc, y\ny = 1', { params })[0], /cannot be swapped/);`

### `test/vm.test.js`

- Line 65: `assert.match(r.fault.message, /machine stopped by operator/);`
- Line 191: `assert.match(r.fault.message, /m is 3 from 'M' but 2 from 'v'/);`
- Line 196: `assert.match(r.errors[0].message, /read-only/);`
- Line 199: `assert.match(r.fault.message, /out parameter 'o' of g was never given a value/);`
- Line 205: `assert.match(r.errors[0].message, /recursion is not allowed/);`
- Line 246: `assert.match(r.fault.message, /does not exist/);`
- Line 291: `assert.equal(st.tape[0].text, '1.11 × 2.50 = 2.775 → 2.78');`
- Line 319: `assert.equal(res.tape[0].text, '2.00 × 3 = 6 → 6.00'.replace('3 =', '3.00 =') );`
- Line 328: `assert.equal(res.ok, false); assert.ok(res.error.message);`
- Line 369: `assert.match(bad.errors[0].message, /out of range/);`
- Line 430: `assert.match(bad.errors[0].message, /unknown name 'm'/);`
- Line 439: `assert.match(res.error.message, /out of range/);`
- Line 488: `assert.match(res.fault.message, /200000 steps; nothing was changed/);`
- Line 494: `assert.match(res.fault.message, /more than 50 steps/);`
- Line 509: `assert.equal(st.tape[0].text, '1.00 × 2.00 = 2 → 2.00');`
- Line 627: `assert.match(t.fault.message, /div takes integers/);`
- Line 630: `assert.match(machine('q = mod(3)', { params }).errors[0].message, /mod takes 2 arguments/);`
- Line 631: `assert.match(machine('q = div(3, 2)', { params, disabled: ['div'] }).errors[0].message, /disabled/);`

### `test/runner.test.js`

- Line 122: `assert.equal(good.decks[0].label, 'scaled residual');`
- Line 160: `assert.match(s2.errors[0].message, /library routine 'backsolve' is not available/);`
- Line 179: `assert.match(s.errors[0].message, /unknown routine 'backsolve'/);`
- Line 184: `assert.match(s3.errors[0].message, /'sqrt' is disabled/);`
- Line 246: `assert.match(res3.decks[0].fault.message, /n is 4 from 'A' but 3 from 'x'/);`
- Line 253: `assert.match(r1.decks[0].message, /check failed: boom/);`
- Line 258: `assert.ok(r3.failures.some((f) => /TIME/.test(f)));`
- Line 259: `assert.ok(r3.failures.some((f) => /SIZE 5 is over the limit of 3/.test(f)));`
- Line 349: `assert.throws(() => runJob({ ...job, *driver(ctx) { yield* ctx.call('main', { x: ctx.view(name, rows, cols ?? null) }); } }, { main: 'x[1] = 5.0' }), /view:/);`
- Line 364: `assert.match(d.checkError, /invalid check verdict/);`
- Line 380: `assert.match(validateJob({ ...job, exports: ['nope'] })[0], /not one of the job's routines/);`
- Line 381: `assert.match(validateJob({ ...job, reference: { backsolve: 3 } })[0], /job.reference/);`
- Line 407: `assert.deepEqual(JSON.parse(ok.decks[0].message), [[0, 0], [1, 2], [3, 5]]);`
- Line 413: `assert.equal(d.message, 'solve took 4 cycles after the factorisation (limit 3)');`
- Line 414: `assert.equal(d.driverFailure, d.message);`
- Line 416: `assert.match(slow.failures[0], /solve took 4 cycles/);`
- Line 422: `assert.equal(run.result.driverFailure, d.message);`

### Curriculum wording constraints and deck-name dependencies

Each negative-name assertion checks `title` and `brief`, then every hint except the final hint. Preserve that editorial constraint or deliberately revise the tests with the text.

| Assertion locations | Patterns / scope |
|---|---|
| `test/curriculum.test.js:52–53` | All jobs; patterns at 15–16: `/gauss/i`, `/householder/i`, `/kahan/i`, `/compensated/i`, `/substitution/i`, `/\bLU\b/`, `/partial pivot/i`, `/equilibrat/i`, `/parlett/i`, `/cholesky/i`. |
| `test/curriculum-ch02.test.js:17–18` | Ch. 2 IDs at 11; patterns at 12: `/thomas/i`, `/\bLDL/i`, `/cholesky/i`, `/tridiagonal algorithm/i`, `/fill-in/i`, `/influence line/i`. |
| `test/curriculum-ch03.test.js:16–17` | Ch. 3; patterns at 11: `/hager/i`, `/iterative refinement/i`, `/condition estimat/i`, `/residual correction/i`, `/wilkinson/i`. |
| `test/curriculum-ch04.test.js:21–22`; `test/curriculum-ch07.test.js:32–33` | `METHOD_NAMES` imported from `test/helpers-ch04.js:49–51`: `/gram/i`, `/schmidt/i`, `/householder/i`, `/givens/i`, `/normal equation/i`, `/\bQR\b/`, `/hessenberg/i`, `/l[aä]uchli/i`, `/bj[oö]rck/i`, `/power (method\|iteration)/i`, `/deflation/i`, `/singular value/i`, `/\bSVD\b/`, `/rayleigh/i`, `/least.squares/i`, `/orthonormal/i`, `/orthogonali[sz]/i`, `/reflector/i`, `/rotation/i`. |
| `test/curriculum-ch05.test.js:20–21` | Patterns at 10–11: `/power (method\|iteration)/i`, `/rayleigh/i`, `/inverse iteration/i`, `/jacobi/i`, `/householder/i`, `/\bQR\b/`, `/wilkinson/i`, `/sturm/i`, `/bisection/i`, `/givens/i`, `/lanczos/i`, `/hessenberg/i`, `/tridiagonal/i`. |
| `test/curriculum-ch06.test.js:45–46` | Patterns at 10–11: `/jacobi/i`, `/seidel/i`, `/gauss/i`, `/successive over/i`, `/\bSOR\b/`, `/richardson/i`, `/steepest/i`, `/conjugate gradient/i`, `/hestenes/i`, `/stiefel/i`, `/krylov/i`, `/preconditioner/i`. |

- `test/curriculum.test.js:37–38`: title/brief must be strings; hints must remain an array of 2–3 entries. These constrain structure rather than words.
- `test/curriculum.test.js:114–118`: each solution's `failsOn` is matched against deck `name`; all renamed decks must update `failsOn`.
- `test/curriculum-ch02.test.js:70–71`: finds `a negative corner`; 75–80 finds `forty supports` (band) / `forty lines` (arrow); 87 finds `forty supports` (inverse); 92 asserts `job.solutions.naive.failsOn === 'two supports'`.
- `test/curriculum-ch03.test.js:51–55`: selects `touchy`, `touchier` by name.
- `test/curriculum-ch04.test.js:105–106`: selects `already triangular`.
- `test/runner.test.js:142–146`: selects its local fixture's `zero pivot` deck; its `scaled residual` label assertion at 122 and factorisation messages at 413/416 concern local fixtures, not authored campaign labels.
- `test/curriculum-ch05.test.js:150`: `base.includes('s = sqrt(dot(x, x))')` is an executable-source match, not copy, but blocks rewriting that reference-code line as prose.
- `test/curriculum-ch07.test.js:40,68`: compares family validator result to empty string (success/failure sentinel, not prose wording).

### Browser scripts

| Location | Match / dependency |
|---|---|
| `scripts/ui-check.mjs:46` | `/EMPTY/` against `.failbar .tag`. |
| `scripts/ui-check.mjs:60` | `/FAULT/` against `.failbar .tag`. |
| `scripts/ui-check.mjs:78` | `/=/` against `.tape` text. |
| `scripts/ui-check.mjs:104` | `/ACCEPTED/` against `.scorecard .stamp`. |
| `scripts/ui-check.mjs:112,136` | `/REJECTED/` against `.scorecard .stamp`. |
| `scripts/ui-fixture-check.mjs:80` | `/ACCEPTED/` against `.scorecard .stamp`. |
| `scripts/ui-campaign-check.mjs:39` | `/ACCEPTED/` against stamp text for every job. |
| `scripts/ui-campaign-check.mjs:69–70` | `:has-text("Pin")` selector, then assertion that the button exists. |
| `scripts/ui-campaign-check.mjs:77` | `:has-text("TRIANGLE")` hover selector; copy-dependent action. |

`ui-check.mjs:127,146–147` also compares editor program text (`zzz`, `/n\n/`, exact starter-derived program); these are code-preservation checks, not labels. Line 146 has `|| true` and cannot fail. `scripts/shot.mjs` has no text assertions. `test/fp.test.js` has no prose/label matches: its string comparisons verify numerical display formatting (238–252), and its thrown-error assertions match fault kinds, not wording. Other test strings that merely describe a failed assertion do not constrain game copy.
