// screen.js — the Frames job screen. (Stub: the interface the shell builds on.)
import { h } from '../format.js';

export class FramesScreen {
  /** app: the App of main.js; job: the Frames job (adapter frameJob(id)). Mounts itself with app.mount(). */
  constructor(app, job) {
    Object.assign(this, { app, job, slot: 0 });
    this.root = h('div', { class: 'fr-screen' }, job.title);
    app.mount(this.root);
  }
  /** Elements for the right of the top bar: this slot's figures, the A B C slots. */
  topEls() { return []; }
  /** Extra items for the ☰ menu: [label, fn] or null for a rule. */
  menuItems() { return []; }
  /** The save changed (remote: { conflicts, copies } when another tab did it). */
  onStore(remote) {}
  destroy() {}
}
