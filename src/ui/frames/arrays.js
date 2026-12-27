// arrays.js — the arrays of one test, stop by stop. (Stub: the interface the job screen builds on.)
import { h } from '../format.js';

export class ArraysView {
  /**
   * job: the Frames job; views: { tape, drift } from the adapter's viewsOf(job);
   * onStop(frame | null): the shown stop changed (frame = { i, rec, state } from TestView.frame);
   * onPick(text): the player picked a part on the arrays while composing ('A.below', 'A.hereBelow', 'x').
   */
  constructor({ job, views, onStop = () => {}, onPick = () => {} }) {
    Object.assign(this, { job, views, onStop, onPick });
    this.el = h('section', { class: 'card fr-arrays' }, 'arrays');
  }
  /** Show another run (an adapter TestView). keep: stay at the same stop number where the new run has it. */
  setView(view, { keep = true } = {}) { this.view = view; }
  /** Go to stop i (-1: memory before the first step). */
  async show(i) {}
  /** Go to the first stop at a place { routine, path, pos? } near the shown stop; false when there is none. */
  async goTo(place) { return false; }
  /** While a step is composed in a block: draw the arrays cut as that block cuts them, parts clickable. null ends it. */
  setCompose(compose) {}
  /** What a step would do (the adapter's previewAt result), drawn over the arrays; null clears. */
  setPreview(preview) {}
  /** Light parts on the arrays (a palette tile is under the pointer): [{ name, part }] or null. */
  highlight(refs) {}
  destroy() {}
}
