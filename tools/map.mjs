// Step 1 of a new city: takes what the game needs out of an OpenCities map, ground heights included. tools/bake.py (or bake-sf.py) does the rest.
//   node tools/map.mjs <name in places.json, or sf> <output file> [OpenCities clone]
import fs from 'node:fs';
import { loadCityData } from 'opencities';

const [, , KEY, OUT, CLONE = '.cache/opencities'] = process.argv;
const { place: PLACE, start: START, box } = KEY === 'sf' ? { place: 'us/san-francisco', start: [37.8008, -122.4103], box: [-6500, 2300, -3000, 3350] } : JSON.parse(fs.readFileSync(new URL('places.json', import.meta.url)))[KEY];
const BOX = { x0: box[0], x1: box[1], n0: box[2], n1: box[3] }, CELL = 32; // metres east and north of the start
const src = `${CLONE}/places/${PLACE}/`, read = (f) => JSON.parse(fs.readFileSync(src + f, 'utf8')), list = (d) => (fs.existsSync(src + d) ? fs.readdirSync(src + d).filter((f) => f.endsWith('.json')).map((f) => read(`${d}/${f}`)) : []);
globalThis.fetch = async (url) => { // the package fetches from opencities.dev. Answer from the clone instead, so a bake is repeatable
  const file = new URL(url).pathname.replace(`/places/${PLACE}/`, '');
  if (file === 'edits.json') return Response.json({ buildings: Object.fromEntries(list('buildings').map((b) => [b.id, b])), businesses: [] });
  return fs.existsSync(src + file) ? new Response(fs.readFileSync(src + file)) : new Response('', { status: 404 });
};
const city = await loadCityData(PLACE, { at: START });
const inside = ([e, n]) => e > BOX.x0 && e < BOX.x1 && n > BOX.n0 && n < BOX.n1, touches = (l) => l.some(inside);
const nx = Math.ceil((BOX.x1 - BOX.x0) / CELL) + 1, nz = Math.ceil((BOX.n1 - BOX.n0) / CELL) + 1, high = [];
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) high.push(+Math.max(0, city.ground(BOX.x0 + i * CELL, BOX.n1 - j * CELL)).toFixed(1));

const scene = read('scene.json'), at = (o) => city.toMeters(o), [ox, on] = at(read('place.json').center);
const piers = (scene.piers ?? []).map((p) => { const out = []; for (let i = 0; i < p.length; i += 2) out.push([ox + p[i] / 2, on + p[i + 1] / 2]); return out; });
const signs = fs.existsSync(src + 'signs.json') ? read('signs.json') : { names: [], corners: [] }, street = read('street.json');
const models = list('models').map((m) => ({ id: m.building ?? m.id, file: m.id, name: m.name, at: at(m.at), corners: m.corners, faces: m.faces })).filter((m) => inside(m.at));
const bridges = list('bridges').filter((b) => b.towers?.length).map((b) => ({ ...b, towers: b.towers.map((t) => ({ ...t, at: at(t.at) })), ends: b.ends?.map(at) })).filter((b) => b.towers.every((t) => inside(t.at)));
fs.writeFileSync(OUT, JSON.stringify({
  start: START, box: BOX, cell: CELL, nx, nz, high, scale: [at([START[0], START[1] + .01])[0] * 100, at([START[0] + .01, START[1]])[1] * 100], credit: city.credit.html,
  buildings: city.buildings.filter((b) => inside(b.center)).map((b) => ({ id: b.id, name: b.name, use: b.use, height: b.height, at: b.center, blocks: b.blocks, mesh: b.mesh && { positions: [...b.mesh.positions], indices: [...b.mesh.indices] } })),
  models, bridges, piers: piers.filter(touches), roads: city.roads.filter((r) => touches(r.line)), decks: city.bridges.filter((r) => touches(r.line)), parks: city.parks.filter(touches), water: city.water.filter(touches), islands: city.islands.filter(touches), land: (city.land ?? []).filter(touches),
  trees: city.trees.filter((t) => inside(t.center)).map((t) => [...t.center, t.height]), names: signs.names.map((n) => (Array.isArray(n) ? n[0] : n)),
  corners: signs.corners.map(([lat, lon, a, , b]) => [...at([lat, lon]), a, b]).filter((c) => inside(c)), shops: street.shops.map((s) => [...at(s.at), s.kind]).filter((s) => s[2] && inside(s)),
}));
console.log(PLACE, city.buildings.length, 'buildings in all,', city.buildings.filter((b) => inside(b.center)).length, 'inside,', models.length, 'models,', bridges.map((b) => b.name).join(', ') || 'no bridge models');
