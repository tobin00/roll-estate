"""Makes a city for the game out of any of the 650 or so places on opencities.dev.

    1. Add it to tools/places.json: the place, where the map's middle is, the box to keep (metres west, east, south, north of it),
       its landmarks, and what its buildings are made of.
    2. git -C .cache/opencities sparse-checkout add places/<place>
    3. python3 tools/bake.py <name>          (needs shapely, numpy, pillow)
    4. Add it to src/cities.js (starting spots) and public/share.php. Then npm run check.

Writes data/<name>.json. Nobody records what every building is made of, so materials are picked by size in the shares given in places.json,
unless the map says. Roof colors are measured from the USGS aerial photo (United States only; elsewhere they are grays).
Street names and neighborhoods come from OpenStreetMap when OpenCities has none.
"""
import collections, io, json, math, os, re, subprocess, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from shapely.geometry import MultiPoint, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

KEY = sys.argv[1]; P = json.load(open('tools/places.json'))[KEY]; CACHE = f'.cache/{KEY}'; os.makedirs(CACHE, exist_ok=True)
subprocess.run(['node', '--max-old-space-size=6000', 'tools/map.mjs', KEY, f'{CACHE}/map.json'], check=True)
M = json.load(open(f'{CACHE}/map.json')); LAT, LON = M['start']; KX, KN = M['scale']; BOX = M['box']; US = P['place'].startswith('us/')
here = lambda lat, lon: ((lon - LON) * KX, -(lat - LAT) * KN)  # x east, z south, metres
south, north, west, east = (LAT + BOX['n0'] / KN, LAT + BOX['n1'] / KN, LON + BOX['x0'] / KX, LON + BOX['x1'] / KX)
inside = lambda x, z, pad=0: BOX['x0'] - pad < x < BOX['x1'] + pad and -BOX['n1'] - pad < z < -BOX['n0'] + pad
dm = lambda v: int(round(v * 10)); flat = lambda pts: [dm(v) for p in pts for v in p]; ring = lambda p: flat([(e, -n) for e, n, *_ in p])
def curl(url, *extra):
    for _ in range(8):
        r = subprocess.run(['curl', '-sSfL', '-m', '180', '-A', 'roll-estate city baker', url, *extra], capture_output=True)
        if r.returncode == 0: return r.stdout
    sys.exit(f'{url}: {r.stderr.decode()}')

# ---------- Ground ----------
H = np.array(M['high']).reshape(M['nz'], M['nx']); CELL = M['cell']
def ground(x, z):  # the same two triangles to a square that the game draws
    u = min(max((x - BOX['x0']) / CELL, 0), M['nx'] - 1.001); v = min(max((z + BOX['n1']) / CELL, 0), M['nz'] - 1.001); i, j = int(u), int(v); u -= i; v -= j
    a, b, c, d = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return a + (b - a) * u + (d - b) * v if u > v else a + (d - c) * u + (c - a) * v

