// Ground that goes up and down. A grid of real heights, two triangles to a square, and everything painted on
// the ground (parks, streets, piers) cut along those same triangles, so it lies exactly on the slope.
import * as THREE from 'three';

export function makeHills({ x: X, z: Z, cell, nx, nz, h }) {
  const H = Float32Array.from(h, (v) => v / 10), at = (i, j) => H[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  const ground = (x, z) => {
    let u = Math.min(nx - 1.001, Math.max(0, (x - X) / cell)), v = Math.min(nz - 1.001, Math.max(0, (z - Z) / cell)); const i = Math.floor(u), j = Math.floor(v), k = j * nx + i, a = H[k], d = H[k + nx + 1]; u -= i; v -= j;
    return u > v ? a + (H[k + 1] - a) * u + (d - H[k + 1]) * v : a + (d - H[k + nx]) * u + (H[k + nx] - a) * v;
  };
  // which way is up, smoothed over `r` metres. Writes x and z of the slope: how much it climbs for each metre.
  const slope = (x, z, r, out) => { const s = Math.max(2, r); out.x = (ground(x + s, z) - ground(x - s, z)) / (2 * s); out.y = (ground(x, z + s) - ground(x, z - s)) / (2 * s); return out; };
  // the height of the ball's lowest point, when a ball of radius r rests here
  const rest = (x, z, r) => {
    let y = ground(x, z); if (r < 3) return y;
    for (const q of [.4, .75]) { const d = r * q, drop = r - Math.sqrt(r * r - d * d); for (let k = 0; k < 8; k++) y = Math.max(y, ground(x + Math.cos(k * .785) * d, z + Math.sin(k * .785) * d) - drop); }
    return y;
  };
  const light = new THREE.Vector3(-.55, .8, .45).normalize();
  const shade = (x, z) => { const c = cell, a = (ground(x - c, z) - ground(x + c, z)) / (2 * c), b = (ground(x, z - c) - ground(x, z + c)) / (2 * c), l = Math.hypot(a, 1, b); return .5 + .5 * Math.max(0, (a * light.x + light.y + b * light.z) / l) / light.y; };

  // ---------- Painting on the ground ----------
  const BLOCK = 25, blocks = new Map(); // one mesh to every 25 squares, 800 m
  const clip = (p, axis, edge, keep) => { // p is [x, z, u, v, ...]; keeps the side where axis(x, z) - edge has the sign of keep
    const out = [], n = p.length / 4; if (!n) return out; let a = (n - 1) * 4, da = (axis(p[a], p[a + 1]) - edge) * keep;
    for (let i = 0; i < n; i++) {
      const b = i * 4, db = (axis(p[b], p[b + 1]) - edge) * keep;
      if (da >= 0 !== db >= 0) { const t = da / (da - db); for (let k = 0; k < 4; k++) out.push(p[a + k] + (p[b + k] - p[a + k]) * t); }
      if (db >= 0) out.push(p[b], p[b + 1], p[b + 2], p[b + 3]); a = b; da = db;
    }
    return out;
  };
  const ax = (x) => x, az = (x, z) => z, V = [];
  function put(p, kind, i, j, convex) {
    const n = p.length / 4; if (n < 3) return; const key = Math.floor(i / BLOCK) * 1000 + Math.floor(j / BLOCK);
    let b = blocks.get(key); if (!b) blocks.set(key, (b = { pos: [], lane: [], tone: [], idx: [] }));
    const o = b.pos.length / 3; for (let k = 0; k < p.length; k += 4) { b.pos.push(p[k], ground(p[k], p[k + 1]), p[k + 1]); b.lane.push(p[k + 2], p[k + 3]); b.tone.push(kind, shade(p[k], p[k + 1])); }
    if (convex || n === 3) for (let k = 2; k < n; k++) b.idx.push(o, o + k - 1, o + k);
    else { V.length = 0; for (let k = 0; k < p.length; k += 4) V.push(new THREE.Vector2(p[k], p[k + 1])); for (const t of THREE.ShapeUtils.triangulateShape(V, [])) b.idx.push(o + t[0], o + t[1], o + t[2]); }
  }
  function cut(p, kind, i0, j0, i1, j1, convex) { // halve it until it sits in one square, then along the square's diagonal
    if (p.length < 12) return;
    if (i1 - i0 > 1 && i1 - i0 >= j1 - j0) { const m = (i0 + i1) >> 1; cut(clip(p, ax, X + m * cell, -1), kind, i0, j0, m, j1, convex); cut(clip(p, ax, X + m * cell, 1), kind, m, j0, i1, j1, convex); return; }
    if (j1 - j0 > 1) { const m = (j0 + j1) >> 1; cut(clip(p, az, Z + m * cell, -1), kind, i0, j0, i1, m, convex); cut(clip(p, az, Z + m * cell, 1), kind, i0, m, i1, j1, convex); return; }
    const x0 = X + i0 * cell, z0 = Z + j0 * cell, d = (x, z) => x - x0 - (z - z0);
    put(clip(p, d, 0, 1), kind, i0, j0, convex); put(clip(p, d, 0, -1), kind, i0, j0, convex);
  }
  function paint(p, kind, convex) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let k = 0; k < p.length; k += 4) { a = Math.min(a, p[k]); c = Math.max(c, p[k]); b = Math.min(b, p[k + 1]); d = Math.max(d, p[k + 1]); }
    const X1 = X + (nx - 1) * cell, Z1 = Z + (nz - 1) * cell;
    if (a < X) { p = clip(p, ax, X, 1); a = X; } if (c > X1) { p = clip(p, ax, X1, -1); c = X1; } if (b < Z) { p = clip(p, az, Z, 1); b = Z; } if (d > Z1) { p = clip(p, az, Z1, -1); d = Z1; }
    if (p.length >= 12) cut(p, kind, Math.floor((a - X) / cell), Math.floor((b - Z) / cell), Math.ceil((c - X) / cell), Math.ceil((d - Z) / cell), convex);
  }
  return {
    ground, slope, rest,
    area(list, kind) { for (const p of list) { const q = []; for (let k = 0; k < p.length; k += 2) q.push(p[k], p[k + 1], 0, 0); paint(q, kind, false); } },
    strip(g, kind) { // g: what strips() in city.js makes, four corners to a stretch of street
      const P = g.attributes.position.array, L = g.attributes.lane.array, I = g.index.array, c = (k) => [P[k * 3], P[k * 3 + 2], L[k * 2], L[k * 2 + 1]];
      for (let k = 0; k < I.length; k += 6) { const q = I[k + 4]; paint([...c(q - 3), ...c(q - 2), ...c(q), ...c(q - 1)], kind, true); }
    },
    meshes(material) {
      const out = []; for (const b of blocks.values()) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('lane', new THREE.Float32BufferAttribute(b.lane, 2)); g.setAttribute('tone', new THREE.Float32BufferAttribute(b.tone, 2)); g.setIndex(b.idx);
        const m = new THREE.Mesh(g, material); m.matrixAutoUpdate = false; m.renderOrder = -9; out.push(m);
      } blocks.clear(); return out;
    },
  };
}
// What is painted, in order: each lies a hair above the one before.
export const TONES = ['#d3d3b4', '#8fcf6a', '#5cc3e6', '#8fcf6a', '#c9bda6', '#e4dac8', '#7d8494'];
