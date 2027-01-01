// The static world: ground, buildings and trees.
import * as THREE from 'three';
import { feel } from './props.js';
import { makeHills, TONES } from './hills.js';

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
function hillMaterial() { // every layer at once, as they would fight over depth if drawn apart
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise() }; s.uniforms.tones = { value: TONES.map((c) => new THREE.Color(c)) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lane, tone; varying vec2 vP, vLane; varying float vShade; flat varying float vKind; const float LAYER[7] = float[7](0., 1., 2., 3., 1., 3., 4.);')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vP = position.xz; vLane = lane; vShade = tone.y; vKind = tone.x;
        // Each layer is drawn a touch nearer the eye than the one below, along the same line of sight, so nothing moves on screen.
        // Distances are taken from the camera first: this far from the map's middle, a graphics chip rounds to a quarter of a millimetre.
        mvPosition = vec4(mat3(viewMatrix) * (position - cameraPosition) * (1. - LAYER[int(tone.x + .5)] * 8e-4), 1.); gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP, vLane; varying float vShade; flat varying float vKind; uniform sampler2D uNoise; uniform vec3 tones[7];')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = tones[int(vKind + .5)];
        float n = texture2D(uNoise, vP * .21).r + texture2D(uNoise, vP * .023).g + texture2D(uNoise, vP * 1.9).b; diffuseColor.rgb *= 1. + (n - 1.5) * .24;
        if (vKind > 4.5 && vKind < 5.5) { vec2 j = abs(fract(vP / 1.2) - .5); float w = fwidth(vP.x) + fwidth(vP.y); diffuseColor.rgb *= 1. - .14 * smoothstep(.485, .495, max(j.x, j.y)) * smoothstep(.12, .02, w); }
        if (vKind > 5.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .82, .32), step(.45, fract(vLane.y / 7.)) * step(abs(vLane.x), .075) * step(.5, vLane.y));
        diffuseColor.rgb *= vShade;`);
  };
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
export const atlas = { value: null }, leaves = { value: null }, photos = { value: null }, garages = { value: 0 };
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
    s.uniforms.see = see; s.uniforms.atlas = atlas; s.uniforms.leaves = leaves; s.uniforms.photos = photos; s.uniforms.garages = garages;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wall; varying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = wall; vClear = 1.;${leafy ? CLEAR : ''} ${cut ? 'vQ = (modelMatrix * vec4(position, 1.)).xyz;' : 'vQ = vec3(0.);'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see; uniform sampler2D atlas; uniform sampler2D leaves; uniform sampler2DArray photos; uniform float garages;\nconst float SIZE[12] = float[12](2., 2.6, 2.6, 3.2, 2.6, 4., 5., 4., 4.5, 4., 4., 5.);')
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
        float kind = floor(vColor.a * 25.5 + .5); bool front = kind > 11.5 && kind < 23.5; if (front) kind -= 12.; vec2 spot = vW.x < -9. ? vec2(-vW.x - 10., vW.y) : vW;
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
          float luck = fract(sin(dot(id, vec2(12.9, 78.2)) + dot(vColor.rgb, vec3(31., 57., 11.))) * 43758.5);
          vec3 pane = mix(vec3(.05, .08, .13), vec3(.3, .42, .52), clamp(g.y + .4 + luck * .25, 0., 1.)); // a little sky in the glass
          if (!glass && luck > .72) pane = mix(pane, vec3(.75, .7, .6), step(.02, g.y) * .7); // some blinds are down
          if (front && vW.y < 2.75) { // the street side, at ground level: a front door, then a garage where the city has them
            bool door = id.x < .5; vec2 m = vec2((fract(c.x) - .5) * 2.5, vW.y - .35), a = vec2(abs(m.x), m.y); float e = fwidth(vW.y) + fwidth(vW.x);
            if (door || garages > .5) { vec2 size = door ? vec2(.52, 2.15) : vec2(1.08, 2.1); win = smoothstep(size.x + e, size.x - e, a.x) * smoothstep(size.y + e, size.y - e, a.y);
              frame = smoothstep(size.x + .13 + e, size.x + .13 - e, a.x) * smoothstep(size.y + .13 + e, size.y + .13 - e, a.y) - win; lintel = 0.;
              float pick = fract(luck * 7.3); vec3 paint = door ? (pick < .25 ? vec3(.35, .06, .05) : pick < .5 ? vec3(.05, .13, .2) : pick < .75 ? vec3(.07, .16, .1) : vec3(.16, .08, .04)) : mix(vec3(.55), vec3(.8, .77, .7), pick);
              bars = door ? step(.1, fract(m.y * 1.05)) * step(a.x, .34) * -.25 : -.22 * step(.9, fract(m.y * 1.9)); pane = paint * (1. + bars); bars = 0.; near = 1. - smoothstep(.3, 1.2, px); g.y = 9.;
            }
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .75, .68), max(lintel * (stone ? .25 : .7), glass ? 0. : frame * .85) * near);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pane, vec3(.8), bars * .8 * win), mix(half_.x * half_.y * 2.6, win, near) * .94);
          if (g.y < 1.) diffuseColor.rgb *= 1. - .28 * smoothstep(.06, 0., g.y - half_.y + .05) * step(half_.y - .05, g.y) * win * near; // shade under the lintel
          diffuseColor.rgb *= .78 + .22 * smoothstep(0., 2.5, vW.y);
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'city' + !!cut + !!leafy;
  return m;
}

// Grows typed arrays as it goes: plain ones took five times the memory, more than an old iPad has.
class Chunk {
  oy = 0; n = 0; m = 0; pos = new Float32Array(3072); nor = new Int8Array(4096); col = new Uint8Array(4096); wall = new Float32Array(2048); idx = new Uint32Array(2048);
  grow(k, size) { const a = new this[k].constructor(size); a.set(this[k]); this[k] = a; }
  v(x, y, z, n, c, u = -1, w = 0) {
    const i = this.n++; if (i * 2 + 2 > this.wall.length) { this.grow('pos', i * 6); this.grow('nor', i * 8); this.grow('col', i * 8); this.grow('wall', i * 4); }
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y + this.oy; this.pos[i * 3 + 2] = z; this.nor[i * 4] = n[0] * 127; this.nor[i * 4 + 1] = n[1] * 127; this.nor[i * 4 + 2] = n[2] * 127;
    this.col[i * 4] = c.r * 255; this.col[i * 4 + 1] = c.g * 255; this.col[i * 4 + 2] = c.b * 255; this.col[i * 4 + 3] = c.kind * 10; this.wall[i * 2] = u; this.wall[i * 2 + 1] = w; return i;
  }
  tris(...t) { if (this.m + t.length > this.idx.length) this.grow('idx', this.idx.length * 2); for (const k of t) this.idx[this.m++] = k; }
  tri(a, b, c, col) { // flat, double sided
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((k) => k / l * (n[1] < -1e-6 ? -1 : 1));
    const at = (p) => Math.abs(n[1]) > .7 ? [p[0] - this.ox, p[2] - this.oz] : [Math.abs(n[2]) > Math.abs(n[0]) ? p[0] - this.ox : p[2] - this.oz, p[1]];
    for (const p of [a, b, c]) { const [u, w] = at(p); this.tris(this.v(...p, n, col, -10 - Math.max(0, u), w)); }
  }
}

function addBlock(ch, k, wallCol, roofCol, windows, front = -1) {
  const [bottom, top, roof, roofH] = k, p = k.p, eave = roof ? Math.max(bottom, top - Math.max(roofH, .5)) : top;
  const sign = areaOf(p) > 0 ? 1 : -1; let u = 0; const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[j * 2], z2 = p[j * 2 + 1], l = Math.hypot(x2 - x1, z2 - z1);
    if (l < .01) continue;
    const nn = [(z2 - z1) / l * sign, 0, -(x2 - x1) / l * sign], win = windows && l > 1.8;
    // start each wall half a bay in, so windows sit in from the corners
    const bays = Math.max(1, Math.round(l / 2.5)) * 2.5, u0 = win ? 0 : -10, u1 = win ? bays : -10 - l;
    if (i === front) wallCol.kind += 12;
    const a = ch.v(x1, bottom, z1, nn, wallCol, u0, bottom), b = ch.v(x2, bottom, z2, nn, wallCol, u1, bottom), c = ch.v(x2, eave, z2, nn, wallCol, u1, eave), d = ch.v(x1, eave, z1, nn, wallCol, u0, eave);
    ch.tris(a, b, c, a, c, d); u += l; if (i === front) wallCol.kind -= 12;
  }
  const [bx0, bz0, bx1, bz1] = bounds(p), cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  if (roof === 1 || roof === 3) { // pointed, and gables simplified to a hip
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; ch.tri([p[i * 2], eave, p[i * 2 + 1]], [p[j * 2], eave, p[j * 2 + 1]], [cx, top, cz], roofCol); }
  } else if (roof === 2) {
    const ring = (t) => { const s = Math.cos(t * Math.PI / 2), y = eave + (top - eave) * Math.sin(t * Math.PI / 2); return (i) => [cx + (p[i * 2] - cx) * s, y, cz + (p[i * 2 + 1] - cz) * s]; };
    for (let r = 0; r < 4; r++) { const A = ring(r / 4), B = ring((r + 1) / 4); for (let i = 0; i < n; i++) { const j = (i + 1) % n; ch.tri(A(i), A(j), B(j), roofCol); if (r < 3) ch.tri(A(i), B(j), B(i), roofCol); } }
  } else {
    const o = ch.n, y = roof ? (eave + top) / 2 : top; for (let i = 0; i < n; i++) ch.v(p[i * 2], y, p[i * 2 + 1], [0, 1, 0], roofCol, -10 - (p[i * 2] - bx0), p[i * 2 + 1] - bz0);
    for (const t of triangulate(p)) ch.tris(o + t[0], o + t[1], o + t[2]);
  }
}

// The wall that faces the street: near a road, and looking at it.
function streetSide(p, roadsIn) {
  const sign = areaOf(p) > 0 ? 1 : -1, n = p.length / 2; let best = 15, hit = -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz); if (l < 3.4 || l > 16) continue;
    const mx = p[i * 2] + dx / 2, mz = p[i * 2 + 1] + dz / 2, nx = dz / l * sign, nz = -dx / l * sign;
    for (const s of roadsIn(mx + nx * 8, mz + nz * 8)) {
      const ex = s[2] - s[0], ez = s[3] - s[1], e = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((mx - s[0]) * ex + (mz - s[1]) * ez) / e)), qx = s[0] + ex * t - mx, qz = s[1] + ez * t - mz, d = Math.hypot(qx, qz);
      if ((qx * nx + qz * nz) / (d || 1) < .8) continue; const score = d - s[4] / 2 - l * .25; if (score < best) { best = score; hit = i; }
    }
  }
  return hit;
}
// What makes a house a house: a cornice along the top and, on Victorians, bay windows. Drawn only when near.
function addTrim(ch, p, i, eave, wall, bays) {
  const n = p.length / 2, j = (i + 1) % n, sign = areaOf(p) > 0 ? 1 : -1, x1 = p[i * 2], z1 = p[i * 2 + 1], l = Math.hypot(p[j * 2] - x1, p[j * 2 + 1] - z1), ux = (p[j * 2] - x1) / l, uz = (p[j * 2 + 1] - z1) / l, nx = uz * sign, nz = -ux * sign;
  const at = (a, out) => [x1 + ux * a + nx * out, z1 + uz * a + nz * out], pale = Object.assign(wall.clone().lerp(WHITE, .55), { kind: 25.5 });
  const face = (A, B, y0, y1, col, u0 = -10, u1 = -10) => { const dx = B[0] - A[0], dz = B[1] - A[1], d = Math.hypot(dx, dz) || 1, nn = [dz / d * sign, 0, -dx / d * sign], a = ch.v(A[0], y0, A[1], nn, col, u0, y0), b = ch.v(B[0], y0, B[1], nn, col, u1, y0), c = ch.v(B[0], y1, B[1], nn, col, u1, y1), e = ch.v(A[0], y1, A[1], nn, col, u0, y1); ch.tris(a, b, c, a, c, e); };
  const lid = (q, y, up, col) => { const o = q.map(([x, z]) => ch.v(x, y, z, [0, up, 0], col)); for (let k = 2; k < o.length; k++) ch.tris(o[0], o[k - 1], o[k]); };
  const A = at(-.05, .42), B = at(l + .05, .42), a0 = at(-.05, 0), b0 = at(l + .05, 0);
  face(A, B, eave - .55, eave + .12, pale); face(a0, A, eave - .55, eave + .12, pale); face(B, b0, eave - .55, eave + .12, pale); lid([a0, A, B, b0], eave + .12, 1, pale); lid([a0, A, B, b0], eave - .55, -1, pale);
  const top = eave - .8, low = 3.15; if (!bays || top - low < 2.4) return;
  const many = l > 8.6 ? 2 : 1, w = Math.min(2.9, l / many - .7); if (w < 1.9) return;
  for (let k = 0; k < many; k++) {
    const m = l * (k + .5) / many, q = [at(m - w / 2, 0), at(m - w / 2 + .5, .85), at(m + w / 2 - .5, .85), at(m + w / 2, 0)];
    face(q[0], q[1], low, top, wall); face(q[1], q[2], low, top, wall, 0, 2.5); face(q[2], q[3], low, top, wall); lid(q, top, 1, pale); lid(q, low, -1, pale);
  }
}
const WHITE = new THREE.Color('#fffaf0');

// The ground a model stands on: the tight outline round its corners. A bridge only touches down at its towers, so each gets its own.
function feet(r) {
  const groups = new Map();
  for (const [pos] of r.m) for (let i = 0; i < pos.length; i += 3) { if (r.wrap && pos[i + 1] > 150) continue; const k = r.wrap ? Math.round(pos[i + 2] / 1500) : 0, g = groups.get(k); g ? g.push([pos[i] / 10, pos[i + 2] / 10]) : groups.set(k, [[pos[i] / 10, pos[i + 2] / 10]]); }
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return [...groups.values()].filter((g) => g.length > 2).map((g) => { g.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(g), ...half(g.reverse())].flat(); }).filter((h) => h.length > 5);
}

export async function loadCity(plan, onProgress) {
  let [raw, looks] = await Promise.all([plan.file, plan.looks].map(async (f) => f && (await fetch(`data/${f}.json`)).json()));
  garages.value = plan.garages ?? 0;
  onProgress?.(.4); await new Promise((r) => setTimeout(r));
  const sc = (a) => a.map((v) => v / 10);
  const group = new THREE.Group();
  const marks = new Map(raw.landmarks.map((l) => [l.id, l.name]));

  // Ground
  const roads = raw.roads.map(([w, ...p]) => ({ w: w / 10, p: sc(p) }));
  const parks = raw.parks.map(sc).map((p) => ({ p, b: bounds(p) })), islands = raw.islands.map(sc).map((p) => ({ p, b: bounds(p) })), water = raw.water.map(sc).map((p) => ({ p, b: bounds(p) }));
  const hills = raw.hills && makeHills(raw.hills);
  if (hills) { // the sea lies flat under everything, and the land is laid on top
    const sea = flatMesh([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], [0, 1, 2, 0, 2, 3], null, '#5cb6da', 'water', -10); sea.matrix.makeScale(12000, 1, 12000); group.add(sea);
    hills.area(raw.land.map(sc), 0); hills.area(parks.map((o) => o.p), 1); hills.area(water.map((o) => o.p), 2); hills.area(islands.map((o) => o.p), 3); hills.area(raw.piers.map(sc), 4);
    onProgress?.(.55); await new Promise((r) => setTimeout(r));
    for (const [extra, kind] of [[2.6, 5], [0, 6]]) hills.strip(strips(roads, extra, '#fff', 'x', 0).geometry, kind);
    group.add(...hills.meshes(hillMaterial()));
  } else {
    const base = flatMesh([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], [0, 1, 2, 0, 2, 3], null, '#c3d69b', 'grass', -10); base.matrix.makeScale(9000, 1, 9000);
    group.add(base,
      polys(parks.map((o) => o.p), '#8fcf6a', 'park', -9), polys(water.map((o) => o.p), '#5cc3e6', 'water', -8), polys(islands.map((o) => o.p), '#8fcf6a', 'park', -7),
      strips(roads, 3.2, '#e9dfcc', 'walk', -6), strips(roads, 0, '#7d8494', 'road', -5));
  }
  const ground = hills?.ground ?? (() => 0);

  const grid = new Map(), roadGrid = new Map();
  const put = (g, x0, z0, x1, z1, v) => { for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) { const k = key(i, j), a = g.get(k); a ? a.push(v) : g.set(k, [v]); } };
  for (const { w, p } of roads) for (let i = 2; i < p.length; i += 2) { const s = [p[i - 2], p[i - 1], p[i], p[i + 1], w]; put(roadGrid, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s); }
  const roadsIn = (x, z) => roadGrid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? [];

  // Buildings
  const chunks = new Map(), trims = new Map(), list = [];
  for (const r of raw.buildings) {
    const outlines = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, h = 0, vol = 0;
    const blocks = (r.b ?? []).map((k) => { const b = [k[0] / 10, k[1] / 10, k[2], k[3] / 10, k[4], k[5]]; const p = k.slice(6); if (raw.steps) for (let i = 2; i < p.length; i++) p[i] += p[i - 2]; b.p = sc(p); return b; });
    for (const k of blocks) { outlines.push(k.p); const b = bounds(k.p); x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); h = Math.max(h, k[1]); vol += Math.abs(areaOf(k.p)) * (k[1] - k[0]); }
    for (const [pos] of r.m ?? []) for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i] / 10); x1 = Math.max(x1, pos[i] / 10); z0 = Math.min(z0, pos[i + 2] / 10); z1 = Math.max(z1, pos[i + 2] / 10); h = Math.max(h, pos[i + 1] / 10); }
    if (r.m) { vol += (x1 - x0) * (z1 - z0) * h * .4; outlines.push(...feet(r)); }
    const long = Math.max(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    vol = Math.min(vol, (x1 - x0) * (z1 - z0) * h); // stacked and overlapping blocks count once
    const ck = key(Math.floor(cx / CHUNK), Math.floor(cz / CHUNK));
    if (!chunks.has(ck)) { chunks.set(ck, new Chunk()); trims.set(ck, new Chunk()); }
    const ch = chunks.get(ck), mark = marks.get(r.id), look = r.l ?? looks[r.id], trim = trims.get(ck);
    // look: kind, colour, roof kind, roof colour, in hex
    const paint = (i, color) => Object.assign(new THREE.Color(color ?? '#' + look.slice(i + 1, i + 7)), { kind: parseInt(look[i], 16) });
    const wall = paint(0), roof = mark && !r.l ? paint(7, '#eceae2') : paint(7); ch.ox = trim.ox = x0; ch.oz = trim.oz = z0; ch.oy = trim.oy = (r.y ?? 0) / 10;
    const start = ch.m, tstart = trim.m, one = blocks[0], area = vol / Math.max(1, h), victorian = wall.kind === 7;
    const house = blocks.length === 1 && !r.name && h > 5 && h < 17.5 && area < 420, front = house ? streetSide(one.p, roadsIn) : -1;
    if (front >= 0) addTrim(trim, one.p, front, one[2] ? one[1] - Math.max(one[3], .5) : one[1], wall, plan.garages && (victorian || (wall.kind === 5 && vol % 3 < 1.2)));
    for (const k of blocks) addBlock(ch, k, k[4] && !mark ? paint(0, k[4]) : wall, roof, r.id !== 'w766761337' && !(mark && k[1] - k[0] < 4), front);
    for (const [pos, ix, color] of r.m ?? []) { const own = color && Object.assign(new THREE.Color(color), { kind: 25.5 }); for (let i = 0; i < ix.length; i += 3) {
      const t = [0, 1, 2].map((j) => [pos[ix[i + j] * 3] / 10, Math.max(color ? -3 : 0, pos[ix[i + j] * 3 + 1] / 10), pos[ix[i + j] * 3 + 2] / 10]);
      const flat = Math.abs((t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2])) > .5;
      ch.tri(...t, own ?? (flat && !mark ? roof : wall));
    } }
    list.push({ id: r.id, kind: wall.kind, y: ch.oy, wrap: r.wrap, tstart, tcount: trim.m - tstart, name: mark ?? r.name, mark: !!mark, outlines, x0, z0, x1, z1, cx, cz, h, vol, size: r.size ?? feel(vol, long, h), ck, start, count: ch.m - start, alive: true });
  }
  onProgress?.(.8); await new Promise((r) => setTimeout(r));
  const mat = cityMaterial(true);
  for (const set of [chunks, trims]) for (const [k, ch] of set) {
    if (!ch.m) { set.delete(k); continue; } const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(ch.pos.slice(0, ch.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(ch.nor.slice(0, ch.n * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(ch.col.slice(0, ch.n * 4), 4, true));
    g.setAttribute('wall', new THREE.BufferAttribute(ch.wall.slice(0, ch.n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(ch.idx.slice(0, ch.m), 1));
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; if (set === trims) { g.computeBoundingSphere(); m.trim = true; } group.add(m); set.set(k, m);
  }

  // Lookups
  for (const b of list) put(grid, b.x0, b.z0, b.x1, b.z1, b);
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
  const inLake = within(water), inIsland = within(islands), inPark = within(parks);

  // Trees
  const trees = [], treeGrid = new Map();
  for (let i = 0; i < raw.trees.length; i += 3) {
    const x = raw.trees[i] / 10, z = raw.trees[i + 1] / 10, tall = Math.max(2.5, raw.trees[i + 2] / 10);
    const basin = !hills && x < -2900 && x > -4600 && z > -420; // the cherry trees around the Tidal Basin
    const kind = raw.treeKinds?.[i / 3]; if (!basin && i % 9 === 0 && kind !== 'p') continue; // real trees, a third of them left out and the rest pruned, so the streets stay open
    const h = tall * (basin ? .85 : .78), t = { x, z, y: ground(x, z), h, i: trees.length, kind, pink: kind ? kind === 'c' : basin || i % 27 === 0, alive: true, size: feel(h * h * h * .12, h * .55, h), vol: h * h * h * .12 };
    trees.push(t); const k = key(Math.floor(x / 100), Math.floor(z / 100)), a = treeGrid.get(k); a ? a.push(t) : treeGrid.set(k, [t]);
  }

  const shops = []; for (let i = 0; i < raw.shops.length; i += 3) shops.push({ x: raw.shops[i] / 10, z: raw.shops[i + 1] / 10, kind: raw.shopKinds[raw.shops[i + 2]] });

  const { credit, streets, hoods, box } = raw, corners = Array.from({ length: raw.corners.length / 4 }, (_, i) => raw.corners.slice(i * 4, i * 4 + 4)), landmarks = raw.landmarks.map((l) => list.find((b) => b.id === l.id)); raw = looks = null; // the file is big: let it go
  return {
    group, chunks, trims, buildings: list, near, plan, hills, ground, rest: hills?.rest ?? (() => 0), buildingAt, inPark, inWater: (x, z) => (inLake(x, z) && !inIsland(x, z)) || (!!hills && ground(x, z) < .7), roadsIn, trees, treeGrid, shops, credit, streets, hoods, corners,
    box, landmarks,
    // Take a building off the map and hand back its triangles, centred on its own middle.
    lift(b) {
      b.alive = false; const runs = [[chunks.get(b.ck), b.start, b.count], [trims.get(b.ck), b.tstart, b.tcount]].filter((r) => r[2]), n = b.count + b.tcount;
      const out = { pos: new Float32Array(n * 3), nor: new Int8Array(n * 4), col: new Uint8Array(n * 4), wall: new Float32Array(n * 2), n }; let i = 0;
      for (const [{ geometry: g }, start, count] of runs) {
        const ix = g.index.array, P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.color.array, W = g.attributes.wall.array;
        for (let q = 0; q < count; q++, i++) {
          const v = ix[start + q]; out.pos[i * 3] = P[v * 3] - b.cx; out.pos[i * 3 + 1] = P[v * 3 + 1] - b.y - b.h / 2; out.pos[i * 3 + 2] = P[v * 3 + 2] - b.cz;
          for (let j = 0; j < 4; j++) { out.nor[i * 4 + j] = N[v * 4 + j]; out.col[i * 4 + j] = K[v * 4 + j]; }
          out.wall[i * 2] = W[v * 2]; out.wall[i * 2 + 1] = W[v * 2 + 1];
        }
        ix.fill(ix[start], start, start + count); g.index.addUpdateRange(start, count); g.index.needsUpdate = true;
      }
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
