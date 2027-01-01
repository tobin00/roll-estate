"""What each building is made of, and the photos to draw it with.

    pip install shapely numpy pillow
    python3 tools/bake-looks.py [cache folder]        (run after npm run bake)

Walls come from DC's tax assessor, matched to our buildings by lot. Roof colors are measured from the
city's 2025 aerial photo. Well-known buildings are in KNOWN, by hand. The data has no wall colors, so
those are picked to suit the material. Photos are from Poly Haven and ambientCG, all CC0.
Writes public/data/looks.json and public/data/walls.webp.
"""
import collections, concurrent.futures as cf, io, json, math, os, re, subprocess, sys, urllib.parse, zipfile
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.strtree import STRtree

CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/looks'
os.makedirs(CACHE, exist_ok=True)
DC = 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/'
LAT, LON = 38.8842, -76.9966                     # the game's zero point, as in bake-city.mjs
KX, KZ = 111320 * math.cos(math.radians(LAT)), 111132
WEST, SOUTH, EAST, NORTH = -77.0605, 38.868, -76.9765, 38.9045

# Order matters: the game's shader knows these by number.
KINDS = ['brick', 'painted', 'limestone', 'marble', 'sandstone', 'stucco', 'concrete', 'siding', 'tile', 'slate', 'metal', 'glass']
PHOTOS = ['red_brick_03', 'brick_wall_13', 'marble_01', 'Marble012', 'sandstone_blocks_05', 'white_plaster_02', 'concrete_wall_008', 'exterior_wall_cladding', 'clay_roof_tiles_02', 'grey_roof_01', 'box_profile_metal_sheet',
          'asphalt_04', 'Concrete034', 'Grass004']  # the last three are streets, pavements and lawns
COLORS = {  # the first few are the commonest
    'brick': ['#b9634c', '#ad5c49', '#c27158', '#a25848', '#c4826a', '#b56c55', '#cb9a79', '#96594b'],
    'painted': ['#e9ddc6', '#8fb0c4', '#d9a49a', '#c9cfae', '#e7c987', '#f1eee6', '#9fb9a5', '#b9c2cc', '#d98f78'],
    'limestone': ['#dccfb4', '#d6cab5', '#e2d8c4', '#cfc3ab'], 'marble': ['#f0ece2'], 'sandstone': ['#cdb592', '#b99c7c', '#c9bda8'],
    'stucco': ['#ead9bd', '#f0e7d6', '#d9c3a3', '#e6c3a8'], 'concrete': ['#c9c2b4', '#bdb8ad', '#d3ccbd'],
    'siding': ['#e8e6dd', '#a9bccb', '#c8cfb4', '#e6d2a4', '#9fb0a6', '#d8b9a6'], 'metal': ['#8f9aa3', '#a7adaf'], 'glass': ['#c5ced2', '#b9c4c9', '#d5d2c8', '#aab6bc'],
}
WALLS = {'Common Brick': 'brick', 'Brick': 'brick', 'Face Brick': 'brick', 'Brick Veneer': 'brick', 'Brick/Siding': 'brick', 'Brick/Stucco': 'brick', 'Brick/Stone': 'brick',
         'Stone': 'limestone', 'Stone Veneer': 'limestone', 'Stone/Stucco': 'limestone', 'Stone/Siding': 'limestone', 'Stucco': 'stucco', 'Stucco Block': 'stucco', 'SPlaster': 'stucco',
         'Concrete': 'concrete', 'Concrete Block': 'concrete', 'Wood Siding': 'siding', 'Vinyl Siding': 'siding', 'Aluminum': 'siding', 'Shingle': 'siding', 'Hardboard': 'siding', 'Asphalt Siding': 'siding', 'Metal Siding': 'metal'}
