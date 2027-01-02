"""Writes and plays the other songs. One is picked at random each time someone plays, and another for each new game.

    python3 tools/make-songs.py [cache folder] [song ...]

All original, and kept as gentle as the first one (see make-sound.py): soft mallets, nylon strings and low winds, no cymbals, and stretches where nobody has the tune.
Writes src/media/song-<name>.mp3 and data/songs.json (where each loops, and the chord in every bar, which pickups are tuned to).
"""
import json, os, sys
import numpy as np
from band import *

# A chord: bass note, then what the hands hold. A tune, a bar at a time: (sixteenth, note, length in sixteenths)
G, G6, Am, D13, Bm, E9, D9, Cj, Cm6 = (43, [59, 62, 66, 69]), (43, [59, 62, 64, 69]), (45, [60, 64, 67, 69]), (38, [60, 64, 66, 69]), (47, [57, 62, 66, 69]), (40, [56, 62, 66, 71]), (38, [60, 64, 66, 69]), (36, [59, 64, 67, 71]), (36, [57, 63, 67, 72])
Dm, Gm6, A7, Bb, F, Gm, C7, D7, E7 = (38, [57, 62, 65]), (43, [58, 62, 64]), (45, [55, 61, 64]), (46, [58, 62, 65]), (41, [57, 60, 65]), (43, [58, 62, 67]), (36, [58, 60, 64]), (38, [57, 60, 66]), (40, [56, 62, 64])
Db9, Cm7, Bbm, Eb, Ab, Fm = (37, [60, 63, 65, 68]), (36, [58, 63, 67, 70]), (46, [56, 61, 65, 70]), (39, [55, 60, 61, 65]), (44, [60, 63, 67, 70]), (41, [56, 60, 63, 65])
C6, Dm7, G7, C9, F6, Fm6, D9s = (36, [55, 57, 60, 64]), (38, [57, 60, 65]), (43, [53, 59, 62]), (36, [58, 60, 64]), (41, [57, 60, 62, 65]), (41, [56, 60, 62, 65]), (38, [54, 60, 64])
SONGS = {
  'canal': dict(bpm=124, beats=4, swing=0, style='bossa', gap=1.3,  # an unhurried bossa nova
    A=[G, G6, Am, D13, Bm, E9, Am, D9], TA=[[(0, 74, 3), (3, 71, 3), (6, 69, 2), (8, 71, 6)], [(2, 71, 2), (4, 74, 2), (6, 76, 4), (10, 74, 5)], [(0, 76, 3), (3, 72, 3), (6, 71, 2), (8, 72, 6)], [(2, 69, 2), (4, 71, 2), (6, 72, 2), (8, 74, 7)], [(0, 78, 3), (3, 74, 3), (6, 71, 2), (8, 74, 6)], [(0, 76, 3), (3, 74, 3), (6, 71, 2), (8, 68, 6)], [(0, 69, 2), (2, 71, 2), (4, 72, 2), (6, 76, 8)], [(0, 74, 3), (3, 72, 3), (6, 69, 2), (8, 66, 6)]],
    B=[Cj, Cm6, Bm, E9, Am, D13, G, D9], TB=[[(0, 79, 6), (6, 76, 2), (8, 74, 6)], [(0, 75, 6), (6, 72, 2), (8, 74, 6)], [(0, 74, 6), (6, 71, 2), (8, 69, 6)], [(0, 71, 4), (4, 68, 4), (8, 74, 6)], [(0, 72, 6), (6, 69, 2), (8, 71, 6)], [(0, 72, 4), (4, 74, 4), (8, 78, 6)], [(0, 74, 12)], [(4, 76, 2), (6, 74, 2), (8, 72, 2), (10, 69, 5)]],
    form=[('in', 'A', None, 0), ('a', 'A', 'flute', -12), ('a', 'A', 'vibraphone', 0), ('b', 'B', 'acoustic_guitar_nylon', -12), ('air', 'A', None, 0), ('b', 'B', 'vibraphone', 0), ('a', 'A', 'acoustic_guitar_nylon', -12)]),
  'carousel': dict(bpm=132, beats=3, swing=0, style='waltz', gap=1.5,  # a waltz in a minor key, a little mysterious
    A=[Dm, Gm6, A7, Dm, Bb, F, Gm, A7], TA=[[(0, 69, 4), (4, 74, 4), (8, 77, 4)], [(0, 76, 4), (4, 74, 4), (8, 70, 4)], [(0, 73, 6), (6, 76, 2), (8, 73, 4)], [(0, 74, 10)], [(0, 77, 4), (4, 74, 4), (8, 70, 4)], [(0, 72, 4), (4, 69, 4), (8, 65, 4)], [(0, 67, 4), (4, 70, 4), (8, 74, 4)], [(0, 73, 4), (4, 69, 7)]],
    B=[F, C7, F, D7, Gm, Dm, E7, A7], TB=[[(0, 72, 6), (6, 74, 2), (8, 72, 4)], [(0, 70, 4), (4, 67, 4), (8, 64, 4)], [(0, 65, 4), (4, 69, 4), (8, 72, 4)], [(0, 74, 8), (8, 72, 4)], [(0, 70, 4), (4, 74, 4), (8, 79, 4)], [(0, 77, 8), (8, 74, 4)], [(0, 76, 4), (4, 74, 4), (8, 71, 4)], [(0, 73, 4), (4, 76, 4), (8, 69, 4)]],
    form=[('in', 'A', None, 0), ('a', 'A', 'clarinet', -12), ('b', 'B', 'vibraphone', 0), ('a', 'A', 'cello', -24), ('air', 'B', None, 0), ('b', 'B', 'clarinet', -12), ('a', 'A', 'marimba', -12), ('air', 'A', None, 0)]),
  'lamplight': dict(bpm=76, beats=4, swing=.22, style='slow', gap=1.8,  # late at night, half asleep
    A=[Db9, Cm7, Bbm, Eb, Ab, Fm, Bbm, Eb], TA=[[(4, 72, 3), (8, 75, 5)], [(4, 75, 3), (8, 70, 6)], [(2, 72, 2), (4, 73, 3), (8, 77, 6)], [(6, 75, 3), (10, 72, 5)], [(4, 75, 3), (8, 72, 6)], [(4, 72, 2), (6, 70, 2), (8, 68, 6)], [(2, 70, 2), (4, 73, 3), (8, 72, 6)], [(4, 70, 4), (10, 67, 5)]],
    B=[Fm, Db9, Ab, Eb, Fm, Db9, Bbm, Eb], TB=[[(0, 80, 6), (8, 79, 2), (10, 75, 5)], [(0, 77, 8)], [(4, 75, 2), (6, 77, 2), (8, 75, 7)], [(0, 72, 4), (6, 70, 6)], [(0, 80, 6), (8, 79, 2), (10, 75, 5)], [(0, 77, 6), (8, 80, 6)], [(2, 77, 2), (4, 73, 3), (8, 72, 6)], [(0, 70, 10)]],
    form=[('a', 'A', 'vibraphone', 0), ('b', 'B', 'flute', -12), ('air', 'A', None, 0), ('a', 'A', 'acoustic_guitar_nylon', -12)]),
  'sunday': dict(bpm=112, beats=4, swing=.24, style='stroll', gap=1.1,  # a jaunty two-step, for a walk in the park
    A=[C6, A7, Dm7, G7, C6, C9, F6, G7], TA=[[(0, 76, 2), (3, 79, 1), (4, 76, 2), (7, 74, 1), (8, 72, 4), (12, 69, 3)], [(0, 73, 3), (4, 76, 2), (7, 79, 1), (8, 76, 6)], [(0, 77, 2), (3, 76, 1), (4, 74, 2), (7, 72, 1), (8, 69, 6)], [(0, 71, 2), (3, 74, 1), (4, 77, 2), (7, 76, 1), (8, 74, 6)], [(0, 76, 2), (3, 79, 1), (4, 76, 2), (7, 74, 1), (8, 72, 4), (12, 69, 3)], [(0, 70, 3), (4, 72, 2), (7, 76, 1), (8, 79, 6)], [(0, 81, 3), (4, 79, 2), (7, 77, 1), (8, 74, 3), (12, 72, 3)], [(0, 71, 2), (3, 72, 1), (4, 74, 2), (8, 67, 6)]],
    B=[F6, Fm6, C6, A7, D9s, D9s, G7, G7], TB=[[(0, 81, 6), (8, 77, 3), (12, 72, 3)], [(0, 80, 6), (8, 77, 3), (12, 72, 3)], [(0, 79, 4), (4, 76, 3), (8, 72, 6)], [(0, 73, 3), (4, 76, 3), (8, 81, 6)], [(0, 78, 4), (4, 76, 3), (8, 74, 6)], [(0, 74, 2), (3, 76, 1), (4, 78, 2), (8, 81, 6)], [(0, 79, 4), (4, 77, 3), (8, 74, 6)], [(0, 71, 2), (4, 74, 2), (8, 77, 2), (12, 79, 3)]],
    form=[('in', 'A', None, 0), ('a', 'A', 'clarinet', -12), ('a', 'A', 'acoustic_guitar_nylon', -12), ('b', 'B', 'trombone', -24), ('air', 'A', None, 0), ('b', 'B', 'vibraphone', -12), ('a', 'A', 'clarinet', -12)]),
}
GAIN = {'flute': -25, 'vibraphone': -22.5, 'acoustic_guitar_nylon': -21.5, 'clarinet': -25.5, 'cello': -24.5, 'marimba': -22, 'trombone': -26}
CUT = {'flute': 3400, 'vibraphone': 3800, 'acoustic_guitar_nylon': 4000, 'clarinet': 2600, 'cello': 2600, 'marimba': 3000, 'trombone': 1900}
KICK, SNARE, LOW = 36, 38, 64

