"""Shrinks NVIDIA SimReady objects into two small files the game can load.

    pip install usd-core numpy scipy pillow meshoptimizer xatlas
    python tools/bake-props.py            # downloads to .cache/simready, writes public/data

Each object is cut down to a few hundred triangles, given a fresh unwrap, and its real colour
textures are baked on to one 256 px tile of a shared 3072 px picture. Sizes are NVIDIA's.
"""
import glob, json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import meshoptimizer, numpy as np, xatlas
from PIL import Image
from pxr import Usd, UsdGeom, UsdShade
from scipy.spatial import cKDTree

Image.MAX_IMAGE_PIXELS = None
REPO = 'https://huggingface.co/datasets/nvidia/simready-assets/resolve/main/'
API = 'https://huggingface.co/api/datasets/nvidia/simready-assets/tree/main/'
CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/simready'
TILE, SIDE, SAMPLES = 256, 12, 260_000

# key: (object, triangles)
PICKS = {
    'marble': ('toy_marble_a01', 180), 'battery': ('power_battery_9v_a01', 240), 'spark': ('engineComponent_spark_plug_b01', 320),
    'matches': ('misc_matchBox_paper_a01', 120), 'strawberry': ('food_produce_strawberry', 300), 'rubik': ('toys_rubiksCube_a01', 420),
    'gear': ('hardware_gear_medium_a02', 420), 'baseball': ('misc_ball_baseball_a01', 260), 'cassette': ('misc_cassette_audioRed_a01', 200),
    'keys': ('misc_keyBunch_modern_a01', 700), 'donut': ('food_prepared_donut', 420), 'cake': ('food_prepared_cake', 260), 'croissant': ('grocery_bakery_croissant_a01', 320),
    'banana': ('food_banana_a01', 260), 'can': ('food_beverage_can_b01', 340), 'soup': ('food_can_tomatoSoup_a01', 260), 'coffee': ('food_beverage_coffeeCup_a01', 300),
    'alarm': ('measurement_clock_alarm_a01', 560), 'mustard': ('food_bottle_mustard_a01', 320), 'beer': ('food_beverage_beerBottle_a01', 320),
    'crackers': ('food_box_cracker_a01', 100), 'jensen': ('decor_figure_jensenVintage_a01', 700), 'frog': ('decor_figure_frogBronze_a01', 700), 'lion': ('decor_figure_lionBronze_a01', 700),
    'drill': ('powerTool_drill', 520), 'spray': ('cleaning_spray', 380), 'book': ('decor_book_b02', 120), 'phone': ('appliance_phone_wallOld_a01', 900), 'clogs': ('clogs_hospital', 480),
    'trout': ('food_fish_rainbowTrout_a01', 420), 'hardhat': ('ppe_helmet_hardHat_a01', 420), 'cooker': ('appliance_riceCooker_traditional_b01', 520), 'radio': ('appliance_radio_old_a01', 420),
    'fan': ('appliance_fan_vintage_a01', 1200), 'extinguisher': ('fireExtinguisher_abc', 420), 'sledge': ('handTool_hammer_sledge', 260), 'garbage': ('cleaning_garbageBag', 420), 'duffel': ('personal_duffelBag_a01', 520),
    'tire': ('wheelAssembly_tire', 520), 'wetfloor': ('sign_wetFloor', 220), 'cone': ('construction_trafficCone_29inch_a01', 300), 'toilet': ('sanitary_toilet_wallMounted_a01', 700), 'guitar': ('decor_guitar_a01', 560),
    'tricycle': ('vehicle_tricycle_red_a01', 1800), 'barrel': ('warehouse_barrel_plastic_a01', 320), 'greenbin': ('trashCan_wheeled_green', 480), 'v12': ('engineAssembly_v12_engine_a01', 3000), 'tv': ('appliance_tvCabinet_vintage_a01', 520),
    'cooler': ('water_cooler', 380), 'wheelbarrow': ('construction_wheelbarrow_metal_a01', 900), 'oven': ('appliance_oven_stove_combo_a01', 600), 'wheelchair': ('wheelChair_c01', 2000), 'compressor': ('equipment_airCompressor', 1200),
    'pallet': ('pallet_assembly_a02', 900), 'bicycle': ('vehicle_bicycle_pink', 2400), 'vending': ('machine_vending_snacksDrinks', 900), 'scooter': ('vehicle_scooter_white_a01', 2000), 'bed': ('bed_hospital_standard_a02', 1500),
    'surgeon': ('robot_surgical_c01', 1700), 'scaffold': ('scaffold_rolling_steel', 1100), 'forklift': ('vehicle_forklift_orange', 1900), 'chassis': ('carFrame_car_frame_assembled_a01', 2400),
    'egg': ('food_egg_chicken_a01', 180),
    'cupcake': ('food_prepared_cupcake_a01', 420),
    'golf': ('misc_golfBall_a01', 220),
    'apple': ('food_produce_apple_redDelicous_a01', 260),
    'cola': ('food_beverage_can_h01', 300),
    'seltzer': ('food_beverage_can_k01', 300),
    'wine': ('grocery_wine_whiteBottle_a01', 320),
    'bubbly': ('food_beverage_champagneBottle_a01', 320),
    'hotdog': ('food_prepared_hotDog_a01', 380),
    'slipper': ('misc_slipper_red_a01', 360),
    'slipper2': ('misc_slipper_yellow_a01', 360),
    'squash': ('food_produce_squash_a01', 360),
    'dragonfruit': ('food_produce_dragonFruit_a01', 480),
    'orchid': ('decor_plant_pottedOrchid_a01', 1400),
    'potted': ('decor_plant_potted_g01', 1300),
    'pachira': ('decor_plant_pottedPachiraAquatica_a01', 1300),
    'shopper': ('misc_bag_shoppingPlastic_a01', 420),
    'paperbag': ('paperbag_a01', 320),
    'oranges': ('misc_box_oranges_a01', 320),
    'bluebin': ('trashCan_domed_blue_b01', 420),
    'hexbin': ('cleaning_trashCan_hexagonal_a01', 300),
    'case': ('case_a01', 360),
    'bench': ('furniture_bench_woodenSmall_a01', 280),
    'dumpster': ('tiltTruck_red_a04', 700),
    'bolt': ('hardware_bolt_m20_loose_a01', 360),
    'block': ('primitives_block_red_a01', 60),
    'waffle': ('food_prepared_waffle_a01', 380),
    'avocado': ('food_produce_avocado_b01', 240),
    'bagel': ('food_prepared_bagel_b01', 340),
    'corn': ('food_produce_corn_a01', 360),
    'broccoli': ('food_produce_broccoli_b01', 480),
    'orange': ('food_produce_orange_a01', 220),
    'carrot': ('food_produce_carrot_f01', 260),
    'mushroom': ('food_produce_mushroom_a01', 300),
    'lemon': ('food_produce_lemon_a00', 220),
    'chips': ('food_processed_chips_a01', 300),
    'cereal': ('food_processed_boxedCereal_d01', 100),
    'milk': ('food_processed_milk_a01', 160),
    'scissors': ('utensils_scissors_a01', 360),
    'headphones': ('misc_headphones_a01', 560),
    'paddle': ('misc_toy_pongPaddle_bat_a01', 300),
    'parcel': ('misc_box_delivered_e01', 120),
    'chair': ('furniture_chair_wooden_old_a01', 900),
    'sofa': ('sofa_visitor_a01', 700),
    'stool': ('furniture_highstool_a01', 480),
    'fridge': ('appliance_refrigerator_a01', 420),
    'bigplant': ('decor_plant_big_potted_c01', 2200),
    'drum': ('drum_steel_a01', 320),
    'jug': ('drum_plastic_blue_a01', 420),
    'post': ('construction_delineatorPost_chainHook_a01', 280),
    'barrier': ('barrier_wall_plastic_orange_a03', 700),
    'barricade': ('environment_barricade_a01', 360),
    'tank': ('ibcTank_a02', 1300),
    'luggage': ('cart_luggage_platform_a01', 900),
    'conveyor': ('conveyor_belt_a02', 1700),
    'kitchenette': ('facilitySystem_kitchenette_module_a01', 900),
    'lift': ('vehicleSupport_portable_lift_a01', 800),
    'carlift': ('testingTool_wheel_alignment_lift_main_b01', 1600),
    'lathe': ('serviceTool_brake_lathe_a01', 1500),
    'toolbox': ('equipment_rolling_tool_cabinet_a01', 700),
    'forklift2': ('vehicle_forklift_blue_a01', 1900),
    'forklift3': ('vehicle_forklift_red_b01', 1900),
    'rack': ('rack_large_empty_a01', 1100),
    'ladder': ('ladder_rolling_yellow_a02', 1100),
    'basket': ('crate_violet_a01', 900),
    'danger': ('signage_danger_highVoltage_a01', 60),
    'handtruck': ('handTruck_convertible_steel_red_a01', 1000),
    'bucket': ('cleaning_bucket_painted_a01', 320),
    'bigfan': ('ventilation_ceilingFan_hvls_a01', 900),
}
assert len(PICKS) <= SIDE * SIDE


