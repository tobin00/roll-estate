// The static world: ground, buildings and trees.
import * as THREE from 'three';
import { feel } from './props.js';

const CHUNK = 400, GRID = 50;
export const key = (i, j) => i * 100003 + j;

export function inPoly(p, x, z) { // p is [x, z, x, z, ...]
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  return hit;
}
const bounds = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };
const triangulate = (p) => { const v = []; for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], p[i + 1])); return THREE.ShapeUtils.triangulateShape(v, []); };
const areaOf = (p) => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; };

// ---------- Ground: four flat layers painted in order, with no depth test, so they never flicker ----------

function groundMaterial(color, kind) {
  const m = new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; attribute vec2 lane; varying vec2 vLane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position,1.)).xz; vLane = lane;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying vec2 vLane; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `
        float n = texture2D(uNoise, vP * 1.7).r + texture2D(uNoise, vP * .21).g + texture2D(uNoise, vP * .017).b;
        diffuseColor.rgb *= 1. + (n - 1.5) * ${kind === 'water' ? '.1' : '.26'};
        ${kind === 'walk' ? `vec2 j = abs(fract(vP / 1.2) - .5); float w = fwidth(vP.x) + fwidth(vP.y);
          diffuseColor.rgb *= 1. - .14 * smoothstep(.485, .495, max(j.x, j.y)) * smoothstep(.12, .02, w);` : ''}
        ${kind === 'road' ? `float dash = step(.45, fract(vLane.y / 7.)) * step(abs(vLane.x), .075) * step(.5, vLane.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .82, .32), dash);` : ''}`);
  };
  m.customProgramCacheKey = () => 'ground' + kind;
  return m;
}
let noiseTex;
function noise() {
  if (noiseTex) return noiseTex;
  const n = 128, d = new Uint8Array(n * n * 4);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i++) d[i] = 255 * rnd();
  const b = new Uint8Array(d); // blur once so it speckles rather than sparkles
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    let t = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) t += d[(((y + v + n) % n) * n + ((x + u + n) % n)) * 4 + c];
    b[(y * n + x) * 4 + c] = 128 + (t / 9 - 128) * 2.1;
  }
  noiseTex = new THREE.DataTexture(b, n, n);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
  return noiseTex;
}
function flatMesh(pos, idx, lane, color, kind, order) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('lane', new THREE.Float32BufferAttribute(lane ?? new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, groundMaterial(color, kind));
  m.renderOrder = order; m.frustumCulled = false; m.matrixAutoUpdate = false;
  return m;
}
function polys(list, color, kind, order) {
  const pos = [], idx = [];
  for (const p of list) { const o = pos.length / 3; for (let i = 0; i < p.length; i += 2) pos.push(p[i], 0, p[i + 1]); for (const t of triangulate(p)) idx.push(o + t[0], o + t[1], o + t[2]); }
  return flatMesh(pos, idx, null, color, kind, order);
}
function strips(roads, extra, color, kind, order) {
  const pos = [], idx = [], lane = [];
  for (const { w, p } of roads) {
    const half = w / 2 + extra, n = p.length / 2; let along = w >= 11 ? 1 : -1e6;
    const o = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const norm = (u, v) => { const dx = p[v * 2] - p[u * 2], dz = p[v * 2 + 1] - p[u * 2 + 1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
      const n1 = norm(a, i === 0 ? 1 : i), n2 = norm(i === n - 1 ? i - 1 : i, b);
      let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
      const k = half / Math.max(.5, mx * n1[0] + mz * n1[1]);
      if (i) along += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
      let ex = 0, ez = 0; // run a little past the ends so corners close
      if (i === 0 || i === n - 1) { const s = i === 0 ? -1 : 1; ex = n1[1] * s * half * .7; ez = -n1[0] * s * half * .7; }
      pos.push(p[i * 2] + mx * k + ex, 0, p[i * 2 + 1] + mz * k + ez, p[i * 2] - mx * k + ex, 0, p[i * 2 + 1] - mz * k + ez);
      lane.push(half, along, -half, along);
      if (i) { const q = o + i * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    }
  }
  return flatMesh(pos, idx, lane, color, kind, order);
}

// ---------- Buildings: one mesh per 400 m square, each building a known run of its index buffer ----------

// see: xyz is the ball, w its radius. Buildings between the eye and the ball open up so it is never hidden.
export const atlas = { value: null }, leaves = { value: null }, photos = { value: null };
export const see = { value: new THREE.Vector4(0, 0, 0, 0) };
// Leaves that would hide the ball, or fill the screen, fade out. The trunk stays, so you can see what you might bump into.
const CLEAR = `
  #ifdef USE_INSTANCING
  if (see.w > 0. && wall.x < -3.5) { float high = length(instanceMatrix[1].xyz); vec3 mid = instanceMatrix[3].xyz + vec3(0., high * .6, 0.), toBall = see.xyz - cameraPosition;
    float along = clamp(dot(mid - cameraPosition, toBall) / dot(toBall, toBall), 0., 1.); vClear = smoothstep(.95, 1.35, distance(mid, cameraPosition + toBall * along) / (high * .42 + see.w * 1.5)); }
  #endif
`;
export async function loadPhotos() { // walls.webp is a stack of square photos
  const img = await new THREE.ImageLoader().loadAsync('data/walls.webp'), n = img.width, k = img.height / n, c = document.createElement('canvas'); c.width = n; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const t = new THREE.DataArrayTexture(new Uint8Array(x.getImageData(0, 0, n, img.height).data.buffer), n, n, k);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// cut: for the city itself. leafy: also draws tree cards, which are see-through between the leaves.
export function cityMaterial(cut, leafy) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { // wall: metres along a wall and up it, for windows. x = -1 means plain; -2 to -3 is a place in the props picture, -4 to -5 in the trees picture, below -10 is metres along a wall or roof with no windows.
    // The colour's fourth number says what a building is made of: 10 times its place in KINDS in tools/bake-looks.py.
    s.uniforms.see = see; s.uniforms.atlas = atlas; s.uniforms.leaves = leaves; s.uniforms.photos = photos;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wall; varying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = wall; vClear = 1.;${leafy ? CLEAR : ''} ${cut ? 'vQ = (modelMatrix * vec4(position, 1.)).xyz;' : 'vQ = vec3(0.);'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see; uniform sampler2D atlas; uniform sampler2D leaves; uniform sampler2DArray photos;\nconst float SIZE[12] = float[12](2., 2.6, 2.6, 3.2, 2.6, 4., 5., 4., 4.5, 4., 4., 5.);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vW.x < -3.5) normal = normalize(vNormal);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${cut ? `vec3 toBall = see.xyz - cameraPosition; float along = dot(vQ - cameraPosition, toBall) / dot(toBall, toBall);
        if (along > 0. && along < .97) { float off = length(vQ - cameraPosition - toBall * along) / see.w;
          if (off < 1.15 || (off < 1.6 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < 1.)) discard; }` : ''}
        ${leafy ? `vec2 at = vec2(-vW.x - 4., vW.y); vec4 leaf = texture2D(leaves, at);
        if (vW.x < -3.5 && vW.x > -9.) { if (vClear < 1. && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))) >= vClear) discard;
          float far = max(0., log2(max(length(dFdx(at)), length(dFdy(at))) * 2048.)); // leaves thin out as they shrink, so ask less of them
          if (leaf.a * (1. + far * .3) < .45) discard; diffuseColor.rgb *= leaf.rgb * 1.1; }` : ''}
        ${cut ? '' : `vec3 pic = texture2D(atlas, vec2(-vW.x - 2., vW.y)).rgb;
        if (vW.x < -1.5 && vW.x > -3.5) diffuseColor.rgb = mix(vec3(dot(pic, vec3(.3, .59, .11))), pic, 1.25) * 1.25 + .012; // a little brighter, to sit with the rest`}
        #ifdef USE_COLOR_ALPHA
        float kind = floor(vColor.a * 25.5 + .5); vec2 spot = vW.x < -9. ? vec2(-vW.x - 10., vW.y) : vW;
        vec3 grain = texture(photos, vec3(spot.x, -spot.y, 0.) / vec3(vec2(SIZE[int(min(kind, 11.))]), 1.) + vec3(0., 0., kind > 10.5 ? 6. : kind)).rgb * 2.;
        if (kind < 11.5 && (vW.x >= 0. || vW.x < -9.)) diffuseColor.rgb *= grain * grain;
        if (kind > 1.5 && kind < 3.5) diffuseColor.rgb *= 1.22; // pale stone glows in the sun
        if (vW.x >= 0.) {
          vec2 c = vW / vec2(2.5, 3.2), g = fract(c) - vec2(.5, .55), f = abs(g), id = floor(c); float px = max(fwidth(c.x), fwidth(c.y)), near = smoothstep(.9, .3, px);
          bool glass = kind > 10.5, stone = kind > 1.5 && kind < 4.5; // offices, then the grand stone ones with tall windows, then houses
          vec2 half_ = glass ? vec2(.46, .36) : stone ? vec2(.19, .33) : vec2(.2, .28);
          float win = smoothstep(half_.x + px, half_.x - px, f.x) * smoothstep(half_.y + px, half_.y - px, f.y);
          float frame = smoothstep(half_.x + .035 + px, half_.x + .035 - px, f.x) * smoothstep(half_.y + .03 + px, half_.y + .03 - px, f.y) - win;
          float lintel = glass ? 0. : smoothstep(half_.x + .1 + px, half_.x + .1 - px, f.x) * smoothstep(.035 + px, .035 - px, abs(f.y - half_.y - .055));
          float bars = glass ? 0. : max(smoothstep(.012 + px, .012 - px, abs(g.y - .02)), smoothstep(.01 + px, .01 - px, f.x)) * smoothstep(.1, .02, px);
          float luck = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5);
          vec3 pane = mix(vec3(.05, .08, .13), vec3(.3, .42, .52), clamp(g.y + .4 + luck * .25, 0., 1.)); // a little sky in the glass
          if (!glass && luck > .72) pane = mix(pane, vec3(.75, .7, .6), step(.02, g.y) * .7); // some blinds are down
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .75, .68), max(lintel * (stone ? .25 : .7), glass ? 0. : frame * .85) * near);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pane, vec3(.8), bars * .8 * win), mix(half_.x * half_.y * 2.6, win, near) * .94);
          diffuseColor.rgb *= 1. - .28 * smoothstep(.06, 0., g.y - half_.y + .05) * step(half_.y - .05, g.y) * win * near; // shade under the lintel
          diffuseColor.rgb *= .78 + .22 * smoothstep(0., 2.5, vW.y);
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'city' + !!cut + !!leafy;
  return m;
}

