// Lights that come on as the sun goes down: a lamp every so often along each street, and headlights and tail lights flowing between them.
// And a few flocks of birds. All of it is moved by the graphics chip, so it costs the game nothing to run.
import * as THREE from 'three';
import { U } from './light.js';

const size = { value: 600 }, look = { depthWrite: false, transparent: true, blending: THREE.AdditiveBlending };
const FRAG = 'varying vec4 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = exp(-r * r * 5.) * (1. - r); if (a < .01) discard; gl_FragColor = vec4(vC.rgb * vC.a * a, 1.); }';
export const sharpness = (h) => { size.value = h; };
export function nightLife(roads, ground, inWater) {
  const lamps = [], from = [], to = [], ph = []; let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const { w, p } of roads) { let left = 20; if (w < 6) continue;
    for (let i = 2; i < p.length; i += 2) { const x = p[i - 2], z = p[i - 1], dx = p[i] - x, dz = p[i + 1] - z, l = Math.hypot(dx, dz); if (l < 1) continue; const ux = dx / l, uz = dz / l;
      for (; left < l; left += 42) { const side = rnd() < .5 ? 1 : -1, X = x + ux * left - uz * side * (w / 2 + .6), Z = z + uz * left + ux * side * (w / 2 + .6); if (!inWater(X, Z)) lamps.push(X, ground(X, Z) + 6.2, Z); } left -= l;
      if (w >= 7.5) for (let q = 0; q < l; q += 48) { const e = Math.min(l, q + 48); if (e - q < 20) continue; for (const d of [1, -1]) for (let n = rnd() < w / 22 ? 2 : 1; n--;) { const off = d * Math.max(1.5, w / 2 - 3.3), A = d > 0 ? q : e, B = d > 0 ? e : q, ax = x + ux * A - uz * off, az = z + uz * A + ux * off, bx = x + ux * B - uz * off, bz = z + uz * B + ux * off; from.push(ax, ground(ax, az) + .9, az); to.push(bx, ground(bx, bz) + .9, bz); ph.push(rnd()); } } } }
  const F = (a, n) => new THREE.Float32BufferAttribute(a, n), g1 = new THREE.BufferGeometry().setAttribute('position', F(lamps, 3)), g2 = new THREE.BufferGeometry().setAttribute('position', F(from, 3)).setAttribute('to', F(to, 3)).setAttribute('ph', F(ph, 1));
  const common = 'varying vec4 vC; uniform float time, dusk, size; uniform float fogFar; ', put = 'vec4 p = vec4(mat3(viewMatrix) * (at - cameraPosition), 1.); gl_Position = projectionMatrix * p; float far = -p.z, px = metres * size / far; gl_PointSize = clamp(px, 1.6, 90.); vC.a *= min(1., px / 1.6) * on * smoothstep(3800., 1200., far); if (on <= 0.) gl_Position = vec4(2., 2., 2., 1.);';
  const a = new THREE.Points(g1, new THREE.ShaderMaterial({ ...look, uniforms: { time: U.time, dusk: U.dusk, size }, vertexShader: common + 'void main() { vec3 at = position; float metres = 5., on = smoothstep(.28, .6, dusk + fract(position.x * .137) * .12); vC = vec4(1.1, .66, .26, .9); ' + put + ' }', fragmentShader: FRAG }));
  const b = new THREE.Points(g2, new THREE.ShaderMaterial({ ...look, uniforms: { time: U.time, dusk: U.dusk, size }, vertexShader: 'attribute vec3 to; attribute float ph; ' + common + 'void main() { float l = distance(position, to), q = fract(ph + time * 9. / l); vec3 at = mix(position, to, q), v = normalize(at - cameraPosition), d = (to - position) / l; float front = dot(v, d), metres = front < 0. ? 3.6 : 2.6, on = smoothstep(.3, .65, dusk) * smoothstep(0., .08, q) * smoothstep(1., .92, q) * smoothstep(60., 130., distance(at, cameraPosition)); vC = front < 0. ? vec4(1., .93, .8, 1.1) : vec4(1., .08, .04, .9); ' + put + ' }', fragmentShader: FRAG }));
  for (const m of [a, b]) { m.frustumCulled = false; m.renderOrder = 55; m.matrixAutoUpdate = false; } return [a, b];
}

// Birds: each is two triangles that flap, and each flock goes round and round over your head.
export function flocks() {
  const g = new THREE.InstancedBufferGeometry(), n = 54, seed = new Float32Array(n * 4); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.32, 0, 0, .34, 1, 0, -.12, 0, 0, .34, 0, 0, -.32, -1, 0, -.12], 3));
  for (let i = 0; i < n; i++) { const f = Math.floor(i / 18); seed.set([f, Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()], i * 4); } g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
  const at = { value: new THREE.Vector4() }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { time: U.time, dusk: U.dusk, at, skyLow: U.skyLow }, vertexShader: `attribute vec4 seed; uniform float time; uniform vec4 at; varying float vFar;
    void main() { float f = seed.x, big = at.w, a = time * (.11 + f * .025) + f * 2.4 + seed.y * .16, R = big * (9. + f * 5. + seed.z * 1.3); vec3 c = at.xyz + vec3(cos(a) * R, big * (5.5 + f * 1.6 + seed.y * .5 + sin(time * .4 + seed.w * 6.) * .25), sin(a) * R);
      float flap = sin(time * (7. + seed.w * 3.) + seed.w * 40.) * smoothstep(-.3, .5, sin(time * .6 + seed.w * 9.)); vec3 fwd = vec3(-sin(a), 0., cos(a)), side = vec3(cos(a), 0., sin(a)); float s = big * .13 * (.8 + seed.w * .4);
      vec3 p = c + (side * position.x * (1. - abs(flap) * .25) + fwd * position.z + vec3(0., abs(position.x) * flap * .6, 0.)) * s; vec4 v = viewMatrix * vec4(p, 1.); vFar = smoothstep(big * 10., big * 30., -v.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'uniform vec3 skyLow; varying float vFar; void main() { gl_FragColor = vec4(mix(vec3(.05, .055, .07), skyLow, vFar * .6), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  m.frustumCulled = false; m.renderOrder = 51; return { mesh: m, follow(x, y, z, d) { at.value.set(x, y, z, Math.max(3, d)); } };
}
