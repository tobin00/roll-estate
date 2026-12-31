// All sound is made here with Web Audio: no files to download.
let ctx, out, music, on = true, step = 0, next = 0, timer;
const PENTA = [0, 2, 4, 7, 9], hz = (m) => 440 * 2 ** ((m - 69) / 12);

function tone(f, t, len, type, vol, to = out, slide) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + len);
  o.connect(g).connect(to); o.start(t); o.stop(t + len + .02);
}
export function start() {
  if (ctx) return ctx.resume();
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  out = ctx.createGain(); out.gain.value = on ? .5 : 0; out.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = .3; music.connect(out);
  next = ctx.currentTime + .1; timer = setInterval(tick, 90);
}
export const toggle = () => { on = !on; if (out) out.gain.setTargetAtTime(on ? .5 : 0, ctx.currentTime, .03); return on; };
export const pause = (p) => ctx && (p ? ctx.suspend() : ctx.resume());

// A bouncy four-chord stroll, 116 beats a minute, with a melody that varies each time round.
const CH = [[53, 57, 60, 64], [50, 53, 57, 60], [55, 58, 62, 65], [48, 52, 55, 58]], TUNE = [12, 0, 16, 14, 0, 12, 9, 0, 7, 0, 9, 12, 0, 9, 0, 0];
function tick() {
  if (ctx.state !== 'running') return;
  while (next < ctx.currentTime + .25) {
    const e = step % 8, bar = Math.floor(step / 8), c = CH[bar % 4], sw = e % 2 ? .035 : 0, t = next + sw;
    if (e === 0 || e === 3 || e === 4) tone(hz(c[e === 3 ? 2 : 0] - 12), t, .26, 'triangle', .5, music);
    if (e === 2 || e === 6 || e === 7) for (const n of c.slice(1)) tone(hz(n + 12), t, .12, 'square', .045, music);
    const m = TUNE[(step + (bar % 8 > 3 ? 5 : 0)) % 16]; if (m && bar % 8 !== 7) tone(hz(c[0] + 12 + m), t, .24, 'sine', .3, music);
    if (e % 2) tone(7000, t, .025, 'square', .02, music);
    next += 60 / 116 / 2; step++;
  }
}
let run = 0, last = 0;
export function pop(rel) { // rel: how big the thing is next to the ball, 0 to 1. Quick pickups climb the scale.
  if (!ctx) return; const t = ctx.currentTime; if (t - last < .03) return;
  run = t - last < .7 ? run + 1 : 0; last = t; const n = Math.min(run, 14), f = hz(72 - rel * 16 + PENTA[n % 5] + 12 * Math.floor(n / 5));
  tone(f, t, .13, 'triangle', .35, out, f * 1.5);
}
export function thud() { if (!ctx) return; tone(130, ctx.currentTime, .2, 'triangle', .7, out, 45); }
export function crunch(big) { if (!ctx) return; const t = ctx.currentTime; tone(big ? 90 : 150, t, .35, 'sawtooth', .22, out, 40); for (const [i, n] of [60, 64, 67].entries()) tone(hz(n + (big ? 0 : 12)), t + i * .04, .25, 'triangle', .2); }
export function fanfare() { if (!ctx) return; const t = ctx.currentTime; for (const [i, n] of [60, 64, 67, 72, 76, 79].entries()) tone(hz(n), t + i * .08, .5, 'square', .09); }
export function whoosh() { if (!ctx) return; tone(220, ctx.currentTime, .25, 'sine', .25, out, 660); }
