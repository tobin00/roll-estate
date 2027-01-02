// What a canal city needs: quay walls, low arched bridges with railings, and the gables that hide a canal house's roof from the street.
import * as THREE from 'three';
const paint = (c, kind = 25.5) => Object.assign(new THREE.Color(c), { kind }), UP = [0, 1, 0];
const quad = (ch, a, b, c, d, n, col, u = [-10, -10, -10, -10], w = [0, 0, 0, 0]) => { const i = ch.v(...a, n, col, u[0], w[0]), j = ch.v(...b, n, col, u[1], w[1]), k = ch.v(...c, n, col, u[2], w[2]), l = ch.v(...d, n, col, u[3], w[3]); ch.tris(i, j, k, i, k, l); };

// quays: [1 for the side of a bridge, then steps from corner to corner], with the water on the left. at(x, z): the two meshes for that spot, [always drawn, drawn when near]
export function quays(list, deep, at) {
  const brick = paint('#6d4a3d', 0), stone = paint('#b3ada1'), bridge = paint('#7b5343', 0), iron = paint('#26332d'), pale = paint('#d8d2c4'), low = -deep - .3;
  for (const [over, ...q] of list) {
    const p = []; for (let i = 0, x = 0, z = 0; i < q.length; i += 2) p.push([(x += q[i]) / 10, (z += q[i + 1]) / 10]);
    const len = []; let L = 0; for (let i = 1; i < p.length; i++) len.push(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])), L += len.at(-1); if (L < .2) continue;
    const spans = Math.max(1, Math.round(L / 10.5)), pier = 1.1, span = L / spans; let s0 = 0;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], l = len[i - 1]; if (l < .05) continue; const ux = (bx - ax) / l, uz = (bz - az) / l, nx = -uz, nz = ux, n = [nx, 0, nz], [ch, near] = at((ax + bx) / 2, (az + bz) / 2), on = (t, y, out = 0) => [ax + ux * t + nx * out, y, az + uz * t + nz * out]; ch.oy = near.oy = 0;
      const block = (m, t0, t1, y0, y1, o0, o1, col) => { quad(m, on(t0, y1, o0), on(t1, y1, o0), on(t1, y1, o1), on(t0, y1, o1), UP, col); quad(m, on(t0, y0, o1), on(t1, y0, o1), on(t1, y1, o1), on(t0, y1, o1), n, col); quad(m, on(t0, y0, o0), on(t1, y0, o0), on(t1, y1, o0), on(t0, y1, o0), [-nx, 0, -nz], col); };
      if (!over) { quad(ch, on(0, low), on(l, low), on(l, .02), on(0, .02), n, brick, [-10, -10 - l, -10 - l, -10], [low, low, .02, .02]); block(ch, 0, l, -.16, .1, -.38, .07, stone); s0 += l; continue; }
      const parts = Math.max(1, Math.ceil(l / 1.1)), under = (s) => { const m = (s % span) - span / 2, half = span / 2 - pier / 2; return Math.abs(m) >= half - .01 ? low : -deep * .92 + deep * .68 * Math.sqrt(1 - (m / half) ** 2); }; // the underside, along the whole bridge
      for (let k = 0; k < parts; k++) { const t0 = l * k / parts, t1 = l * (k + 1) / parts, y0 = under(s0 + t0), y1 = under(s0 + t1); quad(ch, on(t0, y0), on(t1, y1), on(t1, .05), on(t0, .05), n, bridge, [-10, -10 - l, -10 - l, -10], [y0, y1, 0, 0]); quad(near, on(t0, y0, .05), on(t1, y1, .05), on(t1, Math.min(0, y1 + .22), .05), on(t0, Math.min(0, y0 + .22), .05), n, pale); quad(ch, on(t0, y0), on(t1, y1), on(t1, y1, -1.6), on(t0, y0, -1.6), [0, -1, 0], bridge); }
      block(ch, 0, l, 0, .22, -.3, .1, stone); for (const y of [.62, 1.06]) block(near, 0, l, y, y + .07, -.13, -.06, iron); for (let t = (2 - s0 % 2) % 2; t < l; t += 2) block(near, t, t + .09, .2, 1.12, -.14, -.05, iron); s0 += l;
    }
  }
}

