# Style guide for player-facing text

This guide covers every string a player reads: job cards (`brief`), memos (`hints`), chapter intros, the manual, fault messages, score-card labels and button text.

The current text has two problems, and the second one matters more.

1. **It reads like LLM output.** It uses aphorisms, "not X but Y" contrasts, lists of three and clipped one-liners that end a paragraph on a flourish.
2. **It only makes sense if you already know the answer.** The text hints instead of telling. It uses in-fiction words in place of the real ones, names test decks the player hasn't seen, and leaves the actual instruction implied.

Part 1 is a checklist for the first problem. Part 2 gives the rules for the second. Part 3 shows rewrites of real strings from the game.

The source for Part 1 is Wikipedia's [Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing). That page warns that the surface signs point to a deeper problem: text that is generic, vague and over-emphasised. If you swap words for synonyms and leave the vagueness alone, the text is just as bad and harder to spot. So fix the meaning first and the wording second.

---

## Part 1. LLM habits to remove

### 1.1 Puffed-up significance and editorialising

| Habit | Example from our text | Instead |
|---|---|---|
| Telling the reader something matters, or what it "means", instead of giving the fact | "Write them to be used." | State the consequence: "Later jobs call your accepted routines, so a slow routine makes those jobs slow too." |
| A closing line that comments on what came before | "Nobody needs the zeros." | Delete it. If it carries an instruction, write the instruction out. |
| Ominous foreshadowing | "before the structure finds out for itself", "without anyone noticing" | Say what the client wants: "They want the frequencies." |
| Superficial "-ing" tails (*highlighting…, ensuring…, reflecting…*) | (rare in our text; keep it that way) | End the sentence at the fact. |

### 1.2 Word choice

- **Avoid the LLM vocabulary list.** Older models overuse: *additionally, align with, boasts, crucial, delve, enhance, ensure, foster, garner, highlight, intricate, key, landscape, meticulous, pivotal, robust, showcase, tapestry, testament, underscore, valuable, vibrant*. Current models overuse: *challenge, clearer, dependable, echoed, leverage, matters, multifaceted, practical, prioritize, quietly, steady, universally*. Instead, use the plain word, or nothing.
- **Write "is", "has" and "uses".** LLMs avoid *is* by writing *serves as, stands as, functions as, represents, marks, features, offers, refers to*. Instead: "`acc` is a register with 2p digits."
- **Use short, common verbs.** Write *used, tried, wrote, moved*, not *utilised, attempted, authored, relocated*.
- **Vague connection words** (*associated with, in connection with, linked to*). Instead, name the relation: "`solve` reads the multipliers that `factor` stored below the diagonal."
- **Elegant variation.** LLMs avoid repeating a word, so one thing gets four names. Our text calls a number a *figure, value, entry* and *coefficient*, calls a matrix a *table*, a zero a *nought*, and x the *answer sheet*. Instead, give each concept one name and repeat it every time (see the glossary in 2.3).

### 1.3 Sentence patterns

| Pattern | Example from our text | Instead |
|---|---|---|
| "Not X, but Y" / "X, not Y" / "Y rather than X" | "The unit saves statements, not time." "The order … is the clerk's, not the problem's." "want lengths and angles kept, not just equations balanced" | Say the positive fact. If the contrast is the point, spell out both halves: "The vector unit shortens your program (SIZE). It does not reduce TIME: each element still costs the same cycles." |
| "Not only … but also" | (watch for it) | Two plain sentences. |
| Rule of three: lists of three images or adjectives for rhythm | "networks, frames, surveys, accounts"; "Bridges sway, turbine blades sing, aircraft wings flutter"; "Heat in a plate, stress in a dam, the potential round a valve" | One concrete example the job actually uses. List more only if each one tells the player something. |
| Aphorism or epigram | "Six figures will not make a careless calculation careful. They only mean that it takes longer for anyone to notice." | State the fact with numbers: "With 6 digits each rounding error is 1000 times smaller, but an unstable method still loses digits." |
| Personified machine or data | "The machine will, if it is told to." "the same figure is waiting at A[j,i]" | Use plain subject and verb: "A[j,i] holds the same number." |
| Rhetorical question in place of an instruction | "Which unknown can you find without knowing any of the others?" | A question is fine in the *first* memo, but the memo after it must answer it. Never end the last memo on a question. |
| Staccato rhythm. Since mid-2026 models write 8-20-word sentences, mostly periods and commas, with little other punctuation. | "Most days nobody notices." "That is your work." | Vary sentence length to suit the content. Colons, parentheses and semicolons are fine. |
| Em-dash for punch | (not common in our text) | Use a comma, a colon or a new sentence. |
| Hedges and corrective framings: "should not be confused with", "does not by itself establish" | "Drift does not tell you the answer is right." | Keep this kind of sentence only when it prevents a real mistake the player will make. Then say what *does* tell them: "Drift measures rounding only. The acceptance test measures correctness." |
| Summary or "in short" endings | (watch the manual) | Stop when the information stops. |

