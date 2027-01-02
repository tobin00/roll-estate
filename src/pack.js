// The game's data files: columns of whole numbers, each written as small steps from the one before, then gzipped. Written by tools/pack.mjs, read here.
// Layout: length of a JSON header, the header, then the columns one after another. Header: { rest: anything small, cols: [[name, count, bytes, step]] }.
// step: each number is a difference from the one that many places back. 0: not a difference.
export function write(cols, rest, steps = {}) {
  const head = [], parts = []; for (const [name, a] of Object.entries(cols)) { const step = steps[name] ?? 0, out = []; for (let i = 0; i < a.length; i++) { const v = a[i] - (step && i >= step ? a[i - step] : 0); let z = v < 0 ? -v * 2 - 1 : v * 2; while (z > 127) { out.push(z % 128 | 128); z = Math.floor(z / 128); } out.push(z); } head.push([name, a.length, out.length, step]); parts.push(Uint8Array.from(out)); }
  const text = new TextEncoder().encode(JSON.stringify({ rest, cols: head })), all = new Uint8Array(4 + text.length + parts.reduce((n, p) => n + p.length, 0)); new DataView(all.buffer).setUint32(0, text.length, true); all.set(text, 4); let at = 4 + text.length; for (const p of parts) { all.set(p, at); at += p.length; } return all;
}
export function read(b) {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true), { rest, cols } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), out = {}; let at = 4 + n;
  for (const [name, count, , step] of cols) { const a = new Int32Array(count); for (let i = 0; i < count; i++) { let z = 0, k = 1, c; do { c = b[at++]; z += (c & 127) * k; k *= 128; } while (c > 127); a[i] = (z & 1 ? -(z + 1) / 2 : z / 2) + (step && i >= step ? a[i - step] : 0); } out[name] = a; }
  return { rest, cols: out };
}