KNOWN = [  # first match wins
    ('United States Capitol|^Capitol$', 'marble', '#f7f4ec'), ('^White House|West Wing', 'stucco', '#f8f6f0'), ('Lincoln Memorial', 'marble', '#f3efe6'), ('Washington Monument', 'marble', '#ece6d9'),
    ('Jefferson Memorial', 'marble', '#f3efe6'), ('Supreme Court', 'marble', '#f5f2ea'), ('Jefferson Building', 'limestone', '#d9d4c9'), ('Madison Memorial Building', 'marble', '#ebe6da'), ('John Adams Building', 'marble', '#e6e0d3'),
    ('National Gallery', 'marble', '#ecd8cd'), ('Air and Space', 'marble', '#ecdcd1'), ('Museum of American History', 'marble', '#e9dbd1'), ('Natural History', 'limestone', '#d6d0c2'),
    ('African American History', 'metal', '#8b5b38'), ('American Indian', 'sandstone', '#d9b881'), ('Hirshhorn', 'concrete', '#cdbfb2'), ('Smithsonian Institution Building', 'sandstone', '#a5503f'), ('Arts and Industries', 'brick', '#a9523f'),
    ('Freer', 'limestone', '#d9cfc0'), ('Sackler|African Art', 'limestone', '#cfa99c'), ('National Building Museum|Eastern Market', 'brick', '#a84f3b'), ('Renwick', 'brick', '#a65a44'), ('Union Station$', 'limestone', '#e6e1d4'),
    ('Postal Museum', 'limestone', '#ddd7ca'), ('Old Post Office|Waldorf', 'limestone', '#b8b1a3'), ('Eisenhower Executive', 'limestone', '#bab5ab'), ('Hoover Building|Forrestal|Housing and Urban', 'concrete', '#cdbd9c'),
    ('American Art and Portraiture', 'marble', '#e0d8c6'), ('Holocaust', 'limestone', '#cfbfa6'), ('Luther King Jr. Memorial Library', 'glass', '#3c4246'), ('Spy Museum|Museum of the Bible', 'brick', '#9f5f4b'), ('Embassy of Canada', 'marble', '#ebe7dd'),
    ('Folger|Federal Reserve|Academy of Sciences|Whitten', 'marble', '#ece7dc'), ('Holmes|Navy Yard|^Quarters|^Building \\d|Latrobe|Commandant|Naval History', 'brick', '#a5553f'), ('Shakespeare Theatre', 'glass', None),
    ('Capital One Arena|Arena Stage', 'glass', None), ('Church|Cathedral', 'sandstone', None),
    ('House Office|Senate Office|Archives|Department|Federal|Internal Revenue|Justice|Court|Treasury|Commerce|Interior|Agriculture|Reagan|Red Cross|Personnel Management|Accountability|Engraving|Government|U\\.?S\\.? |United States|International Monetary|World Bank|Organization of American', 'limestone', None),
]

inside = []
def curl(url, *extra):
    for _ in range(4):
        r = subprocess.run(['curl', '-sfL', '-m', '120', url, *extra], capture_output=True)
        if r.returncode == 0: return r.stdout
    sys.exit(f'could not fetch {url}')
def cached(name, make):
    path = f'{CACHE}/{name}.json'
    if not os.path.exists(path): json.dump(make(), open(path, 'w'))
    return json.load(open(path))
def query(layer, **k):
    out = []
    while True:
        r = json.loads(curl(f'{DC}Property_and_Land_WebMercator/MapServer/{layer}/query', '--data', urllib.parse.urlencode({'f': 'json', 'orderByFields': 'OBJECTID', 'resultRecordCount': 2000, 'resultOffset': len(out), **k})))
        out += r['features']
        if not r.get('exceededTransferLimit') or not r['features']: return out

def get_lots():
    lots = {}
    edges = np.linspace(WEST, EAST, 7)
    for a, b in zip(edges, edges[1:]):
        for f in query(40, where='1=1', geometry=f'{a},{SOUTH},{b},{NORTH}', geometryType='esriGeometryEnvelope', inSR=4326, outSR=4326, geometryPrecision=6, spatialRel='esriSpatialRelIntersects', outFields='OBJECTID,SSL'):
            if f.get('geometry'): lots[f['attributes']['OBJECTID']] = [f['attributes']['SSL'], f['geometry']['rings']]
    return list(lots.values())
