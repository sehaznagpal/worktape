// Synthesises the timer sounds into assets/sounds/ as 16-bit mono WAV files (bundled with
// the app, so it stays offline). Run: node scripts/make-sounds.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const RATE = 44100;
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');
fs.mkdirSync(out, { recursive: true });

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// Deterministic noise so rebuilding gives identical files.
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

// Tape clunk: the play key snapping up (filtered click) over a low mechanical thump.
function clunk() {
  const n = Math.round(RATE * 0.35);
  const s = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = 140 * Math.exp(-t * 9) + 45; // pitch drops
    const thump = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 22) * 0.75;
    lp += (noise() - lp) * 0.35; // softened noise burst
    const click = lp * Math.exp(-t * 90) * 0.6;
    const click2 = t > 0.06 ? noise() * Math.exp(-(t - 0.06) * 140) * 0.18 : 0;
    s[i] = (thump + click + click2) * 0.8;
  }
  return s;
}

// Soft bell: a few inharmonic partials with long, gentle decays.
function bell() {
  const n = Math.round(RATE * 2.6);
  const s = new Float32Array(n);
  const base = 880;
  const partials = [
    [1, 0.6, 1.6],
    [2.76, 0.22, 2.4],
    [5.4, 0.1, 3.6],
    [8.93, 0.05, 5],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    let v = 0;
    for (const [ratio, amp, decay] of partials)
      v += Math.sin(2 * Math.PI * base * ratio * t) * amp * Math.exp(-t * decay);
    s[i] = v * attack * 0.45;
  }
  return s;
}

fs.writeFileSync(path.join(out, 'clunk.wav'), wav(clunk()));
fs.writeFileSync(path.join(out, 'bell.wav'), wav(bell()));
console.log('Wrote assets/sounds/clunk.wav and bell.wav');
