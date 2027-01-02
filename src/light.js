// Sun, sky, shadows and haze. Every material in the game is finished here, so they all agree about the light.
// None of it is downloaded: it is worked out on the graphics chip.
import * as THREE from 'three';

export const SUN = new THREE.Vector3(-.62, .56, .46).normalize(); // mid-afternoon: low enough for long shadows
const col = (r, g, b) => ({ value: new THREE.Vector3(r, g, b) });
export const U = {
  sunDir: { value: SUN }, sunCol: col(2.55, 2.05, 1.46), ambHigh: col(.4, .54, .78), ambLow: col(.31, .27, .24), skyHigh: col(.09, .25, .6), skyLow: col(.46, .63, .82),
  nearMap: { value: null }, farMap: { value: null }, nearM: { value: new THREE.Matrix4() }, farM: { value: new THREE.Matrix4() },
  shade: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, y: near and far shadows on or off. z, w: how far to step off a surface before asking if it is in shadow
  time: { value: 0 }, dusk: { value: 0 }, ridge: { value: 1 }, rich: { value: 1 }, uNoise: { value: null },
};
// vRay runs from the eye to the surface, in world directions. Working from the eye keeps the sums exact when the ball is tiny and far from the map's middle.
const PARS = `
varying vec3 vRay; uniform vec3 sunDir, sunCol, ambHigh, ambLow, skyHigh, skyLow; uniform highp sampler2DShadow nearMap, farMap; uniform mat4 nearM, farM; uniform vec4 shade; uniform float time, dusk, rich; uniform sampler2D uNoise;
vec3 skyAt(vec3 d) { float h = max(d.y, 0.), s = max(dot(d, sunDir), 0.); vec3 low = mix(skyLow, vec3(.4, .4, .6), dusk * .9 * smoothstep(.7, -.6, dot(normalize(d.xz + 1e-4), normalize(sunDir.xz)))); return mix(low, skyHigh, pow(h, .55)) + mix(vec3(1., .78, .5), vec3(1.5, .62, .2), dusk) * (.2 * pow(s, 6.) * (1. - h * .6) + .35 * pow(s, 60.)); }
float dark(highp sampler2DShadow m, vec3 c, float texel) { c.z -= texel * .05; vec2 o = vec2(texel * .9, texel * .4);
  return (texture(m, c) + texture(m, c + vec3(o.x, o.y, 0.)) + texture(m, c + vec3(-o.y, o.x, 0.)) + texture(m, c + vec3(-o.x, -o.y, 0.)) + texture(m, c + vec3(o.y, -o.x, 0.))) * .2; }
float sunlit(vec3 n) { // 1 in the sun, 0 in shadow: a sharp map round the ball, and a wide one past that
  float s = 1., k = 0.; // whatever could shade a spot near the ball is in the sharp map too, so there the wide one need not be asked
  if (shade.x > 0.) { vec3 c = (nearM * vec4(vRay + n * shade.z, 1.)).xyz; vec2 e = abs(c.xy - .5); k = smoothstep(.5, .42, max(e.x, e.y)); if (k > 0. && c.z < 1.) s = mix(1., dark(nearMap, c, 1. / float(textureSize(nearMap, 0).x)), k); }
  if (shade.y > 0. && k < 1.) { vec3 c = (farM * vec4(vRay + n * shade.w, 1.)).xyz; vec2 e = abs(c.xy - .5); float f = smoothstep(.5, .44, max(e.x, e.y)) * (1. - k); if (f > 0. && c.z < 1.) s = min(s, mix(1., dark(farMap, c, 1. / float(textureSize(farMap, 0).x)), f)); }
  if (rich < .5) return s; vec2 g = (cameraPosition.xz + vRay.xz) * .00085 + vec2(time * .0011, time * .0006); return s * mix(1., smoothstep(.62, .46, texture2D(uNoise, g).r * .6 + texture2D(uNoise, g * 2.3).g * .4), .42); // clouds pass over
}
vec3 relief(vec3 n, float h) { // tilt a surface by a height, in metres, without needing a second picture
  vec3 px = dFdx(vRay), py = dFdy(vRay), a = cross(py, n), b = cross(n, px); float det = dot(px, a); vec3 g = sign(det) * (dFdx(h) * a + dFdy(h) * b); return det == 0. ? n : normalize(abs(det) * n - g); } // no tilt where two pixels land on the same spot, or the sum comes out black
// shine.x: how mirror-like head on. shine.y: how much of that to show. leafy light comes through as well as off.
vec3 lit(vec3 albedo, vec3 n, vec3 flatN, vec2 shine, float through) {
  float nl = dot(n, sunDir), sun = max(nl, 0.); if (through > 0.) sun = mix(sun, .55 + .45 * abs(nl), through);
  float s = sun > 0. ? sunlit(flatN) : 0.; vec3 v = normalize(vRay), c = albedo * (mix(ambLow, ambHigh, n.y * .5 + .5) + sunCol * sun * s);
  if (shine.y > 0. && (rich > .5 || shine.x > .1)) { vec3 r = reflect(v, n); float f = shine.x + (1. - shine.x) * pow(1. - max(dot(-v, n), 0.), 5.); vec3 env = r.y > 0. ? skyAt(r) : mix(skyLow, vec3(.3, .29, .27), smoothstep(0., -.25, r.y));
    c = mix(c, env, f * shine.y) + sunCol * s * shine.y * (pow(max(dot(r, sunDir), 0.), 90.) * (.3 + 2.5 * shine.x)); }
  return c;
}
vec3 haze(vec3 c, float depth, float near, float far) { float k = clamp((depth - near) / (far - near), 0., 1.); vec3 d = normalize(vRay); d.y = max(d.y, .015); return mix(c, skyAt(d), k * k * (3. - 2. * k)); }
`;
// Finish a material's shader. \`final\` is a line of GLSL that sets outgoingLight, and can use everything above.
export function finish(s, final) {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRay; uniform float time;').replace('#include <shadowmap_pars_vertex>', '').replace('#include <shadowmap_vertex>', '').replace('#include <fog_vertex>', '#include <fog_vertex>\nvRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;');
  for (const k of ['lights_lambert_fragment', 'lights_fragment_begin', 'lights_fragment_maps', 'lights_fragment_end', 'fog_fragment', 'aomap_fragment']) s.fragmentShader = s.fragmentShader.replace(`#include <${k}>`, '');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <opaque_fragment>', `${final}
    #ifdef USE_FOG
    outgoingLight = haze(outgoingLight, vFogDepth, fogNear, fogFar);
    #endif
    #include <opaque_fragment>`);
}
export const WORLD_NORMAL = 'inverseTransformDirection(normal, viewMatrix)';

