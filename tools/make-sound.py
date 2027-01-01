"""Writes and plays the game's music and its sound effects.

    pip install numpy scipy        (and ffmpeg)
    python3 tools/make-sound.py [cache folder]

The tune is original: an easy, swung strut at 92 beats a minute. It plays the whole time someone is playing, so it stays
in the background: nothing sharp, nothing on every beat, a different player on each tune, and stretches with no tune at all.
It is played by FluidR3, one recording per note, from github.com/gleitz/midi-js-soundfonts and paulrosen/midi-js-soundfonts (CC BY 3.0).
Writes public/data/music.mp3, sounds.mp3 and sound.json (where each sound starts, and the chord in every bar).
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/sound'; os.makedirs(CACHE, exist_ok=True)
SR = 44100; BPM = 92; S16 = 60 / BPM / 4; BAR = S16 * 16; rng = np.random.default_rng(20)
NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
loaded = {}
def sample(inst, midi):
    if (inst, midi) not in loaded:
        name = f'{NAMES[midi % 12]}{midi // 12 - 1}'; path = f'{CACHE}/{inst}-{name}.mp3'
        who = 'paulrosen' if inst == 'percussion' else 'gleitz'
        if not os.path.exists(path): subprocess.run(['curl', '-sfL', '-m', '60', '--retry', '3', '-o', path, f'https://raw.githubusercontent.com/{who}/midi-js-soundfonts/gh-pages/FluidR3_GM/{inst}-mp3/{name}.mp3'], check=True)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, 'f4').reshape(-1, 2).astype(float); start = np.argmax(np.abs(a).max(1) > .004); loaded[inst, midi] = a[start:]
    return loaded[inst, midi]
def filt(a, kind, hz, order=2): return sosfilt(butter(order, hz, kind, fs=SR, output='sos'), a, axis=0)

class Track:  # one player: where they stand, how loud (in dB, measured at their busiest), how much room around them
    def __init__(s, n, inst, gain, pan=0, room=.15, cut=None, low=None, loose=.006): s.a = np.zeros((n, 2)); s.inst, s.gain, s.pan, s.room, s.cut, s.low, s.loose = inst, gain, pan, room, cut, low, loose
    def note(s, t, midi, length, vel=1.):
        a = sample(s.inst, midi); hold = int(length * SR); rel = int((.05 if s.inst != 'percussion' else .25) * SR); a = a[:hold + rel].copy()
        if len(a) > hold: a[hold:] *= (np.linspace(1, 0, rel)[:len(a) - hold, None]) ** 1.5
        i = max(0, int((t + rng.normal(0, s.loose)) * SR)); a = a[:len(s.a) - i]; s.a[i:i + len(a)] += a * vel * (1 + rng.normal(0, .06))
    def out(s):
        if hasattr(s, 'done'): return s.done
        a = s.a
        if s.cut: a = filt(a, 'low', s.cut)
        if s.low: a = filt(a, 'high', s.low)
        e = np.sqrt((a[:len(a) // 2205 * 2205] ** 2).reshape(-1, 2205 * 2).mean(1)); e = np.sort(e[e > e.max() * .03])[::-1]; e = np.sqrt((e[:max(1, len(e) // 4)] ** 2).mean())
        s.done = a * 10 ** (s.gain / 20) / e * [np.cos((s.pan + 1) * np.pi / 4) * 1.414, np.sin((s.pan + 1) * np.pi / 4) * 1.414]
        return s.done
def hall(seconds, bright):
    n = int(seconds * SR); ir = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR * 6.9 / seconds)[:, None]; ir[:int(.012 * SR)] = 0
    ir = filt(filt(ir, 'low', bright), 'high', 220); return ir / np.sqrt((ir ** 2).sum(0))
def mix(tracks, seconds=1.3):
    dry = sum(t.out() for t in tracks); wet = sum(t.out() * t.room for t in tracks); ir = hall(seconds, 4800)
    return dry + np.stack([fftconvolve(wet[:, c], ir[:, c])[:len(dry)] for c in (0, 1)], 1)
def master(a, loud):  # round off the peaks gently, like tape
    a = filt(a, 'high', 32); a = a + filt(a, 'low', 110, 1) * .1 + filt(a, 'high', 1800, 1) * .5; a = a / np.sqrt((a ** 2).mean()) * loud; return np.tanh(a * 1.1) / 1.1

# ---------- The tune ----------
# A chord: bass note, then the hand shape the keys play.
F69, Dm9, Gm9, C13, D7, Bb7, A7, G13, Am7, Csus = (41, [57, 60, 62, 67]), (38, [57, 60, 64, 65]), (43, [58, 62, 65, 69]), (36, [58, 62, 64, 69]), (38, [54, 60, 65, 69]), (46, [57, 62, 65, 69]), (45, [55, 61, 65, 67]), (43, [53, 59, 64, 69]), (45, [55, 60, 64, 67]), (36, [58, 62, 65, 69])
A = [F69, Dm9, Gm9, C13, F69, D7, Gm9, C13]; B = [Bb7, A7, Dm9, G13, Gm9, Am7, Bb7, Csus]
# Melodies, a bar at a time: (sixteenth, note, length in sixteenths)
TA = [[(0, 69, 2), (3, 72, 1), (4, 74, 2), (7, 72, 1), (8, 69, 3), (12, 65, 2), (14, 67, 2)], [(0, 69, 3), (4, 65, 2), (6, 62, 5), (12, 72, 1), (13, 74, 1), (14, 72, 2)],
      [(0, 70, 2), (3, 74, 1), (4, 77, 2), (7, 74, 1), (8, 70, 3), (12, 69, 2), (14, 67, 2)], [(0, 64, 2), (2, 67, 2), (4, 69, 5), (11, 67, 1), (12, 69, 1), (13, 71, 1), (14, 72, 2)],
      [(0, 69, 2), (3, 72, 1), (4, 74, 2), (7, 77, 1), (8, 74, 2), (10, 72, 5)], [(0, 66, 2), (3, 69, 1), (4, 72, 2), (7, 75, 1), (8, 74, 2), (10, 72, 2), (12, 69, 4)],
      [(0, 70, 1), (1, 69, 1), (2, 70, 2), (4, 74, 3), (8, 72, 1), (9, 70, 1), (10, 69, 2), (12, 67, 2), (14, 70, 2)], [(0, 69, 3), (4, 67, 2), (6, 65, 7)]]
TB = [[(0, 74, 6), (6, 77, 2), (8, 74, 4), (12, 72, 4)], [(0, 73, 7), (8, 77, 4), (12, 76, 4)], [(0, 77, 6), (6, 76, 2), (8, 74, 4), (12, 69, 4)], [(0, 71, 8), (10, 74, 2), (12, 76, 4)],
      [(0, 74, 6), (6, 72, 2), (8, 70, 4), (12, 74, 4)], [(0, 72, 6), (6, 71, 2), (8, 69, 4), (12, 72, 4)], [(0, 74, 4), (4, 77, 4), (8, 81, 7)], [(0, 79, 10)]]
C = [Gm9, C13, F69, F69, Bb7, Am7, Gm9, Csus]
TC = [[(4, 70, 3), (8, 74, 6)], [(4, 76, 2), (6, 74, 2), (8, 72, 7)], [(4, 69, 3), (8, 72, 3), (12, 67, 4)], [(0, 69, 9)], [(4, 74, 3), (8, 77, 6)], [(4, 76, 2), (6, 74, 2), (8, 72, 7)], [(2, 70, 2), (4, 69, 2), (6, 70, 2), (8, 74, 7)], [(0, 72, 10)]]
# Each part: its chords, its tune, who plays the tune, how far to move it, and which bars of it they play
ALL = range(8); FORM = [('in', A[:4], None, None, 0, ()), ('a', A, TA, 'vibes', 0, ALL), ('air', A, None, None, 0, ()), ('b', B, TB, 'flute', -12, ALL), ('a', A, TA, 'guitar', -12, (0, 1, 4, 5, 7)),
  ('air', A[:4], None, None, 0, ()), ('c', C, TC, 'sax', -12, ALL), ('a', A, TA, 'marimba', -12, (0, 2, 4, 6, 7)), ('air', C, None, None, 0, ()), ('b', B, TB, 'vibes', -12, ALL), ('a', A, TA, 'flute', 0, (0, 1, 4, 5, 6, 7)), ('air', A, None, None, 0, ())]
bars = [(k, f, i, c) for k, f in enumerate(FORM) for i, c in enumerate(f[1])]; N = int((len(bars) * BAR + 3) * SR)

kit = Track(N, 'percussion', -23, 0, .12, 3000); hats = Track(N, 'percussion', -37, .2, .1, 7000); conga = Track(N, 'percussion', -28, -.3, .25, 900)
bass = Track(N, 'acoustic_bass', -20, 0, .05, 1500); keys = Track(N, 'electric_piano_1', -20, -.15, .3, 3200, loose=.01); pick = Track(N, 'acoustic_guitar_nylon', -25, .4, .3, 3800, loose=.01); strings = Track(N, 'string_ensemble_1', -29, 0, .5, 2600)
tunes = {'vibes': Track(N, 'vibraphone', -22, -.1, .4, 4200, loose=.012), 'flute': Track(N, 'flute', -25, .1, .45, 3600, loose=.012), 'guitar': Track(N, 'acoustic_guitar_nylon', -21.5, .1, .35, 4200, loose=.012), 'sax': Track(N, 'tenor_sax', -25, .1, .4, 3000, loose=.012), 'marimba': Track(N, 'marimba', -22, -.1, .35, 3200, loose=.01)}
band = [kit, hats, conga, bass, keys, pick, strings, *tunes.values()]
KICK, SNARE, HAT, LOW = 36, 38, 42, 64

for b, (k, (part, _, tune, who, move, played), i, (root, hand)) in enumerate(bars):
    at = lambda s: b * BAR + s * S16 + (S16 * .2 if s % 2 else 0) + .02   # the swing: every other sixteenth is late
    nxt = bars[(b + 1) % len(bars)][3][0]; air = part == 'air'; quiet = part == 'in' or (air and i < 2)
    # a soft pocket, which drops out now and then
    if not quiet:
        for s, v in ((0, 1), (10, .7)): kit.note(at(s), KICK, .3, v)
        kit.note(at(12), SNARE, .3, .42); (i % 2 and kit.note(at(4), SNARE, .3, .3))
        for s in (2, 6, 10, 14): hats.note(at(s), HAT, .1, .8 if s % 8 == 6 else .55)
        for s, v in ((7, .7), (14, .8), (15, .5)) if i % 2 else ((7, .6),): conga.note(at(s), LOW, .3, v)
    # bass: long notes, and a step into the next chord
    fifth, step = root + 7, nxt + (1 if nxt < root else -1); step += 12 * (step < 35)
    for s, n, l, v in ((0, root, 7, 1),) if quiet else ((0, root, 5, 1), (6, fifth, 3, .7), (10, root, 3.4, .8), (14, step, 1.8, .6)): bass.note(at(s), n, l * S16, v)
    # keys: a held chord, then a light answer in a different place each bar
    for j, n in enumerate(hand): keys.note(at(0) + j * .018, n, 9 * S16, .75)
    for s in ((11,), (10, 14), (11,), (7, 13))[i % 4]: [keys.note(at(s) + j * .006, n, 2.2 * S16, .45) for j, n in enumerate(hand[1:])]
    # a picked guitar takes over when no one has the tune
    if air or part == 'in':
        for s, j, v in (((0, 0, .8), (3, 1, .6), (6, 2, .7), (8, 3, .8), (11, 2, .55), (14, 1, .6)), ((0, 1, .7), (4, 2, .6), (6, 3, .8), (10, 2, .6), (13, 0, .6)))[i % 2]: pick.note(at(s), hand[j], 5 * S16, v)
    if part in 'bc' or (air and i >= 4): [strings.note(at(0), n, 15.7 * S16, .8) for n in hand]
    if tune and i in played:
        for s, n, l in tune[i]: tunes[who].note(at(s), n + move + (12 if who == 'vibes' and part == 'b' else 0), l * S16 * (1.3 if who != 'sax' else .97), .8 if s % 4 else .9)

total = len(bars) * BAR; n = int(total * SR)
tune = mix(band); tune[:len(tune) - n] += tune[n:]; tune = tune[:n]           # the last notes ring on into the first bar, so it loops
tune = master(tune, .13)
def save(a, path, rate='128k'): subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, path], input=a.astype('f4').tobytes(), check=True)
PAD = .25; pad = int(PAD * SR); save(np.concatenate([tune[-pad:], tune, tune[:pad]]), 'public/data/music.mp3', '96k')  # a little spare each side, as mp3 blurs its ends

# ---------- Sound effects ----------
sounds, at, clips = {}, .1, [np.zeros((int(.1 * SR), 2))]
def add(name, a, **more):
    global at
    k = int(.02 * SR); a = a.copy(); a[-k:] *= np.linspace(1, 0, k)[:, None]; a = a / np.abs(a).max() * .8; sounds[name] = {'at': round(at, 4), 'len': round(len(a) / SR, 4), **more}; gap = np.zeros((int(.08 * SR), 2)); clips.extend([a, gap]); at += (len(a) + len(gap)) / SR
def noise(sec, lo, hi, shape): t = np.linspace(0, 1, int(sec * SR))[:, None]; return filt(filt(rng.normal(size=(len(t), 2)), 'low', hi), 'high', lo) * shape(t)
LEVEL = {'trombone': -20, 'tenor_sax': -22, 'string_ensemble_1': -27, 'tuba': -19, 'percussion': -17}
def play(sec, notes, cut=9000, room=.2):  # notes: instrument, when, pitch, length, loudness
    tr = {}; m = int(sec * SR)
    for inst, t, midi, l, v in notes: tr.setdefault(inst, Track(m, inst, LEVEL.get(inst, -18), 0, room, cut, None, 0)).note(t, midi, l, v)
    return mix(list(tr.values()), 1.1)
for inst, cut in (('marimba', 2600), ('pizzicato_strings', 2200), ('acoustic_guitar_nylon', 2000)):  # pickups: soft, woody and low
    for midi in (41, 48, 55):
        a = play(.42, [(inst, 0, midi, .3, 1)], cut, .1); tap = noise(.42, 120, 900, lambda t: np.exp(-t * 42) * .05); add(f'{inst}{midi}', a / np.abs(a).max() + tap / np.abs(tap).max() * .22, note=midi)
add('thud', play(.5, [('percussion', 0, 41, .4, 1), ('percussion', 0, 36, .3, .8)], 1500, .12))
add('crunch', play(1.1, [('percussion', 0, 43, .6, 1), ('percussion', .07, 41, .7, .9), ('percussion', 0, 36, .3, 1)], 2500) + noise(1.1, 90, 1400, lambda t: np.exp(-t * 9) * (1 - np.exp(-t * 200)) * .35))
ta = lambda t, l, v, up=0: [(i, t, m + up, l, v) for i, ms in (('trumpet', (65, 69, 72)), ('trombone', (53, 57, 60)), ('tenor_sax', (60, 65))) for m in ms]
add('grow', play(1.5, ta(0, .12, .5) + ta(.16, .7, .7) + [('percussion', .16, 49, 1.2, .35), ('percussion', 0, 43, .3, .5), ('percussion', .16, 36, .4, .9)], 5500, .3))
add('land', play(3.2, ta(0, .12, .5) + ta(.17, .12, .5) + ta(.34, .3, .6, -2) + ta(.68, 1.6, .8) + [(i, .68, m, 1.8, .6) for i, m in (('string_ensemble_1', 77), ('string_ensemble_1', 81), ('tuba', 41))] + [('percussion', t, n, l, v) for t, n, l, v in ((0, 43, .3, .5), (.17, 43, .3, .5), (.34, 41, .3, .7), (.5, 41, .3, .5), (.68, 36, .5, 1), (.68, 49, 2.2, .5))], 6000, .35))
add('whoosh', noise(.55, 150, 1100, lambda t: np.sin(np.pi * t ** .6) ** 2))
save(np.concatenate(clips), 'public/data/sounds.mp3', '96k')
json.dump({'bar': BAR, 'start': PAD, 'end': PAD + n / SR, 'chords': [[c[0] % 12, *sorted({m % 12 for m in c[1]})] for *_, c in bars], 'sounds': sounds}, open('public/data/sound.json', 'w'), separators=(',', ':'))
power = np.abs(np.fft.rfft(tune.mean(1))) ** 2; hz = np.fft.rfftfreq(n, 1 / SR); print(f'{total:.0f} s, peak {np.abs(tune).max():.2f},', *(f'{lo}-{hi} Hz {power[(hz >= lo) & (hz < hi)].sum() / power.sum():.0%}' for lo, hi in ((30, 150), (150, 600), (600, 2500), (2500, 15000))))
