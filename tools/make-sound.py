"""Writes and plays the game's music and its sound effects.

    pip install numpy scipy        (and ffmpeg)
    python3 tools/make-sound.py [cache folder]

The tune is an original go-go strut, Washington's own funk: 104 beats a minute, swung, with congas, cowbell and horns.
It is played by FluidR3, one recording per note, from github.com/gleitz/midi-js-soundfonts and paulrosen/midi-js-soundfonts (CC BY 3.0).
Writes public/data/music.mp3, sounds.mp3 and sound.json (where each sound starts, and the chord in every bar).
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/sound'; os.makedirs(CACHE, exist_ok=True)
SR = 44100; BPM = 104; S16 = 60 / BPM / 4; BAR = S16 * 16; rng = np.random.default_rng(20)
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
    a = filt(a, 'high', 32); a = a + filt(a, 'low', 110, 1) * .1 + filt(a, 'high', 2600, 1) * .7; a = a / np.sqrt((a ** 2).mean()) * loud; return np.tanh(a * 1.1) / 1.1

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
FORM = [('intro', [F69, Dm9, Gm9, C13]), ('a', A), ('a2', A), ('b', B), ('a3', A), ('break', [F69, F69, Gm9, C13]), ('solo', A), ('b2', B), ('a4', A)]
bars = [(part, i, c) for part, cs in FORM for i, c in enumerate(cs)]; N = int((len(bars) * BAR + 3) * SR)

kit = Track(N, 'percussion', -15, 0, .06); hats = Track(N, 'percussion', -24, .25, .05, 9000); conga = Track(N, 'percussion', -20, -.35, .16); bell = Track(N, 'percussion', -26, .4, .15, 6000); shaker = Track(N, 'percussion', -29, -.5, .08, 8000)
bass = Track(N, 'acoustic_bass', -20, 0, .03, 2200); deep = Track(N, 'electric_bass_finger', -26, 0, .02, 900)
keys = Track(N, 'electric_piano_1', -21, -.22, .18, 5200); guitar = Track(N, 'electric_guitar_jazz', -26, .45, .12, 4200, 180, .004); organ = Track(N, 'rock_organ', -31, -.5, .25, 3600)
lead = Track(N, 'flute', -18.5, .08, .3, 6000); lead2 = Track(N, 'vibraphone', -18, -.12, .3, 6000); sax = Track(N, 'tenor_sax', -20.5, .12, .25, 5500); tpt = Track(N, 'trumpet', -20.5, .3, .32, 5200); bone = Track(N, 'trombone', -23, -.3, .3, 4200); strings = Track(N, 'string_ensemble_1', -27, 0, .4, 4200); marimba = Track(N, 'marimba', -20, -.2, .22)
band = [kit, hats, conga, bell, shaker, bass, deep, keys, guitar, organ, lead, lead2, sax, tpt, bone, strings, marimba]
KICK, SNARE, RIM, CLAP, HAT, OPEN, CRASH, BELL, TAMB, SHAKE, MUTE, HIGH, LOW = 36, 38, 37, 39, 42, 46, 49, 56, 54, 70, 62, 63, 64

for b, (part, i, (root, hand)) in enumerate(bars):
    at = lambda s: b * BAR + s * S16 + (S16 * .2 if s % 2 else 0) + .02   # the swing: every other sixteenth is late
    nxt = bars[(b + 1) % len(bars)][2][0]; lastbar = i == len(dict(FORM)[part]) - 1; full = part not in ('intro', 'break'); verse = part[0] == 'a'; brk = part == 'break'
    # drums
    for s, v in ((0, 1), (3, .45), (6, .8), (10, .9), (13, .35)):
        if not (part == 'intro' and i < 2): kit.note(at(s), KICK, .3, v)
    for s in (4, 12): kit.note(at(s), SNARE if full or i > 1 else RIM, .3, .62); (full and part[0] == 'b' and kit.note(at(s), CLAP, .3, .35))
    for s, v in ((7, .12), (9, .16), (15, .2)): full and kit.note(at(s), SNARE, .15, v)
    for s in range(0, 16, 1 if part[0] == 'b' else 2): hats.note(at(s), OPEN if s == 14 and i % 2 else HAT, .12, .75 if s % 4 == 2 else .5 if s % 2 == 0 else .25)
    for s in range(16): shaker.note(at(s), SHAKE, .1, .6 if s % 4 == 0 else .3)
    # congas carry the pocket
    for s, n, v in ((0, MUTE, .5), (2, MUTE, .35), (3, HIGH, .7), (4, MUTE, .5), (6, LOW, .85), (7, LOW, .7), (8, MUTE, .5), (10, HIGH, .7), (11, MUTE, .35), (12, MUTE, .5), (13, HIGH, .55), (14, LOW, .9), (15, LOW, .7)): conga.note(at(s), n, .3, v * (1.25 if brk else 1))
    if brk or part[0] == 'b' or part == 'solo':
        for s in (0, 3, 6, 8, 11, 14): bell.note(at(s), BELL, .15, .9 if s % 8 == 0 else .6)
    if i == 0 and full: kit.note(at(0), CRASH, 1.6, .3)
    if lastbar: [kit.note(at(s), n, .3, v) for s, n, v in ((12, 50, .5), (13, 48, .5), (14, 47, .6), (15, 43, .7))]
    # bass: root, a push, the fifth, then a step into the next chord
    fifth, step = root + 7, nxt + (1 if nxt < root else -1); line = [(0, root, 2.6, 1), (3, root, 1, .6), (6, fifth, 1.8, .85), (8, root + 12, 1.2, .8), (10, root, 2, .9), (13, fifth, 1, .6), (14, step if step > 34 else step + 12, 1.8, .85)]
    if part[0] == 'b' and not lastbar: line = [(0, root, 4, 1), (6, root, 1.6, .8), (8, fifth, 3, .9), (12, root + 12, 1.6, .7), (14, step if step > 34 else step + 12, 1.8, .85)]
    if part != 'intro' or i > 1:
        for s, n, l, v in line: bass.note(at(s), n, l * S16, v); deep.note(at(s), n, l * S16, v)
    # keys and guitar lock into the gaps
    for s, l, v in ((3, 1.4, .8), (6, 2.6, .9), (11, 1.2, .7), (14, 1.5, .5)):
        if not brk: [keys.note(at(s) + k * .004, n, l * S16, v) for k, n in enumerate(hand)]
    if full:
        for s in (2, 5, 7, 10, 13, 15): [guitar.note(at(s), n + 12, .55 * S16, .8 if s in (5, 13) else .5) for n in hand[1:]]
    if part[0] == 'b' or part == 'a4': [(strings.note(at(0), n + 12, 15.5 * S16, .8), organ.note(at(0), n, 15.5 * S16, .8)) for n in hand]
    # the tune
    if verse:
        for s, n, l in TA[i]:
            lead2.note(at(s), n, l * S16, .8)
            if part in ('a2', 'a4'): lead.note(at(s), n + 12, l * S16 * .95, .75)
            if part in ('a3', 'a4'): sax.note(at(s), n, l * S16 * .95, .85)
            if part == 'a': lead.note(at(s), n, l * S16 * .95, .7)
    if part[0] == 'b' and part != 'break':
        for s, n, l in TB[i]: tpt.note(at(s), n, l * S16 * .95, .85); sax.note(at(s), n - (4 if n % 12 in (2, 4, 9, 11) else 3) if part == 'b2' and l < 7 and i not in (1, 3) else n - 12, l * S16 * .95, .7); bone.note(at(s), n - 12, l * S16 * .95, .7)
    # horn stabs answer the tune
    if (verse and i % 4 == 3) or (brk and i % 2) or (part == 'intro' and i == 3):
        for s, l in ((6, 1), (9, 1), (10, 2.4)) if verse else ((3, 1), (6, 1), (10, 1), (11, 3)):
            for k, n in enumerate(hand): (tpt if k > 1 else bone).note(at(s), n + (12 if k > 1 else 0), l * S16, .7)
    if part == 'intro' or brk:  # marimba riff
        for s, n in zip((0, 3, 4, 7, 8, 11, 12, 14), (0, 1, 2, 3, 2, 1, 3, 2)): marimba.note(at(s), hand[n], 1.6 * S16, .8 if s % 4 == 0 else .55)
    if part == 'solo':  # the vibes take one: chord notes on the beat, the scale between
        scale = [n for n in range(65, 87) if n % 12 in (5, 7, 9, 0, 2, 8 if i % 4 == 1 else 0)]; home = [n + o for n in hand for o in (0, 12) if 64 <= n + o <= 86]; p = globals().get('p', 72)
        for s in ([0, 2, 3, 4, 7, 8, 10, 11, 12], [0, 3, 4, 6, 8, 11, 14], [0, 1, 2, 4, 6, 7, 8, 12, 13, 14], [2, 3, 4, 7, 10])[i % 4]:
            pool = home if s % 4 == 0 else scale; near = sorted(pool, key=lambda n: abs(n - p - rng.choice([-4, -2, 2, 3, 5]))); p = near[0] if near[0] != p else near[1]; lead2.note(at(s), p, 2.4 * S16, 1 if s % 4 == 0 else .75); marimba.note(at(s), p - 12, 1.5 * S16, .35)

total = len(bars) * BAR; n = int(total * SR)
tune = mix(band); tune[:len(tune) - n] += tune[n:]; tune = tune[:n]           # the last notes ring on into the first bar, so it loops
tune = master(tune, .17)
def save(a, path, rate='128k'): subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, path], input=a.astype('f4').tobytes(), check=True)
PAD = .25; pad = int(PAD * SR); save(np.concatenate([tune[-pad:], tune, tune[:pad]]), 'public/data/music.mp3', '112k')  # a little spare each side, as mp3 blurs its ends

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
json.dump({'bar': BAR, 'start': PAD, 'end': PAD + n / SR, 'chords': [[c[0] % 12, *sorted({m % 12 for m in c[1]})] for _, _, c in bars], 'sounds': sounds}, open('public/data/sound.json', 'w'), separators=(',', ':'))
power = np.abs(np.fft.rfft(tune.mean(1))) ** 2; hz = np.fft.rfftfreq(n, 1 / SR); print(f'{total:.0f} s, peak {np.abs(tune).max():.2f},', *(f'{lo}-{hi} Hz {power[(hz >= lo) & (hz < hi)].sum() / power.sum():.0%}' for lo, hi in ((30, 150), (150, 600), (600, 2500), (2500, 15000))))
if len(sys.argv) > 2:  # each player's loudness, for balancing
    names = 'kit hats conga bell shaker bass deep keys guitar organ lead lead2 sax tpt bone strings marimba'.split()
    for nm, t in zip(names, band): o = t.out(); e = np.sqrt((o ** 2).mean(1)); print(nm, f'{20 * np.log10(np.sqrt((e[e > 1e-4] ** 2).mean()) + 1e-9):.1f} dB')
