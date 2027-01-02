// Everything you have rolled up, with a picture of each. Pictures are drawn by the game's own renderer, a few at a time, while the screen is open.
import * as THREE from 'three';

const N = 160, have = new Map(), pics = new Map(), queue = [], $ = (id) => document.getElementById(id);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .01, 100), mesh = new THREE.Mesh(), target = new THREE.WebGLRenderTarget(N, N, { samples: 4 }), bytes = new Uint8Array(N * N * 4);
scene.add(mesh, new THREE.HemisphereLight('#ffffff', '#b99f86', 2.6)); const sun = new THREE.DirectionalLight('#fff1d6', 2.4); sun.position.set(-.4, .9, .9); scene.add(sun);
const bright = new Uint8Array(256).map((_, i) => 255 * (i / 255) ** (1 / 2.2)), long = (n) => (n < 1 ? `${Math.max(1, Math.round(n * 100))} cm` : `${n < 10 ? n.toFixed(1) : Math.round(n)} m`);
let sort = 'n', down = true, all = [], drawn = 0;

// shape: a geometry, or the loose triangles of a building
export function add(name, size, shape, place) {
  let c = have.get(name); if (!c) have.set(name, (c = { name, n: 0, size, shape, place, order: have.size }));
  c.n++; if (size > c.size) { c.size = size; if (place) c.shape = shape; }
}
export const count = () => have.size, found = have;
export function empty() { have.clear(); for (const k of pics.keys()) pics.delete(k); } // for a new game
export const picture = (renderer, material, c) => { let p = pics.get(c.name); if (!p) pics.set(c.name, (p = photograph(renderer, material, c))); return p; };

const geometry = (s) => {
  if (s.isBufferGeometry) return s; const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(s.col, 4, true)); g.setAttribute('wall', new THREE.BufferAttribute(s.wall, 2)); return g;
};
function photograph(renderer, material, { shape }) {
  const g = geometry(shape); g.computeBoundingBox(); const b = g.boundingBox, mid = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), r = s.length() / 2;
  mesh.geometry = g; mesh.material = material; cam.position.set(.75, .5, 1).normalize().multiplyScalar(r / Math.sin(cam.fov * Math.PI / 360) * .88).add(mid); cam.near = r * .2; cam.far = r * 12; cam.lookAt(mid); cam.updateProjectionMatrix();
  const clear = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(); renderer.setRenderTarget(target); renderer.setClearColor('#000000', 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, N, N, bytes); renderer.setRenderTarget(null); renderer.setClearColor(clear, a);
  const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let i = 0; i < N; i++) { const p = ((N - 1 - y) * N + i) * 4, q = (y * N + i) * 4, k = bytes[p + 3] / 255 || 1; for (let j = 0; j < 3; j++) im.data[q + j] = bright[Math.min(255, bytes[p + j] / k) | 0]; im.data[q + 3] = bytes[p + 3]; }
  x.putImageData(im, 0, 0); if (g !== shape) g.dispose(); return c;
}
export function tick(renderer, material) { const t = performance.now(); while (queue.length && performance.now() - t < 9) { const { c, box } = queue.shift(); if (!box.isConnected) continue; box.replaceChildren(picture(renderer, material, c)); } }

function card(c, missing) {
  const el = document.createElement('li'), box = document.createElement('div'), name = document.createElement('b'), size = document.createElement('small'); el.className = missing ? 'missing' : c.place ? 'place' : ''; el.style.setProperty('--tilt', `${((drawn * 37) % 7 - 3) * .7}deg`); el.style.setProperty('--wait', `${Math.min(drawn++, 24) * 22}ms`);
  name.textContent = missing ? '???' : c.name; size.textContent = long(c.size); el.append(box, name, size); if (!missing) { const n = document.createElement('em'); n.textContent = `×${c.n.toLocaleString()}`; el.append(n); }
  queue.push({ c, box }); return el;
}
function list() {
  queue.length = 0; drawn = 0; const got = [...have.values()].sort((a, b) => ((sort === 'n' ? a.n - b.n || a.size - b.size : a.size - b.size || a.n - b.n)) * (down ? -1 : 1));
  for (const b of $('sorts').children) { const on = b.value === sort; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.textContent = (b.value === 'n' ? ['Most collected', 'Fewest collected'] : ['Biggest', 'Smallest'])[on && !down ? 1 : 0]; }
  $('found').replaceChildren(...got.map((c) => card(c))); const left = all.filter((c) => !have.has(c.name)); $('left').textContent = left.length ? `Still out there: ${left.length}` : 'You found every single kind!'; $('unfound').replaceChildren(...left.map((c) => card(c, true)));
}
// kinds: everything this city has to find, as { name, size, shape }
export function open(kinds, total) {
  all = kinds; const found = all.filter((c) => have.has(c.name)).length, places = [...have.values()].filter((c) => c.place).length, top = [...have.values()].sort((a, b) => b.n - a.n)[0], big = [...have.values()].sort((a, b) => b.size - a.size)[0];
  $('tally').textContent = !top ? 'Nothing yet. Go roll over something small.' : `${total.toLocaleString()} things: ${found} of ${all.length} kinds${places ? ` and ${places} famous ${places === 1 ? 'place' : 'places'}` : ''}. Most collected: ${top.name}. Biggest: ${big.name}.`;
  $('bag').hidden = false; list(); $('found').parentElement.scrollTop = 0;
}
$('sorts').addEventListener('click', (e) => { const v = e.target.value; if (!v) return; if (v === sort) down = !down; else { sort = v; down = true; } list(); });