class Chunk {
  pos = []; nor = []; col = []; wall = []; idx = [];
  v(x, y, z, n, c, u = -1, w = 0) { this.pos.push(x, y, z); this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); this.col.push(c.r * 255, c.g * 255, c.b * 255, c.kind * 10); this.wall.push(u, w); return this.pos.length / 3 - 1; }
  tri(a, b, c, col) { // flat, double sided
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((k) => k / l * (n[1] < -1e-6 ? -1 : 1));
    const at = (p) => Math.abs(n[1]) > .7 ? [p[0] - this.ox, p[2] - this.oz] : [Math.abs(n[2]) > Math.abs(n[0]) ? p[0] - this.ox : p[2] - this.oz, p[1]];
    for (const p of [a, b, c]) { const [u, w] = at(p); this.idx.push(this.v(...p, n, col, -10 - Math.max(0, u), w)); }
  }
}

function addBlock(ch, k, wallCol, roofCol, windows) {
  const [bottom, top, roof, roofH] = k, p = k.p, eave = roof ? Math.max(bottom, top - Math.max(roofH, .5)) : top;
  const sign = areaOf(p) > 0 ? 1 : -1; let u = 0; const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[j * 2], z2 = p[j * 2 + 1], l = Math.hypot(x2 - x1, z2 - z1);
    if (l < .01) continue;
    const nn = [(z2 - z1) / l * sign, 0, -(x2 - x1) / l * sign], win = windows && l > 1.8;
    // start each wall half a bay in, so windows sit in from the corners
    const bays = Math.max(1, Math.round(l / 2.5)) * 2.5, u0 = win ? 0 : -10, u1 = win ? bays : -10 - l;
    const a = ch.v(x1, bottom, z1, nn, wallCol, u0, bottom), b = ch.v(x2, bottom, z2, nn, wallCol, u1, bottom), c = ch.v(x2, eave, z2, nn, wallCol, u1, eave), d = ch.v(x1, eave, z1, nn, wallCol, u0, eave);
    ch.idx.push(a, b, c, a, c, d); u += l;
  }
  const [bx0, bz0, bx1, bz1] = bounds(p), cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  if (roof === 1 || roof === 3) { // pointed, and gables simplified to a hip
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; ch.tri([p[i * 2], eave, p[i * 2 + 1]], [p[j * 2], eave, p[j * 2 + 1]], [cx, top, cz], roofCol); }
  } else if (roof === 2) {
    const ring = (t) => { const s = Math.cos(t * Math.PI / 2), y = eave + (top - eave) * Math.sin(t * Math.PI / 2); return (i) => [cx + (p[i * 2] - cx) * s, y, cz + (p[i * 2 + 1] - cz) * s]; };
    for (let r = 0; r < 4; r++) { const A = ring(r / 4), B = ring((r + 1) / 4); for (let i = 0; i < n; i++) { const j = (i + 1) % n; ch.tri(A(i), A(j), B(j), roofCol); if (r < 3) ch.tri(A(i), B(j), B(i), roofCol); } }
  } else {
    const o = ch.pos.length / 3, y = roof ? (eave + top) / 2 : top; for (let i = 0; i < n; i++) ch.v(p[i * 2], y, p[i * 2 + 1], [0, 1, 0], roofCol, -10 - (p[i * 2] - bx0), p[i * 2 + 1] - bz0);
    for (const t of triangulate(p)) ch.idx.push(o + t[0], o + t[1], o + t[2]);
  }
}

