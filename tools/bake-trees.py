"""Photographs real trees with Blender and makes light cut-out trees from the pictures.

    pip install bpy pillow scipy && python tools/bake-trees.py        # writes public/data/trees.webp and trees.json

A street tree model has tens of thousands of leaves and the game shows thousands of trees. So each kind
becomes two side views on four crossed cards, a view from above on two level cards, and a real trunk.
"""
import gzip, json, math, os, re, subprocess, sys
import bpy, numpy as np
from mathutils import Vector
from PIL import Image
from scipy.ndimage import distance_transform_edt

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/simready'
HUB = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/'
TILE, SIDE = 480, 5
# kind: (Objaverse id, parts to leave out, leaf tint)
TREES = {
    'urban': ('c6c7cebef37544ee8a80780034a03737', None, (1.5, 1.7, 1.2)), 'oak': ('caf081828df84d7cbb07b4107991facc', None, (1, 1.18, .8)),
    'maple': ('6778f9c83db04afc9f3a45ef348cbe69', None, (1, 1, 1)),
    'cherry': ('3a2d5650df9b4d7aa8747bf912da43c6', 'CherryTree_02|ground|grass|plane', (1.18, 1.12, 1.15)),
    'palm': ('557ea8d4527f47e8bbc657e2764b7cab', None, (1.1, 1.15, 1)), 'cypress': ('249d8cb553a8469e9d645713f8e96ed1', None, (1.5, 1.6, 1.3)),
}


def model(uid):
    f = f'{CACHE}/objaverse/{uid}.glb'; index = f'{CACHE}/objaverse/object-paths.json.gz'; os.makedirs(os.path.dirname(f), exist_ok=True)
    if not os.path.exists(index): subprocess.run(['curl', '-sSfL', '-o', index, HUB + 'object-paths.json.gz'], check=True)
    if not os.path.exists(f): subprocess.run(['curl', '-sSfL', '--retry', '4', '-o', f, HUB + json.load(gzip.open(index))[uid]], check=True)
    return f


def shoot(scene, cam, where, at, width, near, far, out):
    cam.location = where; cam.rotation_euler = (Vector(at) - Vector(where)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = width; cam.data.clip_start = near; cam.data.clip_end = far; scene.render.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(out).convert('RGBA'), np.float32) / 255


atlas, kinds = np.zeros((TILE * SIDE, TILE * SIDE, 4), np.float32), []
for n, (kind, (uid, skip, tint)) in enumerate(TREES.items()):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=model(uid)); scene = bpy.context.scene
    parts = [o for o in scene.objects if o.type == 'MESH']
    for o in list(parts):
        if skip and re.search(skip, o.name, re.I): o.hide_render = True; parts.remove(o)
    P = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in parts]); lo, hi = P.min(0), P.max(0); H = hi[2] - lo[2]
    foot = P[P[:, 2] < lo[2] + H * .06]; ax, ay = np.median(foot[:, 0]), np.median(foot[:, 1]); mid = P[(P[:, 2] > lo[2] + H * .08) & (P[:, 2] < lo[2] + H * .14)]
    stem = float(np.clip(np.percentile(np.hypot(mid[:, 0] - np.median(mid[:, 0]), mid[:, 1] - np.median(mid[:, 1])), 70) / H if len(mid) else .02, .012, .035))
    R = np.percentile(np.hypot(P[:, 0] - ax, P[:, 1] - ay), 99.5); W = max(H, 2 * R) * 1.02
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 40; scene.cycles.use_denoising = False; scene.cycles.transparent_max_bounces = 48; scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = TILE; scene.render.image_settings.color_mode = 'RGBA'; scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); world.node_tree.nodes['Background'].inputs[1].default_value = .95
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 2.6; sun.rotation_euler = (.6, .35, 0); scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; scene.collection.objects.link(cam); scene.camera = cam
    c = (ax, ay, lo[2] + W / 2); far = 4 * W; tiles = []
    for j, (where, at) in enumerate([((ax, ay - 2 * W, c[2]), c), ((ax + 2 * W, ay, c[2]), c), ((ax, ay + .001, hi[2] + W), (ax, ay, lo[2]))]):
        im = shoot(scene, cam, where, at, W, .01, far if j < 2 else W + H * .72, f'{CACHE}/{kind}-{j}.png'); im[..., :3] *= np.array(tint)
        solid = im[..., 3] > .5 # carry leaf colour out under the clear parts, so no dark fringe shows when it shrinks
        k = distance_transform_edt(~solid, return_distances=False, return_indices=True); im[..., :3] = im[..., :3][tuple(k)]
        r, q = divmod(n * 3 + j, SIDE); atlas[r * TILE:(r + 1) * TILE, q * TILE:(q + 1) * TILE] = im; tiles.append([q / SIDE, r / SIDE]); print(kind, j, f'{solid.mean():.2f} covered', flush=True)
    a = atlas[int(tiles[0][1] * SIDE) * TILE:][:TILE, int(tiles[0][0] * SIDE) * TILE:][:, :TILE]; row = a[int(TILE * (1 - .1 * H / W))]; bark = row[row[:, 3] > .8][:, :3].mean(0) if (row[:, 3] > .8).any() else np.array((.35, .27, .2))
    low = a[::-1, :, 3].sum(1); crown = next((i for i in range(20, TILE) if low[i] > TILE * .22), TILE // 3) / TILE * W / H
    kinds.append({'kind': kind, 'tiles': tiles, 'wide': round(float(W / H), 3), 'stem': round(stem, 4), 'crown': round(float(crown), 3), 'bark': [round(float(x), 3) for x in bark / np.array(tint)]})
Image.fromarray((atlas.clip(0, 1) * 255).astype(np.uint8)).save('public/data/trees.webp', quality=86, method=6, exact=True)
json.dump({'side': SIDE, 'kinds': kinds}, open('public/data/trees.json', 'w'), separators=(',', ':')); print(kinds, os.path.getsize('public/data/trees.webp') // 1024, 'KB')
