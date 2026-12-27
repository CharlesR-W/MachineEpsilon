// frames-merge.js — two tabs changed the save: join their edits. Programs that differ are both
// kept: this tab's stays in the slot, the other tab's becomes a copy beside it.
import { blankFramesJob } from './save-format.js';
import { canonical, hashSources } from './sheet-hash.js';

const same = (a, b) => canonical(a ?? null) === canonical(b ?? null);
const sameProgram = (a, b) => canonical(a ?? null, true) === canonical(b ?? null, true);

/** Write to `target` the fields that `local` changed, added or removed since `base`. */
export function copyEdits(base, local, target) {
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (same(local[key], base[key])) continue;
    if (local[key] === undefined) delete target[key];
    else target[key] = local[key];
  }
}

/** Put a program beside the one in a slot, unless the slot has it already. */
export function keepCopy(slot, program) {
  if (!program) return false;
  const id = hashSources(program);
  if (slot.copies.some((c) => c.id === id) || sameProgram(slot.program, program)) return false;
  slot.copies.push({ id, program, at: Date.now() });
  return true;
}

function mergeSlot(old, mine, slot) {
  if (!same(mine.result, old.result)) slot.result = mine.result;
  const had = new Set(old.copies.map((c) => c.id)), have = new Set(mine.copies.map((c) => c.id));
  slot.copies = slot.copies.filter((c) => have.has(c.id) || !had.has(c.id));
  for (const c of mine.copies) if (!had.has(c.id) && !slot.copies.some((d) => d.id === c.id)) slot.copies.push(c);
  if (same(mine.program, old.program)) return false;
  const theirs = slot.program, merged = { ...theirs };
  let clash = false;
  for (const name of new Set([...Object.keys(old.program || {}), ...Object.keys(mine.program || {})])) {
    const a = old.program?.[name], b = mine.program?.[name], c = theirs?.[name];
    if (same(a, b)) continue;
    if (!same(c, a) && !sameProgram(c, b)) clash = true;
    if (b === undefined) delete merged[name]; else merged[name] = b;
  }
  slot.program = Object.keys(merged).length ? merged : null;
  return clash && keepCopy(slot, theirs);
}

/** Apply to `next` what `local` changed since `base`. Returns the slots given a copy: [{ jobId, slot }]. */
export function mergeFrames(base, local, next) {
  const copies = [], theirPins = { ...next.library };
  copyEdits(base.library, local.library, next.library);
  for (const [id, job] of Object.entries(local.jobs)) {
    const before = base.jobs[id] || blankFramesJob();
    if (same(before, job)) continue;
    const target = next.jobs[id] ||= blankFramesJob();
    const { slots, hints, ...fields } = job, { slots: oldSlots, hints: oldHints, ...oldFields } = before;
    copyEdits(oldFields, fields, target);
    if (hints !== oldHints) target.hints = Math.max(target.hints, hints);
    slots.forEach((slot, k) => { if (mergeSlot(oldSlots[k], slot, target.slots[k])) copies.push({ jobId: id, slot: k }); });
  }
  // Both tabs changed one pin: this tab's stands. Keep the other program, if no slot has it.
  for (const [id, pin] of Object.entries(theirPins)) {
    const now = next.library[id];
    if (now?.hash === pin.hash || base.library[id]?.hash === pin.hash) continue;
    const { slots } = next.jobs[id] ||= blankFramesJob();
    if (slots.some((s) => sameProgram(s.program, pin.program) || s.copies.some((c) => c.id === pin.hash))) continue;
    if (keepCopy(slots[pin.slot], pin.program)) copies.push({ jobId: id, slot: pin.slot });
  }
  return copies;
}