// Gables, along the top of the wall from corner a to corner b of a house. Each is a shape given by half-widths and heights, from the eaves up
const SHAPES = [
  (w) => { const n = 4, out = []; for (let k = 0; k <= n; k++) { const h = w * (1 - k / (n + .7)); out.push([h, k * .62], [h, (k + 1) * .62]); } return out; }, // steps
  (w) => [[w, 0], [w, .35], [w * .93, .5], [w * .72, .85], [w * .56, 1.5], [w * .5, 2.3], [w * .6, 2.32], [w * .6, 2.5], [w * .3, 2.95], [0, 3.05]], // a bell
  (w) => [[w, 0], [w, .3], [w * .8, .42], [w * .56, .7], [w * .46, 1.25], [w * .44, 2.5], [w * .58, 2.52], [w * .58, 2.68], [0, 3.35]], // a neck, with a little temple front on top
  (w) => [[w, 0], [w, .2], [w * .3, 2.3], [w * .3, 2.8], [w * .36, 2.82], [w * .36, 2.95], [0, 2.96]], // a spout, as on a warehouse
];
export function gables(ch, p, i, eave, wall, seed, sign) {
  const n = p.length / 2, j = (i + 1) % n, x1 = p[i * 2], z1 = p[i * 2 + 1], L = Math.hypot(p[j * 2] - x1, p[j * 2 + 1] - z1), ux = (p[j * 2] - x1) / L, uz = (p[j * 2 + 1] - z1) / L, nx = uz * sign, nz = -ux * sign, front = [nx, 0, nz], back = [-nx, 0, -nz], white = paint('#e9e4d6'), dark = paint('#20262b'), body = Object.assign(wall.clone(), { kind: wall.kind }), many = Math.max(1, Math.round(L / 6.4)), w = L / many / 2;
  for (let g = 0; g < many; g++) {
    const key = (seed * 31 + g * 17) % 101, m = w * (2 * g + 1), at = (t, y, out) => [x1 + ux * (m + t) + nx * out, y, z1 + uz * (m + t) + nz * out];
    if (key < 20) { quad(ch, at(-w, eave - .5, .4), at(w, eave - .5, .4), at(w, eave + .55, .5), at(-w, eave + .55, .5), front, white); quad(ch, at(-w, eave + .55, -.3), at(w, eave + .55, -.3), at(w, eave + .55, .5), at(-w, eave + .55, .5), UP, white); quad(ch, at(-w, eave - .5, 0), at(w, eave - .5, 0), at(w, eave - .5, .4), at(-w, eave - .5, .4), [0, -1, 0], white); } // a straight cornice
    else {
      const s = SHAPES[key % 4](w), e = .04, b = -.34;
      for (let k = 1; k < s.length; k++) {
        const [h0, y0] = s[k - 1], [h1, y1] = s[k], Y0 = eave + y0, Y1 = eave + y1; if (y1 > y0 + .001) { const u = [-10 - w + h0, -10 - w - h0, -10 - w - h1, -10 - w + h1], v = [Y0, Y0, Y1, Y1]; quad(ch, at(-h0, Y0, e), at(h0, Y0, e), at(h1, Y1, e), at(-h1, Y1, e), front, body, u, v); quad(ch, at(-h0, Y0, b), at(h0, Y0, b), at(h1, Y1, b), at(-h1, Y1, b), back, body, u, v); }
        const d = Math.hypot(h1 - h0, y1 - y0) || 1, sx = (y1 - y0) / d, sy = (h0 - h1) / d; for (const q of [-1, 1]) { const nn = [ux * sx * q, sy, uz * sx * q]; quad(ch, at(h0 * q, Y0, b - .04), at(h0 * q, Y0, e + .09), at(h1 * q, Y1, e + .09), at(h1 * q, Y1, b - .04), nn, white); const t = .16; quad(ch, at(h0 * q, Y0, e + .09), at((h0 - t * sx) * q, Y0 - t * sy, e + .09), at((h1 - t * sx) * q, Y1 - t * sy, e + .09), at(h1 * q, Y1, e + .09), front, white); }
      }
      const top = s.at(-1)[1], y = eave + top * .2, a = Math.min(.42, w * .22); quad(ch, at(-a - .09, y - .09, .07), at(a + .09, y - .09, .07), at(a + .09, y + 1.05, .07), at(-a - .09, y + 1.05, .07), front, white); quad(ch, at(-a, y, .1), at(a, y, .1), at(a, y + .95, .1), at(-a, y + .95, .1), front, dark);
      const B = eave + top * .2 + 1.35; for (const q of [-.07, .07]) quad(ch, at(q, B, 0), at(q, B, .95), at(q, B + .16, .95), at(q, B + .16, 0), [ux * Math.sign(q), 0, uz * Math.sign(q)], dark); quad(ch, at(-.07, B + .16, 0), at(.07, B + .16, 0), at(.07, B + .16, .95), at(-.07, B + .16, .95), UP, dark); // the beam for hoisting furniture
    }
  }
}
