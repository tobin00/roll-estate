// The two grandest landmarks, built from their real dimensions instead of downloaded: the United States Capitol and the Golden Gate Bridge.
// Each works in its own frame, in metres, and returns what it stands on, so a small ball can be stopped by it.
import * as THREE from 'three';

const paint = (hex, kind = 25.5) => Object.assign(new THREE.Color(hex), { kind }), UP = [0, 1, 0], DOWN = [0, -1, 0];

// Puts simple shapes into a chunk (see city.js). ox, oz: where the frame's middle is on the map. turn: how far it is turned, as a unit vector for the frame's own x.
class Maker {
  constructor(ch, ox, oz, cx = 1, cz = 0) { Object.assign(this, { ch, ox, oz, cx, cz }); }
  at(x, z) { return [this.ox + x * this.cx - z * this.cz, this.oz + x * this.cz + z * this.cx]; }
  v(x, y, z, n, c, u = -10 - Math.abs(x + z * 1.01), w = y) { const p = this.at(x, z); return this.ch.v(p[0], y, p[1], [n[0] * this.cx - n[2] * this.cz, n[1], n[0] * this.cz + n[2] * this.cx], c, u, w); }
  quad(a, b, c, d, n, col, uv) { const q = [a, b, c, d].map((p, i) => this.v(...p, n, col, ...(uv ? uv[i] : []))); this.ch.tris(q[0], q[1], q[2], q[0], q[2], q[3]); }
  // An upright box. open: leave out the top or the underside when nobody can see it
  box(x0, x1, y0, y1, z0, z1, c, { top = c, under = false } = {}) {
    const side = (ax, az, bx, bz, n) => { const l = Math.hypot(bx - ax, bz - az), k = (ax + az) % 7; this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], n, c, [[-17 - k, y0], [-17 - k - l, y0], [-17 - k - l, y1], [-17 - k, y1]]); };
    side(x0, z0, x1, z0, [0, 0, -1]); side(x1, z0, x1, z1, [1, 0, 0]); side(x1, z1, x0, z1, [0, 0, 1]); side(x0, z1, x0, z0, [-1, 0, 0]);
    if (top) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], UP, top, [[-10, 0], [-10 - x1 + x0, 0], [-10 - x1 + x0, z1 - z0], [-10, z1 - z0]]);
    if (under) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], DOWN, c);
  }
  // A girder from one point to another, w wide and h tall
  beam(a, b, w, h, c) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), r = new THREE.Vector3(d.z, 0, -d.x); if (r.lengthSq() < 1e-6) r.set(1, 0, 0); r.normalize(); const u = d.clone().cross(r).normalize().multiplyScalar(-1);
    const p = (e, i, j) => [e[0] + r.x * i * w / 2 + u.x * j * h / 2, e[1] + r.y * i * w / 2 + u.y * j * h / 2, e[2] + r.z * i * w / 2 + u.z * j * h / 2];
    for (const [i0, j0, i1, j1, n, s] of [[-1, -1, -1, 1, r, -1], [1, 1, 1, -1, r, 1], [-1, 1, 1, 1, u, 1], [1, -1, -1, -1, u, -1]]) this.quad(p(a, i0, j0), p(b, i0, j0), p(b, i1, j1), p(a, i1, j1), [n.x * s, n.y * s, n.z * s], c);
  }
  rod(a, b, w, c) { // something thin: two crossed strips, a quarter of a girder's triangles
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), r = new THREE.Vector3(d.z, 0, -d.x); if (r.lengthSq() < 1e-6) r.set(1, 0, 0); r.normalize(); const u = d.clone().cross(r).normalize(); w /= 2;
    for (const [p, n] of [[r, u], [u, r]]) this.quad([a[0] - p.x * w, a[1] - p.y * w, a[2] - p.z * w], [b[0] - p.x * w, b[1] - p.y * w, b[2] - p.z * w], [b[0] + p.x * w, b[1] + p.y * w, b[2] + p.z * w], [a[0] + p.x * w, a[1] + p.y * w, a[2] + p.z * w], [n.x, Math.abs(n.y), n.z], c);
  }
  tube(points, r, sides, c) { // smooth and round, along a line
    let was; points.forEach((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), x = new THREE.Vector3(d.z, 0, -d.x).normalize(), y = d.clone().cross(x), ring = [];
      for (let k = 0; k <= sides; k++) { const t = k / sides * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)); ring.push(this.v(p[0] + n.x * r, p[1] + n.y * r, p[2] + n.z * r, [n.x, n.y, n.z], c)); }
      if (was) for (let k = 0; k < sides; k++) this.ch.tris(was[k], was[k + 1], ring[k + 1], was[k], ring[k + 1], ring[k]); was = ring; });
  }
  // Something turned on a lathe: line is [radius, height] from the bottom up. Corners sharper than about 40 degrees stay sharp.
  lathe(line, sides, c, x = 0, z = 0, start = 0) {
    const dir = (i) => { const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    for (let i = 0; i < line.length - 1; i++) { const n = dir(i), soft = (j) => { if (j < 0 || j > line.length - 2) return n; const m = dir(j); if (m[0] * n[0] + m[1] * n[1] < .76) return n; const q = [n[0] + m[0], n[1] + m[1]], l = Math.hypot(...q); return [q[0] / l, q[1] / l]; }, lo = soft(i - 1), hi = soft(i + 1);
      const ring = (p, m) => Array.from({ length: sides + 1 }, (_, k) => { const t = start + k / sides * Math.PI * 2, C = Math.cos(t), S = Math.sin(t); return this.v(x + C * p[0], p[1], z + S * p[0], [C * m[0], m[1], S * m[0]], c, -10 - k / sides * Math.PI * 2 * Math.max(line[i][0], line[i + 1][0]), p[1] + p[0] * .5); }), A = ring(line[i], lo), B = ring(line[i + 1], hi);
      for (let k = 0; k < sides; k++) { if (line[i + 1][0] > .001) this.ch.tris(A[k], A[k + 1], B[k + 1], A[k], B[k + 1], B[k]); else this.ch.tris(A[k], A[k + 1], B[k]); } }
  }
  prism(poly, y0, y1, c, top = c) { // poly: [x, z] points, going round
    let u = -10; const n = poly.length, area = poly.reduce((a, p, i) => { const q = poly[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), s = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [(b[1] - a[1]) / l * s, 0, -(b[0] - a[0]) / l * s], c, [[u, y0], [u - l, y0], [u - l, y1], [u, y1]]); u -= l; }
    if (top) { const mx = poly.reduce((a, p) => a + p[0], 0) / n, mz = poly.reduce((a, p) => a + p[1], 0) / n, o = poly.map((p) => this.v(p[0], y1, p[1], UP, top, -10 - Math.abs(p[0] - mx), Math.abs(p[1] - mz))), m = this.v(mx, y1, mz, UP, top, -10, 0); o.forEach((k, i) => this.ch.tris(m, k, o[(i + 1) % n])); }
  }
  column(x, z, y0, y1, r, c, sides = 8) { const h = y1 - y0; this.lathe([[r * 1.4, y0], [r, y0 + r * .9], [r * .87, y1 - h * .12], [r * 1.5, y1]], sides, c, x, z); }
  // One sash window on a wall, W wide and H tall with its frame. It borrows the glass, blinds, reflections and evening lights that city.js draws on every building.
  pane(x, y, z, nx, nz, W, H, c, id) {
    const o = .07, X = x + nx * o, Z = z + nz * o, tx = -nz * W / 2, tz = nx * W / 2, u0 = (id + .24) * 2.5, u1 = (id + .76) * 2.5, row = 2 + id % 5, v0 = (row + .17) * 3.2, v1 = (row + .99) * 3.2;
    this.quad([X - tx, y, Z - tz], [X + tx, y, Z + tz], [X + tx, y + H, Z + tz], [X - tx, y + H, Z - tz], [nx, 0, nz], c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  rect(x0, x1, z0, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => this.at(x, z)); }

  // A model made elsewhere, with its light smoothed over the corners. pos and idx as in the data files; place turns a corner into the frame's metres
  mesh(pos, idx, c, place) {
    const n = pos.length / 3, P = Array.from({ length: n }, (_, i) => place(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])), N = P.map(() => new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < idx.length; i += 3) { const [p, q, r] = [P[idx[i]], P[idx[i + 1]], P[idx[i + 2]]]; a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).cross(b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2])); for (let k = 0; k < 3; k++) N[idx[i + k]].add(a); }
    const v = P.map((p, i) => this.v(...p, N[i].normalize().toArray(), c)); for (const i of idx) this.ch.tris(v[i]);
  }
}
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- The Capitol. x runs east, z south, from under the middle of the dome ----------
function capitol(ch, stone, iron) {
  const m = new Maker(ch, -1080.8, -623.8), trim = paint('#dcd7ca'), lead = paint('#a3a7a4'), bronze = paint('#4c5a4e'), dark = Object.assign(stone.clone().multiplyScalar(.9), { kind: stone.kind }); let id = 3;
  const TOP = 18.6, BASE = 6;
  // One wing: rusticated ground floor, tall main floor with pilasters, entablature, balustrade
  const wing = (x0, x1, z0, z1, skip = '') => {
    m.box(x0 - .5, x1 + .5, 0, 1.1, z0 - .5, z1 + .5, dark); m.box(x0 - .18, x1 + .18, 1.1, BASE, z0 - .18, z1 + .18, dark); m.box(x0 - .4, x1 + .4, BASE, BASE + .5, z0 - .4, z1 + .4, trim); m.box(x0, x1, BASE + .5, TOP, z0, z1, stone, { top: null });
    m.box(x0 - .45, x1 + .45, TOP, TOP + 1.9, z0 - .45, z1 + .45, trim, { under: true }); m.box(x0 - 1.15, x1 + 1.15, TOP + 1.9, TOP + 2.5, z0 - 1.15, z1 + 1.15, trim, { top: lead, under: true });
    const walls = [['w', x0, z0, x0, z1, -1, 0], ['e', x1, z0, x1, z1, 1, 0], ['n', x0, z0, x1, z0, 0, -1], ['s', x0, z1, x1, z1, 0, 1]];
    for (const [k, ax, az, bx, bz, nx, nz] of walls) {
      const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 4.1)), dx = (bx - ax) / l, dz = (bz - az) / l, X = (a, o) => ax + dx * a + nx * o, Z = (a, o) => az + dz * a + nz * o;
      for (let i = 0; i < n; i++) { const a = (i + .5) * l / n; if (skip.includes(k)) continue; id++;
        m.pane(X(a, .18), 2.2, Z(a, .18), nx, nz, 1.9, 2.6, dark, id); m.pane(X(a, 0), 7.9, Z(a, 0), nx, nz, 2.1, 5, stone, id + 40); m.pane(X(a, 0), 14.4, Z(a, 0), nx, nz, 1.9, 2.7, stone, id + 90);
        const h = 13, t = 1.5; m.box(Math.min(X(a - t, 0), X(a + t, .5)), Math.max(X(a - t, 0), X(a + t, .5)), h, h + .3, Math.min(Z(a - t, 0), Z(a + t, .5)), Math.max(Z(a - t, 0), Z(a + t, .5)), trim, { under: true }); } // a hood over each tall window
      for (let i = 0; i <= n; i++) { const a = Math.min(l - .45, Math.max(.45, i * l / n)), p = [X(a - .42, 0), X(a + .42, .32)], q = [Z(a - .42, 0), Z(a + .42, .32)]; m.box(Math.min(...p), Math.max(...p), BASE + .5, TOP, Math.min(...q), Math.max(...q), trim, { top: null }); }
      // balustrade: a rail on little posts
      const y = TOP + 2.5; for (let i = 0; i < n * 3; i++) { const a = (i + .5) * l / n / 3; m.rod([X(a, -.3), y, Z(a, -.3)], [X(a, -.3), y + 1.05, Z(a, -.3)], i % 3 ? .42 : .9, trim); } m.beam([X(0, -.3), y + 1.2, Z(0, -.3)], [X(l, -.3), y + 1.2, Z(l, -.3)], .55, .3, trim);
    }
  };
  // A porch of columns on a podium facing (nx, nz), its back wall through (x, z). gable: how many columns sit under the pediment
  const porch = (x, z, nx, nz, count, gap, deep, gable, stairs = 0) => {
    const tx = -nz, tz = nx, P = (a, o) => [x + tx * a + nx * o, z + tz * a + nz * o], B = (a0, a1, o0, o1, y0, y1, c, o) => { const p = P(a0, o0), q = P(a1, o1); m.box(Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[1], q[1]), Math.max(p[1], q[1]), c, o); }, w = (count - 1) * gap / 2, g = (gable - 1) * gap / 2;
    B(-w - 1.3, w + 1.3, 0, deep + 1.2, 0, BASE, dark, { top: trim });
    for (let i = 0; i < count; i++) for (const o of deep > 5 && i % 2 ? [deep, deep - 3.4] : [deep]) { const p = P(-w + i * gap, o); m.column(...p, BASE, TOP, .68, trim); }
    B(-w - 1, w + 1, 0, deep + .9, TOP, TOP + 1.9, trim, { under: true }); B(-w - 1.6, w + 1.6, 0, deep + 1.5, TOP + 1.9, TOP + 2.5, trim, { top: lead, under: true });
    if (gable) { const y = TOP + 2.5, rise = (g + 1.6) * .3, e = g + 1.6, F = (a, yy, o) => { const p = P(a, o); return [p[0], yy, p[1]]; }, f = deep + 1; // the pediment, its sloping edges, and the roof behind
      const tri = (o, c) => { const q = [F(-e, y, o), F(e, y, o), F(0, y + rise, o)].map((p) => m.v(...p, [nx, 0, nz], c)); m.ch.tris(...q); }; tri(f - .35, stone);
      for (const s of [-1, 1]) { m.beam(F(s * e, y + .25, f), F(0, y + rise + .25, f), 1.4, .55, trim); const l = Math.hypot(e, rise), n = [tx * s * rise / l, e / l, tz * s * rise / l]; m.quad(F(s * e, y + .3, f), F(0, y + rise + .3, f), F(0, y + rise + .3, -4), F(s * e, y + .3, -4), n, lead); }
      for (let i = -3; i <= 3; i++) { const h = rise * (1 - Math.abs(i) / 4.4) * .72; if (h > .5) m.lathe([[.5, y], [.42, y + h * .55], [.22, y + h * .78], [.26, y + h * .88], [0, y + h]], 6, trim, ...P(i * e / 4.6, f - .2)); } } // figures in the pediment
    if (stairs) { const n = 14; for (let i = 0; i < n; i++) { const o0 = deep + 1.2 + i * stairs / n; B(-g - 1, g + 1, o0, o0 + stairs / n, 0, BASE * (1 - (i + 1) / (n + 1)), trim); } for (const s of [-1, 1]) { B(s * (g + 1), s * (g + 3.2), deep + 1.2, deep + 1.2 + stairs * .45, 0, BASE, dark, { top: trim }); B(s * (g + 1), s * (g + 3.2), deep + 1.2 + stairs * .45, deep + 1.2 + stairs * .9, 0, BASE * .5, dark, { top: trim }); } }
  };
  // West terrace, then the old building, the links and the two big wings
  m.box(-43.5, -24, 0, 5.4, -66, 66, dark, { top: trim }); for (let z = -62; z <= 62; z += 5.2) m.pane(-43.5, 1, z, -1, 0, 2.6, 3.6, dark, ++id); m.beam([-43.2, 6.4, -66], [-43.2, 6.4, 66], .6, .35, trim); for (let z = -65; z <= 65; z += 2.6) m.rod([-43.2, 5.4, z], [-43.2, 6.3, z], .5, trim);
  wing(-22, 22, -53, 53); wing(-33, -22, -23, 23, 'e'); wing(22, 31, -26, 26, 'w'); for (const s of [-1, 1]) { const a = (p, q) => (s > 0 ? [p, q] : [-q, -p]); wing(-9, 17, ...a(53, 69), 'ns'); wing(-35, 39, ...a(69, 113.5), s > 0 ? 'n' : 's'); porch(17, s * 61, 1, 0, 4, 3.6, 2.6, 0); porch(-9, s * 61, -1, 0, 4, 3.6, 2.6, 0); }
  porch(31, 0, 1, 0, 14, 3.9, 6.5, 8, 13); porch(-33, 0, -1, 0, 10, 4.1, 2.8, 0);
  for (const s of [-1, 1]) { porch(39, s * 91.2, 1, 0, 10, 4, 6, 8, 15); porch(2, s * 113.5, 0, s, 14, 4.3, 2.8, 0); porch(-35, s * 91.2, -1, 0, 8, 4.3, 2.8, 0);
    m.lathe([[7.4, 21], [7.4, 23.6], [7, 23.8], [6.7, 24], [6, 25.8], [4.4, 27.3], [2.2, 28.1], [1.5, 28.2], [1.5, 29.6], [1.7, 29.7], [0, 30.6]], 24, lead, 0, s * 38); m.box(-18, 20, 21, 23, s > 0 ? 76 : -106, s > 0 ? 106 : -76, trim, { top: lead }); } // low domes over the old House and Senate, roof lights on the new ones
  // The dome: cast iron, painted to match the stone
  const ring = (n, r, fn) => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2; fn(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)); } };
  m.box(-22.5, 22.5, 21, 24.5, -22.5, 22.5, stone, { top: lead }); m.lathe([[24.3, 24.5], [24.3, 25.6], [22.9, 28]], 8, iron, 0, 0, Math.PI / 8); m.lathe([[23, 28], [0, 28]], 8, iron, 0, 0, Math.PI / 8); m.lathe([[21, 28], [21, 30.4], [21.7, 30.6], [21.7, 31.2], [16, 31.2]], 48, iron);
  m.lathe([[16.2, 31.2], [16.2, 41]], 48, iron); ring(36, 19.6, (x, z) => m.column(x, z, 31.2, 40.2, .58, iron, 8)); ring(36, 16.25, (x, z, nx, nz) => m.pane(x, 33, z, nx, nz, 1.9, 5.4, iron, ++id)); // the ring of 36 columns
  m.lathe([[16.2, 40.2], [20.4, 40.2], [20.4, 41.6], [21.2, 41.9], [21.2, 42.5], [16, 42.5]], 48, iron); ring(36, 20.2, (x, z) => m.lathe([[.34, 42.5], [.34, 43.6]], 4, iron, x, z)); m.lathe([[20, 43.6], [20.5, 43.6], [20.5, 43.95], [20, 43.95]], 48, iron);
  m.lathe([[16.3, 42.5], [16.3, 51], [17.3, 51.3], [17.3, 52], [15.4, 52.2]], 48, iron); ring(36, 16.35, (x, z, nx, nz) => m.pane(x, 44.2, z, nx, nz, 1.7, 5.2, iron, ++id)); ring(36, 16.5, (x, z, nx, nz) => { const a = Math.atan2(nz, nx) + Math.PI / 36, X = Math.cos(a) * 16.55, Z = Math.sin(a) * 16.55; m.lathe([[.5, 42.5], [.5, 51]], 6, iron, X, Z); });
  m.lathe([[15.4, 52.2], [15.1, 54.4], [15.6, 54.7], [15.6, 55.2], [14.6, 55.3]], 48, iron); ring(36, 15.4, (x, z) => m.lathe([[.55, 52.2], [.4, 54.5]], 5, iron, x, z));
  const shell = Array.from({ length: 13 }, (_, i) => { const t = i / 12 * 1.2; return [14.4 * Math.cos(t) ** .92, 55.3 + 13.6 * Math.sin(t)]; }); m.lathe(shell, 48, iron);
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, C = Math.cos(a), S = Math.sin(a); for (let k = 0; k < 12; k += 2) { const [p, q] = [shell[k], shell[k + 2]]; m.beam([C * p[0], p[1], S * p[0]], [C * q[0], q[1], S * q[0]], .55 * q[0] / 14.4 + .2, .5, iron); } } // ribs
  for (const [k, s] of [[2, 1.5], [5, 1.15], [8, .8]]) ring(36, shell[k][0] + .12, (x, z, nx, nz) => m.pane(x, shell[k][1] - s * .3, z, nx, nz, s * .8, s * 1.5, iron, ++id)); // and the small windows between them
  const [r, y] = shell[12]; m.lathe([[r, y], [r + 1.1, y + .2], [r + 1.1, y + 1], [3.5, y + 1.1]], 24, iron); ring(12, 4.1, (x, z) => m.column(x, z, y + 1, y + 7.4, .3, iron, 6)); m.lathe([[2.9, y + 1], [2.9, y + 7.4], [4.8, y + 7.4], [4.9, y + 8.3], [3.6, y + 8.6], [3.1, y + 10], [1.9, y + 11], [1.5, y + 11.2], [1.5, y + 12.4], [1, y + 12.6]], 24, iron);
  const f = y + 12.5; m.lathe([[1.15, f], [1.2, f + .5], [.95, f + .9], [1.05, f + 1.1], [.78, f + 2.8], [.86, f + 3.7], [.6, f + 4.5], [.26, f + 4.75], [.36, f + 5.1], [.3, f + 5.5], [.42, f + 5.6], [0, f + 6.1]], 12, bronze); m.beam([.7, f + 1.2, .5], [.95, f + 3.4, .6], .22, .22, bronze); m.beam([-.3, f + 4, -.7], [.2, f + 1.6, -1.1], .3, .3, bronze); // the Statue of Freedom
  for (const s of [-1, 1]) { m.beam([30, 21, s * 24], [30, 31, s * 24], .18, .18, trim); for (let i = 0; i < 7; i++) m.quad([30, 28.3 + i * .36, s * 24], [30, 28.3 + i * .36, s * 24 + 4.4], [30, 28.66 + i * .36, s * 24 + 4.4], [30, 28.66 + i * .36, s * 24], [1, 0, 0], paint(i % 2 ? '#eeeae0' : '#b02a35')); for (const o of [-.03, .03]) m.quad([30 + o, 29.38, s * 24], [30 + o, 29.38, s * 24 + 1.9], [30 + o, 30.82, s * 24 + 1.9], [30 + o, 30.82, s * 24], [1, 0, 0], paint('#27386b')); }
  return { h: f + 6.1, size: 116, vol: 395408, outlines: [m.rect(-43.5, 38.7, -66, 66), m.rect(-37.8, 46, 69, 116.3), m.rect(-37.8, 46, -116.3, -69), m.rect(-9, 20, 66, 69), m.rect(-9, 20, -69, -66), m.rect(38.7, 51.7, -17.9, 17.9), m.rect(46, 61.2, 74, 108.4), m.rect(46, 61.2, -108.4, -74)] };
}

