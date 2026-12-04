// audio.js — small relay ticks. Off unless the player turns them on.
import * as store from './store.js';

let ctx = null;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function blip(freq, dur, type = 'square', gain = 0.03, when = 0) {
  const c = ac(); if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

let lastTick = 0;
export function sound(kind) {
  if (!store.settings().sound) return;
  const now = performance.now();
  switch (kind) {
    case 'step': if (now - lastTick > 35) { lastTick = now; blip(1900, 0.018, 'square', 0.018); } break;
    case 'fault': blip(110, 0.28, 'sawtooth', 0.05); blip(82, 0.3, 'square', 0.03, 0.05); break;
    case 'accept': blip(660, 0.09, 'triangle', 0.06); blip(990, 0.16, 'triangle', 0.06, 0.09); break;
    case 'reject': blip(300, 0.1, 'triangle', 0.05); blip(200, 0.18, 'triangle', 0.05, 0.1); break;
    case 'click': blip(1200, 0.012, 'square', 0.012); break;
  }
}
