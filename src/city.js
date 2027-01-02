// The static world: ground, buildings and trees.
import * as THREE from 'three';
import { feel } from './props.js';
import { makeHills } from './hills.js';
import { quays, gables } from './canal.js';
import { finish, WORLD_NORMAL } from './light.js';
import { STRIDE } from './crowd.js';
import { nightLife } from './glow.js';
import { HAND } from './marks.js';
import { load, mediaUrl } from './data.js';
import { openCity } from './pack.js';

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

// ---------- Ground: land, park, water, island, pier, pavement and street, in one material ----------

const TONES = ['#8d9468', '#566b35', '#25505f', '#566b35', '#8f806a', '#a59d8f', '#686764', '#686764'];
export const gap = { value: 8e-4 }; // how much nearer each layer of ground is drawn than the one below. tools/check-ground.cjs changes it
function groundMaterial(land, kerb) { // kerb: how wide the pavement is
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { kerb: { value: kerb }, lawn: { value: land === '#8a7f74' ? .13 : 0 }, gap, photos, tones: { value: [land, ...TONES.slice(1)].map((c) => new THREE.Color(c)) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lane; attribute vec4 tone; uniform float gap; varying vec2 vP, vLane; varying vec3 vUp; flat varying float vKind, vHalf; const float LAYER[8] = float[8](1., 2., 3., 4., 2., 4., 5., 6.);')
      .replace('#include <project_vertex>', `#include <project_vertex>
        bool web = tone.w < 0.; vec3 away = web ? vec3(position.x, position.y - cameraPosition.y, position.z) : position - cameraPosition; vP = web ? cameraPosition.xz + position.xz : position.xz; vLane = lane; vUp = tone.yzw; vKind = abs(tone.x); vHalf = tone.w;
        // Each layer is drawn a touch nearer the eye than the one below, along the same line of sight, so nothing moves on screen. The plain under everything is a touch further.
        // Distances are taken from the camera first: this far from the map's middle, a graphics chip rounds to a quarter of a millimetre.
        mvPosition = vec4(mat3(viewMatrix) * away * (web ? 1.004 : 1. - LAYER[int(vKind + .5)] * gap), 1.); gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP, vLane; varying vec3 vUp; flat varying float vKind, vHalf; uniform float kerb, lawn; uniform sampler2DArray photos; uniform vec3 tones[8];');
    finish(s, `
      int kind = int(vKind + .5); vec3 up = normalize(vec3(-vUp.x, 1., -vUp.y)), base = tones[kind]; float w = fwidth(vRay.x) + fwidth(vRay.z);
      if (kind == 2) { // water: ripples that tip the sky's reflection about
        vec2 a = vP * .035 + vec2(time * .006, time * .004), b = vP * .11 - vec2(time * .011, -time * .007), e = vP * .46 + vec2(-time * .03, time * .02); vec4 q = texture2D(uNoise, a) + texture2D(uNoise, b) + texture2D(uNoise, e) * smoothstep(3., .3, w) - 1.5;
        vec3 n = normalize(vec3(q.x * .11, 1., q.y * .11)); float far = smoothstep(.5, 12., w); n = normalize(mix(n, vec3(0., 1., 0.), far * .6));
        vec3 v = normalize(vRay), r = reflect(v, n); r.y = abs(r.y); float f = .03 + .97 * pow(1. - max(dot(-v, n), 0.), 5.), s = sunlit(vec3(0., 1., 0.));
        outgoingLight = mix(base * (ambHigh * .7 + sunCol * .5 * s), skyAt(r), min(f, .75)) + sunCol * s * pow(max(dot(r, sunDir), 0.), mix(260., 60., far)) * 1.6;
      } else { // a photo at three sizes at once, so you never see it repeat
        bool grass = kind < 4 && (kind != 0 || base.g > base.r * 1.02), road = kind > 5; float layer = road ? 11. : grass ? 13. : 12., size = road ? 4. : grass ? 2.2 : 3.1;
        vec2 p = vP / size; vec3 g = texture(photos, vec3(p, layer)).rgb * 2., g2 = rich > .5 ? texture(photos, vec3(p * .137 + .3, layer)).rgb * 2. : vec3(1.); float fine = smoothstep(.02, .004, w) * rich;
        if (fine > 0.) g *= mix(vec3(1.), texture(photos, vec3(p * 5.3 + .2, layer)).rgb * 2., fine * .8);
        g *= mix(vec3(1.), g2, road ? .35 : .5); base *= g * g; float n = texture2D(uNoise, vP * .019).r + texture2D(uNoise, vP * .0043).g; base *= 1. + (n - 1.) * (grass ? .5 : .16); if (grass) base.r *= 1. + (n - 1.) * .5;
        if (kind == 0 && !grass) { // the ground between buildings: worn concrete, with yards gone green
          float soft = .3 * smoothstep(.04, .5, w), k = smoothstep(.5 + lawn - soft, .6 + lawn + soft, texture2D(uNoise, vP * .0127).b + (texture2D(uNoise, vP * .11).a - .5) * .25); vec3 lawn = texture(photos, vec3(vP / 2.2, 13.)).rgb * 2.; base = mix(base, tones[1] * lawn * mix(vec3(1.), lawn, .6) * 1.1, k); }
        float h = dot(g, vec3(.333)) * (grass ? .02 : .004); vec2 shineOf = vec2(0.);
        float e = vHalf - abs(vLane.x);
        if (kind == 5) { float in_ = kerb - e; if (in_ > -.3) base = mix(base, vec3(.52, .5, .47), smoothstep(-.3 - w, -.3 + w, in_) * .8); } // the kerb stone
        if (kind == 6) { base *= 1. - .35 * smoothstep(.5, .05, e) ; // the gutter, then oil down the middle of each lane
          if (vHalf > 4.6 && w < .6) { float lane = abs(abs(vLane.x) - (vHalf - 2.2) * .5); base *= 1. - .13 * smoothstep(.9, .1, lane); float t = .055 + w * .5; base = mix(base, vec3(.62), smoothstep(t + w, t, abs(e - 2.25)) * step(.35, fract(vLane.y / 6.1)) * .6 * smoothstep(.6, .2, w)); } }
        if (kind == 7) base = mix(base, vec3(.66, .65, .62) * (.7 + .5 * n * .5), smoothstep(.2 - w, .2 + w, abs(fract(vLane.x / 1.25) - .5)) * (.55 + .45 * smoothstep(.34, .6, texture2D(uNoise, vP * .41).g))); // a crossing
        if (kind == 5 || kind == 4) { vec2 j = abs(fract(vP / 1.5) - .5); float line = smoothstep(.492, .497, max(j.x, j.y)) * smoothstep(.1, .015, w); base *= 1. - .45 * line; base *= .93 + .14 * fract(sin(dot(floor(vP / 1.5), vec2(12.9, 78.2))) * 43758.5); }
        if (kind == 6) { float wear = .55 + .45 * smoothstep(.35, .6, texture2D(uNoise, vP * .37).r); base = mix(base, vec3(.72, .5, .09), step(.45, fract(vLane.y / 7.)) * smoothstep(.075, .065, abs(vLane.x)) * step(.5, vLane.y) * wear); shineOf = vec2(.02, .35); }
        vec3 nn = w < .03 && rich > .5 ? relief(up, h * smoothstep(.03, .006, w)) : up; outgoingLight = lit(base, nn, up, shineOf, 0.);
      }`);
  };
  m.customProgramCacheKey = () => 'ground'; return m;
}
let noiseTex;
export function noise() {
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
// The flat land or sea under the whole map. It is a web of rings that travels with the camera, small triangles close by and big ones far off. One great square will not do: a graphics chip
// loses its place in a triangle that runs for kilometres past the camera, so up close the grass came flickering up through the pavement, with black specks where the light could not be worked out.
function plain(y, kind) {
  const g = new THREE.BufferGeometry(), N = 24, pos = [0, y, 0], idx = []; let n = 0;
  for (let r = .1; r < 14000; r *= 1.5, n++) for (let i = 0; i < N; i++) { const a = (i + n % 2 / 2) / N * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  for (let i = 0; i < N; i++) { idx.push(0, 1 + i, 1 + (i + 1) % N); for (let k = 0; k < n - 1; k++) { const a = 1 + k * N, b = a + N, j = (i + 1) % N; k % 2 ? idx.push(a + i, b + i, b + j, a + i, b + j, a + j) : idx.push(a + i, b + i, a + j, a + j, b + i, b + j); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const many = pos.length / 3; g.setAttribute('lane', new THREE.Float32BufferAttribute(new Float32Array(many * 2), 2));
  g.setAttribute('tone', new THREE.Float32BufferAttribute(Array.from({ length: many }, () => [kind, 0, 0, -1]).flat(), 4)); g.setIndex(idx); return g;
}
function strips(roads, extra) { // four corners to each stretch of street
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
  return { pos, idx, lane };
}

// Zebra crossings, on every arm of every junction of proper streets. The map does not list junctions, so find where streets cross.
function crossings(roads) {
  const grid = new Map(), all = [], pos = [], idx = [], lane = [], C = 60;
  for (const { w, p } of roads) for (let i = 2; i < p.length; i += 2) { const x = p[i - 2], z = p[i - 1], l = Math.hypot(p[i] - x, p[i + 1] - z); if (l < 1) continue; const s = { w, x, z, dx: (p[i] - x) / l, dz: (p[i + 1] - z) / l, l, p, seen: 0 }; all.push(s);
    for (let q = 0; q <= l + C; q += C * .5) { const t = Math.min(l, q), k = key(Math.floor((x + s.dx * t) / C), Math.floor((z + s.dz * t) / C)); let g = grid.get(k); if (!g) grid.set(k, (g = new Set())); g.add(s); } }
  for (const s of all) { if (s.w < 7.5) continue; const hits = [], met = new Set();
    for (let q = 0; q <= s.l + C; q += C * .5) { const t = Math.min(s.l, q), i = Math.floor((s.x + s.dx * t) / C), j = Math.floor((s.z + s.dz * t) / C);
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const o of grid.get(key(i + u, j + v)) ?? []) { if (o.p === s.p || met.has(o) || o.w < 5) continue; met.add(o); const sin = s.dx * o.dz - s.dz * o.dx; if (Math.abs(sin) < .5) continue;
        const ex = o.x - s.x, ez = o.z - s.z, a = (ex * o.dz - ez * o.dx) / sin, b = (ex * s.dz - ez * s.dx) / sin; if (a > -2 && a < s.l + 2 && b > -2 && b < o.l + 2) hits.push([a, o.w / 2 / Math.abs(sin)]); } }
    hits.sort((a, b) => a[0] - b[0]); const at = []; for (const h of hits) { const e = at.at(-1); if (e && h[0] - e[0] < 9) e[1] = Math.max(e[1], h[1] + h[0] - e[0]); else at.push([...h]); }
    at.forEach(([a, off], i) => { for (const d of [-1, 1]) { const q0 = a + d * (off + 1), q1 = a + d * (off + 3.8), stop = d < 0 ? (at[i - 1]?.[0] ?? -14) + 14 : (at[i + 1]?.[0] ?? s.l + 14) - 14; if (d < 0 ? q1 < Math.max(0, stop) : q1 > Math.min(s.l, stop)) continue;
      const o = pos.length / 3, h = s.w / 2 - .35; for (const q of [Math.min(q0, q1), Math.max(q0, q1)]) { pos.push(s.x + s.dx * q - s.dz * h, 0, s.z + s.dz * q + s.dx * h, s.x + s.dx * q + s.dz * h, 0, s.z + s.dz * q - s.dx * h); lane.push(h, q, -h, q); } idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }); }
  return { pos, idx, lane };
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
const SWAY = `
  #ifdef USE_INSTANCING
  if (wall.x < -3.5) { float a = instanceMatrix[3].x * .11 + instanceMatrix[3].z * .07, g = transformed.y * transformed.y * (.014 + .01 * sin(time * .37 + a)); transformed.x += g * sin(time * 1.5 + a * 9. + transformed.y * 2.) + .004 * sin(time * 4.7 + transformed.z * 21. + a); transformed.z += g * cos(time * 1.17 + a * 7.); }
  #endif
`;
export async function loadPhotos() { // walls.webp is a stack of square photos
  const img = await new THREE.ImageLoader().loadAsync(mediaUrl('walls.webp')), n = img.width, k = img.height / n, c = document.createElement('canvas'); c.width = n; c.height = img.height;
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
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wall; varying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = wall; vClear = 1.;${leafy ? CLEAR + SWAY : ''} ${cut ? 'vQ = (modelMatrix * vec4(position, 1.)).xyz;' : 'vQ = vec3(0.);'}`);
    if (!cut && !leafy) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + STRIDE.pars).replace('#include <begin_vertex>', '#include <begin_vertex>' + STRIDE.move);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying vec3 vQ; varying float vClear; uniform vec4 see; uniform sampler2D atlas; uniform sampler2D leaves; uniform sampler2DArray photos; uniform float garages;\nconst float SIZE[12] = float[12](2., 2.6, 2.6, 3.2, 2.6, 4., 5., 4., 4.5, 4., 4., 5.);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vW.x < -3.5) normal = normalize(vNormal);')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${cut ? `vec3 toBall = see.xyz - cameraPosition; float along = dot(vQ - cameraPosition, toBall) / dot(toBall, toBall);
        if (along > 0. && along < .97) { float off = length(vQ - cameraPosition - toBall * along) / see.w;
          if (fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) > smoothstep(1.02, 1.75, off)) discard; }` : ''}
        ${leafy ? `vec2 at = vec2(-vW.x - 4., vW.y); vec4 leaf = texture2D(leaves, at);
        if (vW.x < -3.5 && vW.x > -9.) { if (vClear < 1. && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584)))) >= vClear) discard;
          float far = max(0., log2(max(length(dFdx(at)), length(dFdy(at))) * 2048.)); // leaves thin out as they shrink, so ask less of them
          if (leaf.a * (1. + far * .3) < .45) discard; diffuseColor.rgb *= leaf.rgb * vec3(.74, .8, .78); }` : ''}
        ${cut ? '' : `vec3 pic = texture2D(atlas, vec2(-vW.x - 2., vW.y)).rgb;
        if (vW.x < -1.5 && vW.x > -3.5) diffuseColor.rgb = mix(vec3(dot(pic, vec3(.3, .59, .11))), pic, 1.25) * 1.25 + .012; // a little brighter, to sit with the rest`}
        float pane_ = 0., bumpOf = 0., home = 0.;
        #ifdef USE_COLOR_ALPHA
        float kind = floor(vColor.a * 25.5 + .5); bool front = kind > 11.5 && kind < 23.5; if (front) kind -= 12.; vec2 spot = vW.x < -9. ? vec2(-vW.x - 10., vW.y) : vW;
        vec3 grain = texture(photos, vec3(spot.x, -spot.y, 0.) / vec3(vec2(SIZE[int(min(kind, 11.))]), 1.) + vec3(0., 0., kind > 10.5 ? 6. : kind)).rgb * 2.;
        if (kind < 11.5 && (vW.x >= 0. || vW.x < -9.)) { bumpOf = dot(grain, vec3(.333)); if (rich > .5) { float layer = kind > 10.5 ? 6. : kind, size = SIZE[int(min(kind, 11.))]; bool roof_ = vW.x < -9.; float far = smoothstep(.01, .12, fwidth(spot.x) + fwidth(spot.y));
          vec3 wide = texture(photos, vec3(spot.yx / size * .173 + .37, layer)).rgb * 2.; diffuseColor.rgb *= mix(grain * grain, vec3(1.), far * .55) * mix(vec3(1.), wide, roof_ ? .7 : .35); // the same photo again, much larger, so the eye finds no grid
          vec4 wear = texture2D(uNoise, spot * vec2(.031, roof_ ? .027 : .011) + vColor.rg * 7.), spots = texture2D(uNoise, spot * .0071 + vColor.gb * 3.); diffuseColor.rgb *= 1. + (wear.r * .6 + spots.g * .5 - .55) * (roof_ ? .55 : .3); } else diffuseColor.rgb *= grain * grain; }
        if (vW.x >= 0.) {
          vec2 c = vW / vec2(2.5, 3.2), g = fract(c) - vec2(.5, .55), f = abs(g), id = floor(c); float px = max(fwidth(c.x), fwidth(c.y)), near = smoothstep(.9, .3, px);
          bool glass = kind > 10.5, stone = kind > 1.5 && kind < 4.5; // offices, then the grand stone ones with tall windows, then houses
          vec2 half_ = glass ? vec2(.46, .36) : stone ? vec2(.19, .33) : vec2(.2, .28);
          float win = smoothstep(half_.x + px, half_.x - px, f.x) * smoothstep(half_.y + px, half_.y - px, f.y);
          float frame = smoothstep(half_.x + .035 + px, half_.x + .035 - px, f.x) * smoothstep(half_.y + .03 + px, half_.y + .03 - px, f.y) - win;
          float lintel = glass ? 0. : smoothstep(half_.x + .1 + px, half_.x + .1 - px, f.x) * smoothstep(.035 + px, .035 - px, abs(f.y - half_.y - .055));
          float bars = glass ? 0. : max(smoothstep(.012 + px, .012 - px, abs(g.y - .02)), smoothstep(.01 + px, .01 - px, f.x)) * smoothstep(.1, .02, px);
          float luck = fract(sin(dot(id, vec2(12.9, 78.2)) + dot(floor(vColor.rgb * 255. + .5), vec3(.31, .57, .11))) * 43758.5);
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
          diffuseColor.rgb *= .72 + .28 * smoothstep(0., 2.5, vW.y); home = (glass ? step(.78, luck) : step(.7, fract(luck * 5.7))) * win * (.5 + .7 * fract(luck * 11.)); home = mix(half_.x * half_.y * .9, home, smoothstep(1.3, .4, px)); pane_ = win * near * (front && vW.y < 2.75 && g.y > 1. ? 0. : 1.);
        }
        #endif`);
    finish(s, `vec3 wn = ${WORLD_NORMAL}, flatN = wn; vec2 gloss = vec2(0.); float leafLight = 0.;
      #ifdef USE_COLOR_ALPHA
      if (bumpOf > 0. && rich > .5) { float w = length(fwidth(vRay)); if (w < .05) wn = relief(wn, bumpOf * .012 * smoothstep(.05, .01, w)); }
      if (pane_ > 0.) gloss = vec2(kind > 10.5 ? .3 : .16, pane_);
      #endif
      ${cut ? '' : 'if (vW.x < -1.5 && vW.x > -3.5) gloss = vec2(.035, .7);'}
      ${leafy ? 'if (vW.x < -3.5 && vW.x > -9.) { leafLight = .8; flatN = sunDir * 2.; }' : ''}
      outgoingLight = lit(diffuseColor.rgb, wn, flatN, gloss, leafLight);
      #ifdef USE_COLOR_ALPHA
      outgoingLight = mix(outgoingLight, vec3(1.7, .74, .2), home * smoothstep(.3, 1., dusk) * .7); // lights come on at home
      #endif`);
  };
  m.customProgramCacheKey = () => 'city' + !!cut + !!leafy;
  return m;
}

