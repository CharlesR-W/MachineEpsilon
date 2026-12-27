// tiles.js — which program stands behind each earned tile, and which accepted results that settles.
// Pure functions over `frames`, the Frames half of a save (docs/frames/SAVES.md), and `graph`,
// supplied by the caller: { dependsOn(jobId) -> ids of the jobs whose tiles it may call,
// versionOf(jobId) -> version of the job's definition }. Nothing here is stored: every
// "re-check needed" mark is worked out from the stamps, so putting a pin back also clears the marks.

/** Is the player's pin in use? Not if the job's definition changed or the pin failed its re-check. */
export function inUse(frames, id, graph) {
  const pin = frames.library[id];
  return pin && !pin.failed && pin.version === graph.versionOf(id) ? pin : null;
}

/** What a tile is at the moment: the definition it was judged by, and the program (or the stand-in). */
const stampOf = (frames, id, graph) => `${graph.versionOf(id)}:${inUse(frames, id, graph)?.hash ?? 'bureau'}`;

/**
 * The tiles behind a program, including those its tiles call: { programs, stamp }. `programs` has the
 * player's pinned programs; a job in `stamp` but not in `programs` uses the Bureau's stand-in.
 * @param uses  the jobs whose tiles the program calls, if known; otherwise all it may call
 */
export function tilesFor(frames, jobId, graph, uses = graph.dependsOn(jobId)) {
  const programs = {}, stamp = {}, queue = [...uses];
  while (queue.length) {
    const id = queue.pop();
    if (id === jobId || Object.hasOwn(stamp, id)) continue;
    stamp[id] = stampOf(frames, id, graph);
    const pin = inUse(frames, id, graph);
    if (pin) programs[id] = structuredClone(pin.program);
    queue.push(...(pin ? Object.keys(pin.tiles) : graph.dependsOn(id)));
  }
  return { programs, stamp };
}

/**
 * Why a run of a job (an accepted one, a slot's result or a pin) no longer stands, or null:
 * { definition: the job itself changed, tiles: [jobs whose tile changed], failed: it was run again and failed }.
 */
export function recheck(frames, jobId, run, graph) {
  const definition = run.version !== graph.versionOf(jobId), failed = !!run.failed;
  const tiles = Object.keys(run.tiles).filter((id) => run.tiles[id] !== stampOf(frames, id, graph));
  return definition || failed || tiles.length ? { definition, tiles, failed } : null;
}

/** Ids of the accepted jobs that need a re-check. */
export const recheckList = (frames, graph) => Object.entries(frames.jobs)
  .filter(([id, job]) => job.accepted && recheck(frames, id, job.accepted, graph)).map(([id]) => id);
