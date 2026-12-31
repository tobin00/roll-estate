// Turns an OpenCities place into the one small file the game loads.
//
//   git clone --depth 1 https://github.com/william-wei-zhu/opencities .cache/opencities
//   npm run bake
//
// Output is in decimetres from the start point: x is east, z is south.
import fs from 'node:fs';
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
  shopKinds: kinds,
  shops: shops.flatMap((s) => [dm(s.at[0]), -dm(s.at[1]), kinds.indexOf(s.kind)]),
};
fs.mkdirSync('public/data', { recursive: true });
fs.writeFileSync('public/data/dc.json', JSON.stringify(out));
console.log(`${out.buildings.length} buildings, ${out.roads.length} roads, ${out.trees.length / 3} trees, ${shops.length} shops`);
for (const k of ['buildings', 'roads', 'parks', 'water', 'trees', 'shops']) console.log(k, (JSON.stringify(out[k]).length / 1024) | 0, 'KB');