# ---------- Roof colors ----------
Z = 16; N = 2 ** Z  # about 1.7 m to a pixel
def tile(x, z): la, lo = LAT - z / KN, LON + x / KX; return (lo + 180) / 360 * N, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N
ax, ay = (int(v) for v in tile(BOX['x0'], -BOX['n1'])); bx, by = (int(v) for v in tile(BOX['x1'], -BOX['n0'])); gw, gh = (bx - ax + 1) * 256, (by - ay + 1) * 256
if US and not os.path.exists(f'{CACHE}/aerial.jpg'):
    one = lambda p: (p, Image.open(io.BytesIO(curl(f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{Z}/{p[1]}/{p[0]}'))).convert('RGB'))
    sheet = Image.new('RGB', (gw, gh))
    with ThreadPoolExecutor(8) as ex:
        for (x, y), im in ex.map(one, [(x, y) for x in range(ax, bx + 1) for y in range(ay, by + 1)]): sheet.paste(im, ((x - ax) * 256, (y - ay) * 256))
    sheet.save(f'{CACHE}/aerial.jpg', quality=92)
Image.MAX_IMAGE_PIXELS = None; aerial = np.asarray(Image.open(f'{CACHE}/aerial.jpg')) if US else None
def roof_color(s, key):
    grey = np.array([140, 136, 132.]) * (.85 + key % 7 * .05)
    if aerial is None: return grey
    s = s.buffer(-1) if s.buffer(-1).area > 12 else s; s = max(getattr(s, 'geoms', [s]), key=lambda g: g.area)
    pts = [((u - ax) * 256, (v - ay) * 256) for u, v in (tile(x, z) for x, z in s.exterior.coords)]; x0, y0 = int(min(p[0] for p in pts)), int(min(p[1] for p in pts)); x1, y1 = int(max(p[0] for p in pts)) + 2, int(max(p[1] for p in pts)) + 2
    if x0 < 0 or y0 < 0 or x1 > gw or y1 > gh: return grey
    m = Image.new('1', (x1 - x0, y1 - y0)); ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in pts], fill=1); c = aerial[y0:y1, x0:x1][np.asarray(m)].astype(float)
    if len(c) < 3: return grey
    l = c.mean(1); lo, hi = np.percentile(l, [40, 85]); c = c[(l >= lo) & (l <= hi)].mean(0); g = c.mean(); return np.clip(34 + (g + (c - g) * 1.25) * .72, 0, 236)

# ---------- Materials ----------
KINDS = ['brick', 'painted', 'limestone', 'marble', 'sandstone', 'stucco', 'concrete', 'siding', 'tile', 'slate', 'metal', 'glass']  # as in bake-looks.py
COLORS = {'siding': ['#f2e6c8', '#a9c1cf', '#c9d3b2', '#e8c3b3', '#f4efe4', '#dcd3c2'], 'stucco': ['#f3ead6', '#efdcc0', '#e9e4da', '#e2d3c3'], 'brick': ['#b9634c', '#a85c48', '#c0795f', '#9c5544'], 'painted': ['#e6e0d3', '#d9d2c4'], 'concrete': ['#cfc8ba', '#c2beb5', '#dad3c6', '#b8b4ab'],
          'glass': ['#b9c9d2', '#a9bcc8', '#cfd6d6', '#9fb1ba'], 'limestone': ['#e0d6c0', '#d8cdb8', '#e6ddca'], 'sandstone': ['#c9a983', '#b9946f'], 'marble': ['#eceae2'], 'metal': ['#a7adaf'], **P.get('colors', {})}
def dress(name, high, size, key):
    hit = next((k for k in P.get('known', []) if name and re.search(k[0], name)), None)
    if hit: return KINDS.index(hit[1]), hit[2] or COLORS[hit[1]][0]
    share = P['walls']['tall' if high > 42 else 'house' if size < 330 and high < 15 else 'mid']; at = (key * 7919 + 13) % 1009 / 1009 * sum(share.values())
    for kind, n in share.items():
        at -= n
        if at < 0: break
    return KINDS.index(kind), COLORS[kind][key * 104729 % 997 % len(COLORS[kind])]
def look(kind, color, c):
    r, g, b = c; roof = 8 if r > g * 1.3 and r > 100 else 10 if g > r * 1.06 and g >= b * .97 else 5
    return f'{kind:x}{color[1:]}{roof:x}' + ''.join(f'{int(v):02x}' for v in c)

# ---------- Buildings ----------
names = {l[0]: l[1] for l in P['landmarks']}; out, drop = [], set(P.get('drop', [])); by_id = {b.get('id'): b for b in M['buildings']}; ROOFS = ['flat', 'pointed', 'dome', 'gable', 'slope', 'mansard']
# Outlines are stored as steps from the corner before, which makes the file about half the size.
def steps(pts): q = [(dm(x), dm(z)) for x, z in pts]; return [*q[0], *(v for a, b in zip(q, q[1:]) for v in (b[0] - a[0], b[1] - a[1]))]
def simple(s, tol):
    p = s.simplify(tol); p = max(getattr(p, 'geoms', [p]), key=lambda g: g.area); return list(p.exterior.coords)[:-1]
def seat(s): g = [ground(x, z) for x, z in s.exterior.coords]; return min(g), sum(g) / len(g)
def solid(pos, idx, limit=7000):  # welds a model's corners, and thins it if it is far too detailed
    use, inv = np.unique(np.round(pos, 1), axis=0, return_inverse=True); f = inv.ravel()[np.array(idx)].reshape(-1, 3); cell = .1
    while len(f) > limit:
        cell *= 1.35; q, inv2 = np.unique(np.round(use / cell), axis=0, return_inverse=True); g = inv2.ravel()[f]; g = g[(g[:, 0] != g[:, 1]) & (g[:, 1] != g[:, 2]) & (g[:, 0] != g[:, 2])]; g = g[np.unique(np.sort(g, 1), axis=0, return_index=True)[1]]
        if len(g) <= limit: m = np.zeros((len(q), 3)); n = np.zeros(len(q)); np.add.at(m, inv2.ravel(), use); np.add.at(n, inv2.ravel(), 1); return m / n[:, None], g
        if cell > 9: break
    return use, f
made = ['great-wheel', 'w12903132', 'w32965412']  # built in code: src/marks.js
for b in M['bridges']: out.append({'id': b['id'], 'name': b['name'], 'y': 0, 'l': look(4, b.get('towerColor', '#a89b88'), (140, 136, 132))})
for i, n, *_ in P['landmarks']:
    if i in made or not (i in by_id or i in [b['id'] for b in M['bridges']]): s = Point(by_id[i]['at'][0], -by_id[i]['at'][1]) if i in by_id else None; shape = f'data/models/{i}.json'; out.append({'id': i, 'name': n, 'y': dm(ground(s.x, s.y)) if s else 0, 'l': '1eceae25888480', **({'m': json.load(open(shape))} if os.path.exists(shape) else {})}); drop.add(i)
tally = collections.Counter()
for n, b in enumerate(M['buildings']):
    id = b.get('id'); nm = names.get(id) or b.get('name')
    if id in drop: continue
    if b.get('mesh'):
        p = np.array(b['mesh']['positions']).reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; low = p[:, 1].min(); mx, mz = p[:, 0].mean(), p[:, 2].mean(); y = ground(mx, mz) - .4; p[:, 1] += -low + .4
        if p[:, 1].max() < 4: continue  # paving and benches
        v, f = solid(p, b['mesh']['indices']); hull = MultiPoint(v[:, [0, 2]]).convex_hull; k, c = dress(nm, b['height'], hull.area, n)
        out.append({'id': id or f'm{n}', **({'name': nm} if nm else {}), 'y': dm(y), 'm': [[[dm(q) for q in v.ravel()], f.ravel().tolist()]], 'l': look(k, c, roof_color(hull, n))}); tally['models'] += 1; continue
    ps = [(q, Polygon([(e, -t) for e, t in q['outline']]).buffer(0)) for q in b['blocks'] if len(q['outline']) > 2]; ps = [(q, max(getattr(s, 'geoms', [s]), key=lambda g: g.area)) for q, s in ps if not s.is_empty and s.area > 3]
    if not ps: continue
    s = unary_union([t for _, t in ps]); one = max(getattr(s, 'geoms', [s]), key=lambda g: g.area)
    if s.area < 22 or b['height'] < 2.4: tally['tiny'] += 1; continue
    lo, mean = seat(one); y = lo - .4; k, c = dress(nm, b['height'], s.area, n); blocks = []; house = P.get('pitched') and len(ps) == 1 and s.area < 260 and b['height'] < 12.5 and KINDS[k] == 'siding'
    for q, t in ps:
        up = mean - y; roof = ROOFS.index(q.get('roof') or 'flat'); rise = q.get('roofHeight') or 0; top = q['top'] + up
        if house and not roof: roof, rise, top = 3, 2.1 + n % 5 * .25, top + .9
        blocks.append([dm(0 if q['bottom'] <= 0 else q['bottom'] + up), dm(top), roof, dm(rise), q.get('color') or 0, 0, *steps(simple(t, .8 if s.area < 400 and len(ps) == 1 else .35))])
    out.append({**({'id': id} if id in names else {}), **({'name': nm} if nm else {}), 'y': dm(y), 'b': blocks, 'l': look(k, c, roof_color(one, n))}); tally[KINDS[k]] += 1

# ---------- Streets ----------
SHORT = {'Street': 'St', 'Avenue': 'Ave', 'Place': 'Pl', 'Drive': 'Dr', 'Road': 'Rd', 'Boulevard': 'Blvd', 'Court': 'Ct', 'Square': 'Sq', 'Parkway': 'Pkwy', 'Terrace': 'Ter', 'Alley': 'Aly', 'Lane': 'Ln', 'Highway': 'Hwy'}
WAY = {'North': 'N', 'South': 'S', 'East': 'E', 'West': 'W', 'Northeast': 'NE', 'Northwest': 'NW', 'Southeast': 'SE', 'Southwest': 'SW'}
def brief(n):
    w = n.split(' '); tail = [WAY[w.pop()]] if len(w) > 2 and w[-1] in WAY else []
    if len(w) > 2 and w[0] in WAY: w[0] = WAY[w[0]]
    return ' '.join(w[:-1] + [SHORT.get(w[-1], w[-1])] + tail) if len(w) > 1 else ' '.join(w + tail)
def osm(name, query):  # OpenStreetMap, by way of whichever Overpass server answers
    path = f'{CACHE}/{name}.json'
    if not os.path.exists(path):
        for host in ('https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
            r = subprocess.run(['curl', '-sSfL', '-m', '240', '-A', 'roll-estate city baker', host, '--data-urlencode', f'data=[out:json][timeout:200][bbox:{south},{west},{north},{east}];{query}'], capture_output=True)
            if r.returncode == 0 and r.stdout.lstrip()[:1] == b'{': open(path, 'wb').write(r.stdout); break
        else: sys.exit('No Overpass server answered. Try again later.')
    return json.load(open(path))['elements']
NAMES, seen = [], {}
def street(n):
    n = brief(n)
    if n not in seen: seen[n] = len(NAMES); NAMES.append(n)
    return seen[n]
corners = []
if M['corners']: corners = [(e, -n, M['names'][a], M['names'][b]) for e, n, a, b in M['corners'] if a is not None and b is not None and a != b]
else:
    at, on = {}, collections.defaultdict(list)
    for w in osm('streets', 'way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian)$"]["name"];out body geom;'):
        for id, g in zip(w['nodes'], w['geometry']):
            at[id] = g
            if w['tags']['name'] not in on[id]: on[id].append(w['tags']['name'])
    corners = [(*here(at[i]['lat'], at[i]['lon']), n[0], n[1]) for i, n in on.items() if len(n) > 1]
corners = [v for x, z, a, b in corners if inside(x, z) for v in (round(x), round(z), street(a), street(b))]
hoods = [[*here(la, lo), n] for la, lo, n in P.get('hoods', [])]; own = {h[2] for h in hoods}
for p in osm('hoods', 'node["place"~"^(neighbourhood|quarter|suburb)$"]["name"];out;'):
    x, z = here(p['lat'], p['lon'])
    if p['tags'].get('name:en', p['tags']['name']) not in own and all(math.hypot(x - a, z - b) > 220 for a, b, _ in hoods): hoods.append([x, z, p['tags'].get('name:en', p['tags']['name'])])
# Raised roads are laid on the ground below, except over water, where there is nothing to lay them on.
wet = STRtree(W := [Polygon([(e, -n) for e, n in p]).buffer(0) for p in M['water'] if len(p) > 2]); dry = [Polygon([(e, -n) for e, n in p]).buffer(0) for p in M['islands'] if len(p) > 2]
def water(x, z): q = Point(x, z); return ground(x, z) < .9 or (any(W[i].contains(q) for i in wet.query(q)) and not any(d.contains(q) for d in dry))
roads = [[dm(r['width']), *ring(r['line'])] for r in M['roads']]
for r in M['decks']:
    if r['width'] < 7: continue
    run = []
    for e, n, *_ in r['line'] + [(None, None)]:
        if e is not None and not water(e, -n): run.append((e, n)); continue
        if len(run) > 1: roads.append([dm(r['width']), *ring(run)])
        run = []

# ---------- The rest ----------
trees, kinds, green = [], '', P.get('evergreen', 0)
for e, n, h in M['trees']: key = int(e * 7 + n * 13) % 100; trees += [dm(e), dm(-n), dm(h)]; kinds += 'y' if key < green * 100 and h > 8 else 'c' if key > 96 else 'g'
shops = sorted({s[2] for s in M['shops']}); link = lambda u, t: f'<a href="{u}" target="_blank" rel="noopener">{t}</a>'
city = {'steps': 1, 'credit': f'Map: {link("https://opencities.dev", "OpenCities")}, {link("https://www.openstreetmap.org/copyright", "© OpenStreetMap contributors")}, {"USGS and " if US else ""}{link("credits.html", "others")}, data under the {link("https://opendatacommons.org/licenses/odbl/1-0/", "ODbL")}', 'box': [BOX['x0'], -BOX['n1'], BOX['x1'], -BOX['n0']],
    'hills': {'x': BOX['x0'], 'z': -BOX['n1'], 'cell': CELL, 'nx': M['nx'], 'nz': M['nz'], 'h': [dm(v) for v in M['high']]},
    'landmarks': [{'id': i, 'name': n, **({'size': z[0]} if z else {})} for i, n, *z in P['landmarks']], 'buildings': out, 'roads': roads, 'parks': [ring(p) for p in M['parks']], 'water': [ring(p) for p in M['water']], 'islands': [ring(p) for p in M['islands']],
    'land': [ring(p) for p in M['land']], 'piers': [ring(p) for p in M['piers']], 'trees': trees, 'treeKinds': kinds, 'corners': corners, 'streets': NAMES, 'hoods': [[round(x), round(z), n] for x, z, n in hoods if inside(x, z, 900)], 'shopKinds': shops, 'shops': [v for e, n, k in M['shops'] for v in (dm(e), dm(-n), shops.index(k))],
    'bridges': {b['id']: {'towers': [[round(t['at'][0], 1), round(-t['at'][1], 1), t['top']] for t in b['towers']], 'ends': [[round(e, 1), round(-n, 1)] for e, n in b.get('ends') or []], **{k: b[k] for k in ('type', 'deck', 'width', 'color', 'towerColor', 'towerWidth', 'legs', 'legThickness', 'crossbars', 'cables') if k in b}} for b in M['bridges']}}
missing = [n for i, n, *_ in P['landmarks'] if i not in {b.get('id') for b in out}]
if missing: sys.exit(f'No building found for: {missing}')
json.dump(city, open(f'data/{KEY}.json', 'w'), separators=(',', ':'))
print(len(out), 'buildings', dict(tally)); print(len(roads), 'streets,', len(corners) // 4, 'corners,', len(city['hoods']), 'neighborhoods,', len(kinds), 'trees,', len(shops), 'kinds of shop,', os.path.getsize(f'data/{KEY}.json') >> 10, 'KB before packing')
