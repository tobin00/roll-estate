"""Step 2 of San Francisco: real houses, what they are made of, and the landmarks.

    node tools/sf-map.mjs .cache/opencities .cache/sf/map.json
    python3 tools/bake-sf.py .cache/sf            (needs shapely, numpy, pillow)

OpenCities gives streets, parks, hills, towers and detailed landmarks. The city's own open data (public
domain) fills in every house: its outline and laser-measured height, and the assessor's year and construction
type. Roof colors are measured from the USGS aerial photo. Nobody records paint, so wall colors are picked to
suit. Writes data/sf.json.
"""
import collections, io, json, math, os, re, subprocess, sys
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from shapely.geometry import MultiPoint, Point, Polygon, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/sf'
M = json.load(open(f'{CACHE}/map.json')); LAT, LON = M['start']; KX, KN = M['scale']; BOX = M['box']
here = lambda lon, lat: ((lon - LON) * KX, -(lat - LAT) * KN)            # x east, z south, metres
south, north, west, east = (LAT + BOX['n0'] / KN, LAT + BOX['n1'] / KN, LON + BOX['x0'] / KX, LON + BOX['x1'] / KX)
def curl(url, *extra):
    for _ in range(8):
        r = subprocess.run(['curl', '-sSfL', '-m', '100', url, *extra], capture_output=True)
        if r.returncode == 0: return r.stdout
    sys.exit(f'{url}: {r.stderr.decode()}')
def table(name, id, **q):
    path = f'{CACHE}/{name}.json'
    if not os.path.exists(path):
        out = []
        while True:
            a = [x for k, v in {**q, '$limit': 20000, '$offset': len(out), '$order': ':id'}.items() for x in ('--data-urlencode', f'{k}={v}')]
            got = json.loads(curl(f'https://data.sf.gov/resource/{id}.json', '-G', *a)); out += got
            if len(got) < 20000: break
        json.dump(out, open(path, 'w'))
    return json.load(open(path))
area = f'{north},{west},{south},{east}'
foot = table('foot', 'ynuv-fyni', **{'$select': 'mblr,hgt_median_m,hgt_maxcm,hgt_majoritycm,gnd_min_m,shape', '$where': f'within_box(shape,{area})'})
roll = table('roll', 'wv5m-vpq2', **{'$select': 'block,lot,year_property_built,number_of_stories,construction_type,use_code', '$where': f"closed_roll_year='2024' and within_box(the_geom,{area})"})
planted = table('trees', 'tkzw-k3nq', **{'$select': 'species,latitude,longitude,dbhrange,mapdbh', '$where': f'latitude>{south} and longitude<{east}'})
hoods = table('find', 'gfpk-269f')

# ---------- Ground ----------
H = np.array(M['high']).reshape(M['nz'], M['nx']); CELL = M['cell']
def ground(x, z):  # the same two triangles to a square that the game draws
    u = min(max((x - BOX['x0']) / CELL, 0), M['nx'] - 1.001); v = min(max((z + BOX['n1']) / CELL, 0), M['nz'] - 1.001); i, j = int(u), int(v); u -= i; v -= j
    a, b, c, d = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return a + (b - a) * u + (d - b) * v if u > v else a + (d - c) * u + (c - a) * v