def play(name, bpm, beats, swing, style, gap, A, TA, B, TB, form):
    s16 = 60 / bpm / 4; units = beats * 4; BAR = s16 * units; parts = {'A': (A, TA), 'B': (B, TB)}
    bars = [(part, who, move, i, c, parts[p][1][i], sum(f[0] == 'air' for f in form[:k])) for k, (part, p, who, move) in enumerate(form) for i, c in enumerate(parts[p][0][:4] if part == 'in' else parts[p][0])]; n = int((len(bars) * BAR + 4) * SR)
    kit = Track(n, 'percussion', -25, 0, .12, 2600); hand = Track(n, 'percussion', -29, -.3, .25, 900); bass = Track(n, 'acoustic_bass', -20, 0, .05, 1400); keys = Track(n, 'electric_piano_1', -21, -.15, .3, 3000, loose=.01); nylon = Track(n, 'acoustic_guitar_nylon', -23.5, .35, .25, 3400, loose=.008); pizz = Track(n, 'pizzicato_strings', -23, .25, .35, 2600, loose=.008); strings = Track(n, 'string_ensemble_1', -29, 0, .5, 2400)
    tunes = {who: Track(n, who, GAIN[who], -.1 if who == 'vibraphone' else .1, .4, CUT[who], loose=.012) for _, _, who, _ in form if who}
    for b, (part, who, move, i, (root, hold), tune, _) in enumerate(bars):
        at = lambda s: b * BAR + s * s16 + (s16 * swing if s % 2 else 0) + .02; nxt = bars[(b + 1) % len(bars)][4][0]; free = part in ('in', 'air'); fifth = root + 7 if root < 44 else root - 5
        if style == 'bossa':
            for s, v, k in ((0, 1, root), (6, .6, fifth), (8, .85, fifth), (14, .6, root if i % 2 else nxt)): bass.note(at(s), k, 5 * s16, v)
            for s in ((0, 6, 12), (4, 10, 14))[i % 2]: [nylon.note(at(s) + j * .008, m, 3.2 * s16, .6 if s else .75) for j, m in enumerate(hold)]
            if part != 'in':
                for s, v in ((0, .8), (6, .4), (8, .7), (14, .4)): kit.note(at(s), KICK, .3, v)
                for s, v in ((3, .5), (10, .6)) if i % 2 else ((6, .5), (12, .6)): hand.note(at(s), LOW, .3, v)
            if free: [keys.note(at(s), hold[k], 5 * s16, v) for s, k, v in ((2, 3, .6), (6, 2, .5), (9, 1, .5), (12, 3, .6))[i % 2:]]
        elif style == 'waltz':
            bass.note(at(0), root, 9 * s16, 1); i % 4 == 3 and bass.note(at(8), nxt + (1 if nxt < root else -1), 3.5 * s16, .5)
            for s in (4, 8): [pizz.note(at(s), m, 2 * s16, .7 if s == 4 else .5) for m in hold]
            if part != 'in': kit.note(at(0), KICK, .3, .6); i % 2 and hand.note(at(8), LOW, .3, .5)
            if free: [nylon.note(at(s), hold[k % 3] + 12 * (k > 2), 4 * s16, .7) for s, k in ((0, 0), (2, 1), (4, 2), (6, 3), (8, 2), (10, 1))]
        elif style == 'slow':
            bass.note(at(0), root, 6 * s16, 1); bass.note(at(7), root, 2 * s16, .5); bass.note(at(10), fifth, 4 * s16, .7)
            for j, m in enumerate(hold): keys.note(at(0) + j * .03, m, 11 * s16, .8)
            for s in (10, 11)[i % 2:][:1]: [keys.note(at(s), m, 3 * s16, .35) for m in hold[1:]]
            for s, v in ((0, .9), (7, .45), (10, .6)): kit.note(at(s), KICK, .3, v)
            for s in (4, 12): kit.note(at(s), SNARE, .3, .3)
            if free: [nylon.note(at(s), hold[k], 6 * s16, v) for s, k, v in ((2, 0, .7), (4, 2, .6), (7, 3, .7), (11, 1, .5))]
        else:
            for s, m, v in ((0, root, 1), (8, fifth, .85)): bass.note(at(s), m, 4 * s16, v)
            i % 4 == 3 and bass.note(at(12), nxt + (2 if nxt < root else -2), 3 * s16, .6)
            for s in (4, 12): [nylon.note(at(s) + j * .007, m, 1.5 * s16, .75) for j, m in enumerate(hold)]
            for s in (0, 8): [nylon.note(at(s) + j * .007, m, 2.5 * s16, .4) for j, m in enumerate(hold)]
            if part != 'in': kit.note(at(0), KICK, .3, .8); kit.note(at(8), KICK, .3, .6); i % 2 and hand.note(at(14), LOW, .3, .5)
            if free: [pizz.note(at(s), hold[k % len(hold)] + 12 * (k >= len(hold)), 2 * s16, .6) for s, k in ((0, 0), (3, 1), (6, 2), (8, 3), (11, 2), (14, 1))]
        if part == 'b' or (part == 'air' and i >= 4): [strings.note(at(0), m, (units - .3) * s16, .8) for m in hold]
        if who:
            for s, m, l in tune: tunes[who].note(at(s), m + move, l * s16 * gap if who in ('vibraphone', 'marimba', 'acoustic_guitar_nylon') else l * s16 * .97, .85 if s else .95)
    total = len(bars) * BAR; n = int(total * SR); a = mix([t for t in (kit, hand, bass, keys, nylon, pizz, strings, *tunes.values()) if np.abs(t.a).max() > 0], 1.5); a[:len(a) - n] += a[n:]; a = master(a[:n], .13)
    pad = int(.25 * SR); save(np.concatenate([a[-pad:], a, a[:pad]]), f'src/media/song-{name}.mp3', '96k')
    power = np.abs(np.fft.rfft(a.mean(1))) ** 2; hz = np.fft.rfftfreq(n, 1 / SR); e = np.sqrt((a[:n // SR * SR] ** 2).reshape(-1, SR * 2).mean(1))
    print(f'{name}: {total:.0f} s, {os.path.getsize(f"src/media/song-{name}.mp3") >> 10} KB, peak {np.abs(a).max():.2f}, quietest second {e.min() / e.mean():.2f}, loudest {e.max() / e.mean():.2f} of the average,', *(f'{lo}-{hi} Hz {power[(hz >= lo) & (hz < hi)].sum() / power.sum():.1%}' for lo, hi in ((30, 150), (150, 600), (600, 2500), (2500, 15000))))
    # a tune note a semitone above something held, on a strong beat, is a mistake rather than a color
    for part, who, _, i, (root, hold), tune, _ in bars:
        for s, m, l in tune if who else (): (s % 4 == 0 and l > 2 and any((m - h) % 12 == 1 for h in (root, *hold)) and print(f'   check {part}{i + 1}: {m} at {s} over {root} {hold}'))
    return {'bar': BAR, 'start': .25, 'end': .25 + n / SR, 'chords': [[c[0] % 12, *sorted({m % 12 for m in c[1]})] for *_, c, _, _ in bars]}

if __name__ == '__main__':
    want = sys.argv[2:] or list(SONGS); path = 'data/songs.json'; info = json.load(open(path)) if os.path.exists(path) else {}
    for k in want: info[k] = play(k, **SONGS[k])
    json.dump(info, open(path, 'w'), separators=(',', ':'))