def get_walls():
    squares, out = sorted({s[:4] for s, _ in lots if s}), {}
    for layer in (25, 23):  # houses, then commercial
        for i in range(0, len(squares), 60):
            for f in query(layer, where=' OR '.join(f"SSL LIKE '{s}%'" for s in squares[i:i + 60]), outFields='SSL,EXTWALL_D,AYB'):
                a = f['attributes']
                if a['EXTWALL_D']: out.setdefault(a['SSL'], [a['EXTWALL_D'], a['AYB'] or 0])
    return out

lots = cached('lots', get_lots); walls = cached('walls', get_walls)

# Aerial photo, as one picture with a pixel about .46 m across.
Z = 18; N = 2 ** Z
def tile(lat, lon): return (lon + 180) / 360 * N, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
(ax, ay), (bx, by) = tile(NORTH, WEST), tile(SOUTH, EAST); ax, ay, bx, by = int(ax), int(ay), int(bx), int(by)
Image.MAX_IMAGE_PIXELS = None
if not os.path.exists(f'{CACHE}/aerial.jpg'):
    sheet = Image.new('RGB', ((bx - ax + 1) * 256, (by - ay + 1) * 256))
    def one(p): return p, Image.open(io.BytesIO(curl(f'{DC}Ortho2025_WebMercator/MapServer/tile/{Z}/{p[1]}/{p[0]}'))).convert('RGB')
    with cf.ThreadPoolExecutor(8) as ex:
        for (x, y), im in ex.map(one, [(x, y) for x in range(ax, bx + 1) for y in range(ay, by + 1)]): sheet.paste(im, ((x - ax) * 256, (y - ay) * 256))
    sheet.save(f'{CACHE}/aerial.jpg', quality=92)
aerial = np.asarray(Image.open(f'{CACHE}/aerial.jpg'))
def pixel(x, z):
    u, v = tile(LAT - z / KZ, LON + x / KX); return (u - ax) * 256, (v - ay) * 256
def roof_color(shape):
    shape = shape.buffer(-1) if shape.buffer(-1).area > 8 else shape
    part = max(getattr(shape, 'geoms', [shape]), key=lambda g: g.area); pts = [pixel(x, z) for x, z in part.exterior.coords]
    x0, y0, x1, y1 = int(min(p[0] for p in pts)), int(min(p[1] for p in pts)), int(max(p[0] for p in pts)) + 2, int(max(p[1] for p in pts)) + 2
    if x0 < 0 or y0 < 0 or x1 > aerial.shape[1] or y1 > aerial.shape[0]: return None
    mask = Image.new('1', (x1 - x0, y1 - y0)); ImageDraw.Draw(mask).polygon([(x - x0, y - y0) for x, y in pts], fill=1)
    px = aerial[y0:y1, x0:x1][np.asarray(mask)].astype(float)
    if len(px) < 6: return None
    lum = px.mean(1); lo, hi = np.percentile(lum, [45, 85]); c = px[(lum >= lo) & (lum <= hi)].mean(0)  # skip the shadows and the glare
    g = c.mean(); c = g + (c - g) * 1.25  # the photo is hazy
    return np.clip(34 + c * .7, 0, 236)

