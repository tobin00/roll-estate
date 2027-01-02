// The ball. Everything stuck to it lives in one big vertex buffer, so it is always one draw call
// however much you have rolled up. When the buffer is full the oldest things are overwritten:
// by then the ball has grown over them.
import * as THREE from 'three';
import { finish, WORLD_NORMAL, nearOnly } from './light.js';

const MAX = 300000; // vertices
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), n = new THREE.Vector3(), axis = new THREE.Vector3();

export class Ball {
  constructor(mat, d) {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.rot = new THREE.Quaternion();
    this.vol = d ** 3; this.group = new THREE.Group(); this.lift = d / 2; this.over = 0; this.base = 0; // base: the ground under it. over: over: height of the roof it is rolling across
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(MAX * 4), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(MAX * 4), 4, true));
    g.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(MAX * 2), 2));
    for (const a of Object.values(g.attributes)) a.setUsage(THREE.DynamicDrawUsage);
    g.setDrawRange(0, 0);
    const stuck = new THREE.Mesh(g, mat); stuck.frustumCulled = false;
    this.core = new THREE.Mesh(coreGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.core.material.onBeforeCompile = (s) => finish(s, `vec3 wn = ${WORLD_NORMAL}; outgoingLight = lit(pow(diffuseColor.rgb, vec3(1.25)) * .72, wn, wn, vec2(.04, .8), 0.);`); // like a shiny beach ball
    for (const m of [stuck, this.core]) { m.castShadow = true; nearOnly(m); }
    this.group.add(stuck, this.core);
    this.head = 0; this.used = 0; this.items = []; this.bumps = [];
  }
  bare(d) { this.vol = d ** 3; this.vel.set(0, 0, 0); this.rot.identity(); this.lift = d / 2; this.over = this.base = 0; this.head = this.used = 0; this.items = []; this.bumps = []; this.geo.setDrawRange(0, 0); } // everything off, for a new game
  get d() { return Math.cbrt(this.vol); }

  // Bend something far too long, like a bridge, round the ball like a ribbon.
  wrap(data) {
    const r = this.d / 2, P = data.pos; let low = 1e9; for (let i = 1; i < P.length; i += 3) low = Math.min(low, P[i]);
    for (let i = 0; i < P.length; i += 3) { const a = P[i + 2] / (r * 1.06), h = r * .98 + (P[i + 1] - low) * .45; P[i] += a / 6.283 * 40; P[i + 1] = Math.cos(a) * h; P[i + 2] = Math.sin(a) * h; } // it goes round more than once, so it spirals
    for (let i = 0; i < data.nor.length; i += 4) { const a = P[i / 4 * 3 + 1], b = P[i / 4 * 3 + 2], l = Math.hypot(a, b) || 1, y = data.nor[i + 1], z = data.nor[i + 2]; data.nor[i + 1] = (y * a - z * b) / l; data.nor[i + 2] = (y * b + z * a) / l; }
    this.place(data, v.set(0, 0, 0)); this.items.push({ o: this.head - data.n, n: data.n });
  }
  // data: { pos, nor, col, wall?, n } around its own middle; at: that middle in the world; half: half extents
  place(data, v) { // write triangles into the buffer, moved by v
    let count = Math.min(data.n, MAX - (MAX % 3)); count -= count % 3;
    if (this.head + count > MAX) { this.blank(this.head, MAX - this.head); this.head = 0; }
    const o = this.head, a = this.geo.attributes;
    while (this.items.length && this.items[0].o < o + count && this.items[0].o + this.items[0].n > o && this.used >= MAX) this.items.shift();
    qi.copy(this.rot).invert();
    for (let i = 0; i < count; i++) {
      w.set(data.pos[i * 3] + v.x, data.pos[i * 3 + 1] + v.y, data.pos[i * 3 + 2] + v.z).applyQuaternion(qi).toArray(a.position.array, (o + i) * 3);
      n.set(data.nor[i * 4], data.nor[i * 4 + 1], data.nor[i * 4 + 2]).applyQuaternion(qi);
      const k = (o + i) * 4; a.normal.array[k] = n.x; a.normal.array[k + 1] = n.y; a.normal.array[k + 2] = n.z;
      for (let j = 0; j < 4; j++) a.color.array[k + j] = data.col[i * 4 + j];
      a.wall.array[(o + i) * 2] = data.wall[i * 2]; a.wall.array[(o + i) * 2 + 1] = data.wall[i * 2 + 1];
    }
    this.touch(o, count);
    this.head = o + count; this.used = Math.max(this.used, this.head); this.geo.setDrawRange(0, this.used); return { o, n: count };
  }
  stick(data, at, half, item) {
    const r = this.d / 2; v.copy(at).sub(this.pos); const len = v.length() || 1; v.divideScalar(len);
    // Sit it on the surface, about half sunk in in that direction.
    const depth = Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z, dist = Math.min(Math.max(len, r * .9), r * .94 + depth * .5);
    v.multiplyScalar(dist); this.items.push({ ...this.place(data, v), item }); if (this.items.length > 1500) this.items.shift();
    // Remember the things that stick out furthest: the ball rides up over them.
    this.bumps.push({ dir: v.clone().applyQuaternion(qi).normalize(), tip: dist + depth * .8 });
    this.bumps.sort((x, y) => y.tip - x.tip); this.bumps.length = Math.min(this.bumps.length, 14);
  }
  touch(o, c) { for (const x of Object.values(this.geo.attributes)) { x.addUpdateRange(o * x.itemSize, c * x.itemSize); x.needsUpdate = true; } }
  blank(o, c) { if (c <= 0) return; this.geo.attributes.position.array.fill(0, o * 3, (o + c) * 3); this.touch(o, c); }

  // Take back the newest loose thing, if there is one.
  drop() {
    for (let i = this.items.length - 1; i >= Math.max(0, this.items.length - 12); i--) {
      const it = this.items[i]; if (!it.item) continue;
      this.items.splice(i, 1); this.blank(it.o, it.n); return it.item;
    }
    return null;
  }

  roll(dx, dz, dt, rest) {
    const dist = Math.hypot(dx, dz), r = this.d / 2;
    if (dist > 1e-9) { axis.set(dz / dist, 0, -dx / dist); this.rot.premultiply(q.setFromAxisAngle(axis, dist / r)).normalize(); }
    this.pos.x += dx; this.pos.z += dz;
    let up = r + this.over;
    for (const b of this.bumps) if (b.tip > r) { v.copy(b.dir).applyQuaternion(this.rot); up = Math.max(up, Math.min(r * 1.35, -v.y * b.tip) + this.over); }
    this.lift += (up - this.lift) * Math.min(1, dt * 14);
    this.base = rest(this.pos.x, this.pos.z, r); this.pos.y = this.base + this.lift;
  }
  draw() { this.group.position.copy(this.pos); this.group.quaternion.copy(this.rot); this.core.scale.setScalar(this.d * .43); } // smaller than the real radius, so things stay in sight as they sink
}

function coreGeometry() { // a beach ball with knobs
  const g = new THREE.IcosahedronGeometry(1, 4).toNonIndexed(), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const pal = ['#ff5d5d', '#ffd24a', '#36c2a3', '#4a90e2', '#ff8fb4', '#fff6e6'].map((s) => new THREE.Color(s));
  for (let i = 0; i < p.count; i += 3) {
    v.set(0, 0, 0); for (let j = 0; j < 3; j++) v.add(w.fromBufferAttribute(p, i + j)); v.normalize();
    const s = Math.floor((Math.atan2(v.z, v.x) / Math.PI + 1) * 3) % 6; c.copy(Math.abs(v.y) > .86 ? pal[5] : pal[s]);
    for (let j = 0; j < 3; j++) c.toArray(col, (i + j) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