// What casts a shadow where leaves are see-through.
export function leafDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { s.uniforms.leaves = leaves;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 wall; varying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = wall;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform sampler2D leaves;').replace('#include <map_fragment>', 'if (vW.x < -3.5 && vW.x > -9. && texture2D(leaves, vec2(-vW.x - 4., vW.y)).a < .35) discard;');
  }; return m;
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
  tri(a, b, c, col, windows) { // flat, double sided
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((k) => k / l * (n[1] < -1e-6 ? -1 : 1));
    const at = (p) => Math.abs(n[1]) > .7 ? [p[0] - this.ox, p[2] - this.oz] : [Math.abs(n[2]) > Math.abs(n[0]) ? p[0] - this.ox : p[2] - this.oz, p[1]];
    const P = [a, b, c].map(at), wide = (i) => Math.max(...P.map((p) => p[i])) - Math.min(...P.map((p) => p[i])), win = windows && Math.abs(n[1]) < .1 && wide(0) > 5 && wide(1) > 5.5; // only walls big enough to have some
    [a, b, c].forEach((p, i) => { const [u, w] = P[i]; this.tris(this.v(...p, n, col, win ? Math.max(0, u) : -10 - Math.max(0, u), w)); });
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
  if (roof === 3 && n === 4) { // a true gable, its ridge along the longer way
    const P = (i) => [p[(i % 4) * 2], p[(i % 4) * 2 + 1]], side = (i) => Math.hypot(P(i + 1)[0] - P(i)[0], P(i + 1)[1] - P(i)[1]), s = side(0) + side(2) < side(1) + side(3) ? 0 : 1, [A, B, C, D] = [P(s), P(s + 1), P(s + 2), P(s + 3)], E = [(A[0] + B[0]) / 2, top, (A[1] + B[1]) / 2], F = [(C[0] + D[0]) / 2, top, (C[1] + D[1]) / 2], at = (q) => [q[0], eave, q[1]];
    ch.tri(at(A), at(B), E, wallCol); ch.tri(at(C), at(D), F, wallCol); ch.tri(at(B), at(C), F, roofCol); ch.tri(at(B), F, E, roofCol); ch.tri(at(D), at(A), E, roofCol); ch.tri(at(D), E, F, roofCol);
  } else if (roof === 1 || roof === 3) { // pointed, and gables simplified to a hip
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
  let raw = openCity(await load(plan.file));
  garages.value = plan.garages ?? 0;
  onProgress?.(.4); await new Promise((r) => setTimeout(r));
  const sc = (a) => Array.from(a, (v) => v / 10);
  const group = new THREE.Group();
  const marks = new Map(raw.landmarks.map((l) => [l.id, l.name])), sized = new Map(raw.landmarks.map((l) => [l.id, l.size]));

  // Ground
  const roads = raw.roads.map(([w, ...p]) => ({ w: w / 10, p: sc(p) }));
  const parks = raw.parks.map(sc).map((p) => ({ p, b: bounds(p) })), islands = raw.islands.map(sc).map((p) => ({ p, b: bounds(p) })), water = raw.water.map(sc).map((p) => ({ p, b: bounds(p) }));
  const canals = raw.canals, unroll = (q) => { const p = []; for (let i = 0, x = 0, z = 0; i < q.length; i += 2) p.push((x += q[i]) / 10, (z += q[i + 1]) / 10); return p; }, deep = (canals?.deep ?? 0) / 10; if (canals) for (const q of canals.pools) { const p = unroll(q); water.push({ p, b: bounds(p) }); } // sunken water, in pieces
  const hills = raw.hills && makeHills(raw.hills), [bx, bz, ex, ez] = raw.box, paint = hills ?? makeHills({ x: bx - 200, z: bz - 200, cell: 32, nx: Math.ceil((ex - bx + 400) / 32) + 1, nz: Math.ceil((ez - bz + 400) / 32) + 1 });
  const floor = groundMaterial(hills ? '#827c70' : canals ? '#8a7f74' : '#68753f', hills || canals ? 2.6 : 3.2), under = new THREE.Mesh(plain(canals ? -deep : hills ? -.15 : 0, hills || canals ? 2 : 0), floor); under.frustumCulled = false; under.renderOrder = 2; group.add(under); // the sea, or open grass
  if (hills) paint.area(raw.land.map(sc), 0); if (canals) paint.area(canals.land.map(unroll), 0);
  paint.area(parks.map((o) => o.p), 1); if (!canals) paint.area(water.map((o) => o.p), 2); paint.area(islands.map((o) => o.p), 3); if (hills) paint.area(raw.piers.map(sc), 4);
  onProgress?.(.55); await new Promise((r) => setTimeout(r));
  for (const [extra, kind] of [[hills || canals ? 2.6 : 3.2, 5], [0, 6]]) paint.strip(strips(roads, extra), kind);
  paint.strip(crossings(roads), 7);
  group.add(...paint.meshes(floor));
  const near1 = new Map(); for (const o of water) for (let i = Math.floor(o.b[0] / 100); i <= Math.floor(o.b[2] / 100); i++) for (let j = Math.floor(o.b[1] / 100); j <= Math.floor(o.b[3] / 100); j++) { const k = key(i, j), a = near1.get(k); a ? a.push(o) : near1.set(k, [o]); }
  const inLake = (x, z) => !!near1.get(key(Math.floor(x / 100), Math.floor(z / 100)))?.some((o) => x > o.b[0] && x < o.b[2] && z > o.b[1] && z < o.b[3] && inPoly(o.p, x, z));
  const ground = hills?.ground ?? (canals ? (x, z) => (inLake(x, z) ? -deep : 0) : () => 0);
  // A ball going over the edge of a quay sinks as far as it is out over the water, so it rolls in and out of the canal without a jolt
  const rest = hills?.rest ?? (canals ? (x, z, r) => { let n = inLake(x, z) ? 1 : 0; const s = Math.max(.3, r * .7); for (let k = 0; k < 8; k++) if (inLake(x + Math.cos(k * .785) * s, z + Math.sin(k * .785) * s)) n++; return -deep * n / 9; } : () => 0);

  const grid = new Map(), roadGrid = new Map();
  const put = (g, x0, z0, x1, z1, v) => { for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) { const k = key(i, j), a = g.get(k); a ? a.push(v) : g.set(k, [v]); } };
  for (const { w, p } of roads) for (let i = 2; i < p.length; i += 2) { const s = [p[i - 2], p[i - 1], p[i], p[i + 1], w]; put(roadGrid, Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3]), s); }
  const roadsIn = (x, z) => roadGrid.get(key(Math.floor(x / GRID), Math.floor(z / GRID))) ?? [];

  // Buildings
  const chunks = new Map(), trims = new Map(), list = [];
  for (const r of raw.buildings) {
    const outlines = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, h = 0, vol = 0;
    const blocks = (r.b ?? []).map((k) => { const b = [k[0] / 10, k[1] / 10, k[2], k[3] / 10, k[4], k[5]]; b.p = sc(k.slice(6)); return b; });
    for (const k of blocks) { outlines.push(k.p); const b = bounds(k.p); x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); h = Math.max(h, k[1]); vol += Math.abs(areaOf(k.p)) * (k[1] - k[0]); }
    for (const [pos] of r.m ?? []) for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i] / 10); x1 = Math.max(x1, pos[i] / 10); z0 = Math.min(z0, pos[i + 2] / 10); z1 = Math.max(z1, pos[i + 2] / 10); h = Math.max(h, pos[i + 1] / 10); }
    if (r.m) { vol += (x1 - x0) * (z1 - z0) * h * .4; outlines.push(...feet(r)); }
    const long = Math.max(x1 - x0, z1 - z0); let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    vol = Math.min(vol, (x1 - x0) * (z1 - z0) * h); // stacked and overlapping blocks count once
    const ck = key(Math.floor(cx / CHUNK), Math.floor(cz / CHUNK));
    if (!chunks.has(ck)) { chunks.set(ck, new Chunk()); trims.set(ck, new Chunk()); }
    const ch = chunks.get(ck), mark = marks.get(r.id), look = r.l, trim = trims.get(ck);
    // look: kind, colour, roof kind, roof colour, in hex
    const paint = (i, color) => Object.assign(new THREE.Color(color ?? '#' + look.slice(i + 1, i + 7)), { kind: parseInt(look[i], 16) });
    const wall = paint(0), roof = mark && !hills ? paint(7, '#eceae2') : paint(7); ch.ox = trim.ox = x0; ch.oz = trim.oz = z0; ch.oy = trim.oy = (r.y ?? 0) / 10;
    const start = ch.m, tstart = trim.m, one = blocks[0], area = vol / Math.max(1, h), victorian = wall.kind === 7;
    const house = blocks.length === 1 && !r.name && h > 5 && h < 17.5 && area < 420, front = house ? streetSide(one.p, roadsIn) : -1;
    if (front >= 0 && plan.gables && cx * cx + cz * cz < plan.gables ** 2) gables(trim, one.p, front, one[2] ? one[1] - Math.max(one[3], .5) : one[1], wall, Math.abs(Math.round(cx * 3 + cz * 5)), areaOf(one.p) > 0 ? 1 : -1); else if (front >= 0) addTrim(trim, one.p, front, one[2] ? one[1] - Math.max(one[3], .5) : one[1], wall, plan.garages && (victorian || (wall.kind === 5 && vol % 3 < 1.2)));
    const spec = raw.bridges?.[r.id], made = spec ? HAND.bridge(ch, spec) : HAND[r.id]?.(ch, wall, r); if (made) { ({ h } = made); outlines.length = 0; outlines.push(...made.outlines); x0 = z0 = 1e9; x1 = z1 = -1e9; for (let i = start; i < ch.m; i++) { const v = ch.idx[i] * 3; x0 = Math.min(x0, ch.pos[v]); x1 = Math.max(x1, ch.pos[v]); z0 = Math.min(z0, ch.pos[v + 2]); z1 = Math.max(z1, ch.pos[v + 2]); } }
    for (const k of made ? [] : blocks) addBlock(ch, k, k[4] && !mark ? paint(0, k[4]) : wall, roof, r.id !== 'w766761337' && !(mark && k[1] - k[0] < 4), front);
    if (!mark && blocks.length && !one[2] && area > 130 && h > 6) { // things people put on flat roofs
      let s = Math.abs(Math.round(cx * 7 + cz * 13)) % 9973; const rnd = () => (s = (s * 7919 + 17) % 9973) / 9973, tall = blocks.reduce((a, k) => (k[1] > a[1] ? k : a)), [u0, v0, u1, v1] = bounds(tall.p), many = tall[2] ? 0 : Math.min(7, 1 + Math.floor((u1 - u0) * (v1 - v0) / 260));
      const grey = ['#a9a8a4', '#8f9190', '#c2bfb6', '#7d756b'].map((c) => Object.assign(new THREE.Color(c), { kind: 25.5 }));
      for (let i = 0; i < many; i++) { const w = 1.2 + rnd() * 2.2, d = 1.2 + rnd() * 1.6, t = i ? .8 + rnd() * 1.1 : 2.6, x = u0 + (u1 - u0) * (.15 + .7 * rnd()), z = v0 + (v1 - v0) * (.15 + .7 * rnd()); if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => inPoly(tall.p, x + a * w * .8, z + b * d * .8))) addBlock(trim, Object.assign([tall[1], tall[1] + t, 0, 0], { p: [x - w / 2, z - d / 2, x + w / 2, z - d / 2, x + w / 2, z + d / 2, x - w / 2, z + d / 2] }), grey[i % 4], grey[(i + 2) % 4], false); }
    }
    for (const [pos, ix, color] of made ? [] : r.m ?? []) { const own = color && Object.assign(new THREE.Color(color), { kind: 25.5 }); for (let i = 0; i < ix.length; i += 3) {
      const t = [0, 1, 2].map((j) => [pos[ix[i + j] * 3] / 10, Math.max(color ? -3 : 0, pos[ix[i + j] * 3 + 1] / 10), pos[ix[i + j] * 3 + 2] / 10]);
      const flat = Math.abs((t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2])) > .5;
      ch.tri(...t, own ?? (flat && !mark ? roof : wall), !color && !mark && r.id !== 'w766761337');
    } }
    if (made) { cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; ({ vol } = made); }
    list.push({ id: r.id, kind: wall.kind, y: ch.oy, wrap: made?.wrap ?? r.wrap, tstart, tcount: trim.m - tstart, name: mark ?? r.name, mark: !!mark, outlines, x0, z0, x1, z1, cx, cz, h, vol, size: sized.get(r.id) ?? made?.size ?? r.size ?? feel(vol, long, h), ck, start, count: ch.m - start, alive: true });
  }
  if (canals) quays(canals.quays, deep, (x, z) => { const ck = key(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); if (!chunks.has(ck)) { chunks.set(ck, new Chunk()); trims.set(ck, new Chunk()); } return [chunks.get(ck), trims.get(ck)]; });
  onProgress?.(.8); await new Promise((r) => setTimeout(r));
  const mat = cityMaterial(true);
  for (const set of [chunks, trims]) for (const [k, ch] of set) {
    if (!ch.m) { set.delete(k); continue; } const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(ch.pos.slice(0, ch.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(ch.nor.slice(0, ch.n * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(ch.col.slice(0, ch.n * 4), 4, true));
    g.setAttribute('wall', new THREE.BufferAttribute(ch.wall.slice(0, ch.n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(ch.idx.slice(0, ch.m), 1));
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.castShadow = true; if (set === trims) { g.computeBoundingSphere(); m.trim = true; } group.add(m); set.set(k, m);
  }

  // A bridge only touches the ground at its towers, but it should come up from anywhere along the deck. So once it can be taken, this is its outline.
  for (const b of list) if (b.wrap && b.outlines.length > 2 && Math.max(b.x1 - b.x0, b.z1 - b.z0) > 900) {
    const mid = b.outlines.map((o) => { let x = 0, z = 0; for (let i = 0; i < o.length; i += 2) { x += o[i]; z += o[i + 1]; } return [x * 2 / o.length, z * 2 / o.length]; }).sort((p, q) => p[1] - q[1] || p[0] - q[0]), A = mid[0], B = mid.at(-1), l = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = -(B[1] - A[1]) / l * 14, nz = (B[0] - A[0]) / l * 14;
    b.deck = { outlines: [[A[0] + nx, A[1] + nz, B[0] + nx, B[1] + nz, B[0] - nx, B[1] - nz, A[0] - nx, A[1] - nz]] };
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
  const inIsland = within(islands), inPark = within(parks);

  // Trees
  const trees = [], treeGrid = new Map();
  for (let i = 0; i < raw.trees.length; i += 3) {
    const x = raw.trees[i] / 10, z = raw.trees[i + 1] / 10, tall = Math.max(2.5, raw.trees[i + 2] / 10);
    const basin = !hills && x < -2900 && x > -4600 && z > -420; // the cherry trees around the Tidal Basin
    const kind = raw.treeKinds?.[i / 3]; if (!basin && i % 9 === 0 && kind !== 'p') continue; // real trees, a third of them left out and the rest pruned, so the streets stay open
    const h = tall * (basin ? .85 : .78), t = { x, z, y: ground(x, z), h, i: trees.length, kind, pink: kind ? kind === 'c' : basin || i % 27 === 0, alive: true, size: feel(h * h * h * .12, h * .55, h), vol: h * h * h * .12 };
    trees.push(t); const k = key(Math.floor(x / 100), Math.floor(z / 100)), a = treeGrid.get(k); a ? a.push(t) : treeGrid.set(k, [t]);
  }

  group.add(...nightLife(roads, ground, (x, z) => (inLake(x, z) && !inIsland(x, z)) || (!!hills && ground(x, z) < .7)));

  const shops = []; for (let i = 0; i < raw.shops.length; i += 3) shops.push({ x: raw.shops[i] / 10, z: raw.shops[i + 1] / 10, kind: raw.shopKinds[raw.shops[i + 2]] });

  const { credit, streets, hoods, box } = raw, corners = Array.from({ length: raw.corners.length / 4 }, (_, i) => raw.corners.slice(i * 4, i * 4 + 4)), landmarks = raw.landmarks.map((l) => list.find((b) => b.id === l.id)); raw = null; // the file is big: let it go
  return {
    group, chunks, trims, buildings: list, near, plan, hills, ground, rest, uneven: !!(hills || canals), buildingAt, inPark, inWater: (x, z) => (inLake(x, z) && !inIsland(x, z)) || (!!hills && ground(x, z) < .7), roadsIn, trees, treeGrid, shops, credit, streets, hoods, corners,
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