// ---------- Cities ----------
const color = (c) => (c ? parseInt(c.slice(1), 16) + 1 : 0), hex = (n) => (n ? '#' + (n - 1).toString(16).padStart(6, '0') : 0), KEEP = ['w766761337'];
const curl = (x, z) => { let d = 0; for (let s = 32768, a = x + 65536 >> 1, b = z + 65536 >> 1; s; s >>= 1) { const r = a & s ? 1 : 0, q = b & s ? 1 : 0; d = d * 4 + (3 * r ^ q); if (!q) { if (r) { a = 65535 - a; b = 65535 - b; } [a, b] = [b, a]; } } return d; }; // place along a curve that visits neighbours together
export function packCity(raw, looks = {}) {
  const C = Object.fromEntries('first y nb bh bp bn mn mc mp mi look paint roads rn corners trees tree shops hills'.split(' ').map((k) => [k, []])), marks = new Set([...raw.landmarks.map((l) => l.id), ...Object.keys(raw.bridges ?? {}), ...KEEP]), ids = [], names = [];
  const pts = (b) => { const p = b.slice(6); if (raw.steps) for (let i = 2; i < p.length; i++) p[i] += p[i - 2]; return p; }, spot = (r) => (r.b?.[0] ? r.b[0].slice(6, 8) : r.m?.[0] ? [r.m[0][0][0], r.m[0][0][2]] : [0, 0]);
  raw.buildings.map((r) => [r, spot(r)]).sort((a, b) => curl(...a[1]) - curl(...b[1])).forEach(([r, at], i) => {
    if (marks.has(r.id)) ids.push([i, r.id]); if (r.name) names.push([i, r.name]); C.first.push(...at); C.y.push(r.y ?? 0); C.nb.push((r.b?.length ?? 0) * 1024 + (r.m?.length ?? 0));
    const l = r.l ?? looks[r.id] ?? '00000000000000'; C.look.push(parseInt(l[0] + l[7], 16)); for (const k of [1, 3, 5, 8, 10, 12]) C.paint.push(parseInt(l.slice(k, k + 2), 16) - 190);
    for (const b of r.b ?? []) { const p = pts(b); C.bh.push(b[0], b[1], b[2], b[3], color(b[4]), color(b[5])); C.bn.push(p.length / 2); let [x, z] = at; for (let k = 0; k < p.length; k += 2) { C.bp.push(p[k] - x, p[k + 1] - z); x = p[k]; z = p[k + 1]; } }
    for (const [pos, ix, c] of r.m ?? []) { C.mn.push(pos.length / 3, ix.length); C.mc.push(color(c)); let q = [at[0], 0, at[1]]; for (let k = 0; k < pos.length; k += 3) { C.mp.push(pos[k] - q[0], pos[k + 1] - q[1], pos[k + 2] - q[2]); q = pos.slice(k, k + 3); } ix.forEach((v, k) => C.mi.push(v - (k ? ix[k - 1] : 0))); } });
  for (const [w, ...p] of raw.roads) { C.rn.push(w, p.length / 2); p.forEach((v, i) => C.roads.push(i < 2 ? v : v - p[i - 2])); }
  for (const v of raw.corners) C.corners.push(v);
  const order = Array.from({ length: raw.trees.length / 3 }, (_, i) => i).sort((a, b) => curl(raw.trees[a * 3], raw.trees[a * 3 + 1]) - curl(raw.trees[b * 3], raw.trees[b * 3 + 1])); for (const i of order) { C.trees.push(raw.trees[i * 3], raw.trees[i * 3 + 1]); C.tree.push(raw.trees[i * 3 + 2]); }
  for (const v of raw.shops) C.shops.push(v); if (raw.hills) for (const v of raw.hills.h) C.hills.push(v);
  const { buildings, roads, corners, trees, treeKinds, shops, hills, steps, ...rest } = raw; if (hills) { const { h, ...o } = hills; rest.hills = o; } if (treeKinds) rest.treeKinds = order.map((i) => treeKinds[i]).join('');
  return write(C, { ...rest, ids, names }, { first: 2, y: 1, corners: 4, trees: 2, shops: 3, hills: 1, rn: 2 });
}
export function openCity(bytes) {
  const { rest, cols: C } = read(bytes), { ids, names, ...out } = rest, at = { b: 0, p: 0, m: 0, mp: 0, mi: 0, r: 0 };
  out.buildings = Array.from({ length: C.y.length }, (_, i) => { const r = { y: C.y[i] }, nb = C.nb[i] >> 10, nm = C.nb[i] & 1023, x0 = C.first[i * 2], z0 = C.first[i * 2 + 1], L = C.look[i], T = [0, 1, 2, 3, 4, 5].map((k) => (C.paint[i * 6 + k] + 190).toString(16).padStart(2, '0')).join('');
    r.l = (L >> 4).toString(16) + T.slice(0, 6) + (L & 15).toString(16) + T.slice(6);
    if (nb) r.b = Array.from({ length: nb }, () => { const h = at.b * 6, n = C.bn[at.b++], k = [C.bh[h], C.bh[h + 1], C.bh[h + 2], C.bh[h + 3], hex(C.bh[h + 4]), hex(C.bh[h + 5])]; let x = x0, z = z0; for (let j = 0; j < n; j++) k.push(x += C.bp[at.p++], z += C.bp[at.p++]); return k; });
    if (nm) r.m = Array.from({ length: nm }, () => { const n = C.mn[at.m * 2], t = C.mn[at.m * 2 + 1], c = hex(C.mc[at.m++]), pos = new Int32Array(n * 3), ix = new Int32Array(t); let x = x0, y = 0, z = z0, v = 0; for (let j = 0; j < n; j++) { pos[j * 3] = x += C.mp[at.mp++]; pos[j * 3 + 1] = y += C.mp[at.mp++]; pos[j * 3 + 2] = z += C.mp[at.mp++]; } for (let j = 0; j < t; j++) ix[j] = v += C.mi[at.mi++]; return c ? [pos, ix, c] : [pos, ix]; });
    return r; });
  for (const [i, id] of ids) out.buildings[i].id = id; for (const [i, n] of names) out.buildings[i].name = n;
  out.roads = Array.from({ length: C.rn.length / 2 }, (_, i) => { const r = [C.rn[i * 2]]; for (let j = 0, x = 0, z = 0; j < C.rn[i * 2 + 1]; j++) r.push(x += C.roads[at.r++], z += C.roads[at.r++]); return r; });
  out.corners = Array.from(C.corners); out.shops = C.shops; out.trees = new Int32Array(C.tree.length * 3); for (let i = 0; i < C.tree.length; i++) { out.trees[i * 3] = C.trees[i * 2]; out.trees[i * 3 + 1] = C.trees[i * 2 + 1]; out.trees[i * 3 + 2] = C.tree[i]; } if (out.hills) out.hills.h = C.hills; return out;
}