### 1.4 Formatting

- **Bold only for a term at the place it is defined**, and nowhere else.
- **Use sentence case** in headings and buttons. Use ALL CAPS only for job titles and console controls, which are fixed in-world labels.
- **Don't use inline-header lists** ("**Speed**: … **Accuracy**: …") for prose. Use a table if the content is really a table, and sentences otherwise.
- **Don't use emoji.**
- **Use straight quotes in source.** Leave HTML entities as they are.

### 1.5 Tone

- **No customer-service voice.** Don't write "Feel free to", "Happy coding", "Good luck!" or "We hope". Clients are terse and businesslike. The analyst is a colleague, not a cheerleader.
- **No false modesty, then emphasis.** Don't write "This is only a small routine, but…".
- **No coyness for its own sake.** A period voice comes from facts and nouns (drum, desk calculator, punched card, Gas Board), not from clever indirection.

---

## Part 2. Clarity for a player who doesn't know the answer

Test every string by reading it as a player who has never heard of back substitution or pivoting and has seen only the screens before this one. If that player can't say *what they must do* after one reading, the text fails.

### 2.1 Rules

1. **Put the instruction first and the flavour after it.** Each brief starts with what the routine must produce. The client's story comes after, and the player can skip it.
2. **Flavour is optional. It never carries required information.** If deleting a flavour sentence would lose a constraint, then that sentence is a requirement in disguise. Move the requirement into `given`, `ret` or `accept` and write it plainly. Example: "whatever the answer sheet holds on arrival is not ours" means "x is not cleared". That belongs in `given`.
3. **Define each term the first time it appears, or don't use it.** This applies to *pivot, multiplier, drift, deck, residual, orthogonal, eigenvalue*. A definition is one short clause: "the pivot (the number you divide by, A[k,k])". After the first use, use the term the same way every time.
4. **Use the standard term in the instruction, including the mathematical one.** Say *sparse, tridiagonal, orthonormal, least squares, residual, condition number, Frobenius norm, Krylov subspace, singular value*, defined on first use, never a paraphrase such as "columns of length 1 at right angles". Only the name of the method a job wants the player to invent is held back (docs/redesign/TERMS.md). Write "matrix", not "table"; "zero", not "nought"; "row exchange", not "taking the equations in a different order". A client may say "table" in its story, but the `given`/`ret`/`accept` lines and every memo use the glossary words.
5. **One idea per sentence.** If a sentence has a semicolon and two facts, split it. A sentence over about 25 words usually holds two ideas.
6. **Prefer concrete numbers and examples to abstract statements.** Don't write "a tiny pivot floods the matrix with error". Write "with A = [[0.0001, 1], [1, 1]] the multiplier is 10000, and 1 − 10000 rounds to −10000: the original 1 is lost."
7. **When you name a test deck, say what is in it.** Don't write "Step through *tiny corner*". Write "Step through the deck *tiny corner* (a 2×2 matrix whose top-left entry is 0.0001)".
8. **Say exactly what will go wrong and where to look.** Write "the machine stops with *division by zero* on line 4", not "something gives way".
9. **Memos get stronger in a fixed order** (DESIGN.md §4.3):
   - Memo 1 says what the failing deck shows and where to look.
   - Memo 2 explains why it happens.
   - The last memo names the method in plain words, precise enough to code from without showing code.
   - No memo is a riddle, and none depends on the player having guessed what the previous memo meant.
10. **Don't refer back by allusion.** Don't write "TRIANGLE upside down" or "as before". Name the earlier job and say what carries over: "Like TRIANGLE, but the first equation has one unknown, so solve from the top down."
11. **State units and sizes as numbers:** "n ≤ 8", "3 significant digits", "at most 4000 cycles". Don't write "a handful", "comparable scales" or "not nearly so". If a precise condition is too technical for the card, give the test the player can apply ("no row's largest entry is more than 10 times another row's").
12. **Each fact goes in one place.** The syntax lives in the manual. The card links to the manual section, so the card doesn't need to explain it again.

### 2.2 Order of a job card

