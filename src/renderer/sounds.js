// Tape-deck sounds, synthesised with Web Audio (no files, works offline).
// All levels are deliberately quiet; tune VOLUME to taste.

const VOLUME = 0.5;
let ctx = null;
let enabled = true;

export function setSoundsEnabled(on) {
  enabled = !!on;
}

function audio() {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(c, seconds) {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function envelope(c, t, peak, attack, release) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak * VOLUME, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  return g;
}

// A short plastic click (clack of a button or the case lid).
function click(c, t, { freq = 2400, peak = 0.35, release = 0.035 } = {}) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 0.06);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 1.4;
  const g = envelope(c, t, peak, 0.002, release);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + 0.07);
}

// A low mechanical thump.
function thump(c, t, { from = 150, to = 55, peak = 0.45 } = {}) {
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + 0.09);
  const g = envelope(c, t, peak, 0.004, 0.1);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.12);
}

// Opening the shelf: a light case click.
export function soundOpen() {
  const c = audio();
  if (!c) return;
  click(c, c.currentTime, { freq: 3200, peak: 0.18, release: 0.025 });
}

// Closing the shelf: a slightly lower click.
export function soundClose() {
  const c = audio();
  if (!c) return;
  click(c, c.currentTime, { freq: 2200, peak: 0.14, release: 0.025 });
}

// Pressing play: the "chunk" of a play key, then the motor whirs up while things open.
export function soundPlay(whirSeconds = 0.9) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  click(c, t, { freq: 1800, peak: 0.4, release: 0.04 });
  thump(c, t + 0.01);
  click(c, t + 0.07, { freq: 2600, peak: 0.2, release: 0.03 });

  // Motor whir: a soft buzz plus filtered hiss, pitching up then settling.
  const start = t + 0.1;
  const end = start + whirSeconds;
  const motor = c.createOscillator();
  motor.type = 'sawtooth';
  motor.frequency.setValueAtTime(70, start);
  motor.frequency.exponentialRampToValueAtTime(118, start + 0.25);
  motor.frequency.setValueAtTime(118, end - 0.2);
  motor.frequency.exponentialRampToValueAtTime(90, end);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 380;
  const hiss = c.createBufferSource();
  hiss.buffer = noiseBuffer(c, whirSeconds + 0.2);
  const hp = c.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = 5200;
  hp.Q.value = 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(0.06 * VOLUME, start + 0.15);
  g.gain.setValueAtTime(0.06 * VOLUME, end - 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  const hg = c.createGain();
  hg.gain.value = 0.35;
  motor.connect(lp).connect(g);
  hiss.connect(hp).connect(hg).connect(g);
  g.connect(c.destination);
  motor.start(start);
  hiss.start(start);
  motor.stop(end + 0.05);
  hiss.stop(end + 0.05);
}

// Eject: a spring-loaded clunk as the tape pops out.
export function soundEject() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  click(c, t, { freq: 1500, peak: 0.35, release: 0.05 });
  thump(c, t + 0.02, { from: 110, to: 70, peak: 0.35 });
  click(c, t + 0.12, { freq: 3000, peak: 0.16, release: 0.03 });
}

// Bundled timer sounds (assets/sounds): a tape clunk and a soft bell.
const files = {};
function playFile(name, delay = 0) {
  if (!enabled) return;
  files[name] ??= new Audio(new URL(`../../assets/sounds/${name}.wav`, import.meta.url).href);
  const a = files[name];
  setTimeout(() => {
    try {
      a.currentTime = 0;
      a.volume = 0.8;
      a.play().catch(() => {});
    } catch {}
  }, delay);
}

// Side A ran out: the clunk of the play key popping up, then a soft bell.
export function soundSideDone() {
  playFile('clunk');
  playFile('bell', 220);
}

// The break is over: just the bell.
export function soundBreakDone() {
  playFile('bell');
}

// Saving a tape: two quick clicks, like snapping a case shut.
export function soundSave() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  click(c, t, { freq: 2600, peak: 0.22, release: 0.03 });
  click(c, t + 0.06, { freq: 1900, peak: 0.26, release: 0.04 });
}