// The sky: a box round the camera, with clouds drifting over.
export function makeSky(noise) {
  U.uNoise.value = noise;
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vRay; void main() { vRay = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 10., 1.); gl_Position = p.xyww; gl_Position.z *= .999999; }',
    fragmentShader: `uniform float ridge; ${PARS}
      float puff(vec2 p) { if (rich < .5) return texture2D(uNoise, p).r * .62 + texture2D(uNoise, p * 2.03 + .1).g * .38; return texture2D(uNoise, p).r * .5 + texture2D(uNoise, p * 2.03 + .1).g * .27 + texture2D(uNoise, p * 4.1 + .3).b * .15 + texture2D(uNoise, p * 8.3 + .7).a * .08; }
      void main() { vec3 d = normalize(vRay); vec3 c = skyAt(vec3(d.x, max(d.y, .015), d.z));
        if (d.y > .01) { vec2 p = d.xz / (d.y + .16) * .016 + time * .00006; float n = puff(p), k = smoothstep(.49, .62, n) * smoothstep(.01, .16, d.y), lit = rich < .5 ? .8 : clamp((n - puff(p + sunDir.xz * .004)) * 5. + .72, 0., 1.); c = mix(c, mix(mix(vec3(.5, .58, .7), vec3(.5, .36, .46), dusk), mix(vec3(1.3, 1.2, 1.08), vec3(1.7, .95, .55), dusk), lit), k * .88); }
        float round = atan(d.z, d.x) * .159155; // hills along the horizon: two ridges, the further one paler
        if (d.y < .08 && rich > .5) for (int i = 1; i >= 0; i--) { float f = float(i), h = texture2D(uNoise, vec2(round * .08 + f * .37, .21 + f * .3)).r * .7 + texture2D(uNoise, vec2(round * .25 + f * .1, .63)).g * .25 + texture2D(uNoise, vec2(round * 1.1, .17)).b * .05; h = (max(0., h - .3) * (.05 + .05 * f) + .003) * ridge; c = mix(c, mix(skyAt(vec3(d.x, .02, d.z)) * vec3(.62, .68, .8), skyAt(vec3(d.x, .02, d.z)), .25 + .4 * f), smoothstep(h + .0012, h - .0012, d.y) * smoothstep(-.05, 0., d.y)); }
        c += sunCol * (smoothstep(.9994, .9998, dot(d, sunDir)) * 4. + pow(max(dot(d, sunDir), 0.), 900.) * .6);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; m.renderOrder = 50; return m; // last, so it only fills what is left
}

// ---------- The day: late morning when you are small, golden hour when you come for the landmarks ----------
const DAY = [ // how far through, height and bearing of the sun in degrees, then the colours above, in order
  [0, 52, 150, [2.55, 2.2, 1.7], [.4, .55, .8], [.32, .29, .25], [.08, .25, .62], [.44, .63, .84], 0],
  [.5, 36, 143, [2.6, 2.05, 1.42], [.4, .53, .77], [.32, .28, .24], [.09, .25, .59], [.48, .63, .8], 0],
  [.8, 21, 133, [3.4, 2.15, 1.15], [.43, .51, .73], [.38, .3, .25], [.1, .23, .54], [.66, .6, .6], .45],
  [1, 13, 126, [3.7, 1.85, .78], [.42, .44, .68], [.4, .28, .23], [.11, .2, .47], [1.02, .56, .34], 1],
];
let hour = -1; const across = new THREE.Vector3(), mixed = (a, b, t) => a + (b - a) * t;
export function setDay(k) {
  if (Math.abs(k - hour) < .004) return; hour = k; let i = 0; while (i < DAY.length - 2 && k > DAY[i + 1][0]) i++; const a = DAY[i], b = DAY[i + 1], t = Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0]))), up = mixed(a[1], b[1], t) * Math.PI / 180, turn = mixed(a[2], b[2], t) * Math.PI / 180;
  SUN.set(Math.cos(up) * Math.cos(turn), Math.sin(up), Math.cos(up) * Math.sin(turn)); ['sunCol', 'ambHigh', 'ambLow', 'skyHigh', 'skyLow'].forEach((n, j) => U[n].value.fromArray(a[j + 3]).lerp(across.fromArray(b[j + 3]), t)); U.dusk.value = mixed(a[8], b[8], t);
  right.set(0, 1, 0).cross(SUN).normalize(); over.copy(SUN).cross(right); last.stale = true;
}

// ---------- Shadows: two maps. One follows the ball every frame; a wide one is redrawn only when the view has moved on ----------
const phone = matchMedia('(pointer: coarse)').matches, near = new THREE.DirectionalLight(), far = new THREE.DirectionalLight(), right = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), over = SUN.clone().cross(right), eye = new THREE.Matrix4(), farWorld = new THREE.Matrix4(), mid = new THREE.Vector3();
near.shadow.mapSize.setScalar(phone ? 1024 : 2048); far.shadow.mapSize.setScalar(phone ? 1536 : 2048);
for (const l of [near, far]) { l.castShadow = true; l.shadow.autoUpdate = false; l.shadow.radius = 0; }
export const lamps = [near, near.target, far, far.target];
export const quality = { level: 2 }; // 2: both maps. 1: the wide one only. 0: none
const last = { x: 1e9, z: 1e9, size: 0, yaw: 9, age: 0 };
export const redraw = () => { last.size = 0; };
function aim(l, x, y, z, size, depth) {
  const t = size * 2 / l.shadow.mapSize.x, c = l.shadow.camera; mid.set(x, y, z); const a = mid.dot(right), b = mid.dot(over); // step in whole pixels, or the edges crawl
  mid.addScaledVector(right, Math.round(a / t) * t - a).addScaledVector(over, Math.round(b / t) * t - b); l.target.position.copy(mid); l.position.copy(mid).addScaledVector(SUN, depth);
  c.left = c.bottom = -size; c.right = c.top = size; c.near = depth * .02; c.far = depth * 1.9; c.updateProjectionMatrix(); l.updateMatrixWorld(); l.target.updateMatrixWorld(); l.shadow.updateMatrices(l); l.shadow.needsUpdate = true; return t;
}
// Call before drawing. Returns true on a frame that redraws the wide map, when everything around should be there, seen or not.
export function wideDue(x, z, size, yaw) { last.age++; return quality.level > 0 && (Math.abs(size / last.size - 1) > .25 || Math.hypot(x - last.x, z - last.z) > size * .12 || (last.stale && last.age > 20)); }
export const stale = () => { last.stale = true; };
export function shine(camera, x, y, z, nearSize, farSize, wide, dt) {
  U.time.value += dt; U.rich.value = quality.level > 0 ? 1 : 0; eye.makeTranslation(camera.position); const s = U.shade.value;
  if (wide) { const t = aim(far, x, y, z, farSize, 1400); farWorld.copy(far.shadow.matrix); s.w = t * 1.5; Object.assign(last, { x, z, size: farSize, age: 0, stale: false }); }
  if ((quality.level > 1 && nearSize) || !near.shadow.map) { const t = aim(near, x, y, z, nearSize, 60 + nearSize * 14); U.nearM.value.multiplyMatrices(near.shadow.matrix, eye); s.z = t * 1.5; }
  U.farM.value.multiplyMatrices(farWorld, eye); U.nearMap.value = near.shadow.map?.depthTexture ?? null; U.farMap.value = far.shadow.map?.depthTexture ?? U.nearMap.value; // a map must always be there, even unused, or the graphics chip refuses to draw
  s.x = quality.level > 1 && nearSize && U.nearMap.value ? 1 : 0; s.y = quality.level > 0 && U.farMap.value ? 1 : 0;
}
// For pictures of single things: no shadows from the city.
export function studio(on) { const s = U.shade.value; if (on) { studio.was = s.clone(); s.x = s.y = 0; } else s.copy(studio.was); }
// Small and moving things belong only in the near map.
export function nearOnly(m) {
  let n; m.onBeforeShadow = (r, o, c, sc) => { if (sc !== far.shadow.camera) return; if (m.isInstancedMesh) { n = m.count; m.count = 0; } else { n = m.geometry.drawRange.count; m.geometry.drawRange.count = 0; } };
  m.onAfterShadow = (r, o, c, sc) => { if (sc !== far.shadow.camera) return; if (m.isInstancedMesh) m.count = n; else m.geometry.drawRange.count = n; };
}