plots = [(s, Polygon([((x - LON) * KX, -(y - LAT) * KZ) for x, y in r[0]]).buffer(0)) for s, r in lots if s in walls and len(r[0]) > 3]
tree = STRtree([p for _, p in plots])
city = json.load(open('public/data/dc.json')); marks = {l['id']: l['name'] for l in city['landmarks']}
looks, tally = {}, collections.Counter()
def pick(list, id): return list[sum(map(ord, id)) * 7919 % len(list)]
for b in city['buildings']:
    id, name = b['id'], marks.get(b['id']) or b.get('name') or ''
    shapes = [Polygon(np.array(k[6:]).reshape(-1, 2) / 10).buffer(0) for k in b.get('b', []) if len(k) > 11]
    if not shapes and b.get('m'):
        p = np.concatenate([np.array(m[0]).reshape(-1, 3) for m in b['m']]) / 10; (x0, _, z0), (x1, _, z1) = p.min(0), p.max(0)
        shapes = [Polygon([(x0, z0), (x1, z0), (x1, z1), (x0, z1)]).buffer(0)]
    shape = max(shapes, key=lambda s: s.area, default=None); top = max([k[1] / 10 for k in b.get('b', [])] + [max(m[0][1::3]) / 10 for m in b.get('m', [])])
    kind = color = None
    hit = next((k for k in KNOWN if re.search(k[0], name)), None) if name else None
    found = None
    if shape is not None and shape.area:
        over = [(plots[i][1].intersection(shape).area, plots[i][0]) for i in tree.query(shape)]
        if over and max(over)[0] > .25 * shape.area: found = walls[max(over)[1]]
    area = shape.area if shape is not None else 0
    if hit: kind, color = hit[1], hit[2]; tally['by hand'] += 1
    elif found and found[0] in WALLS: kind = WALLS[found[0]]; tally['assessor'] += 1
    elif found and found[1] >= 1960 or top > 30: kind = 'glass'; tally['guess'] += 1
    else: kind = 'brick' if area < 400 or sum(map(ord, id)) % 2 else 'limestone'; tally['guess'] += 1
    if kind == 'brick' and not color and area < 260 and sum(map(ord, id)) % 100 < 38: kind = 'painted'  # Capitol Hill paints its brick, and nobody records which
    color = color or pick(COLORS[kind], id)
    c = roof_color(shape) if shape is not None and shape.area > 3 else None
    if c is None: c = np.array([150, 146, 142.])
    r, g, bl = c
    roof = 'tile' if r > g * 1.32 and r > 95 else 'metal' if g > r * 1.06 and g >= bl * .97 else 'slate' if any(k[2] not in (0, 2) for k in b.get('b', [])) else 'stucco'
    looks[id] = f'{KINDS.index(kind):x}{color[1:]}{KINDS.index(roof):x}' + ''.join(f'{int(v):02x}' for v in c); tally[kind] += 1; tally['roof ' + roof] += 1
json.dump(looks, open('public/data/looks.json', 'w'), separators=(',', ':'))
print(dict(tally))

# Photos: each one divided by its own average, so the game can tint it any color.
S = 512; strip = Image.new('RGB', (S, S * len(PHOTOS)))
def photo(name):
    path = f'{CACHE}/{name}.jpg'
    if not os.path.exists(path):
        if name[0].isupper():
            z = zipfile.ZipFile(io.BytesIO(curl(f'https://ambientcg.com/get?file={name}_1K-JPG.zip'))); open(path, 'wb').write(z.read(next(n for n in z.namelist() if n.endswith('Color.jpg'))))
        else: open(path, 'wb').write(curl(json.loads(curl(f'https://api.polyhaven.com/files/{name}'))['Diffuse']['1k']['jpg']['url']))
    a = np.asarray(Image.open(path).convert('RGB').resize((S, S), Image.LANCZOS)) / 255.
    return a ** 2.2
STRONG = {'Marble012': .8, 'white_plaster_02': .8, 'box_profile_metal_sheet': 1.2, 'concrete_wall_008': 1.3, 'red_brick_03': .9, 'sandstone_blocks_05': .8, 'clay_roof_tiles_02': .8, 'exterior_wall_cladding': 1.5, 'marble_01': 1.3, 'asphalt_04': 1.15, 'Concrete034': 1.2}
for i, name in enumerate(PHOTOS):
    a = photo(name); m = a.mean((0, 1)); r = a / m
    if name == 'Marble012':  # slabs, not one endless sheet
        j = photo('marble_01'); j = (j / j.mean((0, 1))).mean(2, keepdims=True); r = r.mean(2, keepdims=True) * .9 + r * .1; r = r * np.clip(j, .6, 1.15)
    r = np.clip(r, .02, 4) ** STRONG.get(name, 1); r = r / r.mean((0, 1))
    strip.paste(Image.fromarray((np.sqrt(np.clip(r, 0, 4)) * .5 * 255).astype('uint8')), (0, i * S))  # the game squares it back
strip.save('public/data/walls.webp', quality=78, method=6)
print(os.path.getsize('public/data/looks.json') // 1024, 'KB looks', os.path.getsize('public/data/walls.webp') // 1024, 'KB photos')
