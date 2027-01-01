"""The Beetle model comes with a lump of display stand under it. Cut that out of public/data/shapes.json and stand the car on its wheels. Run once after bake-props.py."""
import base64, json, numpy as np
S, L = json.load(open('public/data/shapes.json')), json.load(open('public/data/props.json')); b = bytearray(base64.b64decode(S['base64'])); p = next(p for p in L if p['key'] == 'beetle'); v, t, at = p['v'], p['t'], p['at']
q = np.frombuffer(b, '<u2', v * 3, at).reshape(-1, 3).copy(); I = np.frombuffer(b, '<u2', t * 3, at + v * 10).reshape(-1, 3).copy(); up = list(range(v))
def root(i):
    while up[i] != i: up[i] = up[up[i]]; i = up[i]
    return i
same = {}
for i, k in enumerate(map(tuple, (q // 40).tolist())): up[root(i)] = root(same.setdefault(k, i))
for a, c, d in I: up[root(a)] = root(c); up[root(c)] = root(d)
R = np.array([root(i) for i in range(v)]); X = (q / 65535 - [.5, 0, .5]) * p['size']; bad = []
for r in set(R):
    m = R == r; lo, hi = X[m].min(0), X[m].max(0); print(m.sum(), lo.round(2), hi.round(2))
    if lo[1] < .05 and m.sum() > 20 and hi[0] - lo[0] < 2.6: bad.append(r)
print('cut', bad)
if bad:
    gone = np.isin(R, bad); I[gone[I].any(1)] = np.nonzero(~gone)[0][0]; low = X[~gone][:, 1].min(); h = X[~gone][:, 1].max() - low; X[gone] = X[~gone][0]
    q[:, 1] = np.clip((X[:, 1] - low) / h, 0, 1) * 65535; q[gone] = q[~gone][0]; b[at:at + v * 6] = q.astype('<u2').tobytes(); b[at + v * 10:at + v * 10 + t * 6] = I.astype('<u2').tobytes(); p['size'][1] = round(float(h), 4); S['base64'] = base64.b64encode(b).decode()
    json.dump(S, open('public/data/shapes.json', 'w'), separators=(',', ':')); json.dump(L, open('public/data/props.json', 'w'), separators=(',', ':')); print('height', h)
