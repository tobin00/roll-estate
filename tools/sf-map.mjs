// Step 1 of San Francisco: takes what the game needs out of the OpenCities map, ground heights included.
// tools/bake-sf.py does the rest.      node tools/sf-map.mjs <OpenCities clone> <output file>
import fs from 'node:fs';
import { loadCityData } from 'opencities';

const PLACE = 'us/san-francisco', START = [37.8008, -122.4103]; // Washington Square, North Beach
const BOX = { x0: -6500, x1: 2300, n0: -3000, n1: 3350 }, CELL = 32;
const src = `${process.argv[2] ?? '.cache/opencities'}/places/${PLACE}/`, read = (f) => JSON.parse(fs.readFileSync(src + f, 'utf8'));
globalThis.fetch = async (url) => {
  const file = new URL(url).pathname.replace(`/places/${PLACE}/`, '');
  if (file === 'edits.json') return Response.json({ buildings: Object.fromEntries(fs.readdirSync(src + 'buildings').map((f) => read('buildings/' + f)).map((b) => [b.id, b])), businesses: [] });
  return fs.existsSync(src + file) ? new Response(fs.readFileSync(src + file)) : new Response('', { status: 404 });
};
const city = await loadCityData(PLACE, { at: START });
const inside = ([e, n]) => e > BOX.x0 && e < BOX.x1 && n > BOX.n0 && n < BOX.n1, touches = (l) => l.some(inside);
const nx = Math.ceil((BOX.x1 - BOX.x0) / CELL) + 1, nz = Math.ceil((BOX.n1 - BOX.n0) / CELL) + 1, high = [];
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) high.push(+Math.max(0, city.ground(BOX.x0 + i * CELL, BOX.n1 - j * CELL)).toFixed(1));

const scene = read('scene.json'), at = (o) => city.toMeters(o), [ox, on] = at(read('place.json').center);
const piers = scene.piers.map((p) => { const out = []; for (let i = 0; i < p.length; i += 2) out.push([ox + p[i] / 2, on + p[i + 1] / 2]); return out; });
const signs = read('signs.json'), street = read('street.json'), models = [];
for (const f of fs.readdirSync(src + 'models')) { const m = read('models/' + f), o = at(m.at); if (inside(o)) models.push({ id: m.building ?? m.id, file: m.id, name: m.name, at: o, corners: m.corners, faces: m.faces }); }
fs.writeFileSync(process.argv[3] ?? '.cache/sf-map.json', JSON.stringify({
  start: START, box: BOX, cell: CELL, nx, nz, high, scale: [at([START[0], START[1] + .01])[0] * 100, at([START[0] + .01, START[1]])[1] * 100], credit: city.credit.html,
  buildings: city.buildings.filter((b) => inside(b.center)).map((b) => ({ id: b.id, name: b.name, use: b.use, height: b.height, at: b.center, blocks: b.blocks, mesh: b.mesh && { positions: [...b.mesh.positions], indices: [...b.mesh.indices] } })),
  models, piers: piers.filter(touches), roads: city.roads.filter((r) => touches(r.line)), parks: city.parks.filter(touches), water: city.water.filter(touches), islands: city.islands.filter(touches), land: city.land.filter(touches),
  trees: city.trees.filter((t) => inside(t.center)).map((t) => [...t.center, t.height]), names: signs.names.map((n) => (Array.isArray(n) ? n[0] : n)),
  corners: signs.corners.map(([lat, lon, a, , b]) => [...at([lat, lon]), a, b]).filter((c) => inside(c)), shops: street.shops.map((s) => [...at(s.at), s.kind]).filter((s) => s[2] && inside(s)),
}));
console.log(city.buildings.length, models.map((m) => m.file), piers[0]?.slice(0, 2), nx, nz);
