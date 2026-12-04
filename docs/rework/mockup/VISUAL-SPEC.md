# MACHINE EPSILON visual spec

Companion to `index.html` in this folder, which is the reference. Every value below is taken from its CSS. Screenshots (`A-light.png` … `K-dark.png`) are made by `node docs/rework/mockup/shots.mjs`, which also reports any element that overflows a screen or is clipped by a panel.

The mockup is drawn at 1366×768, the smallest size the game supports. Text in the mockup is placeholder written to the rules in `../STYLE.md`; the numbers in stages C and D come from real 3-digit and 4-digit runs.

## 1. Rules the design follows

1. **One primary button per screen.** The solid teal button is the next thing to do: Start, Run, Open job. When a deck passes, the primary style moves from Run to Verify. Nothing else on the screen is a solid saturated block.
2. **Warm colours mean numerical trouble and nothing else.** Yellow, orange and red appear only as drift fill, as the dropped digits on the tape, and as faults and failed decks. Titles, selections, variable names and scores are ink or teal.
3. **Fill is drift, outline is activity.** A number cell's background shows how far rounding has moved it. Its outline shows whether the last statement read or wrote it. The two never share a channel, so a cell can show both.
4. **Nothing is said by colour alone.** Pass and fail carry ✓ and ✕, heavy drift carries a corner notch, a written cell carries a word, chart tiles carry a status word.
5. **Panels arrive when they are needed.** Section 4 lists what each stage shows. A fresh job shows a neutral "Ready" state and judges nothing until a run ends.
6. **No small capitals.** Labels are sentence case at 14px or more with no letter-spacing. Capitals are kept for job titles, the brand and the RUN button.

## 2. Tokens

### 2.1 Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper-0` | `#ECE5D3` | `#101B1B` | Desk: app background |
| `--paper-1` | `#F8F4E9` | `#172625` | Panel, top bar, console |
| `--paper-2` | `#FFFDF6` | `#1E3130` | Job card, editor, number cell, input |
| `--paper-3` | `#EFE9DA` | `#132120` | Sunken: tab strip, inline code, disabled |
| `--rule` | `#D3CAB3` | `#2E4442` | Panel borders, dividers |
| `--rule-strong` | `#8A826A` | `#648480` | Control borders (3:1 or better on every paper) |
| `--ink` | `#1E2B2B` | `#ECE6D6` | Text, numbers; "written" outline |
| `--ink-2` | `#465352` | `#B9C2BC` | Secondary text |
| `--ink-3` | `#586462` | `#93A09B` | Meta text, line numbers, locked items |
| `--teal` | `#1E5E5A` | `#6CC5BA` | Primary button, keywords, links, selection, pass |
| `--teal-deep` | `#123F3C` | `#3E8F86` | Primary button edge |
| `--teal-tint` | `#DBE9E4` | `#1F3F3C` | Next-line band, passed deck, feeder tile |
| `--teal-line` | `#23857E` | `#5FD0C4` | "Read" outline, focus ring, coach ring |
| `--on-teal` | `#FFFDF6` | `#0E1A1A` | Text on teal |
| `--note` | `#E4EFEA` | `#1C3835` | Analyst's note, unread memo |
| `--fail` | `#A8322B` | `#F0776B` | Fault, failed deck, dropped digits |
| `--fail-tint` | `#F4DDD6` | `#43231F` | Failed deck chip, fault status line |
| `--inv-bg` / `--inv-ink` | `#1E2B2B` / `#FFFDF6` | `#ECE6D6` / `#101B1B` | Coach-mark bubble |

Drift ramp (cell fill, with the text colour to use on it):

| Level | Relative drift, p digits | Light fill / text | Dark fill / text |
|---|---|---|---|
| 0 | below 10^-p | `--paper-2` / ink | `--paper-2` / ink |
| 1 | first fifth of the log scale | `#F8E7B0` / `#1E2B2B` | `#3F3A1F` / `#ECE6D6` |
| 2 | | `#F3C873` / `#1E2B2B` | `#6E551C` / `#ECE6D6` |
| 3 | | `#EA9C4C` / `#1E2B2B` | `#C07A22` / `#101B1B` |
| 4 | | `#E07243` / `#1E2B2B` | `#E07A45` / `#101B1B` |
| 5 | 0.5 or more: no digit correct | `#A8322B` / `#FFFDF6` | `#F45B4E` / `#101B1B` |

