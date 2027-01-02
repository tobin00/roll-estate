// Turns data/*.json into the small files the game downloads, in src/packed. Vite runs this by itself before every build.
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { packCity, packShapes } from '../src/pack.js';
const data = new URL('../data/', import.meta.url), get = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
export function pack(text) { // text: as JSON, for hosts that will not serve binary files
  const out = new URL('../src/packed/', import.meta.url); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const save = (name, bytes) => { const z = gzipSync(bytes, { level: 9 }); fs.writeFileSync(new URL(name + (text ? '.json' : '.bin'), out), text ? JSON.stringify({ base64: z.toString('base64') }) : z); return `${name} ${(z.length / 1024) | 0} KB`; };
  const { base64 } = get('shapes'), b = Buffer.from(base64, 'base64');
  const cities = fs.readdirSync(data).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((f) => !['looks', 'props', 'shapes', 'trees'].includes(f)).filter((f) => get(f).landmarks); // every city there is
  return [...cities.map((c) => save(c, packCity(get(c), c === 'dc' ? get('looks') : undefined))), save('shapes', packShapes(get('props'), b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))].join(', ');
}