// ---------- The Golden Gate Bridge. z runs along it from the middle towards San Francisco, x across ----------
function goldenGate(ch) {
  const S = [-5946.9, -1476.5], N = [-6062.5, -2739.5], half = Math.hypot(S[0] - N[0], S[1] - N[1]) / 2, dx = (S[0] - N[0]) / half / 2, dz = (S[1] - N[1]) / half / 2, m = new Maker(ch, (S[0] + N[0]) / 2, (S[1] + N[1]) / 2, dz, -dx);
  const red = paint('#bb4732'), deep = paint('#a53c2a'), pale = paint('#c65540'), stone = paint('#b4ab9b', 4), road = paint('#4c4d50'), walk = paint('#9a948a'), white = paint('#d9d8d2'), gold = paint('#d6a43a'), lamp = paint('#ffe2ae');
  const SIDE = 343, END = half + SIDE, LAST = END + 97, X = 13.7, deck = (z) => { const a = Math.abs(z); return a < half ? 81 - 7.3 * (a / half) ** 2 : Math.max(66.9, 73.7 - .0195 * (a - half)); };
  const cable = (z) => { const a = Math.abs(z); if (a <= half) return 84.6 + 142 * (a / half) ** 2; const t = (a - half) / SIDE; return 226.6 + (deck(END) + 3 - 226.6) * t - 40 * t * (1 - t); };
  // Towers: each leg steps in as it climbs, with fluted corners, and the struts between are faced with ribs
  const leg = (x, z, w, l, y0, y1) => { const a = w / 2, b = l / 2, p = w * .11, q = l * .11; m.prism([[-a, -b + 2 * q], [-a + p, -b + 2 * q], [-a + p, -b + q], [-a + 2 * p, -b + q], [-a + 2 * p, -b], [a - 2 * p, -b], [a - 2 * p, -b + q], [a - p, -b + q], [a - p, -b + 2 * q], [a, -b + 2 * q], [a, b - 2 * q], [a - p, b - 2 * q], [a - p, b - q], [a - 2 * p, b - q], [a - 2 * p, b], [-a + 2 * p, b], [-a + 2 * p, b - q], [-a + p, b - q], [-a + p, b - 2 * q], [-a, b - 2 * q]].map(([i, j]) => [x + i, z + j]), y0, y1, red, pale); if (y0 > 70) for (const s of [-1, 1]) for (const k of [-.18, .18]) m.box(x + k * w - .22, x + k * w + .22, y0, y1 - .6, s > 0 ? z + b : z - b - .3, s > 0 ? z + b + .3 : z - b, deep); };
  const STEP = [[12, 74, 10.2, 16.4], [74, 113, 9, 14.6], [113, 151, 7.9, 12.8], [151, 187, 6.8, 11], [187, 223, 5.8, 9.4]];
  for (const z of [half, -half]) {
    for (const x of [-X, X]) { for (const [y0, y1, w, l] of STEP) leg(x, z, w, l, y0, y1); m.box(x - 2.2, x + 2.2, 223, 226, z - 3.6, z + 3.6, pale); m.box(x - 1.4, x + 1.4, 226, 228.4, z - 2.4, z + 2.4, red); m.lathe([[.35, 228.4], [.35, 229.6], [0, 230]], 6, paint('#ff4a3a'), x, z); }
    STEP.slice(1).forEach(([y0, y1, w, l], i) => { const a = X - w / 2 + .3, h = 9.6 - i * .9, t = l * .34, y = y1 - h - (i === 3 ? 0 : 1.5); m.box(-a, a, y, y + h, z - t, z + t, red, { under: true, top: pale }); m.box(-a, a, y + h - 1, y + h + .3, z - t - .5, z + t + .5, pale, { under: true }); m.box(-a, a, y, y + .9, z - t - .4, z + t + .4, pale, { under: true });
      for (let k = -4; k <= 4; k++) { const rise = h * (.86 - Math.abs(k) * .05); for (const s of [-1, 1]) m.box(k * a / 4.9 - .42, k * a / 4.9 + .42, y + .9, y + rise, s > 0 ? z + t : z - t - .38, s > 0 ? z + t + .38 : z - t, deep); }
      for (const s of [-1, 1]) for (const [c, d] of [[3.4, 1.6], [2.1, 3.2], [1, 5]]) m.box(s > 0 ? a - c : -a, s > 0 ? a : -a + c, y - d, y, z - t * .9, z + t * .9, red, { under: true }); }); // stepped brackets in the corners
    for (const [y0, y1] of [[15, 38], [40, 64]]) for (const q of [-5, 5]) { m.beam([-X + 4, y0, z + q], [X - 4, y1, z + q], 1.5, 2, red); m.beam([X - 4, y0, z + q], [-X + 4, y1, z + q], 1.5, 2, red); m.beam([-X + 4, y1 + 1, z + q], [X - 4, y1 + 1, z + q], 1.5, 2.2, red); }
    const oval = (a, b) => Array.from({ length: 28 }, (_, i) => { const t = i / 28 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** .6 * a, z + Math.sign(s) * Math.abs(s) ** .6 * b]; }); m.prism(oval(27, 15), -4, 8.5, stone); m.prism(oval(23, 12), 8.5, 12, stone);
    if (z > 0) { const A = oval(46, 27), B = oval(42, 23), o = A.map((p) => m.v(p[0], 4.6, p[1], UP, stone)), i = B.map((p) => m.v(p[0], 4.6, p[1], UP, stone)); m.prism(A, -4, 4.6, stone, null); m.prism(B, 0, 4.6, stone, null); A.forEach((_, k) => { const n = (k + 1) % A.length; ch.tris(o[k], o[n], i[n], o[k], i[n], i[k]); }); } // the south tower stands in a ring of concrete
  }
  // Cables, their ropes, and the truss that stiffens the road
  for (const x of [-X, X]) {
    const line = []; for (let z = -END; z < -half; z += 21.4) line.push(z); for (let i = 0; i <= 64; i++) line.push(-half + i * half / 32); for (let z = half + 21.4; z <= END; z += 21.4) line.push(z); m.tube([...line.map((z) => [x, cable(z), z]), [x, 64, END + 22]], .62, 6, red);
    const step = half / 42; for (let i = -64; i <= 64; i++) { const z = i * step; if (Math.abs(Math.abs(z) - half) < 4 || Math.abs(z) > END - 12 || cable(z) - deck(z) < 1.6) continue; for (const q of [-.35, .35]) m.rod([x, deck(z) - .5, z + q], [x, cable(z), z + q], .17, red); m.box(x - .8, x + .8, cable(z) - .85, cable(z) + .85, z - .7, z + .7, pale, { top: null }); }
    for (let i = -Math.floor(END / step); i < Math.floor(LAST / step); i++) { const a = i * step, b = a + step, c = (a + b) / 2, A = deck(a) - .4, B = deck(b) - .4, C = deck(c) - .4, H = 7.2; m.beam([x, A - H, a], [x, B - H, b], .9, .9, red); m.rod([x, A - H, a], [x, C - .8, c], .6, deep); m.rod([x, C - .8, c], [x, B - H, b], .6, deep); m.rod([x, A - H, a], [x, A - .5, a], .55, red); m.rod([x, C - H, c], [x, C - .5, c], .5, red);
      if (x > 0) { m.rod([-X, A - H, a], [X, A - H, a], .8, deep); m.rod([-X, A - H, a], [X, B - H, b], .55, deep); } }
  }
  const len = 15; for (let z = -END - 40; z < LAST + 14; z += len) { const e = Math.min(LAST + 14, z + len), A = deck(z), B = deck(e), strip = (x0, x1, y, c, n = UP) => m.quad([x0, A + y, z], [x1, A + y, z], [x1, B + y, e], [x0, B + y, e], n, c);
    strip(-9.6, 9.6, 0, road); strip(-13.2, -9.6, .25, walk); strip(9.6, 13.2, .25, walk); strip(-14.6, 14.6, -1.1, deep, DOWN);
    for (const s of [-1, 1]) { m.quad([s * 9.6, A, z], [s * 9.6, A + .25, z], [s * 9.6, B + .25, e], [s * 9.6, B, e], [-s, 0, 0], walk); m.quad([s * 14.6, A - 1.1, z], [s * 14.6, A + .3, z], [s * 14.6, B + .3, e], [s * 14.6, B - 1.1, e], [s, 0, 0], red); strip(s > 0 ? 13.2 : -14.6, s > 0 ? 14.6 : -13.2, .3, red); for (const y of [.75, 1.45]) m.rod([s * 14.4, A + y, z], [s * 14.4, B + y, e], .16, red); for (let k = 0; k < 4; k++) { const q = z + (e - z) * k / 4; m.rod([s * 14.4, deck(q) + .3, q], [s * 14.4, deck(q) + 1.5, q], .16, red); } }
    for (const x of [-6.4, -3.2, 3.2, 6.4]) m.quad([x - .09, A + .05, z + 2], [x + .09, A + .05, z + 2], [x + .09, (A + B) / 2 + .05, z + 7.5], [x - .09, (A + B) / 2 + .05, z + 7.5], UP, white); strip(-.3, .3, .05, gold); }
  for (let z = -END; z < LAST; z += 46) for (const s of [-1, 1]) { const x = s * 9.9, y = deck(z); m.rod([x, y, z], [x, y + 8.4, z], .34, red); m.rod([x, y + 8.3, z], [x - s * 1.9, y + 8.9, z], .28, red); m.box(x - s * 2.1 - .45, x - s * 2.1 + .45, y + 8.5, y + 9.1, z - .3, z + .3, lamp, { under: true }); }
  // San Francisco's end: two concrete pylons, the steel arch over Fort Point between them, and the anchorage. Marin's end: one pylon on the hillside
  const pylon = (z, y = -2) => { for (const x of [-X, X]) { m.box(x - 4.6, x + 4.6, y, deck(z) + 7, z - 6, z + 6, stone); m.box(x - 3.6, x + 3.6, deck(z) + 7, deck(z) + 10, z - 4.8, z + 4.8, stone); for (const k of [-2, 0, 2]) m.box(x + k - .4, x + k + .4, y, deck(z) + 5.5, z - 6.35, z + 6.35, stone); } m.box(-9.2, 9.2, y, deck(z) - 8.2, z - 4.6, z + 4.6, stone); }; pylon(END + 1); pylon(LAST - 1); pylon(-END - 1, 30);
  const arch = (z) => 14 + 41 * (1 - ((z - (END + LAST) / 2) / ((LAST - END) / 2 - 7)) ** 2), a0 = END + 7.5, a1 = LAST - 7.5; for (const x of [-X + 1, X - 1]) for (let i = 0; i < 14; i++) { const p = a0 + (a1 - a0) * i / 14, q = a0 + (a1 - a0) * (i + 1) / 14; m.beam([x, arch(p), p], [x, arch(q), q], 1.1, 1.5, red); m.beam([x, arch(p) - 4.5, p], [x, arch(q) - 4.5, q], 1, 1, red); m.beam([x, arch(p) - 4.5, p], [x, arch(q), q], .5, .5, deep); if (i) m.beam([x, arch(p) - 4.5, p], [x, deck(p) - 7.5, p], .8, .8, red); if (i && x > 0) m.beam([-X + 1, arch(p), p], [X - 1, arch(p), p], .7, .8, deep); }
  m.box(-17, 17, -2, 62, LAST + 5, LAST + 34, stone); m.box(-15, 15, 62, deck(LAST) + .2, LAST + 5, LAST + 34, stone, { top: road }); m.box(-19, 19, -2, 20, LAST + 5, LAST + 40, stone);
  return { h: 230, size: 150, vol: 42267502, wrap: 1, outlines: [half, -half].map((z) => m.rect(-27, 27, z - 15, z + 15)).concat([m.rect(-18.5, 18.5, END - 6, END + 7), m.rect(-18.5, 18.5, LAST - 7, LAST + 5), m.rect(-19, 19, LAST + 5, LAST + 40), m.rect(-18.5, 18.5, -END - 7, -END + 6)]) };
}

