// Turns an OpenCities place into the one small file the game loads.
//
//   git clone --depth 1 https://github.com/william-wei-zhu/opencities .cache/opencities
//   npm run bake
//
// Output is in decimetres from the start point: x is east, z is south.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadCityData } from 'opencities';

const PLACE = 'us/washington';
const START = [38.8842, -76.9966]; // Eastern Market, the game's zero point
const BOX = { x0: -5200, x1: 1500, n0: -1500, n1: 1900 }; // metres east / north of it
const SKIP = new Set(['w990977037']); // White House lawn: a model of the ground, not a building

const src = `${process.argv[2] ?? '.cache/opencities'}/places/${PLACE}/`;
const read = (f) => JSON.parse(fs.readFileSync(src + f, 'utf8'));

// The package fetches from opencities.dev. Answer from the clone instead, so a bake is repeatable.
globalThis.fetch = async (url) => {
  const file = new URL(url).pathname.replace(`/places/${PLACE}/`, '');
  if (file === 'edits.json') {
    const buildings = {};
    for (const f of fs.readdirSync(src + 'buildings')) { const b = read('buildings/' + f); buildings[b.id] = b; }
    return Response.json({ buildings, businesses: [] });
  }
  return fs.existsSync(src + file) ? new Response(fs.readFileSync(src + file)) : new Response('', { status: 404 });
};

const city = await loadCityData(PLACE, { at: START });
const inside = ([e, n]) => e > BOX.x0 && e < BOX.x1 && n > BOX.n0 && n < BOX.n1;
const dm = (v) => Math.round(v * 10);
const flat = (pts) => pts.flatMap(([e, n]) => [dm(e), -dm(n)]);
const ROOFS = ['flat', 'pointed', 'dome', 'gable', 'slope', 'mansard'];

// Buildings. Several records can share an id (steps, a colonnade, the hall): they are one thing to roll up.
const byId = new Map();
for (const b of city.buildings) {
  if (!inside(b.center) || SKIP.has(b.id)) continue;
  const key = b.id ?? `x${byId.size}`;
  const out = byId.get(key) ?? { id: key };
  if (b.name) out.name = b.name;
  for (const k of b.blocks) {
    if (k.outline.length < 3) continue;
    (out.b ??= []).push([dm(k.bottom), dm(k.top), ROOFS.indexOf(k.roof), dm(k.roofHeight), k.color ?? 0, k.roofColor ?? 0, ...flat(k.outline)]);
  }
  if (b.mesh) {
    const p = b.mesh.positions;
    let top = -Infinity;
    for (let i = 2; i < p.length; i += 3) top = Math.max(top, p[i]);
    const foot = top - b.height, pos = [];
    for (let i = 0; i < p.length; i += 3) pos.push(dm(p[i]), dm(p[i + 2] - foot), -dm(p[i + 1]));
    (out.m ??= []).push([pos, b.mesh.indices]);
  }
  if (out.b || out.m) byId.set(key, out);
}

const touches = (pts) => pts.some(inside);
const street = read('street.json');
const shops = street.shops
  .map((s) => ({ at: city.toMeters(s.at), kind: s.kind }))
  .filter((s) => inside(s.at) && s.kind);
const kinds = [...new Set(shops.map((s) => s.kind))].sort();