# ---------- Roof colors ----------
Z = 16; N = 2 ** Z  # about 1.9 m to a pixel
def tile(x, z): la, lo = LAT - z / KN, LON + x / KX; return (lo + 180) / 360 * N, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N
ax, ay = (int(v) for v in tile(BOX['x0'], -BOX['n1'])); bx, by = (int(v) for v in tile(BOX['x1'], -BOX['n0'])); gw, gh = (bx - ax + 1) * 256, (by - ay + 1) * 256
if not os.path.exists(f'{CACHE}/aerial.jpg'):
    one = lambda p: (p, Image.open(io.BytesIO(curl(f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{Z}/{p[1]}/{p[0]}'))).convert('RGB'))
    sheet = Image.new('RGB', (gw, gh))
    with ThreadPoolExecutor(8) as ex:
        for (x, y), im in ex.map(one, [(x, y) for x in range(ax, bx + 1) for y in range(ay, by + 1)]): sheet.paste(im, ((x - ax) * 256, (y - ay) * 256))
    sheet.save(f'{CACHE}/aerial.jpg', quality=92)
Image.MAX_IMAGE_PIXELS = None; aerial = np.asarray(Image.open(f'{CACHE}/aerial.jpg'))
def roof_color(s):
    s = s.buffer(-1) if s.buffer(-1).area > 12 else s; s = max(getattr(s, 'geoms', [s]), key=lambda g: g.area)
    pts = [((u - ax) * 256, (v - ay) * 256) for u, v in (tile(x, z) for x, z in s.exterior.coords)]; x0, y0 = int(min(p[0] for p in pts)), int(min(p[1] for p in pts)); x1, y1 = int(max(p[0] for p in pts)) + 2, int(max(p[1] for p in pts)) + 2
    if x0 < 0 or y0 < 0 or x1 > gw or y1 > gh: return np.array([140, 136, 132.])
    m = Image.new('1', (x1 - x0, y1 - y0)); ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in pts], fill=1); c = aerial[y0:y1, x0:x1][np.asarray(m)].astype(float)
    if len(c) < 3: return np.array([140, 136, 132.])
    l = c.mean(1); lo, hi = np.percentile(l, [40, 85]); c = c[(l >= lo) & (l <= hi)].mean(0); g = c.mean(); return np.clip(34 + (g + (c - g) * 1.25) * .72, 0, 236)

# ---------- Materials ----------
KINDS = ['brick', 'painted', 'limestone', 'marble', 'sandstone', 'stucco', 'concrete', 'siding', 'tile', 'slate', 'metal', 'glass']  # as in bake-looks.py
LADIES = ['#f2e6c8', '#e9d9a8', '#a9c1cf', '#8fb3b0', '#c9d3b2', '#e8c3b3', '#d9a79c', '#c4b2cf', '#f4efe4', '#dcd3c2', '#9fb7a0', '#e6b98a', '#b7c9d9', '#d98d78', '#f0d9d0', '#8aa0b8', '#ead07e', '#b5838d']
STUCCO = ['#f3ead6', '#efdcc0', '#f2d5c4', '#d9e0d0', '#e9e4da', '#f0e2b6', '#d6dde3', '#ecc9b6', '#e2d3c3', '#cfd8c4']
COLORS = {'siding': LADIES, 'stucco': STUCCO, 'brick': ['#b9634c', '#a85c48', '#c0795f', '#9c5544', '#c99a78'], 'concrete': ['#cfc8ba', '#c2beb5', '#dad3c6', '#b8b4ab'], 'glass': ['#b9c9d2', '#a9bcc8', '#cfd6d6', '#9fb1ba', '#d8d6cc'], 'limestone': ['#e0d6c0', '#d8cdb8', '#e6ddca'], 'metal': ['#a7adaf']}
KNOWN = [('Transamerica', 'limestone', '#e6e2d8'), ('Coit', 'concrete', '#efe8d8'), ('Ferry Building', 'limestone', '#d9d3c4'), ('Palace of Fine Arts', 'sandstone', '#d8a983'), ('City Hall', 'limestone', '#e3dfd4'), ('Grace Cathedral', 'concrete', '#d8d2c4'), ('Alcatraz', 'concrete', '#cfc3ab'),
         ('Fort Point', 'brick', '#a5553f'), ('Conservatory', 'siding', '#f6f5f0'), ('Chase|Transbay|Salesforce Transit', 'metal', '#e6e9ea'), ('Ghirardelli|Cannery|Oracle|Levi', 'brick', '#a85c48'), ('Fairmont|Mark Hopkins|St\\.? Francis|Mint|Opera|Veterans|Museum|Court|Federal|Library', 'limestone', None), ('Church|Cathedral|Temple', 'stucco', None), ('^Pier|Wharf|Warehouse|Shed', 'siding', '#e9e6db')]
by_lot = {}
for r in roll:
    y = int(float(r.get('year_property_built') or 0)); k = f"{r['block']}{r['lot']}"
    if k not in by_lot or y > by_lot[k][0]: by_lot[k] = (y, (r.get('construction_type') or '')[:1].upper(), r.get('use_code'))
tally = collections.Counter()
def dress(name, lot, high, size, key, at):
    y, c, use = by_lot.get(lot, (0, '', '')); tally['assessor' if c else 'guess'] += 1
    hit = next((k for k in KNOWN if name and re.search(k[0], name)), None)
    if hit: kind, color = hit[1], hit[2]
    else:
        color = None
        if high > 42: kind = 'glass' if y >= 1955 or not y else 'limestone'
        elif c == 'C': kind = 'brick' if y < 1940 or key % 3 else 'stucco'
        elif c in 'AB' and c: kind = 'concrete' if y < 1985 else 'glass'
        elif c == 'D' or size < 420: kind = 'siding' if (y or 1908) < 1916 or (1916 <= y < 1925 and key % 2) else 'stucco'
        else: kind = ('concrete', 'brick', 'stucco')[key % 3] if high < 22 else 'glass'
    return KINDS.index(kind), color or COLORS[kind][key * 7919 % len(COLORS[kind])]
def look(kind, color, c):
    r, g, b = c; roof = 8 if r > g * 1.3 and r > 100 else 10 if g > r * 1.06 and g >= b * .97 else 5
    return f'{kind:x}{color[1:]}{roof:x}' + ''.join(f'{int(v):02x}' for v in c)

# ---------- Buildings ----------
# Outlines are stored as steps from the corner before, which makes the file about half the size.
def steps(pts): q = [(dm(x), dm(z)) for x, z in pts]; return [*q[0], *(v for a, b in zip(q, q[1:]) for v in (b[0] - a[0], b[1] - a[1]))]
dm = lambda v: int(round(v * 10)); flat = lambda pts: [dm(v) for p in pts for v in p]
MARKS = [('w261412900', 'Painted Ladies'), ('w28824850', 'Coit Tower'), ('w288371295', 'Palace of Fine Arts'), ('w558731934', 'Ferry Building'), ('w24222973', 'Transamerica Pyramid'), ('w537838948', 'Golden Gate Bridge')]
names = dict(MARKS); out, taken = [], []
def add(rec, shp): out.append(rec); taken.append(shp) if shp is not None else None
drawn = collections.defaultdict(list)
for m in M['models']:
    if 'tunnel' not in m['file']: drawn['w537838948' if 'golden-gate' in m['file'] else m['id']].append(m)
mesh_top = {b['id']: max(b['mesh']['positions'][2::3]) for b in M['buildings'] if b.get('mesh') and b.get('id')}
def unpack(m):
    c = np.cumsum(np.array(m['corners'], float).reshape(-1, 3), 0) / 10; return c * [1, 1, -1] + [m['at'][0], 0, -m['at'][1]]
bridge = {}
for id, ms in drawn.items():
    parts = []
    if id == 'w537838948':  # three pieces. The towers' tops are 227.4 m up, and the middle's cables meet theirs
        ends = {m['file']: unpack(m) for m in ms}; s, n, mid = (ends['golden-gate-' + k] for k in ('south', 'north', 'middle'))
        for e in (s, n): e[:, 1] += 227.4 - e[:, 1].max()
        gap = []
        for e, edge in ((s, mid[:, 2].max()), (n, mid[:, 2].min())): a = e[abs(e[:, 2] - edge) < 6]; b = mid[abs(mid[:, 2] - edge) < 6]; gap.append(a[:, 1].max() - b[:, 1].max())
        print('bridge joints', gap); mid[:, 1] += np.mean(gap); cloud = [(m, ends[m['file']]) for m in ms]; y = 0
    else:
        cloud = [(m, unpack(m)) for m in ms]; top = mesh_top.get(id)
        for m, p in cloud: p[:, 1] += (top - p[:, 1].max()) if top else ground(m['at'][0], -m['at'][1]) - p[:, 1].min()
        y = min(p[:, 1].min() for _, p in cloud); y = max(y, min(ground(x, z) for _, p in cloud for x, _, z in p[::7]) - 1)
    for m, p in cloud:
        for color, _, *idx in m['faces']:
            i = np.array(idx); use, inv = np.unique(i, return_inverse=True); q = p[use] - [0, y, 0]; q[:, 1] = np.maximum(q[:, 1], -2); parts.append([[dm(v) for v in q.ravel()], inv.tolist(), color])
    allp = np.concatenate([p for _, p in cloud]); hull = MultiPoint(allp[allp[:, 1] < allp[:, 1].max() * .9 + y * .1][:, [0, 2]]).convex_hull
    rec = {'id': id, 'name': names.get(id) or ms[0]['name'], 'y': dm(y), 'm': parts, 'l': look(5, '#f2ece0', (170, 166, 158))}
    if id == 'w537838948': rec['size'] = 150; rec['wrap'] = 1  # too long to measure fairly: it wraps round the ball
    add(rec, hull if id != 'w537838948' else None)
for b in M['buildings']:
    if b.get('id') in drawn or not b.get('mesh'): continue
    p = np.array(b['mesh']['positions']).reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; y = max(p[:, 1].min(), 0); p[:, 1] -= y; hull = MultiPoint(p[:, [0, 2]]).convex_hull
    if 'Tunnel' in (b.get('name') or '') or b.get('name') == 'Rainbow Crosswalks' or b.get('id') == 'w1330586852': continue  # the last is half of the bridge again
    nm = names.get(b.get('id')) or b.get('name') or ''; k, c = dress(nm, '', b['height'], hull.area, len(out), None)
    add({'id': b.get('id') or f'm{len(out)}', 'name': nm or None, 'y': dm(y), 'm': [[[dm(v) for v in p.ravel()], b['mesh']['indices']]], 'l': look(k, c, (168, 160, 150) if 'Alcatraz' not in nm else (150, 140, 118))}, hull)
index = STRtree(taken); solid = list(taken)
def covered(s, idx, pool, share): return sum(pool[i].intersection(s).area for i in idx.query(s)) > share * s.area

lots = []
for f in foot:
    if not f.get('shape'): continue
    s = Polygon([here(*p) for p in f['shape']['coordinates'][0][0]]).buffer(0)
    s = max(getattr(s, 'geoms', [s]), key=lambda g: g.area) if not s.is_empty else s
    if s.is_empty or s.area < 26 or not (BOX['x0'] < s.centroid.x < BOX['x1'] and -BOX['n1'] < s.centroid.y < -BOX['n0']): continue
    lots.append((s, float(f.get('hgt_median_m') or 0), float(f.get('hgt_maxcm') or 0) / 100, (f.get('mblr') or '')[2:]))
lot_index = STRtree([l[0] for l in lots]); used = set(); ROOFS = ['flat', 'pointed', 'dome', 'gable', 'slope', 'mansard']
# Towers, named places and anything newer come from OpenCities, whose laser scan is from 2023. It lends its name when it only outlines one house.
kept = []
for b in M['buildings']:
    if b.get('mesh') or not b['blocks']: continue
    ps = [Polygon([(e, -n) for e, n in k['outline']]).buffer(0) for k in b['blocks'] if len(k['outline']) > 2]; s = unary_union(ps); base = s.area
    if base < 12 or covered(s, index, solid, .3): continue
    hit = [i for i in lot_index.query(s) if lots[i][0].intersection(s).area > .5 * lots[i][0].area]; share = sum(lots[i][0].intersection(s).area for i in hit) / base
    if not (b['height'] > 26 or len(b['blocks']) > 1 or b.get('name') or share < .35 or b.get('id') in names): continue
    if b['height'] < 18 and len(b['blocks']) == 1 and b.get('id') not in names and len(hit) == 1 and share > .5: lots[hit[0]] += (b.get('name'),); continue
    used.update(hit); kept.append((b, s, lots[hit[0]][3] if hit else ''))
def simple(s, tol):
    p = s.simplify(tol); p = max(getattr(p, 'geoms', [p]), key=lambda g: g.area); return [c for c in p.exterior.coords][:-1]
def seat(s):
    g = [ground(x, z) for x, z in s.exterior.coords] if hasattr(s, 'exterior') else [ground(*s.centroid.coords[0])]; return min(g), sum(g) / len(g)
for b, s, lot in kept:
    one = max(getattr(s, 'geoms', [s]), key=lambda g: g.area); lo, mean = seat(one); y = lo - .4; nm = names.get(b.get('id')) or b.get('name')
    k, c = dress(nm, lot, b['height'], s.area, len(out), None); blocks = []
    for q in b['blocks']:
        p = Polygon([(e, -n) for e, n in q['outline']]).buffer(0)
        if p.is_empty or p.area < 3: continue
        blocks.append([dm(0 if q['bottom'] <= 0 else q['bottom'] + mean - y), dm(q['top'] + mean - y), ROOFS.index(q.get('roof') or 'flat'), dm(q.get('roofHeight') or 0), q.get('color') or 0, 0, *steps(simple(p, .35))])
    if blocks: out.append({'id': b.get('id') or f's{len(out)}', **({'name': nm} if nm else {}), 'y': dm(y), 'b': blocks, 'l': look(k, c, roof_color(one))})
for i, l in enumerate(lots):
    s, h, peak, lot = l[:4]
    if i in used or covered(s, index, solid, .4): continue
    h = max(h, 2.6); lo, mean = seat(s); y = lo - .4; k, c = dress(l[4] if len(l) > 4 else None, lot, h, s.area, i, None); tall = h + mean - y
    pitched = 2.2 < peak - h < 7 and s.area < 330 and h < 15; tall += min(3.2, peak - h) if pitched else 0
    out.append({**({'name': l[4]} if len(l) > 4 and l[4] else {}), 'y': dm(y), 'b': [[0, dm(tall), 3 if pitched else 0, dm(min(3.2, peak - h)) if pitched else 0, 0, 0, *steps(simple(s, .8))]], 'l': look(k, c, roof_color(s))})

# ---------- The rest ----------
NAMES, seen = [], {}
SHORT = {'Street': 'St', 'Avenue': 'Ave', 'Place': 'Pl', 'Drive': 'Dr', 'Road': 'Rd', 'Boulevard': 'Blvd', 'Court': 'Ct', 'Square': 'Sq', 'Parkway': 'Pkwy', 'Terrace': 'Ter', 'Alley': 'Aly', 'Lane': 'Ln'}
def street(i):
    if i not in seen: seen[i] = len(NAMES); n = M['names'][i]; w = n.split(' '); NAMES.append(' '.join(w[:-1] + [SHORT.get(w[-1], w[-1])]))
    return seen[i]
ring = lambda p: flat([(e, -n) for e, n, *_ in p])
spots = [(here(float(t['longitude']), float(t['latitude'])), t.get('species') or '') for t in planted if t.get('longitude')]; near = STRtree([Point(*p) for p, _ in spots])
trees, kinds = [], ''; G = BOX
for e, n, h in M['trees']:
    i = near.nearest(Point(e, -n)); (x, z), sp = spots[i]; close = math.hypot(x - e, z + n) < 7; wild = (e < -3300 and n > -2200) or n < -2600
    kind = 'p' if close and re.search('Phoenix|Washingtonia|Palm|Syagrus|Trachycarpus|Cordyline', sp) else 'y' if (close and re.search('Cupressus|Hesperocyparis|Juniperus|Araucaria|Pinus', sp)) or (wild and not close and (int(e * 7 + n * 13) % 5 < 2)) else 'c' if close and re.search('Prunus|Magnolia x|Malus', sp) else 'g'
    trees += [dm(e), dm(-n), dm(h)]; kinds += kind
have = STRtree([Point(e, -n) for e, n, _ in M['trees']])
for (x, z), sp in spots:  # the scan misses many palms, as there is so little of them
    if re.search('Phoenix|Washingtonia|Palm', sp) and G['x0'] < x < G['x1'] and -G['n1'] < z < -G['n0'] and len(have.query(Point(x, z).buffer(5))) == 0: trees += [dm(x), dm(z), 95 + int(x * 7) % 50]; kinds += 'p'
shops = sorted({s[2] for s in M['shops']})
def middle(h):
    s = shape(h['the_geom']).buffer(0); s = max(getattr(s, 'geoms', [s]), key=lambda g: g.area); p = s.representative_point() if not s.contains(s.centroid) else s.centroid; return here(p.x, p.y)
FIX = {'Marina': 'The Marina', 'Fishermans Wharf': 'Fisherman’s Wharf', 'Aquatic Park / Ft. Mason': 'Fort Mason', 'Downtown / Union Square': 'Union Square', 'Presidio National Park': 'The Presidio', 'Haight Ashbury': 'Haight-Ashbury', 'Laurel Heights / Jordan Park': 'Laurel Heights'}
spotsof = [[*middle(h), FIX.get(h['name'], h['name'])] for h in hoods] + [[*here(-122.423, 37.8267), 'Alcatraz'], [*here(-122.4783, 37.8199), 'Golden Gate'], [*here(-122.448, 37.822), 'San Francisco Bay'], [*here(-122.405, 37.819), 'San Francisco Bay'], [*here(-122.465, 37.818), 'San Francisco Bay'], [*here(-122.4645, 37.8040), 'Crissy Field'], [*here(-122.4484, 37.8029), 'Palace of Fine Arts'], [*here(-122.3937, 37.7955), 'The Embarcadero'], [*here(-122.4187, 37.8021), 'Lombard Street'], [*here(-122.4105, 37.8087), 'Pier 39'], [*here(-122.3893, 37.7786), 'Oracle Park']]
city = {'steps': 1, 'credit': 'Map: <a href="https://opencities.dev" target="_blank" rel="noopener">OpenCities</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, <a href="https://data.sf.gov/" target="_blank" rel="noopener">DataSF</a>, USGS and <a href="credits.html" target="_blank" rel="noopener">others</a>, data under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>', 'box': [BOX['x0'], -BOX['n1'], BOX['x1'], -BOX['n0']],
    'hills': {'x': BOX['x0'], 'z': -BOX['n1'], 'cell': CELL, 'nx': M['nx'], 'nz': M['nz'], 'h': [dm(v) for v in M['high']]},
    'landmarks': [{'id': i, 'name': n} for i, n in MARKS], 'buildings': out, 'roads': [[dm(r['width']), *ring(r['line'])] for r in M['roads']], 'parks': [ring(p) for p in M['parks']], 'water': [ring(p) for p in M['water']], 'islands': [ring(p) for p in M['islands']],
    'land': [ring(p) for p in M['land']], 'piers': [ring(p) for p in M['piers']], 'trees': trees, 'treeKinds': kinds, 'corners': [v for e, n, a, b in M['corners'] if a is not None and b is not None and a != b for v in (round(e), -round(n), street(a), street(b))], 'streets': NAMES,
    'hoods': [[round(x), round(z), n] for x, z, n in spotsof if BOX['x0'] - 900 < x < BOX['x1'] + 900 and -BOX['n1'] - 900 < z < -BOX['n0'] + 900], 'shopKinds': shops, 'shops': [v for e, n, k in M['shops'] for v in (dm(e), dm(-n), shops.index(k))]}
json.dump(city, open('data/sf.json', 'w'), separators=(',', ':'))
print(len(out), 'buildings', len(kept), 'from OpenCities', dict(tally), collections.Counter(KINDS[int(b['l'][0], 16)] for b in out), collections.Counter(kinds)); print({k: len(json.dumps(v, separators=(',', ':'))) // 1024 for k, v in city.items()}, 'KB', len([b for b in out if b.get('name')]), 'named')
print('points per house', np.mean([(len(b['b'][0]) - 6) / 2 for b in out if b.get('b')]))