// ---------- Any suspension bridge, from the figures OpenCities gives for it (see bridges in tools/map.mjs). z runs along it ----------
function bridge(ch, s) {
  const [A, B] = [s.towers[0], s.towers.at(-1)], half = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2, dx = (B[0] - A[0]) / half / 2, dz = (B[1] - A[1]) / half / 2, O = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], m = new Maker(ch, ...O, dz, -dx), far = s.ends.map((e) => Math.abs((e[0] - O[0]) * dx + (e[1] - O[1]) * dz)), stone = s.towerWidth > 0 && s.legs === 3;
  const steel = paint(s.color), dim = Object.assign(steel.clone().multiplyScalar(.8), { kind: 25.5 }), rock = paint(s.towerColor ?? s.color, stone ? 4 : 25.5), pale = Object.assign(rock.clone().lerp(new THREE.Color('#ffffff'), .16), { kind: rock.kind }), road = paint('#55565a'), W = s.width / 2, top = A[2], end = (z) => far[z < 0 ? 0 : 1];
  const deck = (z) => { const a = Math.abs(z); return a < half ? s.deck + 3 * (1 - (a / half) ** 2) : lerp(s.deck, s.deck * .62, Math.min(1, (a - half) / (end(z) - half))); }, cable = (z) => { const a = Math.abs(z); if (a <= half) return deck(0) + 2.5 + (top - 1 - deck(0) - 2.5) * (a / half) ** 2; const t = (a - half) / (end(z) - half); return lerp(top - 1, deck(z) + 1, t) - (top - s.deck) * .32 * t * (1 - t); };
  for (const z of [-half, half]) {
    if (stone) { // masonry, with two pointed arches over the road
      const w = s.towerWidth / 2, t = s.legThickness * 1.5, open = (w * 2 - t * 3) / 2, arch = top - 9; m.box(-w - 3, w + 3, -4, 6, z - 10, z + 10, rock); m.box(-w - 1, w + 1, 6, s.deck - 3, z - 7.5, z + 7.5, rock, { top: pale });
      for (const x of [-w + t / 2, 0, w - t / 2]) { m.box(x - t / 2, x + t / 2, s.deck - 3, arch, z - 5.5, z + 5.5, rock); for (const q of [-1, 1]) m.box(x - t / 4, x + t / 4, s.deck - 3, arch - 1, q > 0 ? z + 5.5 : z - 6.6, q > 0 ? z + 6.6 : z - 5.5, pale); }
      for (const c of [-1, 1]) { const mid = c * (t + open) / 2; for (let i = 0; i < 9; i++) { const y0 = arch - 15 + i * 15 / 9, y1 = y0 + 15 / 9 + .02, gap = open / 2 * Math.sqrt(Math.max(0, 1 - ((i + 1) / 9) ** 1.7)); for (const q of [-1, 1]) m.box(q < 0 ? mid - open / 2 : mid + gap, q < 0 ? mid - gap : mid + open / 2, y0, y1, z - 4.6, z + 4.6, rock, { under: true }); } }
      m.box(-w, w, arch, top - 2.4, z - 5.5, z + 5.5, rock, { under: true }); m.box(-w - 1, w + 1, top - 2.4, top, z - 6.8, z + 6.8, pale, { under: true }); m.box(-w - .5, w + .5, arch - .2, arch + 1, z - 6.1, z + 6.1, pale, { under: true });
    } else { const t = Math.max(2.2, s.legThickness), xs = s.cables.length >= 4 ? [s.cables[0], s.cables[1], s.cables.at(-2), s.cables.at(-1)] : s.cables; m.box(-W - 5, W + 5, -4, 9, z - 11, z + 11, paint('#a9a294', 4)); const bars = [...s.crossbars].sort((p, q) => p - q);
      for (const x of xs) for (const q of [-1, 1]) { m.beam([x, 9, z + q * 6], [x, top - 1, z + q * 2], t * .7, t * .8, steel); for (let y = 12; y < top - 6; y += 9) { const g = lerp(6, 2, (y - 9) / (top - 10)), h = lerp(6, 2, Math.min(1, (y) / (top - 10))); m.rod([x, y, z + q * g], [x, y + 9, z - q * h], .6, dim); } }
      for (const y of bars) m.box(xs[0] - t / 2, xs.at(-1) + t / 2, y - 1.6, y + 1.6, z - 2.6, z + 2.6, steel, { under: true });
      for (let i = 0; i < xs.length - 1; i += 2) for (let y = 12; y < top - 14; y += 13) { m.rod([xs[i], y, z], [xs[i + 1], y + 13, z], .9, dim); m.rod([xs[i + 1], y, z], [xs[i], y + 13, z], .9, dim); } for (const x of xs) m.lathe([[1.5, top - 1], [1.5, top + .6], [.5, top + 1.4], [0, top + 3]], 8, steel, x, z); }
  }
  const step = stone ? 9 : 12; for (const x of s.cables) { const line = []; for (let z = -far[0]; z < -half; z += 22) line.push(z); for (let i = 0; i <= 44; i++) line.push(-half + i * half / 22); for (let z = half + 22; z < far[1]; z += 22) line.push(z); line.push(far[1]); m.tube(line.map((z) => [x, cable(z), z]), stone ? .32 : .5, 5, steel);
    for (let z = -far[0] + step; z < far[1]; z += step) if (cable(z) - deck(z) > 2) m.rod([x, deck(z), z], [x, cable(z), z], stone ? .12 : .16, steel);
    if (stone) for (const o of [-half, half]) for (const q of [-1, 1]) for (let i = 1; i <= 12; i++) { const z = o + q * i * 9.5; if (Math.abs(z) < end(z)) m.rod([x, top - 3, o], [x, deck(z), z], .12, steel); } } // the fan of stays that only Brooklyn has
  for (let z = -far[0]; z < far[1]; z += 15) { const e = Math.min(far[1], z + 15), P = deck(z), Q = deck(e), mid = (z + e) / 2, strip = (x0, x1, y, c, n = UP) => m.quad([x0, P + y, z], [x1, P + y, z], [x1, Q + y, e], [x0, Q + y, e], n, c); strip(-W, W, 0, road); strip(-W, W, -1.4, dim, DOWN); if (stone) { strip(-3.2, 3.2, 3.4, paint('#a98d66')); for (const x of [-3.2, 3.2]) m.rod([x, P, z], [x, P + 3.4, z], .4, steel); } else strip(-.3, .3, .05, paint('#d6a43a'));
    for (const x of stone ? [-W, -W / 3, W / 3, W] : [-W, W]) { const H = stone ? 4.6 : 6.5; m.beam([x, P - .7, z], [x, Q - .7, e], .5, 1.5, steel); m.rod([x, P + H, z], [x, Q + H, e], .6, steel); m.rod([x, P, z], [x, deck(mid) + H, mid], .35, dim); m.rod([x, deck(mid) + H, mid], [x, Q, e], .35, dim); m.rod([x, P, z], [x, P + H, z], .35, steel); } }
  const ends = [[-far[0] - 34, -far[0] + 2], [far[1] - 2, far[1] + 34]]; for (const [a, b] of ends) { const y = deck(a < 0 ? -far[0] : far[1]); m.box(-W - 3, W + 3, -2, y - .05, a, b, rock, { top: road }); for (const x of [-W - 3, W + 1.8]) m.box(x, x + 1.2, y - .05, y + 1.4, a, b, pale); for (let z = a + 6; z < b - 4; z += 9) for (const q of [-1, 1]) m.box(q > 0 ? W + 3 : -W - 3.8, q > 0 ? W + 3.8 : -W - 3, -2, y - 3, z - 1, z + 1, pale); }
  return { h: top + 3, size: 118, vol: 9e5, wrap: 1, outlines: [-half, half].map((z) => m.rect(-W - 5, W + 5, z - 10, z + 10)).concat(ends.map(([a, b]) => m.rect(-W - 3.8, W + 3.8, a, b))) };
}

