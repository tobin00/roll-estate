// Scatters the props around the ball. The city is cut into cells, one grid per size band, and each cell
// always holds the same things, so nothing is stored until you take something. Only bands that matter
// at the ball's current size exist at all, which keeps the count about level from penny to crane.
import * as THREE from 'three';
import { key, leafDepth } from './city.js';
import { nearOnly } from './light.js';
import { live, walks, STRIDE } from './crowd.js';
import { Traffic } from './traffic.js';

const RATIO = 2.1, SMALLEST = .0095, CELL = 13, REACH = 62;
const CAP = 420;

function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Items {
  constructor(city, mat, leafy, types, trees) {
    this.city = city; this.group = new THREE.Group(); this.bands = []; this.time = 0; this.live = 0;
    this.types = types.filter((t) => (!t.only || t.only.includes(city.plan.file)) && !t.not?.includes(city.plan.file)); for (const t of this.types) t.name = t.names?.[city.plan.file] ?? t.plain; const { hills } = city, sl = { x: 0, y: 0 };
    this.sit = hills ? (o) => { o.y = city.ground(o.px, o.pz); hills.slope(o.px, o.pz, o.t.r, sl); o.sx = sl.x; o.sz = sl.y; } : (o) => { o.y = city.ground(o.px, o.pz); o.sx = o.sz = 0; };
    for (const t of this.types) {
      const i = Math.floor(Math.log(t.size / SMALLEST) / Math.log(RATIO));
      (this.bands[i] ??= { i, size: SMALLEST * RATIO ** (i + .5), types: [], cells: new Map(), taken: new Map(), ci: 1e9, cj: 1e9 }).types.push(t);
      t.mesh = new THREE.InstancedMesh(t.geo, mat, CAP); t.mesh.frustumCulled = false; t.mesh.count = 0; t.mesh.matrixAutoUpdate = false;
      t.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(t.mesh);
      if (!t.data) { t.data = asData(t); walks(t, CAP); } nearOnly(t.mesh); if (t.legs) t.mesh.customDepthMaterial = strideDepth;
    }
    this.bands = this.bands.filter(Boolean);
    this.shopGrid = new Map();
    for (const s of city.shops) { const k = key(Math.floor(s.x / 30), Math.floor(s.z / 30)), a = this.shopGrid.get(k); a ? a.push(s.kind) : this.shopGrid.set(k, [s.kind]); }
    this.trees = trees.map(({ kind, geo }) => { // one instanced mesh per kind
      const m = new THREE.InstancedMesh(geo, leafy, 3000); m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = true; m.customDepthMaterial = leafy.shadow ??= leafDepth(); m.setColorAt(0, new THREE.Color()); m.instanceColor.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return { kind, mesh: m, data: asData({ geo }) };
    });
    this.traffic = new Traffic(this, city);
    this.nearTrees = []; this.treeAt = null; this.treeCap = 6000;
    const named = (k) => this.trees.find((t) => t.kind === k), cherry = named('cherry'), own = { p: named('palm'), y: named('cypress') }, green = ['urban', 'oak', 'maple'].map(named), shade = ['#ffffff', '#e4ecd2', '#f3f0d8', '#d6e6cf', '#fbf3dc'].map((c) => new THREE.Color(c));
    for (const t of city.trees) { t.type = own[t.kind] ?? (t.pink ? cherry : green[(t.i * 7 + (t.i >> 5)) % green.length]); t.color = shade[t.i % (t.pink ? 1 : 5)]; }
  }

  fill(band, i, j) {
    const c = band.size * CELL, r = rng(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ (band.i * 83492791)), out = [];
    const x0 = i * c, z0 = j * c, { city } = this, big = band.size > 6;
    const taken = band.taken.get(key(i, j));
    if (big && r() < .35) return out;
    const cx = x0 + c * (.2 + .6 * r()), cz = z0 + c * (.2 + .6 * r()), park = city.inPark(cx, cz);
    const wet = city.inWater(cx, cz);
    const shops = band.size < 1.2 ? this.shopGrid.get(key(Math.floor(cx / 30), Math.floor(cz / 30))) : null;
    let sum = 0; const w = band.types.map((t) => {
      let n = t.n * (city.plan.more?.[t.key] ?? 1); if (t.where === 'park') n *= park ? 2.5 : band.size < .3 ? .15 : 0; if (t.where === 'road' && park) n = 0; if ((t.where === 'water') !== wet) n = 0;
      if (t.shop.length) n *= shops?.some((k) => t.shop.includes(k)) ? 9 : .45; return (sum += n);
    });
    if (!sum) return out;
    const pick = () => { const v = r() * sum; return band.types[w.findIndex((x) => v < x)]; };
    const add = (t, x, z, a) => {
      const n = out.length;
      const o = { t, x, z, a, ph: r() * 6.28, n, band, k: key(i, j), px: x, pz: z, alive: !taken?.has(n) };
      if (o.alive && (city.buildingAt(x, z, t.r * .8) || city.inWater(x, z) !== wet)) o.alive = false; this.sit(o);
      out.push(o);
    };
    if (wet && r() < .55) return out;
    const road = (t, n) => { // parked along the kerb
      const segs = city.roadsIn(cx, cz); if (!segs.length) return false;
      const s = segs[Math.floor(r() * segs.length)], dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz); if (l < t.r * 2) return true;
      const side = r() < .5 ? 1 : -1, off = Math.max(0, s[4] / 2 - 1.3 - (t.r > 4 ? .5 : 0)) * side, a = Math.atan2(-dz, dx) + (side > 0 ? 0 : Math.PI);
      let q = r() * Math.max(0, l - n * t.r * 2.5);
      for (let m = 0; m < n && q < l; m++, q += t.r * 2.5) { const x = s[0] + dx / l * q - dz / l * off, z = s[1] + dz / l * q + dx / l * off; if (x >= x0 - c && x < x0 + 2 * c) add(m ? pick2(t) : t, x, z, a); }
      return true;
    };
    const pick2 = (t) => { const k = pick(); return k.where === 'road' ? k : t; };
    const t = pick(), g = Math.max(t.r * 2.3, band.size * 1.1), v = r();
    if (t.where === 'road') { road(t, big ? 1 : 1 + Math.floor(r() * 3)); return out; }
    if (big) { add(t, cx, cz, r() * 6.28); return out; }
    if (v < .22 && !t.mv) { const a = r() * 6.28; for (let m = 0; m < 5; m++) add(t, cx + Math.cos(a) * g * (m - 2), cz - Math.sin(a) * g * (m - 2), a); }
    else if (v < .36 && !t.mv) { const R = g * 1.15; for (let m = 0; m < 6; m++) add(t, cx + Math.cos(m * 1.047) * R, cz - Math.sin(m * 1.047) * R, m * 1.047); }
    else if (v < .55) for (let m = 0; m < 5; m++) add(t, cx + (r() - .5) * g * 4, cz + (r() - .5) * g * 4, r() * 6.28);
    else for (let m = 0; m < 4; m++) add(pick(), x0 + r() * c, z0 + r() * c, r() * 6.28);
    return out.map((o) => (o.t.where === 'road' ? Object.assign(o, { alive: false }) : o));
  }

  // Keep the right cells alive around (x, z) for a ball of diameter d.
  stream(x, z, d) {
    for (const b of this.bands) {
      if (b.loose) continue; const on = b.size > d * .05 && b.size < Math.max(d * 5, 4.5), c = b.size * CELL, i = Math.floor(x / c), j = Math.floor(z / c);
      if (!on) { if (b.cells.size) { b.cells.clear(); b.ci = 1e9; } continue; }
      if (i === b.ci && j === b.cj) continue;
      b.ci = i; b.cj = j; const n = Math.ceil(REACH / CELL);
      for (const k of b.cells.keys()) { const o = b.cells.get(k); if (Math.abs(o.i - i) > n || Math.abs(o.j - j) > n) b.cells.delete(k); }
      for (let u = -n; u <= n; u++) for (let w = -n; w <= n; w++) { if (u * u + w * w > n * n + 1) continue; const k = key(i + u, j + w); if (!b.cells.has(k)) b.cells.set(k, { i: i + u, j: j + w, items: this.fill(b, i + u, j + w) }); }
    }
    const R = this.treeR = Math.min(1500, Math.max(110, d * 32));
    if (!this.treeAt || Math.hypot(x - this.treeAt.x, z - this.treeAt.z) > R * .12 || R > this.treeAt.R * 1.15) {
      this.treeAt = { x, z, R }; this.nearTrees.length = 0;
      const q = R * 1.15, i0 = Math.floor((x - q) / 100), i1 = Math.floor((x + q) / 100), j0 = Math.floor((z - q) / 100), j1 = Math.floor((z + q) / 100);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const t of this.city.treeGrid.get(key(i, j)) ?? []) if (t.alive && Math.hypot(t.x - x, t.z - z) < q) this.nearTrees.push(t);
      this.nearTrees.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    }
  }

  dispose() { for (const m of this.group.children) m.dispose(); this.group.removeFromParent(); } // the shapes are shared with the next city

  take(o) { o.alive = false; let s = o.band.taken.get(o.k); if (!s) o.band.taken.set(o.k, (s = new Set())); s.add(o.n); }

  each(fn) { for (const b of this.bands) for (const c of b.cells.values()) for (const o of c.items) if (o.alive) fn(o); }

  step(dt, ball, pace, say) { // the living ones wander, stare and run
    this.time += dt; this.traffic.step(dt, ball, say, this.sit);
    for (const b of this.bands) { if (b.loose || !b.types.some((t) => t.mv)) continue; for (const c of b.cells.values()) for (const o of c.items) if (o.alive && o.t.mv) {
      live(o, dt, this.time, ball, pace, this.city, say); this.sit(o); const f = o.lean, k = o.rock; o.sx += -o.hx * f + o.hz * k; o.sz += -o.hz * f - o.hx * k;
    } }
  }

  // Write only what the camera can see. cam: position and flat view direction.
  draw(x, z, cam, dir, cosHalf, all) { // all: the trees too that are out of sight, for their shadows
    const { d = 1 } = this;
    for (const t of this.types) t.mesh.count = 0;
    this.live = 0;
    for (const b of this.bands) {
      const R = b.size * REACH;
      for (const c of b.cells.values()) for (const o of c.items) {
        if (!o.alive) continue;
        const t = o.t, m = t.mesh; if (m.count >= CAP) continue;
        const vx = o.px - cam.x, vz = o.pz - cam.z, l = Math.hypot(vx, vz);
        if (l > t.r * 3 + 1 && vx * dir.x + vz * dir.z < cosHalf * l) continue;
        const far = Math.hypot(o.px - x, o.pz - z) / R; if (far > 1) continue;
        const s = far > .85 ? (1 - far) / .15 : 1;
        if (t.legs) t.geo.attributes.gait.array[m.count] = (o.gait ?? 0) % 6.2832 + 10;
        write(m.instanceMatrix.array, m.count++ * 16, o.px, (t.where === 'water' ? Math.sin(this.time * 1.3 + o.ph) * t.h * .025 : o.lift ?? 0) + o.y, o.pz, o.a, s, o.sx, o.sz); this.live++;
      }
    }
    for (const t of this.types) { const m = t.mesh; m.visible = m.count > 0; m.castShadow = t.size > d * .1; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; if (t.legs) { const g = t.geo.attributes.gait; g.clearUpdateRanges(); g.addUpdateRange(0, m.count); g.needsUpdate = true; } } }
    let n = 0; for (const k of this.trees) k.mesh.count = 0;
    for (const t of this.nearTrees) {
      if (n >= this.treeCap) break; const m = t.type.mesh; if (!t.alive || m.count >= 3000) continue;
      const vx = t.x - cam.x, vz = t.z - cam.z, l = Math.hypot(vx, vz); if (!all && l > t.h * 5 && vx * dir.x + vz * dir.z < cosHalf * l) continue;
      const far = Math.hypot(t.x - x, t.z - z) / this.treeR; if (far > 1) continue;
      write(m.instanceMatrix.array, m.count * 16, t.x, t.y, t.z, t.i, t.h * (far > .85 ? (1 - far) / .15 : 1)); t.color.toArray(m.instanceColor.array, m.count * 3); m.count++; n++;
    }
    for (const { mesh: m } of this.trees) { m.visible = m.count > 0; for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true; } }
    this.live += n;
  }
}