// ---------- Models: places to 1 part in 4,095 of each model's size (under a centimetre for anything smaller than a house), and the picture to half a pixel ----------
const FINE = 4095, PIC = 7680;
export function packShapes(list, bin) {
  const C = { px: [], py: [], pz: [], u: [], v: [], nx: [], ny: [], nz: [], ix: [] };
  const meta = list.map(({ key, size, at, v, t }) => { const q = new Uint16Array(bin, at, v * 5), idx = new Uint16Array(bin, at + v * 10, t * 3), nor = new Int8Array(bin, at + v * 10 + t * 6, v * 3); // points in the order triangles first use them, so each step is short
    const to = new Int32Array(v).fill(-1), from = []; for (const i of idx) if (to[i] < 0) { to[i] = from.length; from.push(i); } const last = new Int32Array(8); let hi = 0;
    for (const i of from) [['px', q[i * 3] / 65535 * FINE], ['py', q[i * 3 + 1] / 65535 * FINE], ['pz', q[i * 3 + 2] / 65535 * FINE], ['u', q[v * 3 + i * 2] / 65535 * PIC], ['v', q[v * 3 + i * 2 + 1] / 65535 * PIC], ['nx', nor[i * 3] / 4], ['ny', nor[i * 3 + 1] / 4], ['nz', nor[i * 3 + 2] / 4]].forEach(([k, x], j) => { x = Math.round(x); C[k].push(x - last[j]); last[j] = x; });
    for (const i of idx) { C.ix.push(hi - to[i]); if (to[i] === hi) hi++; } return [key, ...size, from.length, t]; });
  return write(C, meta);
}
export function openShapes(bytes) {
  const { rest, cols: C } = read(bytes); let a = 0, b = 0;
  return rest.map(([key, w, h, d, v, t]) => { const pos = new Float32Array(v * 3), wall = new Float32Array(v * 2), nor = new Float32Array(v * 3), idx = new Uint16Array(t * 3), s = [0, 0, 0, 0, 0, 0, 0, 0]; let hi = 0;
    for (let i = 0; i < v; i++, a++) { pos[i * 3] = ((s[0] += C.px[a]) / FINE - .5) * w; pos[i * 3 + 1] = (s[1] += C.py[a]) / FINE * h; pos[i * 3 + 2] = ((s[2] += C.pz[a]) / FINE - .5) * d; wall[i * 2] = -2 - (s[3] += C.u[a]) / PIC; wall[i * 2 + 1] = (s[4] += C.v[a]) / PIC; const x = s[5] += C.nx[a], y = s[6] += C.ny[a], z = s[7] += C.nz[a], l = Math.hypot(x, y, z) || 1; nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l; }
    for (let i = 0; i < t * 3; i++, b++) { const q = C.ix[b]; idx[i] = hi - q; if (!q) hi++; } return { key, pos, nor, wall, idx }; });
}