// ---------- The Space Needle ----------
function needle(ch) {
  const m = new Maker(ch, -532, -1204), white = paint('#e6e3da'), grey = paint('#aeb2b2'), dark = paint('#7c8487'), gold = paint('#d9873a'); let id = 5;
  const R = (y) => (y < 113 ? 3.9 + 14.5 * ((113 - y) / 113) ** 1.75 : 3.9 + 7.6 * ((y - 113) / 38) ** 1.7), at = (a, r, side, y) => [Math.cos(a) * r - Math.sin(a) * side, y, Math.sin(a) * r + Math.cos(a) * side];
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + .5; for (const s of [-1, 1]) for (let y = 0; y < 150; y += 7.5) { const e = y + 7.5, w = (v) => 1.5 + 1.1 * Math.abs(v - 113) / 113; m.beam(at(a, R(y), s * w(y), y), at(a, R(e), s * w(e), e), 1.05, 1.7, white); } for (let y = 7.5; y < 150; y += 7.5) { const w = 1.5 + 1.1 * Math.abs(y - 113) / 113; m.beam(at(a, R(y), -w, y), at(a, R(y), w, y), .7, .7, white); if (y % 15 === 0) m.beam(at(a, 2.4, 0, y), at(a, R(y), 0, y), .5, .7, grey); } }
  m.lathe([[3, 0], [3, 150]], 6, grey, 0, 0, .5); for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 1.55; for (let y = 4; y < 148; y += 6) m.rod(at(a, 2.9, -1.3, y), at(a, 2.9, 1.3, y + 6), .35, dark); m.box(Math.cos(a) * 3.4 - 1, Math.cos(a) * 3.4 + 1, 60 + k * 30, 63 + k * 30, Math.sin(a) * 3.4 - 1, Math.sin(a) * 3.4 + 1, gold, { under: true }); }
  m.lathe([[22, 0], [22, 4.6], [22.8, 4.8], [22.8, 5.6], [0, 6]], 36, white); for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; m.pane(Math.cos(a) * 22, .5, Math.sin(a) * 22, Math.cos(a), Math.sin(a), 3.6, 3.9, grey, ++id); } m.lathe([[15, 29], [17.5, 30], [17.5, 30.8], [16, 31], [16, 34], [17.8, 34.4], [17.6, 35], [3, 36.4]], 36, white); for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; m.pane(Math.cos(a) * 16, 31, Math.sin(a) * 16, Math.cos(a), Math.sin(a), 2.7, 3, grey, ++id); }
  // the saucer
  m.lathe([[9, 147.5], [12.5, 149.5], [18, 151.6], [20.8, 153.2], [20.8, 153.9], [15.2, 154.1]], 48, white); m.lathe([[15.2, 154], [15.2, 158.4]], 48, grey); for (let i = 0; i < 48; i++) { const a = (i + .5) / 48 * Math.PI * 2; m.pane(Math.cos(a) * 15.2, 154.1, Math.sin(a) * 15.2, Math.cos(a), Math.sin(a), 1.95, 4.2, grey, ++id); }
  m.lathe([[15.2, 158.3], [20.4, 158.7], [20.9, 159.1], [20.9, 159.7], [14.4, 160]], 48, white); m.lathe([[14, 160], [14, 163]], 36, grey); for (let i = 0; i < 36; i++) { const a = (i + .5) / 36 * Math.PI * 2; m.pane(Math.cos(a) * 14, 160, Math.sin(a) * 14, Math.cos(a), Math.sin(a), 2.3, 2.9, grey, ++id); m.rod([Math.cos(a) * 20.6, 159.6, Math.sin(a) * 20.6], [Math.cos(a) * 20.9, 161.8, Math.sin(a) * 20.9], .22, white); }
  m.lathe([[14, 163], [17, 163.2], [17, 163.8], [11, 165.6], [6.5, 167], [4, 168.6], [3.4, 171.4]], 48, gold); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, C = Math.cos(a), S = Math.sin(a); m.beam([C * 9.5, 148.6, S * 9.5], [C * 20.4, 153, S * 20.4], .3, 1.1, white); m.beam([C * 16.8, 164, S * 16.8], [C * 5, 168, S * 5], .3, .6, white); }
  m.lathe([[3.4, 171.4], [3.6, 171.6], [2, 173], [1.1, 174], [.8, 178], [.35, 179], [.25, 184]], 12, white); m.lathe([[.5, 184], [.5, 184.8], [0, 185]], 6, paint('#ff4a3a'));
  return { h: 185, size: 115, vol: 52000, outlines: [Array.from({ length: 16 }, (_, i) => m.at(Math.cos(i / 8 * Math.PI) * 22.5, Math.sin(i / 8 * Math.PI) * 22.5)).flat()] };
}