const strideDepth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); strideDepth.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + STRIDE.pars).replace('#include <begin_vertex>', '#include <begin_vertex>' + STRIDE.move); };

function write(A, o, x, y, z, a, s, sx = 0, sz = 0) { // sx, sz: the slope it stands on
  const c = Math.cos(a) * s, n = Math.sin(a) * s;
  A[o] = c; A[o + 1] = c * sx - n * sz; A[o + 2] = -n; A[o + 3] = 0; A[o + 4] = -sx * s; A[o + 5] = s; A[o + 6] = -sz * s; A[o + 7] = 0;
  A[o + 8] = n; A[o + 9] = n * sx + c * sz; A[o + 10] = c; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y; A[o + 14] = z; A[o + 15] = 1;
}

function asData({ geo }) { // the same triangles in the ball's format, around their own middle
  geo.computeBoundingBox(); const h = geo.boundingBox.max.y, g = geo.index ? geo.toNonIndexed() : geo, A = g.attributes, P = A.position.array, N = A.normal.array, K = A.color.array, n = P.length / 3;
  const d = { n, pos: new Float32Array(P), nor: new Int8Array(n * 4), col: new Uint8Array(n * 4), wall: A.wall.array };
  for (let i = 0; i < n; i++) { d.pos[i * 3 + 1] -= h / 2; for (let j = 0; j < 3; j++) { d.nor[i * 4 + j] = N[i * 3 + j] * 127; d.col[i * 4 + j] = K[i * 3 + j] * 255; } d.col[i * 4 + 3] = 255; }
  return d;
}
export function turned(d, a, s = 1, tint) { // a copy, spun about y, scaled and tinted
  const c = Math.cos(a), n = Math.sin(a), o = { n: d.n, pos: new Float32Array(d.pos.length), nor: new Int8Array(d.nor.length), col: d.col, wall: d.wall };
  for (let i = 0; i < d.n; i++) {
    const x = d.pos[i * 3], z = d.pos[i * 3 + 2]; o.pos[i * 3] = (x * c + z * n) * s; o.pos[i * 3 + 1] = d.pos[i * 3 + 1] * s; o.pos[i * 3 + 2] = (z * c - x * n) * s;
    const u = d.nor[i * 4], w = d.nor[i * 4 + 2]; o.nor[i * 4] = u * c + w * n; o.nor[i * 4 + 1] = d.nor[i * 4 + 1]; o.nor[i * 4 + 2] = w * c - u * n;
  }
  if (tint) { o.col = new Uint8Array(d.col); for (let i = 0; i < d.n; i++) { o.col[i * 4] *= tint.r; o.col[i * 4 + 1] *= tint.g; o.col[i * 4 + 2] *= tint.b; } }
  return o;
}
