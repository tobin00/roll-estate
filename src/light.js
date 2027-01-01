// Sun, sky, shadows and haze. Every material in the game is finished here, so they all agree about the light.
// None of it is downloaded: it is worked out on the graphics chip.
import * as THREE from 'three';

export const SUN = new THREE.Vector3(-.62, .56, .46).normalize(); // mid-afternoon: low enough for long shadows
const col = (r, g, b) => ({ value: new THREE.Vector3(r, g, b) }), U = {
  sunDir: { value: SUN }, sunCol: col(2.55, 2.05, 1.46), ambHigh: col(.4, .54, .78), ambLow: col(.31, .27, .24), skyHigh: col(.09, .25, .6), skyLow: col(.46, .63, .82),
  nearMap: { value: null }, farMap: { value: null }, nearM: { value: new THREE.Matrix4() }, farM: { value: new THREE.Matrix4() },
  shade: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, y: near and far shadows on or off. z, w: how far to step off a surface before asking if it is in shadow
  time: { value: 0 },
};
// vRay runs from the eye to the surface, in world directions. Working from the eye keeps the sums exact when the ball is tiny and far from the map's middle.
const PARS = `
varying vec3 vRay; uniform vec3 sunDir, sunCol, ambHigh, ambLow, skyHigh, skyLow; uniform highp sampler2DShadow nearMap, farMap; uniform mat4 nearM, farM; uniform vec4 shade; uniform float time;
vec3 skyAt(vec3 d) { float h = max(d.y, 0.), s = max(dot(d, sunDir), 0.); return mix(skyLow, skyHigh, pow(h, .55)) + vec3(1., .78, .5) * (.2 * pow(s, 6.) * (1. - h * .6) + .35 * pow(s, 60.)); }
float dark(highp sampler2DShadow m, vec3 c, float texel) { c.z -= texel * .05; vec2 o = vec2(texel * .9, texel * .4);
  return (texture(m, c) + texture(m, c + vec3(o.x, o.y, 0.)) + texture(m, c + vec3(-o.y, o.x, 0.)) + texture(m, c + vec3(-o.x, -o.y, 0.)) + texture(m, c + vec3(o.y, -o.x, 0.))) * .2; }
float sunlit(vec3 n) { // 1 in the sun, 0 in shadow: a sharp map round the ball, and a wide one past that
  float s = 1., inside = 0.;
  if (shade.y > 0.) { vec3 c = (farM * vec4(vRay + n * shade.w, 1.)).xyz; vec2 e = abs(c.xy - .5); float k = smoothstep(.5, .44, max(e.x, e.y)); if (k > 0. && c.z < 1.) s = mix(1., dark(farMap, c, 1. / float(textureSize(farMap, 0).x)), k); }
  if (shade.x > 0.) { vec3 c = (nearM * vec4(vRay + n * shade.z, 1.)).xyz; vec2 e = abs(c.xy - .5); float k = smoothstep(.5, .42, max(e.x, e.y)); if (k > 0. && c.z < 1.) s = min(s, mix(1., dark(nearMap, c, 1. / float(textureSize(nearMap, 0).x)), k)); }
  return s;
}
vec3 relief(vec3 n, float h) { // tilt a surface by a height, in metres, without needing a second picture
  vec3 px = dFdx(vRay), py = dFdy(vRay), a = cross(py, n), b = cross(n, px); float det = dot(px, a); vec3 g = sign(det) * (dFdx(h) * a + dFdy(h) * b); return normalize(abs(det) * n - g); }
// shine.x: how mirror-like head on. shine.y: how much of that to show. leafy light comes through as well as off.
vec3 lit(vec3 albedo, vec3 n, vec3 flatN, vec2 shine, float through) {
  float nl = dot(n, sunDir), sun = max(nl, 0.); if (through > 0.) sun = mix(sun, .55 + .45 * abs(nl), through);
  float s = sun > 0. ? sunlit(flatN) : 0.; vec3 v = normalize(vRay), c = albedo * (mix(ambLow, ambHigh, n.y * .5 + .5) + sunCol * sun * s);
  if (shine.y > 0.) { vec3 r = reflect(v, n); float f = shine.x + (1. - shine.x) * pow(1. - max(dot(-v, n), 0.), 5.); vec3 env = r.y > 0. ? skyAt(r) : mix(skyLow, vec3(.3, .29, .27), smoothstep(0., -.25, r.y));
    c = mix(c, env, f * shine.y) + sunCol * s * shine.y * (pow(max(dot(r, sunDir), 0.), 90.) * (.3 + 2.5 * shine.x)); }
  return c;
}
vec3 haze(vec3 c, float depth, float near, float far) { float k = clamp((depth - near) / (far - near), 0., 1.); vec3 d = normalize(vRay); d.y = max(d.y, .015); return mix(c, skyAt(d), k * k * (3. - 2. * k)); }
`;
// Finish a material's shader. \`final\` is a line of GLSL that sets outgoingLight, and can use everything above.
export function finish(s, final) {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRay;').replace('#include <shadowmap_pars_vertex>', '').replace('#include <shadowmap_vertex>', '').replace('#include <fog_vertex>', '#include <fog_vertex>\nvRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;');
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
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ uniforms: { ...U, uNoise: { value: noise } }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vRay; void main() { vRay = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 10., 1.); gl_Position = p.xyww; gl_Position.z *= .999999; }',
    fragmentShader: `uniform sampler2D uNoise; ${PARS}
      float puff(vec2 p) { return texture2D(uNoise, p).r * .5 + texture2D(uNoise, p * 2.03 + .1).g * .27 + texture2D(uNoise, p * 4.1 + .3).b * .15 + texture2D(uNoise, p * 8.3 + .7).a * .08; }
      void main() { vec3 d = normalize(vRay); vec3 c = skyAt(vec3(d.x, max(d.y, .015), d.z));
        if (d.y > .01) { vec2 p = d.xz / (d.y + .16) * .016 + time * .00006; float n = puff(p), k = smoothstep(.49, .62, n) * smoothstep(.01, .16, d.y), lit = clamp((n - puff(p + sunDir.xz * .004)) * 5. + .72, 0., 1.); c = mix(c, mix(vec3(.5, .58, .7), vec3(1.3, 1.2, 1.08), lit), k * .88); }
        c += sunCol * (smoothstep(.9994, .9998, dot(d, sunDir)) * 4. + pow(max(dot(d, sunDir), 0.), 900.) * .6);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  m.frustumCulled = false; m.renderOrder = 50; return m; // last, so it only fills what is left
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
  U.time.value += dt; eye.makeTranslation(camera.position); const s = U.shade.value;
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
