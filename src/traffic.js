// Cars that drive. They keep to their lane, queue behind each other, stop and honk for a small ball, and get out of the way of a big one.
const KINDS = { compact: 3, coupe: 2, hatch: 3, sedan: 4, wagon: 2, minivan: 2, offroad: 1, pickup: 2, suv: 3, taxi: 3, police: 1, ambulance: .6, icecream: .6, citybus: 1, school: .5, decker: .6, vwbus: 1, beetle: 1.5, cablecar: 2 };
const HONK = ['HONK!', 'Beep beep!', 'Hey! I\'m driving here!', 'Move it, ball!', 'Is this a parade?'], FLEE = ['Reverse! Reverse!', 'Not the car!', 'Drive! DRIVE!', 'I just washed it!'];
const MANY = 34, FAR = 250, any = (a) => a[Math.floor(Math.random() * a.length)];

export class Traffic {
  constructor(items, city) {
    this.city = city; this.cars = []; this.types = items.types.filter((t) => KINDS[t.key]); this.total = this.types.reduce((a, t) => a + KINDS[t.key], 0); this.n = 0;
    this.band = { i: -1, size: FAR * 1.1 / 62, types: this.types, cells: new Map([[0, { i: 0, j: 0, items: this.cars }]]), taken: new Map(), loose: true }; items.bands.push(this.band);
  }
  spawn(x, z, near) {
    const { city } = this, a = Math.random() * 6.28, r = near ? 30 + Math.random() * FAR * .8 : FAR * (.72 + Math.random() * .22), segs = city.roadsIn(x + Math.cos(a) * r, z + Math.sin(a) * r).filter((s) => s[4] >= 7.5); if (!segs.length) return;
    let v = Math.random() * this.total, t; for (t of this.types) if ((v -= KINDS[t.key]) < 0) break;
    const s = any(segs), d = Math.random() < .5 ? 1 : -1, o = { t, band: this.band, k: 0, n: this.n++, alive: true, ph: 0, lift: 0, speed: 0, best: 7 + Math.random() * 5, calm: 0 }; this.turnInto(o, s, d, Math.random()); this.place(o, 1);
    if (Math.hypot(o.px - x, o.pz - z) < 25 || city.inWater(o.px, o.pz) || this.cars.some((c) => Math.hypot(c.px - o.px, c.pz - o.pz) < c.t.r + t.r + 3)) return; this.cars.push(o);
  }
  turnInto(o, s, d, q) { o.s = s; o.d = d; o.len = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1; o.q = (d > 0 ? q : 1 - q) * o.len; o.dx = (s[2] - s[0]) / o.len * d; o.dz = (s[3] - s[1]) / o.len * d; if (o.hx === undefined) { o.hx = o.dx; o.hz = o.dz; } }
  place(o, k) { // ease round corners
    o.hx += (o.dx - o.hx) * k; o.hz += (o.dz - o.hz) * k; const l = Math.hypot(o.hx, o.hz) || 1; o.hx /= l; o.hz /= l;
    const { s } = o, w = Math.max(1.3, s[4] / 2 - 3.3), fx = o.d > 0 ? s[0] : s[2], fz = o.d > 0 ? s[1] : s[3]; o.off = o.off === undefined ? w : o.off + (w - o.off) * k; o.px = o.x = fx + o.dx * o.q - o.hz * o.off; o.pz = o.z = fz + o.dz * o.q + o.hx * o.off; o.a = Math.atan2(-o.hz, o.hx);
  }
  // At the end of a stretch: carry on, or turn into a street that meets it here. No way out means back the way it came.
  next(o) {
    const { s } = o, ex = o.d > 0 ? s[2] : s[0], ez = o.d > 0 ? s[3] : s[1]; let best = -1, pick = null;
    for (const n of this.city.roadsIn(ex, ez)) { if (n === s || n[4] < 6.5) continue; const dx = n[2] - n[0], dz = n[3] - n[1], l2 = dx * dx + dz * dz || 1, q = Math.min(1, Math.max(0, ((ex - n[0]) * dx + (ez - n[1]) * dz) / l2)); if (Math.hypot(n[0] + dx * q - ex, n[1] + dz * q - ez) > 2.5) continue;
      const l = Math.sqrt(l2); for (const d of [1, -1]) { if ((d > 0 ? 1 - q : q) * l < 8) continue; const on = (dx * o.dx + dz * o.dz) / l * d; if (on < -.5) continue; const v = on * .8 + Math.random(); if (v > best) { best = v; pick = [n, d, d > 0 ? q : 1 - q]; } } }
    if (pick) this.turnInto(o, pick[0], pick[1], pick[2]); else this.turnInto(o, s, -o.d, 0); if (pick && pick[1] < 0) o.q = o.len * pick[2];
  }
  step(dt, ball, say, sit) {
    const { cars } = this, B = ball.pos, d = ball.d; if (d > 60) { cars.length = 0; return; }
    for (let i = cars.length - 1; i >= 0; i--) { const o = cars[i]; if (!o.alive || Math.hypot(o.px - B.x, o.pz - B.z) > FAR) { cars.splice(i, 1); continue; }
      const dx = B.x - o.px, dz = B.z - o.pz, L = Math.hypot(dx, dz), ahead = dx * o.hx + dz * o.hz, side = Math.abs(dz * o.hx - dx * o.hz), big = d > o.t.size * 1.1; let go = o.best; o.calm -= dt;
      if (!big && ahead > 0 && ahead < o.t.r + d / 2 + 2 + o.speed * .9 && side < d / 2 + 1.5) { go = 0; if (o.calm < 0 && d > .25) { o.calm = 5 + Math.random() * 5; say?.(o, any(HONK)); } }
      else if (big && L < d * 2.5 + 14) { go = o.best * 1.7; if (ahead > 0 && !(o.fled > 0)) { this.turnInto(o, o.s, -o.d, 1 - o.q / o.len); o.fled = 4; if (Math.random() < .5) say?.(o, any(FLEE)); } }
      o.fled -= dt; for (const c of cars) if (c !== o) { const x = c.px - o.px, z = c.pz - o.pz, f = x * o.hx + z * o.hz; if (f > 0 && f < o.t.r + c.t.r + 1.5 + o.speed * .5 && Math.abs(z * o.hx - x * o.hz) < 1.7 && c.hx * o.hx + c.hz * o.hz > .3) go = Math.min(go, f < o.t.r + c.t.r + .5 ? c.speed * .4 : Math.max(0, c.speed - .5)); }
      o.speed += Math.max(-14 * dt, Math.min(5 * dt, go - o.speed)); o.q += o.speed * dt; if (o.q >= o.len) this.next(o); this.place(o, 1 - Math.exp(-dt * (1 + o.speed * .45))); sit(o); }
    if (cars.length < MANY && d > .2) for (let i = 0; i < 2; i++) this.spawn(B.x, B.z, !this.begun); if (cars.length > MANY * .7) this.begun = true;
  }
}
