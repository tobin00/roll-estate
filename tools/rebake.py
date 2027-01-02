"""Bakes only the named models again and puts them back into the game's files, leaving the rest as they are.

    python tools/rebake.py toolbox fridge ...      (the picks, sizes and steps are those in bake-props.py)
"""
import base64, importlib.util, json, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
spec = importlib.util.spec_from_file_location('bake_props', 'tools/bake-props.py'); keys = sys.argv[1:]; sys.argv = sys.argv[:1]; B = importlib.util.module_from_spec(spec); sys.modules['bake_props'] = B; spec.loader.exec_module(B)

def one(job):
    k, (a, n, *o) = job; return k, B.bake(a, n, o[0] if o else {})

if __name__ == '__main__':
    every = None
    for k in keys:
        a, n, *o = B.PICKS[k]
        if o: B.fetch(a, o[0]); continue
        items = {p['key']: p['asset'] for p in json.load(open('data/props.json'))}; a = items.get(k, a); B.PICKS[k] = (a, n); B.download(a)
    props, blob = json.load(open('data/props.json')), base64.b64decode(json.load(open('data/shapes.json'))['base64']); T, S = B.TILE, B.SIDE
    atlas = np.array(Image.open('src/media/props.webp').convert('RGB')); parts = {}
    for p in props: end = p['at'] + p['v'] * 10 + p['t'] * 6 + p['v'] * 3; parts[p['key']] = blob[p['at']:end + end % 2]
    with ProcessPoolExecutor(3, max_tasks_per_child=3) as pool:
        for k, (v, nor, uv, t, tile, size) in pool.map(one, [(k, B.PICKS[k]) for k in keys]):
            i = next(i for i, p in enumerate(props) if p['key'] == k); r, c = divmod(i, S); p = props[i]; print(f"{k:13}{p['t']:6} -> {len(t)}", flush=True)
            atlas[r * T:(r + 1) * T, c * T:(c + 1) * T] = (tile.clip(0, 1) * 255).astype(np.uint8); q = np.maximum(size, 1e-6); u = (uv + [c, r]) / S
            b = np.round((v / q + [.5, 0, .5]).clip(0, 1) * 65535).astype('<u2').tobytes() + np.round(u * 65535).astype('<u2').tobytes() + t.astype('<u2').tobytes() + np.round(nor * 127).astype('i1').tobytes()
            parts[k] = b + b'\0' * (len(b) % 2); p.update(size=[round(float(x), 4) for x in size], v=len(v), t=len(t), asset=B.PICKS[k][0])
    out = b''
    for p in props: p['at'] = len(out); out += parts[p['key']]
    Image.fromarray(atlas).save('src/media/props.webp', quality=90, method=6); json.dump({'base64': base64.b64encode(out).decode()}, open('data/shapes.json', 'w')); json.dump(props, open('data/props.json', 'w'), separators=(',', ':')); print(len(out) // 1024, 'KB')