// ---------- The Great Wheel, at the end of its pier. x runs along the wheel, z across it ----------
function wheel(ch) {
  const m = new Maker(ch, -62, 412, -.87, .49), white = paint('#eef0ef'), steel = paint('#c9cfd1'), wood = paint('#8d7a62'), glass = paint('#6f8fa3'), glow = paint('#4fa3c9'), Y = 29, R = 24.5; m.box(-34, 34, -2, 2.6, -11, 11, wood); for (let x = -32; x <= 32; x += 8) for (const z of [-10, 10]) m.box(x - .5, x + .5, -5, 2.6, z - .5, z + .5, wood);
  const on = (a, r, z) => [Math.cos(a) * r, Y + Math.sin(a) * r, z]; for (const z of [-1.5, 1.5]) for (const r of [R, R - 2.6]) m.tube(Array.from({ length: 43 }, (_, i) => on(i / 42 * Math.PI * 2, r, z)), .26, 5, white);
  for (let i = 0; i < 42; i++) { const a = i / 42 * Math.PI * 2, g = on(a, R + .2, 0); for (const z of [-1.5, 1.5]) { m.rod(on(a, R, z), on(a, R - 2.6, z), .22, white); m.rod(on(a, R, z), on(a + Math.PI / 42, R - 2.6, z), .18, steel); if (i % 2 === 0) m.rod(on(a, 1.6, z * 1.9), on(a, R - 2.6, z), .24, white); } m.beam(on(a, R, -1.5), on(a, R, 1.5), .3, .3, glow); m.box(g[0] - 1.15, g[0] + 1.15, g[1] - 2.9, g[1] - .7, -1.05, 1.05, glass, { top: white, under: true }); m.box(g[0] - 1.2, g[0] + 1.2, g[1] - 3.2, g[1] - 2.8, -1.1, 1.1, white, { under: true }); }
  for (const s of [-1, 1]) { for (const x of [-13, 13]) m.beam([x, 2.6, s * 8.5], [0, Y, s * 3.2], 1.1, 1.1, white); m.beam([-7.5, 14, s * 6.2], [7.5, 14, s * 6.2], .7, .7, white); } for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = (i + 1) / 8 * Math.PI * 2; m.quad([Math.cos(a) * 1.8, Y + Math.sin(a) * 1.8, -4], [Math.cos(b) * 1.8, Y + Math.sin(b) * 1.8, -4], [Math.cos(b) * 1.8, Y + Math.sin(b) * 1.8, 4], [Math.cos(a) * 1.8, Y + Math.sin(a) * 1.8, 4], [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], steel); }
  return { h: Y + R + 1, size: 40, vol: 14000, outlines: [m.rect(-34, 34, -11, 11)] };
}

