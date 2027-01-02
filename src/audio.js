// Plays the music and sound effects that tools/make-sound.py makes.
let ctx, out, tune, began = 0, info, clips, on = true;
const LOUD = .8, BAND = .45;
// Fetched as soon as the city is in, so it never holds up the game but the band is ready by the time someone presses play. The game carries on without sound if this fails.
import { mediaUrl } from './data.js';
import sound from '../data/sound.json';
let files; export const fetchAll = () => files ??= Promise.all([sound, ...['sounds', 'music'].map((f) => fetch(mediaUrl(`${f}.mp3`)).then((r) => r.arrayBuffer()))]).catch(() => null);

export function start() {
  if (ctx) return ctx.resume();
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ctx.createGain(); out.gain.value = on ? LOUD : 0; out.connect(ctx.destination); tune = ctx.createGain(); tune.gain.value = BAND; tune.connect(out);
  fetchAll().then(async (got) => {
    if (!got) return; const small = new OfflineAudioContext(2, 1, 24000), read = (b) => new Promise((ok, no) => small.decodeAudioData(b, ok, no)); // unpacked at 24 kHz, to save an iPad some memory
    clips = await read(got[1]); info = got[0]; const song = await read(got[2]), s = ctx.createBufferSource();
    s.buffer = song; s.loop = true; s.loopStart = info.start; s.loopEnd = info.end; s.connect(tune); began = ctx.currentTime + .05; s.start(began, info.start);
  }).catch(() => {});
}
export const toggle = () => { on = !on; if (out) out.gain.setTargetAtTime(on ? LOUD : 0, ctx.currentTime, .03); return on; };
export const pause = (p) => ctx && (p ? ctx.suspend() : ctx.resume());

function play(name, vol, { rate = 1, pan = 0, cut } = {}) {
  if (!clips) return; const c = info.sounds[name], s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = clips; s.playbackRate.value = rate; g.gain.value = vol; let end = s.connect(g);
  if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; end = end.connect(f); }
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; end = end.connect(p); }
  end.connect(out); s.start(0, c.at, c.len);
}
function duck(t) { const g = tune.gain, n = ctx.currentTime; g.setTargetAtTime(BAND / 2, n, .05); g.setTargetAtTime(BAND, n + t, .4); } // the band makes room for a fanfare

// Picking something up is a soft low pluck. It always fits the chord the band is on, and it is never the same twice running.
const WOODS = ['marimba', 'pizzicato_strings', 'acoustic_guitar_nylon'];
let last = 0, busy = 0, note = 48;
export function pop(rel) { // rel: how big the thing is next to the ball, 0 to 1. Bigger is lower.
  if (!clips) return; const t = ctx.currentTime; if (t - last < .07) return;
  busy = busy * Math.exp((last - t) / .6) + 1; last = t; // in a busy patch, each one gets quieter
  const bar = began ? Math.floor((t - began) / info.bar) % info.chords.length : 0, chord = info.chords[Math.max(0, bar)], mid = 54 - rel * 14, fits = [];
  for (let n = 36; n <= 60; n++) if (n !== note && chord.includes(n % 12) && Math.abs(n - mid) < 7) fits.push(n);
  note = fits[Math.floor(Math.random() * fits.length)] ?? 48; const base = note < 45 ? 41 : note < 52 ? 48 : 55;
  play(WOODS[Math.floor(Math.random() * 3)] + base, (.2 + .12 * rel) / Math.sqrt(busy) * (.85 + Math.random() * .3), { rate: 2 ** ((note - base + Math.random() * .12 - .06) / 12), pan: Math.random() * .6 - .3, cut: 1500 });
}
export function thud() { if (ctx) play('thud', .4, { rate: .9 + Math.random() * .2 }); }
export function crunch(big) { if (ctx) play('crunch', big ? .5 : .32, { rate: (big ? .8 : 1.05) + Math.random() * .12 }); }
export function fanfare(land) { if (!clips) return; duck(land ? 2.4 : 1); play(land ? 'land' : 'grow', land ? .5 : .32); }
export function whoosh() { if (ctx) play('whoosh', .22, { rate: .9 + Math.random() * .2 }); }
