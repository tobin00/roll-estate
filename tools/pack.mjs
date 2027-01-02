// Turns data/*.json into the small files the game downloads, in src/packed. Vite runs this by itself before every build.
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { packCity, packShapes } from '../src/pack.js';
const get = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
export function pack(text) { // text: as JSON, for hosts that will not serve binary files
  const out = new URL('../src/packed/', import.meta.url); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const save = (name, bytes) => { const z = gzipSync(bytes, { level: 9 }); fs.writeFileSync(new URL(name + (text ? '.json' : '.bin'), out), text ? JSON.stringify({ base64: z.toString('base64') }) : z); return `${name} ${(z.length / 1024) | 0} KB`; };
  const { base64 } = get('shapes'), b = Buffer.from(base64, 'base64');
  return [save('dc', packCity(get('dc'), get('looks'))), save('sf', packCity(get('sf'))), save('shapes', packShapes(get('props'), b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))].join(', ');
}
