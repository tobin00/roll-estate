"""The Statue of Liberty, by Dystopia on Sketchfab (CC Attribution), from Objaverse: thinned, scaled to her real 46 metres, and split so her flame can be gold.
    python3 tools/statue.py <the .glb>      (needs trimesh, fast-simplification)      Writes data/models/w32965412.json, in centimetres, standing on zero and facing +z."""
import json, sys, numpy as np, trimesh
from fast_simplification import simplify
m = trimesh.load(sys.argv[1], force='mesh'); m.merge_vertices(merge_tex=True, merge_norm=True); v, f = np.array(m.vertices, 'f'), np.array(m.faces)
base = v[:, 1].min() + .012 * np.ptp(v[:, 1]); v, f = simplify(v, f, target_count=9000); k = 46.05 / (v[:, 1].max() - base); mid = v[(v[:, 1] - base) * k < 6]; v = (v - [mid[:, 0].mean(), base, mid[:, 2].mean()]) * k
f = f[(v[f][:, :, 1] > -.3).all(1)]; top = v[f][:, :, 1].min(1) > 43.1; out = []
for part in (f[~top], f[top]):
    use, inv = np.unique(part, return_inverse=True); out.append([[int(round(q * 100)) for q in v[use].ravel()], inv.ravel().tolist()])
json.dump(out, open('data/models/w32965412.json', 'w'), separators=(',', ':')); print(len(f), 'triangles', v.min(0), v.max(0))
