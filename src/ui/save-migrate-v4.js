// Convert a normalized v3 save. Prefixes include their trailing newline.
export function migrateV3toV4(save, { prefixes, removed }) {
  const next = structuredClone(save);
  next.version = 4;
  next.library = {};
  next.archivedLibrary = {};
  for (const id of removed) {
    delete next.jobs[id];
    if (next.last === id) next.last = null;
  }
  for (const [id, job] of Object.entries(next.jobs)) {
    const prefix = Object.hasOwn(prefixes, id) ? prefixes[id] : {};
    for (const slot of job.slots) {
      for (const [routine, text] of Object.entries(slot.sources ?? {})) {
        if (text.trim() && Object.hasOwn(prefix, routine)) {
          const indent = /^([ \t]*)[^\s#]/m.exec(text)?.[1] ?? '';
          slot.sources[routine] = prefix[routine].replace(/^./gm, (first) => indent + first) + text;
        }
      }
      if (slot.result) slot.result.stale = true;
    }
    if (job.accepted) job.accepted.stale = true;
    job.view.checked = '';
  }
  return next;
}