// Street names at every corner, and the city's own list of neighbourhoods, for the "you are here" sign.
const QUAD = { Northeast: 'NE', Northwest: 'NW', Southeast: 'SE', Southwest: 'SW' }, SHORT = { Street: 'St', Avenue: 'Ave', Place: 'Pl', Drive: 'Dr', Road: 'Rd', Boulevard: 'Blvd', Court: 'Ct', Square: 'Sq', Parkway: 'Pkwy', Terrace: 'Ter', Alley: 'Aly' };
const signs = read('signs.json'), used = [], index = new Map();
const name = (i) => { if (!index.has(i)) { index.set(i, used.length); used.push(signs.names[i][0].replace(/\b(Northeast|Northwest|Southeast|Southwest)\b/, (q) => QUAD[q]).replace(/\b(Street|Avenue|Place|Drive|Road|Boulevard|Court|Square|Parkway|Terrace|Alley)\b(?= [NS][EW]$|$)/, (w) => SHORT[w])); } return index.get(i); };
const corners = signs.corners.flatMap(([lat, lon, a, , b]) => { const at = city.toMeters([lat, lon]); return inside(at) && a !== undefined && b !== undefined && a !== b ? [Math.round(at[0]), -Math.round(at[1]), name(a), name(b)] : []; });
const HOODS = 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Administrative_Other_Boundaries_WebMercator/MapServer/18/query?where=1%3D1&outFields=NAME&outSR=4326&f=geojson';
const hoods = JSON.parse(execFileSync('curl', ['-sSf', '-m', '60', HOODS])).features.map((f) => [f.properties.NAME, [f.geometry.coordinates[1], f.geometry.coordinates[0]]]);
// Names people use that the list lacks, or says differently.
const RENAME = { 'Monumental Core': 'National Mall', 'Near Southeast': 'Navy Yard', 'Logan Circle/Shaw': 'Logan Circle', 'Southwest/Waterfront': 'Southwest Waterfront', 'Central NE': 'Near Northeast', 'Southwest Employment Area': 'L’Enfant Plaza', 'Connecticut Avenue/K Street': 'Farragut', 'Downtown East': 'Penn Quarter', 'George Washington University': 'Foggy Bottom' };
hoods.push(['Eastern Market', [38.8852, -76.9965]], ['Barracks Row', [38.8809, -76.9951]], ['National Mall', [38.8895, -77.0300]], ['National Mall', [38.8893, -77.0425]], ['National Mall', [38.8897, -77.0145]], ['Tidal Basin', [38.8841, -77.0385]], ['Lafayette Square', [38.8995, -77.0365]], ['Judiciary Square', [38.8960, -77.0166]], ['Federal Triangle', [38.8937, -77.0285]], ['Capitol Hill', [38.8899, -77.0045]], ['Union Station', [38.8973, -77.0063]]);

const place = read('place.json');
const out = {
  credit: city.credit.html,
  box: [BOX.x0, -BOX.n1, BOX.x1, -BOX.n0],
  landmarks: place.landmarks.map(({ id, name }) => ({ id, name })),
  buildings: [...byId.values()],
  roads: [...city.roads, ...city.bridges].filter((r) => touches(r.line)).map((r) => [dm(r.width), ...flat(r.line)]),
  parks: city.parks.filter(touches).map(flat),
  water: city.water.filter(touches).map(flat),
  islands: city.islands.filter(touches).map(flat),
  trees: city.trees.filter((t) => inside(t.center)).flatMap((t) => [dm(t.center[0]), -dm(t.center[1]), dm(t.height)]),
  streets: used, corners,
  hoods: hoods.map(([n, at]) => [city.toMeters(at), RENAME[n] ?? n]).filter(([[e, n]]) => e > BOX.x0 - 800 && e < BOX.x1 + 800 && n > BOX.n0 - 800 && n < BOX.n1 + 800).map(([[e, n], name]) => [Math.round(e), -Math.round(n), name]),
  shopKinds: kinds,
  shops: shops.flatMap((s) => [dm(s.at[0]), -dm(s.at[1]), kinds.indexOf(s.kind)]),
};
fs.mkdirSync('public/data', { recursive: true });
fs.writeFileSync('public/data/dc.json', JSON.stringify(out));
console.log(`${out.buildings.length} buildings, ${out.roads.length} roads, ${out.trees.length / 3} trees, ${shops.length} shops`);
for (const k of ['buildings', 'roads', 'parks', 'water', 'trees', 'shops']) console.log(k, (JSON.stringify(out[k]).length / 1024) | 0, 'KB');
