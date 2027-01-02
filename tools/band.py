"""The players, the room and the mixing desk that make-sound.py and make-songs.py share."""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/sound'; os.makedirs(CACHE, exist_ok=True)
SR = 44100; rng = np.random.default_rng(20)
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
    def __init__(s, n, inst, gain, pan=0, room=.15, cut=None, low=None, loose=.006): s.a = np.zeros((n, 2), 'f4'); s.inst, s.gain, s.pan, s.room, s.cut, s.low, s.loose = inst, gain, pan, room, cut, low, loose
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
        s.a = None; s.done = (a * 10 ** (s.gain / 20) / e * [np.cos((s.pan + 1) * np.pi / 4) * 1.414, np.sin((s.pan + 1) * np.pi / 4) * 1.414]).astype('f4')
        return s.done
def hall(seconds, bright):
    n = int(seconds * SR); ir = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR * 6.9 / seconds)[:, None]; ir[:int(.012 * SR)] = 0
    ir = filt(filt(ir, 'low', bright), 'high', 220); return ir / np.sqrt((ir ** 2).sum(0))
def mix(tracks, seconds=1.3):
    dry = sum(t.out() for t in tracks); wet = sum(t.out() * t.room for t in tracks); ir = hall(seconds, 4800)
    return dry + np.stack([fftconvolve(wet[:, c], ir[:, c])[:len(dry)] for c in (0, 1)], 1)
def master(a, loud):  # round off the peaks gently, like tape
    a = filt(a, 'high', 32); a = a + filt(a, 'low', 110, 1) * .1 + filt(a, 'high', 1800, 1) * .5; a = a / np.sqrt((a ** 2).mean()) * loud; return np.tanh(a * 1.1) / 1.1
def save(a, path, rate='128k'): subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, path], input=a.astype('f4').tobytes(), check=True)