1. **What to compute** (`ret`): one sentence with symbols.
2. **What you're given** (`given`): every array, its shape, what may be overwritten, what is not initialised, size limits.
3. **How it's checked** (`accept`): the formula, then one plain sentence saying what it means.
4. **Library** (`note`): what you may call, and the name your routine will be filed under.
5. **Client's note** (`body`): two to four sentences of story. It may repeat facts from above but never adds new ones.

The current `card()` puts `body` first. Either reorder the card or make sure that the body's first sentence is the task.

### 2.3 Glossary: one word per thing

| Use | Not |
|---|---|
| number (or *entry* when it sits in a matrix/vector) | figure, value, coefficient (except "coefficient of x[j]" in an equation) |
| matrix | table |
| vector, column | sheet, answer sheet, gauge |
| zero | nought, blank |
| significant digits | figures, significant figures |
| row exchange / swap rows | taking equations in another order |
| pivot (defined on first use) | "the coefficient in the k-th place" |
| test deck, or deck | (keep, but define once in the manual and on the first card) |
| drift (defined in manual §2) | wander, error (when drift is meant) |

Owner's call: the list above is a proposal. Whatever is chosen, record it here and apply it everywhere.

---

## Part 3. Before and after (real strings)

**1. TRIANGLE, brief body (ch01)**

> Before: "The answer sheet `x` is reused from job to job; whatever it holds on arrival is not ours."

> After (in `given`): "`x` is not cleared before your routine runs and may hold numbers from an earlier deck. Write every entry of `x`."

What changed: the coy line hid a requirement. Now it says what to do.

**2. ZERO, memo 2 (ch01)**

> Before: "The order in which the equations are written down is the clerk's, not the problem's. Nothing obliges you to eliminate with the equation that happens to be in row k."

> After: "You may swap two rows of A, together with the matching two entries of b, at any point. This does not change the solution. So when A[k,k] is zero you can swap row k with a lower row that has a nonzero entry in column k."

What changed: the negative parallelism and the possessive riddle are replaced by the permission, stated plainly, and what it lets you do.

**3. STANDING ORDER, memo 2 (ch01)**

> Before: "It needs every multiplier, and the row exchanges. There are as many multipliers as there are entries below the diagonal, and elimination writes zeros into exactly those places. Nobody needs the zeros."

> After: "`solve` needs two things from `factor`: every multiplier, and the list of row exchanges. Elimination makes one multiplier for each entry below the diagonal, and sets that entry to zero. Those zeros are never read again, so `factor` can store each multiplier in the entry it just zeroed instead."

What changed: "It" now has a referent, and the closing quip is replaced by the idea it was hinting at.

**4. SMALL PIVOT, brief body (ch01)**

> Before: "They have a solution, and only one, and it does not depend delicately on the figures."

> After: "Each system has exactly one solution. Small changes to A or b change the solution only a little, so an accurate method can get all 3 digits right."

What changed: "does not depend delicately" was code for "well-conditioned". Now it says what that means for the player.

**5. Chapter 2 intro (ch02)**

> Before: "The equations now coming in are larger, and most of their coefficients are zero. A clerk does not add up columns of noughts. The machine will, if it is told to."

> After: "These matrices are larger (up to 40×40), and most entries are zero. Multiplying by zero still costs a cycle, so a routine that works through every entry will go over the cycle limit. Skip the entries you know are zero."

What changed: the personified aphorism is replaced by the actual constraint (the budget) and the action it calls for.

**6. Chapter 4 intro (ch04)**

> Before: "Six figures will not make a careless calculation careful. They only mean that it takes longer for anyone to notice. This chapter's clients want lengths and angles kept, not just equations balanced."

> After: "The Mark III keeps 6 significant digits. Each rounding error is now about 1000 times smaller than on the Mark I, but a method that loses digits still loses them. In this chapter the checks also measure lengths and angles: for example, whether two columns of Q are at right angles (their dot product is near 0)."

What changed: the epigram and the "not just" contrast are replaced by numbers and the concrete check the player will meet.

---

## Final check before committing a string

- [ ] Could a newcomer say what to do after one reading?
- [ ] Is the instruction in the first sentence, or in `ret`/`given`/`accept`?
- [ ] Would deleting every flavour sentence leave all the requirements intact?
- [ ] Is every technical term defined here or earlier, and spelled the glossary way?
- [ ] Does every deck name come with a description of the deck?
- [ ] Are there no "not X, but Y" contrasts, lists of three, aphorisms, personified machines, or closing quips?
- [ ] Are sizes, limits and examples given as numbers?
- [ ] Read it aloud. Does it sound like a colleague explaining a task at a desk?
