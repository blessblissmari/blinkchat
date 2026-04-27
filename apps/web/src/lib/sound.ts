/** Minimal sound effects via WebAudio. No assets, all generated. */

let ctx: AudioContext | null = null;

function ensure(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

function blip(freq: number, durMs: number, type: OscillatorType = 'sine', gain = 0.06) {
  const ac = ensure();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain;
  osc.connect(g).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + durMs / 1000);
}

export const sounds = {
  message() {
    blip(880, 80, 'sine');
    setTimeout(() => blip(1320, 80, 'sine'), 90);
  },
  nudge() {
    for (let i = 0; i < 3; i++) setTimeout(() => blip(220, 100, 'square', 0.1), i * 90);
  },
  signin() {
    blip(660, 100, 'sine');
    setTimeout(() => blip(880, 100, 'sine'), 100);
    setTimeout(() => blip(1100, 140, 'sine'), 220);
  },
  buddyOnline() {
    blip(720, 80, 'triangle');
    setTimeout(() => blip(960, 100, 'triangle'), 100);
  },
};