export async function loadCity(onProgress) {
  const [raw, looks] = await Promise.all(['dc', 'looks'].map(async (f) => (await fetch(`data/${f}.json`)).json()));
  onProgress?.(.4); await new Promise((r) => setTimeout(r));
  const sc = (a) => a.map((v) => v / 10);
  const group = new THREE.Group();
  const marks = new Map(raw.landmarks.map((l) => [l.id, l.name]));

  // Ground
  const roads = raw.roads.map(([w, ...p]) => ({ w: w / 10, p: sc(p) }));
  const parks = raw.parks.map(sc).map((p) => ({ p, b: bounds(p) })), islands = raw.islands.map(sc).map((p) => ({ p, b: bounds(p) })), water = raw.water.map(sc).map((p) => ({ p, b: bounds(p) }));
  const base = flatMesh([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], [0, 1, 2, 0, 2, 3], null, '#c3d69b', 'grass', -10);
  base.matrix.makeScale(9000, 1, 9000);
  group.add(base,
    polys(parks.map((o) => o.p), '#8fcf6a', 'park', -9), polys(water.map((o) => o.p), '#5cc3e6', 'water', -8), polys(islands.map((o) => o.p), '#8fcf6a', 'park', -7),
    strips(roads, 3.2, '#e9dfcc', 'walk', -6), strips(roads, 0, '#7d8494', 'road', -5));

  // Buildings
  const chunks = new Map(), list = [];
  for (const r of raw.buildings) {
    const outlines = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, h = 0, vol = 0;
    const blocks = (r.b ?? []).map((k) => { const b = [k[0] / 10, k[1] / 10, k[2], k[3] / 10, k[4], k[5]]; b.p = sc(k.slice(6)); return b; });
    for (const k of blocks) { outlines.push(k.p); const b = bounds(k.p); x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); h = Math.max(h, k[1]); vol += Math.abs(areaOf(k.p)) * (k[1] - k[0]); }
    for (const [pos] of r.m ?? []) for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i] / 10); x1 = Math.max(x1, pos[i] / 10); z0 = Math.min(z0, pos[i + 2] / 10); z1 = Math.max(z1, pos[i + 2] / 10); h = Math.max(h, pos[i + 1] / 10); }
    if (r.m) { vol += (x1 - x0) * (z1 - z0) * h * .4; outlines.push([x0, z0, x1, z0, x1, z1, x0, z1]); }
    const long = Math.max(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    vol = Math.min(vol, (x1 - x0) * (z1 - z0) * h); // stacked and overlapping blocks count once
    const ck = key(Math.floor(cx / CHUNK), Math.floor(cz / CHUNK));
    if (!chunks.has(ck)) chunks.set(ck, new Chunk());
    const ch = chunks.get(ck), mark = marks.get(r.id), look = looks[r.id];
    // look: kind, colour, roof kind, roof colour, in hex
    const paint = (i, color) => Object.assign(new THREE.Color(color ?? '#' + look.slice(i + 1, i + 7)), { kind: parseInt(look[i], 16) });
    const wall = paint(0), roof = mark ? paint(7, '#eceae2') : paint(7); ch.ox = x0; ch.oz = z0;
    const start = ch.idx.length, vstart = ch.pos.length / 3;
    for (const k of blocks) addBlock(ch, k, k[4] && !mark ? paint(0, k[4]) : wall, roof, r.id !== 'w766761337' && !(mark && k[1] - k[0] < 4));
    for (const [pos, ix] of r.m ?? []) for (let i = 0; i < ix.length; i += 3) {
      const t = [0, 1, 2].map((j) => [pos[ix[i + j] * 3] / 10, Math.max(0, pos[ix[i + j] * 3 + 1] / 10), pos[ix[i + j] * 3 + 2] / 10]);
      const flat = Math.abs((t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2])) > .5;
      ch.tri(...t, flat && !mark ? roof : wall);
    }
    list.push({ id: r.id, kind: wall.kind, name: mark ?? r.name, mark: !!mark, outlines, x0, z0, x1, z1, cx, cz, h, vol, size: feel(vol, long, h), ck, start, count: ch.idx.length - start, vstart, vcount: ch.pos.length / 3 - vstart, alive: true });
  }
  onProgress?.(.8); await new Promise((r) => setTimeout(r));
  const mat = cityMaterial(true);
  for (const [k, ch] of chunks) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ch.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(ch.nor), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(ch.col), 4, true));
    g.setAttribute('wall', new THREE.Float32BufferAttribute(ch.wall, 2));
    g.setIndex(new THREE.Uint32BufferAttribute(ch.idx, 1));
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; group.add(m); chunks.set(k, m);
  }

  // Lookup grids
  const grid = new Map(), roadGrid = new Map();
  const put = (g, x0, z0, x1, z1, v) => { for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) { const k = key(i, j), a = g.get(k); a ? a.push(v) : g.set(k, [v]); } };
  for (const b of list) put(grid, b.x0, b.z0, b.x1, b.z1, b);
  for (const { w, p } of roads) for (let i = 2; i < p.length; i += 2) { const s = [p[i - 2], p[i - 1], p[i], p[i + 1], w]; put(roadGrid, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s); }
  const seen = new Set();
  const near = (x, z, r, fn) => {
    seen.clear();
    for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++) for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++)
      for (const b of grid.get(key(i, j)) ?? []) if (b.alive && !seen.has(b)) { seen.add(b); fn(b); }
  };
  const buildingAt = (x, z, pad = 0) => {
    for (const b of grid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? [])
      if (b.alive && x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad && (pad ? touching(b, x, z, pad) : b.outlines.some((o) => inPoly(o, x, z)))) return b;
    return null;
  };
  const within = (set) => (x, z) => set.some((o) => x > o.b[0] && x < o.b[2] && z > o.b[1] && z < o.b[3] && inPoly(o.p, x, z));
  const inWater = within(water), inIsland = within(islands), inPark = within(parks);
  const roadsIn = (x, z) => roadGrid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? [];

  // Trees
  const trees = [], treeGrid = new Map();
  for (let i = 0; i < raw.trees.length; i += 3) {
    const x = raw.trees[i] / 10, z = raw.trees[i + 1] / 10, tall = Math.max(2.5, raw.trees[i + 2] / 10);
    const basin = x < -2900 && x > -4600 && z > -420; // the cherry trees around the Tidal Basin
    if (!basin && i % 9 === 0) continue; // real trees, a third of them left out and the rest pruned, so the streets stay open
    const h = tall * (basin ? .85 : .78), t = { x, z, h, i: trees.length, pink: basin || i % 27 === 0, alive: true, size: feel(h * h * h * .12, h * .55, h), vol: h * h * h * .12 };
    trees.push(t); const k = key(Math.floor(x / 100), Math.floor(z / 100)), a = treeGrid.get(k); a ? a.push(t) : treeGrid.set(k, [t]);
  }

  const shops = []; for (let i = 0; i < raw.shops.length; i += 3) shops.push({ x: raw.shops[i] / 10, z: raw.shops[i + 1] / 10, kind: raw.shopKinds[raw.shops[i + 2]] });

  return {
    group, chunks, buildings: list, near, buildingAt, inPark, inWater: (x, z) => inWater(x, z) && !inIsland(x, z), roadsIn, trees, treeGrid, shops, credit: raw.credit, streets: raw.streets, hoods: raw.hoods, corners: Array.from({ length: raw.corners.length / 4 }, (_, i) => raw.corners.slice(i * 4, i * 4 + 4)),
    box: raw.box, landmarks: raw.landmarks.map((l) => list.find((b) => b.id === l.id)),
    // Take a building off the map and hand back its triangles, centred on its own middle.
    lift(b) {
      b.alive = false;
      const m = chunks.get(b.ck), g = m.geometry, ix = g.index.array, P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.color.array, W = g.attributes.wall.array;
      const n = b.count, out = { pos: new Float32Array(n * 3), nor: new Int8Array(n * 4), col: new Uint8Array(n * 4), wall: new Float32Array(n * 2), n };
      for (let i = 0; i < n; i++) {
        const v = ix[b.start + i];
        out.pos[i * 3] = P[v * 3] - b.cx; out.pos[i * 3 + 1] = P[v * 3 + 1] - b.h / 2; out.pos[i * 3 + 2] = P[v * 3 + 2] - b.cz;
        for (let j = 0; j < 4; j++) { out.nor[i * 4 + j] = N[v * 4 + j]; out.col[i * 4 + j] = K[v * 4 + j]; }
        out.wall[i * 2] = W[v * 2]; out.wall[i * 2 + 1] = W[v * 2 + 1];
      }
      ix.fill(ix[b.start], b.start, b.start + n);
      g.index.addUpdateRange(b.start, n); g.index.needsUpdate = true;
      return out;
    },
  };
}

// Nearest wall of a building to a point: returns { d, nx, nz }: d is negative when the point is inside, and (nx, nz) is the way out.
const best = { d: 0, nx: 0, nz: 0 };
export function nearestWall(b, x, z) {
  let D = 1e9, qx = 0, qz = 0, inside = false;
  for (const p of b.outlines) {
    if (inPoly(p, x, z)) inside = true;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j], az = p[j + 1], dx = p[i] - ax, dz = p[i + 1] - az, l = dx * dx + dz * dz;
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, ex = ax + dx * t - x, ez = az + dz * t - z, d = ex * ex + ez * ez;
      if (d < D) { D = d; qx = ex; qz = ez; }
    }
  }
  D = Math.sqrt(D) || 1e-6; const s = inside ? 1 : -1;
  best.d = inside ? -D : D; best.nx = qx / D * s; best.nz = qz / D * s;
  return best;
}
const touching = (b, x, z, pad) => nearestWall(b, x, z).d < pad;
