// Dust, sparkles and confetti: a few hundred soft dots, drawn in one go.
import * as THREE from 'three';
const N = 420, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N * 2), bits = Array.from({ length: N }, () => ({ t: 0 })); let at = 0, any = false;
const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['tint', col, 4], ['size', size, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
const scale = { value: 600 };
export const cloud = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { scale },
  vertexShader: 'attribute vec4 tint; attribute vec2 size; varying vec4 vT; varying float vHard; uniform float scale; void main() { vT = tint; vHard = size.y; vec4 p = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(300., size.x * scale / -p.z); if (size.x <= 0.) gl_Position = vec4(2., 2., 2., 1.); }',
  fragmentShader: 'varying vec4 vT; varying float vHard; void main() { vec2 q = gl_PointCoord - .5; float r = length(q) * 2.; float a = vHard > .5 ? step(max(abs(q.x + q.y * .4), abs(q.y) * 1.7), .36) : pow(max(0., 1. - r), 1.4); if (a < .01) discard; gl_FragColor = vec4(vT.rgb, vT.a * a);\n#include <colorspace_fragment>\n}' }));
cloud.frustumCulled = false; cloud.renderOrder = 60; cloud.visible = false;
const c = new THREE.Color(), R = (a = 1) => (Math.random() - .5) * 2 * a;
function add(x, y, z, vx, vy, vz, s, t, color, o = {}) { const b = bits[at]; at = (at + 1) % N; c.set(color); Object.assign(b, { x, y, z, vx, vy, vz, s, t, T: t, r: c.r, g: c.g, b: c.b, a: o.a ?? .5, grow: o.grow ?? 1.5, fall: o.fall ?? 0, drag: o.drag ?? 2, hard: o.hard ?? 0 }); any = true; }
export function dust(p, base, w, h, n = 14, color = '#cfc3b0') { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = w * (.3 + .3 * Math.random()); add(p.x + Math.cos(a) * r, base + Math.random() * h * .5, p.z + Math.sin(a) * r, Math.cos(a) * w * .7, h * .25 * Math.random(), Math.sin(a) * w * .7, w * (.35 + .4 * Math.random()), .7 + Math.random() * .7, color, { a: .34, grow: 2.2 }); } }
export function trail(x, y, z, d) { add(x + R(d * .25), y + d * .08, z + R(d * .25), R(d * .3), d * .3 * Math.random(), R(d * .3), d * .2, .5 + Math.random() * .3, '#d9cfbd', { a: .3, grow: 2.6 }); }
export function party(p, d) { const C = ['#ff5d5d', '#ffd24a', '#2f8f6b', '#fff6e6', '#3b82f6', '#ff9ec4']; for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, u = .5 + Math.random(), s = d * 1.5; add(p.x + R(d * .3), p.y + d * .4, p.z + R(d * .3), Math.cos(a) * s * u * .8, s * (1 + Math.random() * 1.3), Math.sin(a) * s * u * .8, d * (.025 + .03 * Math.random()), 2.6 + Math.random() * 1.6, C[i % 6], { a: 1, grow: 0, fall: d * 1.7, drag: 1.1, hard: 1 }); } }
export function step(dt, height) {
  if (!any) return; scale.value = height; any = false;
  for (let i = 0; i < N; i++) { const b = bits[i]; if (b.t <= 0) { size[i * 2] = 0; continue; } any = true; b.t -= dt; const k = Math.exp(-dt * b.drag); b.vx *= k; b.vz *= k; b.vy = (b.vy - b.fall * dt) * (b.fall ? Math.exp(-dt * .9) : k); b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const q = Math.max(0, b.t / b.T); pos[i * 3] = b.x; pos[i * 3 + 1] = b.y; pos[i * 3 + 2] = b.z; size[i * 2] = b.t > 0 ? b.s * (1 + b.grow * (1 - q)) : 0; size[i * 2 + 1] = b.hard; col[i * 4] = b.r; col[i * 4 + 1] = b.g; col[i * 4 + 2] = b.b; col[i * 4 + 3] = b.a * Math.min(1, q * (b.hard ? 4 : 1.4)); }
  for (const a of Object.values(g.attributes)) a.needsUpdate = true; cloud.visible = any;
}