// ---------- The Statue of Liberty: her fort and pedestal from their dimensions, and she herself a model by Dystopia (see credits) ----------
function liberty(ch, r) {
  const t = Math.PI * .25, m = new Maker(ch, -4977, 7654, Math.cos(t), -Math.sin(t)), rock = paint('#bfae92', 4), pale = paint('#d3c6ae', 4), copper = paint('#7fb39f'), flame = paint('#ffcf5a'); let id = 9; const sq = (w, y0, y1, c, o) => m.box(-w, w, y0, y1, -w, w, c, o);
  m.prism(Array.from({ length: 22 }, (_, i) => { const a = i / 22 * Math.PI * 2, q = i % 2 ? 34 : 48; return [Math.cos(a) * q, Math.sin(a) * q]; }), 0, 8.5, rock, pale); m.prism(Array.from({ length: 22 }, (_, i) => { const a = i / 22 * Math.PI * 2, q = i % 2 ? 34.8 : 49; return [Math.cos(a) * q, Math.sin(a) * q]; }), 8.5, 9.6, pale);
  sq(20, 9.6, 13, rock, { top: pale }); sq(17, 13, 16, rock, { top: pale }); for (let i = 0; i < 6; i++) sq(14.6 - i * .55, 16 + i * 1.6, 17.6 + i * 1.6, rock); sq(12.4, 25.6, 26.8, pale); sq(10.6, 26.8, 39.5, rock); for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { for (const k of [-3.6, 0, 3.6]) m.pane(nx * 10.6 - nz * k, 29, nz * 10.6 + nx * k, nx, nz, 2.6, 8.4, rock, ++id); for (const k of [-5.6, -1.9, 1.9, 5.6]) m.column(nx * 11.3 - nz * k, nz * 11.3 + nx * k, 28, 38.2, .6, pale, 7); } sq(12, 38.2, 39.6, pale, { under: true }); sq(10.4, 39.6, 43.6, rock); sq(11.6, 43.6, 45, pale, { under: true }); sq(8.6, 45, 46.9, rock, { top: pale });
  if (r.m) for (const [i, [pos, idx]] of r.m.entries()) m.mesh(pos, idx, i ? flame : copper, (x, y, z) => [x / 100, 46.9 + y / 100, z / 100]);
  return { h: 93, size: 52, vol: 46000, outlines: [Array.from({ length: 22 }, (_, i) => { const a = i / 22 * Math.PI * 2, q = i % 2 ? 34 : 48; return m.at(Math.cos(a) * q, Math.sin(a) * q); }).flat()] };
}

export const HAND = { w12903132: needle, 'great-wheel': wheel, w32965412: (ch, wall, r) => liberty(ch, r), bridge, w66418809: (ch, stone) => capitol(ch, Object.assign(stone.clone().multiplyScalar(.86), { kind: stone.kind }), paint('#dedad0')), w537838948: (ch) => goldenGate(ch) };
