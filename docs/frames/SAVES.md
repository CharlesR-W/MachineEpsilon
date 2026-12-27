# The save (version 5), tiles and navigation

One JSON object in localStorage, `machine-epsilon.save.v5` (`fixture-save` and `demo-save` for the
test jobs and `?demo`). Shape and checks: `src/ui/save-format.js`. Storage, tabs and everything a
screen calls: `src/ui/store.js`. Pure rules: `src/ui/tiles.js`, `src/ui/navigation.js`.

```
{ version: 5, settings, ui: { reached, chapter }, last: jobId | null,
  jobs:    { jobId: { slot, slots: [{ sources, result }] x3, solved, skipped, hints } },  typed, as in version 4
  library: { jobId: { sources, slot, version, ... } },                                    typed pins, as in version 4
  frames: {
    jobs:    { jobId: { slot, hints, accepted: null | { slot, ...run },
                        slots: [{ program, result: null | run, copies: [{ id, program, at }] }] x3 } },
    library: { jobId: { program, slot, ...run } } } }                                     Frames pins
program = { routineName: [block, ...] }        any JSON inside a block; the store does not look at it
run     = { passed, complete, time, size, error, hash, version, tiles, at }   accepted runs and pins drop passed, complete
```

- **`version`** in a run is the version of the job's definition; **`tiles`** is a stamp of the tiles it
  ran with, `{ jobId: "<definition version>:<hash of the pin, or bureau>" }`, tiles of tiles included.
- **`jobs[id].solved` means accepted in the old language**; `frames.jobs[id].accepted` means accepted in
  Frames. For a published job with `frames: true` only the second counts.
- **Keep screen state out of a program** (selection, folding): everything in it counts in the hash.

## Older saves and files
- Version 4 becomes version 5 by adding an empty `frames`. Its text stays under the version-4 key as a
  backup until the browser runs out of space, or the player loads a file or erases the save.
  Version 3 goes through `migrateV3toV4` first, and its key is cleared as before.
- Files of versions 3, 4 and 5 can be loaded. Others are refused: "not a usable MACHINE EPSILON save: ...".
- A tab still running the old release writes only the version-4 key. That work is not merged; the new
  tab shows a notice asking the player to reload the old one.

## Hash
`hashSources(program)`: JSON with sorted keys, spaces that mean nothing in a step ignored. Typed text is
hashed as in version 4, so old results stay current.

## Tiles
- A pin is a copy of an accepted program. **Editing the slot does not change the tile**; `tileState().edited` says so.
- The first accepted Frames program is pinned; later ones when the player asks. After unpinning, nothing is pinned by itself.
- **"Re-check needed" is worked out, never stored.** A run stands while the definition version and every
  tile in its stamp are as they were. So pinning another `backsolve` marks `solve` and `refine`, and
  putting the first one back clears both marks.
- A marked job stays accepted: the mark is shown, and Continue and Next do not go back to it.
- A pin is **out of service**, with the Bureau's stand-in used instead, when its job's definition changed or
  it failed its re-check, until it passes again. If only a tile below it changed, it is still used, with the mark.
- Changing a job's tests, limits or stand-in program requires a new definition version.
- The graph comes from the caller of `store.init(info)`: `info.dependsOn(jobId) -> jobIds` and
  `info.versionOf(jobId) -> integer`. Without them: no tiles, version 1.

## Two tabs
Edits to different jobs, slots or routines are joined. If both tabs changed one routine, this tab's program
stays in the slot and the other's whole program goes to `slots[k].copies`; `onChange` listeners get
`{ conflicts, copies: [{ jobId, slot }] }`. Copies go only by `takeCopy` (exchange) or `dropCopy`. Typed
programs are still merged as comments.

## Navigation
Over the published list in playing order, `[{ id, chapter, main, hidden, frames }]`, and `done = store.acceptedIds(list)`.
**No job is locked.**
- **Next**: from a main job, the next main job still to do, wrapping round; from a side job, the first main job
  still to do. With the main line done: the rest of this chapter, then the other chapters, then `null` (the board).
- **Continue**: the first main-line job not yet accepted, whatever was opened last (a jump ahead or a side job
  does not move it). With the main line done: the job last opened if it is still to do, otherwise the one Next
  gives after it; `null` (the board) when every job is accepted.
- **A link** to a hidden or unknown job opens the board with a notice; the player's programs stay in the save.
