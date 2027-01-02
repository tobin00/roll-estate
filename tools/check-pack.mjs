// Proves that packing loses nothing: every building, tree and street must come back the same. npm run check
import fs from 'node:fs';
import { openCity, packCity } from '../src/pack.js';
const get = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8')), looks = get('looks'); let bad = 0;
for (const c of fs.readdirSync(new URL('../data/', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((f) => f !== 'songs').filter((f) => !['looks', 'props', 'shapes', 'sound', 'trees'].includes(f))) {
  const raw = get(c), o = openCity(packCity(raw, looks)), named = new Set([...raw.landmarks.map((l) => l.id), ...Object.keys(raw.bridges ?? {}), 'w766761337']);
  const text = (r, steps) => JSON.stringify([named.has(r.id) ? r.id : 0, r.name ?? '', r.y ?? 0, r.l ?? looks[r.id] ?? '00000000000000', (r.b ?? []).map((k) => { k = [...k]; if (steps) for (let i = 8; i < k.length; i++) k[i] += k[i - 2]; return k; }), (r.m ?? []).map(([p, i, q]) => [[...p], [...i], q ?? 0])]);
  const tree = (t, k) => Array.from({ length: t.length / 3 }, (_, i) => [t[i * 3], t[i * 3 + 1], t[i * 3 + 2], k?.[i]].join()).sort().join(';'), same = {
    buildings: raw.buildings.map((r) => text(r, raw.steps)).sort().join() === o.buildings.map((r) => text(r)).sort().join(), roads: JSON.stringify(raw.roads) === JSON.stringify(o.roads), trees: tree(raw.trees, raw.treeKinds) === tree(o.trees, o.treeKinds),
    corners: raw.corners.join() === o.corners.join(), shops: raw.shops.join() === [...o.shops].join(), hills: !raw.hills || raw.hills.h.join() === [...o.hills.h].join(), rest: ['box', 'landmarks', 'parks', 'water', 'islands', 'land', 'piers', 'streets', 'hoods', 'shopKinds', 'credit'].every((k) => JSON.stringify(raw[k]) === JSON.stringify(o[k])) };
  const lost = Object.keys(same).filter((k) => !same[k]); bad += lost.length; console.log(c, lost.length ? `LOST: ${lost}` : 'all there');
}
process.exit(bad ? 1 : 0);