def names():
    out, url = [], API[:-1] + '?limit=1000'
    while url:
        with urllib.request.urlopen(url) as r:
            out += [x['path'] for x in json.load(r) if x['type'] == 'directory']
            m = re.search(r'<([^>]+)>;\s*rel="next"', r.headers.get('Link') or '')
            url = m and m.group(1)
    return out


def download(a):
    keep = lambda p: not re.search(r'source_assets|/\.|_nor\.|_orm\.|runnables|instances_|\.mdl$', p, re.I) and re.search(r'\.(usd[acz]?|png|jpe?g)$', p, re.I)
    with urllib.request.urlopen(f'{API}{a}?recursive=true') as r:
        files = [(x['path'], x['size']) for x in json.load(r) if x['type'] == 'file' and keep(x['path'])]
    for p, size in files:
        f = f'{CACHE}/{p}'
        if not (os.path.exists(f) and os.path.getsize(f) == size):
            os.makedirs(os.path.dirname(f), exist_ok=True)
            subprocess.run(['curl', '-sSfL', '--retry', '4', '-m', '600', '-o', f, REPO + p], check=True)
    return a


pics = {}
def picture(path):
    if path not in pics:
        im = Image.open(path)
        if max(im.size) > 1024: im = im.resize((1024 * im.width // max(im.size), 1024 * im.height // max(im.size)), Image.BOX) if im.mode != 'P' else im.convert('RGB').resize((1024, 1024), Image.BOX)
        pics[path] = np.asarray(im.convert('RGB'), np.float32) / 255
    return pics[path]


def surface(prim, folder):
    """The colour picture (or flat colour) of a material, how its uv is scaled, and any tint over it."""
    tint, col, tex, scale = np.ones(3, np.float32), np.array([.7, .7, .7], np.float32), None, (1, 1)
    mat = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()[0] if prim else None
    if not mat: return col, tex, scale, tint
    for p in Usd.PrimRange(mat.GetPrim(), Usd.TraverseInstanceProxies()):
        if not p.IsA(UsdShade.Shader): continue
        v = {i.GetBaseName(): i.Get() for i in UsdShade.Shader(p).GetInputs()}
        if v.get('diffuse_tint') is not None: tint = np.array(v['diffuse_tint'], np.float32) ** (1 / 2.2)
        if v.get('texture_scale'): scale = tuple(v['texture_scale'])
        for k in ('diffuse_texture', 'file'):
            f = v.get(k); f = f and (f.resolvedPath or ('<UDIM>' in f.path and f'{folder}/Textures/' + f.path.split('/')[-1]))
            if f and (k == 'diffuse_texture' or re.search(r'_(alb\w*|bc|basecolou?r|diff\w*|d|col\w*)\.', f.replace('.<UDIM>', ''), re.I)): tex = f
        for k in ('diffuse_color_constant', 'diffuseColor', 'glass_color'):
            if v.get(k) is not None: col = np.array(v[k], np.float32) ** (1 / 2.2)
    return col, tex, scale, tint


def load(a):
    root = [f for f in glob.glob(f'{CACHE}/{a}/simready_usd/*.usd*')][0]
    st = Usd.Stage.Open(root)
    unit, zup = UsdGeom.GetStageMetersPerUnit(st), UsdGeom.GetStageUpAxis(st) == 'Z'
    xf, V, T, U, F, mats = UsdGeom.XformCache(), [], [], [], [], []
    base = 0
    for p in st.Traverse(Usd.TraverseInstanceProxies()):
        if not p.IsA(UsdGeom.Mesh): continue
        im = UsdGeom.Imageable(p)
        if im.ComputeVisibility() == 'invisible' or im.ComputePurpose() in ('guide', 'proxy') or re.search('collision|collider', str(p.GetPath()), re.I): continue
        m = UsdGeom.Mesh(p)
        pts, cnt, idx = m.GetPointsAttr().Get(), m.GetFaceVertexCountsAttr().Get(), m.GetFaceVertexIndicesAttr().Get()
        if not pts or not cnt: continue
        pts, cnt, idx = np.array(pts, float), np.array(cnt), np.array(idx)
        M = np.array(xf.GetLocalToWorldTransform(p)); pts = (np.c_[pts, np.ones(len(pts))] @ M)[:, :3] * unit
        if zup: pts = pts[:, [0, 2, 1]] * [1, 1, -1]
        start = np.r_[0, np.cumsum(cnt)[:-1]]
        tri = np.concatenate([np.c_[start[cnt > k + 1], start[cnt > k + 1] + k, start[cnt > k + 1] + k + 1] for k in range(1, cnt.max() - 1)])
        face = np.concatenate([np.nonzero(cnt > k + 1)[0] for k in range(1, cnt.max() - 1)])
        pv = next((q for q in UsdGeom.PrimvarsAPI(p).GetPrimvars() if q.GetTypeName().role == 'TextureCoordinate' or q.GetPrimvarName() in ('st', 'UVMap', 'st0', 'map1')), None)
        uv = np.zeros((len(idx), 2))
        if pv:
            f = np.array(pv.ComputeFlattened())
            if len(f) == len(idx): uv = f
            elif len(f) == len(pts): uv = f[idx]
        which = np.full(len(cnt), len(mats)); mats.append(surface(p, os.path.dirname(root)))
        for s in UsdShade.MaterialBindingAPI(p).GetMaterialBindSubsets():
            which[np.array(s.GetIndicesAttr().Get())] = len(mats); mats.append(surface(s.GetPrim(), os.path.dirname(root)))
        V.append(pts); T.append(idx[tri] + base); U.append(uv[tri]); F.append(which[face]); base += len(pts)
    return np.concatenate(V), np.concatenate(T), np.concatenate(U), np.concatenate(F), mats


def outside(P, probe, big):
    """Which probe points can be seen from outside: a rough depth picture from 42 sides."""
    seen, n, mid = np.zeros(len(probe), bool), 72, (P.min(0) + P.max(0)) / 2
    for i in range(42):
        y = 1 - 2 * (i + .5) / 42; r = np.sqrt(1 - y * y); d = np.array([r * np.cos(i * 2.39996), y, r * np.sin(i * 2.39996)])
        u = np.cross(d, [0, 1, 0] if abs(y) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u); R = np.linalg.norm(P.max(0) - P.min(0)) / 2 * 1.02
        cell = lambda Q: (((Q - mid) @ u / R + 1) * n / 2).astype(int).clip(0, n - 1) * n + (((Q - mid) @ w / R + 1) * n / 2).astype(int).clip(0, n - 1)
        z = np.full(n * n, -1e9); np.maximum.at(z, cell(P), P @ d); seen |= probe @ d > z[cell(probe)] - big * .035
    return seen


def simplify(v, t, target):
    v, t = np.ascontiguousarray(v, np.float32), np.ascontiguousarray(t.ravel(), np.uint32)
    if len(t) > target * 3: # tidy
        out = np.zeros(len(t), np.uint32); n = meshoptimizer.simplify(out, t, v, target_index_count=target * 3, target_error=1., options=meshoptimizer.SIMPLIFY_PRUNE); t = out[:n].copy()
    ask = target * 3
    while len(t) > target * 3 * 1.4: # rough, for heaps of loose parts. It undershoots, so ask for more until it gives enough
        out = np.zeros(len(t), np.uint32); n = meshoptimizer.simplify_sloppy(out, t, v, target_index_count=min(ask, len(t)), target_error=1.); ask = int(ask * 1.3) // 3 * 3
        if n > target * 3 * .75: t = out[:n].copy(); break
    used, t = np.unique(t, return_inverse=True)
    return v[used], t.reshape(-1, 3)


def bake(a, target):
    pics.clear()
    V, T, U, F, mats = load(a)
    lo, hi = V[T.ravel()].min(0), V[T.ravel()].max(0)
    V = V - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; size = hi - lo; big = size.max()
    # Dense coloured points on the original surface
    A, B, C = (V[T[:, i]] for i in range(3)); N = np.cross(B - A, C - A); area = np.linalg.norm(N, axis=1); N /= np.maximum(area, 1e-20)[:, None]
    rng = np.random.default_rng(1); f = rng.choice(len(T), SAMPLES, p=area / area.sum()); r = rng.random((SAMPLES, 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    w = np.c_[1 - r.sum(1), r]; P = np.einsum('ij,ijk->ik', w, V[T[f]]); uv = np.einsum('ij,ijk->ik', w, U[f]); K = np.zeros((SAMPLES, 3), np.float32)
    for i, (col, tex, sc, tint) in enumerate(mats):
        s = F[f] == i
        if not s.any(): continue
        if tex:
            q = uv[s] * sc; tile = 1001 + np.floor(q[:, 0]).astype(int).clip(0, 9) + 10 * np.floor(q[:, 1]).astype(int).clip(0) # one picture may be split over numbered files
            for n in np.unique(tile) if '<UDIM>' in tex else [0]:
                path = tex.replace('<UDIM>', str(n)); h = tile == n if n else np.ones(len(q), bool)
                if not os.path.exists(path): K[np.nonzero(s)[0][h]] = col; continue
                im = picture(path); K[np.nonzero(s)[0][h]] = im[((1 - q[h, 1] % 1) * im.shape[0]).astype(int) % im.shape[0], ((q[h, 0] % 1) * im.shape[1]).astype(int) % im.shape[1]]
        else: K[s] = col
        K[s] *= tint
    # Drop what is hidden inside, then make do with fewer triangles
    see = outside(P, P, big); hid = ~(outside(P, A * .34 + B * .33 + C * .33, big) | outside(P, A, big) | outside(P, B, big)); T = T[~hid]; P, K, f = P[see], K[see], f[see]
    _, first, inv = np.unique(np.round(V / big * 20000).astype(int), axis=0, return_index=True, return_inverse=True); v = V[first]; t = inv.ravel()[T]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    v, t = simplify(v / big, t, target); v = v * big
    ok = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-9 * big * big; t = t[ok]
    # Normals: the original's, averaged near each corner but only over faces turned the same way
    FN = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); FN /= np.linalg.norm(FN, axis=1)[:, None]
    # New unwrap into one tile
    at = xatlas.Atlas(); at.add_mesh(v.astype(np.float32), t.astype(np.uint32)); co, po = xatlas.ChartOptions(), xatlas.PackOptions()
    co.max_cost = 6.; po.resolution = TILE; po.padding = 2; po.bilinear = True; po.create_image = False; at.generate(co, po)
    vm, ti, tuv = at[0]
    tuv = tuv * [at.width, at.height] / max(at.width, at.height); v = v[vm]; t = ti.astype(int)
    # Colour each texel from the nearest original points that face the same way
    tree = cKDTree(np.c_[P / big, N[f] * .06]); tile, have = np.zeros((TILE, TILE, 3), np.float32), np.zeros((TILE, TILE), bool); px = tuv * (TILE - 3) + 1.5; at_px, pos, nor = [], [], []
    for k, (a0, b0, c0) in enumerate(t):
        q = px[[a0, b0, c0]]; x0, y0 = np.floor(q.min(0) - 1).astype(int).clip(0); x1, y1 = np.ceil(q.max(0) + 1).astype(int).clip(0, TILE - 1)
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9: continue
        dx, dy = X + .5 - q[0, 0], Y + .5 - q[0, 1]; b = (dx * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * dy) / d; c = ((q[1, 0] - q[0, 0]) * dy - dx * (q[1, 1] - q[0, 1])) / d
        e = 1.2 / max(1, np.sqrt(abs(d))); s = (b > -e) & (c > -e) & (b + c < 1 + e); b, c = b[s][:, None].clip(0, 1), c[s][:, None].clip(0, 1)
        n = np.cross(v[b0] - v[a0], v[c0] - v[a0]); n = n / (np.linalg.norm(n) + 1e-20)
        at_px.append(np.c_[Y[s], X[s]]); pos.append(v[a0] * (1 - b - c) + v[b0] * b + v[c0] * c); nor.append(np.repeat(n[None], len(b), 0))
    at_px, pos, nor = map(np.concatenate, (at_px, pos, nor)); _, near = tree.query(np.c_[pos / big, nor * .06], k=4); tile[at_px[:, 0], at_px[:, 1]] = K[near].mean(1); have[at_px[:, 0], at_px[:, 1]] = True
    for _ in range(4): # bleed past the seams
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): s = np.roll(have, d, (0, 1)) & ~have; tile[s] = np.roll(tile, d, (0, 1))[s]; have |= s
    tile[~have] = tile[have].mean(0)
    n = np.zeros_like(v); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3): np.add.at(n, t[:, i], fn)
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-20
    return v, n, px / TILE, t, tile, size


def baked(a, target): # keeps finished objects, so adding one is quick. Delete the cache after changing bake()
    f = f'{CACHE}/{a}-{target}.npz'
    if not os.path.exists(f): np.savez_compressed(f, *bake(a, target))
    return list(np.load(f).values())


def main():
    every = None
    for k, (a, n) in list(PICKS.items()):
        if not re.search(r'_[a-z]\d+$', a):
            every = every or names(); PICKS[k] = (a if a in every else sorted(x for x in every if re.fullmatch(re.escape(a) + r'_[a-z]\d+', x))[0], n)
    with ThreadPoolExecutor(6) as ex: list(ex.map(download, [a for a, _ in PICKS.values()]))
    atlas, blob, items = np.zeros((TILE * SIDE, TILE * SIDE, 3), np.float32), b'', []
    pool = ProcessPoolExecutor(4, max_tasks_per_child=4); done = pool.map(baked, *zip(*PICKS.values()))
    for i, ((k, (a, n)), (v, nor, uv, t, tile, size)) in enumerate(zip(PICKS.items(), done)):
        r, c = divmod(i, SIDE); atlas[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = tile
        q = np.maximum(size, 1e-6); u = (uv + [c, r]) / SIDE
        items.append({'key': k, 'asset': a, 'size': [round(float(x), 4) for x in size], 'at': len(blob), 'v': len(v), 't': len(t)})
        blob += np.round((v / q + [.5, 0, .5]).clip(0, 1) * 65535).astype('<u2').tobytes() + np.round(u * 65535).astype('<u2').tobytes() + t.astype('<u2').tobytes() + np.round(nor * 127).astype('i1').tobytes(); blob += b'\0' * (-len(blob) % 2)
        print(f'{k:13}{a:48}{len(t):5} tris  ' + ' x '.join(f'{x:.2f}' for x in size), flush=True)
    Image.fromarray((atlas.clip(0, 1) * 255).astype(np.uint8)).save('public/data/props.webp', quality=88, method=6)
    open('public/data/props.bin', 'wb').write(blob); json.dump(items, open('public/data/props.json', 'w'), separators=(',', ':'))
    print(len(blob) // 1024, 'KB shapes', os.path.getsize('public/data/props.webp') // 1024, 'KB picture')


if __name__ == '__main__': main()