The scale is the one in DESIGN §7.4: t = (log10(drift) + p) / p, clamped to 0..1. The game may interpolate between the stops; the five stops are what the legend shows. Lightness is monotone in both themes (darker = worse in light, brighter = worse in dark), so the ramp survives greyscale and red-green colour blindness. Levels 4 and 5 add a notch in the top-left corner.

Measured contrast (WCAG ratio): ink on any paper ≥ 11; ink-2 ≥ 6.4; ink-3 ≥ 4.9; teal text ≥ 6.0; fail text ≥ 4.9; text on teal 7.4 (light) and 8.7 (dark); number on drift fill ≥ 4.6 (light) and ≥ 5.1 (dark).

Theme is chosen by `data-theme="light|dark"` on `<html>`, defaulting to `prefers-color-scheme`. Light is the designed default. The title painting gets a darker scrim in dark mode.

### 2.2 Type

Families: IBM Plex Sans (interface), IBM Plex Sans Condensed (titles), IBM Plex Mono (code and every number), IBM Plex Serif (the client's letter and the title card). The game has no build step and must work offline, so ship the woff2 files in `assets/fonts/` instead of linking Google Fonts. Fallbacks: `system-ui`, `"Arial Narrow"`, `ui-monospace`, `Georgia`. All numbers use `font-variant-numeric: tabular-nums` and the true minus sign (−).

| Role | Font | Size / line | Weight |
|---|---|---|---|
| Chapter heading (job select) | Sans Condensed | 34 / 40 | 700 |
| Job title on card | Sans Condensed, capitals, +0.03em | 26 / 30 (23 / 27 folded) | 700 |
| Job title in top bar | Sans Condensed, capitals | 18 | 700 |
| RUN button | Sans Condensed, capitals, +0.08em | 21 | 700 |
| Brand | Sans Condensed, capitals, +0.08em | 16 | 700 |
| Panel title | Sans | 15 / 20 | 600 |
| Body, status line | Sans | 15 / 22 | 400 |
| Client's letter | Serif | 16 / 24 | 400 |
| Button | Sans | 15 (14 small, 17 large) | 600 |
| Code in editor | Mono | 16 / 26 (15.5 / 25 with tabs) | 400, keywords 600 |
| Number in cell | Mono | 16 (14 in a 6-column grid) | 500 |
| Score figure | Mono | 22 / 27 | 600 |
| Tape | Mono | 14.5 / 27 | 400, last row 600 |
| Meta: panel sub-label, table heading, deck caption | Sans | 14 / 18 | 400–500 |
| Smallest allowed: key hints, row indices, score sub-line, chart tile status | Sans or Mono | 13–13.5 | 400–500 |

Nothing a player must read to play is below 14px. The 13px tier is only for hints that repeat elsewhere.

### 2.3 Space, shape, depth

- Spacing steps: 4, 8, 12, 16, 24, 32, 48 px. Panel gap and screen padding 12 (20–24 on the first job). Panel body padding 12×14. Card padding 16×18.
- Radius: 3 number cell, 4 card and tile, 6 panel, button and segmented control, 13 chip (pill).
- Borders: 1px `--rule` on panels; 1px `--rule-strong` on controls; 1.5px teal on secondary buttons and open tiles; 2px teal rule under a card title; 2px ink under a chapter heading.
- Shadow: only the job card, notes and coach bubbles lift off the page (`0 1px 0 rgba(60,50,30,.10), 0 8px 18px -10px rgba(60,50,30,.35)`). Buttons have a hard 2–3px bottom edge instead of a blur. Panels are flat.
- No texture, rivets or gradients. The paper feel comes from the colours and the card.

## 3. Components

**Panel.** `--paper-1`, 1px rule, radius 6. Header 40px: title (15/600) on the left, one line of plain-language sub-label after it, controls on the right. At most one control group per header.

**Job card.** `--paper-2`, radius 4, card shadow, punched hole top right. Order: job number (mono, teal), title, "From …", 2px teal rule, the letter in serif, then a two-column list (Given / Return / Accepted / Library; labels 14–15px ink-3, 70–78px column), dashed rule, memos, and "Skip this job" as a plain link. From Chapter 2 the card folds to title + Return + Accepted with a "Full card" link, and the freed space holds the Library list.

**Buttons.** Height 40 (32 small, 52 large, 56 RUN).

| Kind | Look | Used for |
|---|---|---|
| Primary | teal fill, `--on-teal` text, 3px `--teal-deep` bottom edge | the one next action |
| Secondary | `--paper-2`, 1.5px teal border, teal text | Verify, Got it |
| Plain | `--paper-2`, 1px `--rule-strong`, ink text, 2px rule bottom edge | Step, Fast |
| Quiet | no fill; optional 1px rule border; ink-2 text | Restart, Jobs, Manual, Menu |
| Disabled | `--paper-3`, dashed `--rule-strong`, ink-3 text, no edge | e.g. Stop when nothing runs |

Hover: fill shifts one paper step (primary to `--teal-deep`). Pressed: translate down 2px and drop the bottom edge. Focus: 2px `--teal-line` ring at 2px offset on every control. Key hints sit inside the button in 12.5px mono and are shown only for keys that work while the editor has focus (F-keys).

**Number cell.** 38–42px high (28–30 in a 6-column grid), min width fits p digits plus sign and point, right-aligned mono, 3px gap between cells, row and column indices in 13px ink-3.

| State | Look |
|---|---|
| Idle | `--paper-2`, 1px rule |
| Read by the last statement | 2px `--teal-line` inner + 1px outer outline; fill unchanged |
| Written by the last statement | 3px ink outline with a 1px paper gap inside; a "written" tab under the cell when the cell is large enough |
| Drift 1–5 | fill from the ramp, no border; notch at 4 (3.5px) and 5 (5px) |
| Fault (the cell a faulting statement touched) | `--fail` diagonal stripes, white 600 text, shows the cause (`÷ 0`) |
| Diverged shadow | grey hatch on `--paper-3`, ink-2 text |
| Not set | dashed border, no fill, "not set" in ink-3 (a dash in dense grids) |
| Integer | idle look with ink-2 text; never takes drift fill |

Outlines stay until the next statement runs; they do not time out, so a paused machine always shows what just happened. Scalars and loop variables use the same cell at 32px, so drift shows on scalar-only jobs such as 0.4. One line under the arrays (the inspector) spells out the hovered or last-written cell: stored value, unrounded value, drift in words.

Large arrays: up to 8 columns keep numbers. Beyond that the grid becomes a heat map of 14px squares with the inspector giving the value. An input array that has not been written folds to one line ("A 6×6 input, unchanged · Show"). A vector whose entries share a small exponent factors it out to the row end (`×10⁻⁴`).

**Tab (routine).** 33px, mono 14.5, `--paper-1` on a `--paper-3` strip. Active: `--paper-2`, 3px teal top border, weight 600. A ▶ marks the routine on the call stack's bottom; ❙❙ marks the one paused in. Library routines carry the word "library" and open read-only. Tabs appear at 1.6, the first two-routine job; before that the header reads "Your routine".

**Segmented control.** 1px `--rule-strong`, radius 6, 14px; selected segment is teal fill. Used for Values / Drift / Size and for slots A / B / C.

**Tape.** A real table: Line, Operation, Exact result, Stored, Cycles. Right-aligned mono. The digits that rounding removes are `--fail`, weight 600, underlined. Newest row last, on `--paper-2` at weight 600. The immediate line is a 40px row under the tape, present from 0.4.

**Deck chip.** 29×34, number above, ✓ or ✕ below. Untested: paper. Passed: teal tint, teal border. Failed: fail tint, fail border. Current: 2px ink ring at 2px offset. The caption above reads "Test decks: 6 of 10 passed at the last Verify"; the full deck name is in the status line.

**Score figure.** Label (14px), value (mono 22/600), one sub-line (13px: unit, limit, bureau figure). Teal when the last Verify accepted, ink otherwise, an ink-3 dash while no run has ended. "Error" is always acceptance ÷ tolerance with the sub-line "passes at 1 or less"; no second error number and no e-notation.

**Status line.** One 40px line between the work area and the console, and the only place state is reported. Ready (grey dot), Paused (teal square), Accepted (teal tint and border), Not accepted or Stopped (fail tint and border), each with at most one action button on the right.

**Tutorial note.** From the senior analyst. `--note` fill, 1px teal border with a 5px teal left edge, card shadow, 14px pointer to its target, width 330–400. Header: initials disc, "Senior analyst", "1 of 3". Body 15/22, optional code sample on `--paper-2`. One secondary button ("Got it") and at most one link. One note on screen at a time; it never covers the control it points at or the first five editor lines. Notes are re-readable from the Manual.

**Coach mark.** For a control that has just appeared. A 2px `--teal-line` ring 4–6px outside the control, pulsing, plus a one-line dark bubble that starts with "New." Dismissed by using the control or after 20 seconds. Never shown at the same time as a tutorial note.

**Chart tile.** 48px, two lines: title (Sans Condensed 14/600), then status glyph + word and the job number (mono 13). Accepted: plain card, teal ✓. Open: 1.5px teal border, teal "open". Selected: teal fill. Feeder of the selected job: teal tint, 4px teal left bar, "called: ⟨routine⟩". Skipped: dashed border, "» skipped". Verify again: 1.5px ink border, "! verify again". Locked: no fill, ink-3 text.

Icons (▶ ✓ ✕ ★ » !) are text glyphs in the mockup; ship them as 16px inline SVG so they do not depend on font coverage.

## 4. Layout by stage

Frame for every job screen, top to bottom: top bar 48, work area (fills), status line 44 (40 + margins), console 88. The work area is a three-column grid with 12px gaps. At widths above 1366 the centre column takes the extra space up to 760px, then the memory column up to 640px, then the margins grow; cells and type do not scale up.

| Stage | Columns (px at 1366) | Left | Centre | Right | Console |
|---|---|---|---|---|---|
| B. First job (0.1–0.3) | 348 / flex / 332, 20–24 padding | Job card: letter, Given, Return, Accepted, memos | "Your routine": signature line + editor. Tape panel appears after the first arithmetic step. | Memory: the arrays, the answer, n | Step, RUN; two lines of plain help; Verify |
| C. Mid-game (0.4–1.7) | 300 / flex / 420 | Card adds Library line and "Skip this job" | Editor (flex) over Tape (216) | Memory with Values / Drift, legend, inspector, variables | Step, RUN, Fast, Restart · deck chips · Time, Size, Error · Verify |
| D. Late game (2.1 on) | 272 / flex / 540 | Folded card over Library list | Tabs + signature + slots, editor (flex) over Tape with immediate line (214) | Memory with third view, folded inputs, 6-column grids, variables, `acc` | same as C; call stack sits in the status line |

When each element first appears (from the audit's inventory): tape after the first step of 0.1; score figures after the first Verify; "‹ Jobs" after the first acceptance; Fast and deck chips at 0.2; Drift toggle, immediate line and the digits chip's meaning at 0.4; Library and Skip at 1.1–1.3; routine tabs and slots at 1.6; Size view at 2.1; `acc` at 3.1. Each arrival gets one coach mark.

**A. Title.** The painting full-bleed (`center / cover`), a bottom scrim, one card 620px wide centred 44px from the bottom: one sentence in serif 17/26, one large primary button, three text links. The painted title is the logo, with a visually hidden `<h1>` for screen readers. A returning player gets "Continue: ⟨job⟩" as primary.

**E, early.** Top bar, then 52px down and 56px in: chapter heading, one line of status, a row of five index cards (16px gap, 236px tall), and one dashed strip for the next chapter. The next job is ringed in teal and holds the screen's primary button. Finished cards show an ACCEPTED stamp and their three figures. Locked cards are dashed and say what opens them.

**E, late.** Eight equal columns (7px gap, 20px side padding), each a chapter heading (number, name, digits) over its tiles. All 45 jobs fit at 1366×768 without scrolling or truncation. A drawer card at the bottom describes the selected job, lists the library routines it calls and holds the primary "Open job". Dependency curves are gone: selecting a job tints its feeders and names the routine on each. The chart replaces the early view when Chapter 2 opens; before that each chapter is a row of cards.

## 5. Motion

All motion is short, functional and off under `prefers-reduced-motion` (states then change instantly; the coach ring becomes a static halo).

| Event | Motion |
|---|---|
| Step | Next-line band moves with no animation. Read and written outlines appear at once. A written number cross-fades in 90ms. |
| Run (animated) | Same as Step at the chosen rate. Above 20 steps a second, outlines are drawn only for writes. |
| Drift fill changes | Background colour eases over 160ms, so a cell igniting is seen and does not flash. |
| Tape | New row slides up 8px and fades in over 120ms. |
| Panel or control arriving for the first time | Fades and rises 6px over 200ms, then its coach mark starts. |
| Coach ring | 1.8s pulse (ring shadow from 0 to 12px, fading), until dismissed. |
| Button press | 2px down, 60ms. |
| Accepted | The ACCEPTED stamp scales from 1.15 to 1 with a −2° tilt over 180ms, once. No confetti, no sound unless sound is on. |
| Fault | The faulting cell and line appear in their fault state at once. Nothing shakes or blinks. |
| Screen change (title → job, job ↔ chart) | 150ms cross-fade. |
