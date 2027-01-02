// People and animals notice the ball: a tiny one is a curiosity, a big one is a reason to run.
import * as THREE from 'three';

const SAY = { // what each kind shouts when the ball comes for it. sf: in San Francisco
  p1: ['Not on my block!', 'Every single day!'], p2: ['Mind my hydrangeas!', 'I just moved here!'], p3: ['This isn\'t on the map!', 'Get a photo! Run!'], p4: ['I\'m going to be late!', 'There goes my train!'],
  p5: ['Order for AAAH!', 'My latte!'], p6: ['I\'m unpaid!', 'Is this for credit?'], p7: ['The usual, please. HELP!', 'Not again!'], jogger: ['New personal best!', 'This wasn\'t on my route!'], runner: ['Faster! Faster!', 'Cardio! Cardio!'],
  staffer: ['I\'ll have to call you back!', 'Motion to adjourn!'], lobbyist: ['I object!', 'We can make a deal!'], courier: ['Signature required!', 'Do not bend!'], builder: ['Hard hat area!', 'That\'s not up to code!'], nurse: ['Code ball! Code ball!', 'Stat! Stat!'],
  crab: ['Snip snip!'], sparrow: ['Tweet!'], pigeon: ['Coo?!', 'Flap flap!'], rat: ['Squeak!'], squirrel: ['My acorns!'], cat: ['Hiss!', 'Mrrow!'], beagle: ['Woof!', 'Arf!'], shepherd: ['WOOF!', 'Grrr!'], mallard: ['Quack!'], goose: ['HONK!', 'HONK HONK!'], sealion: ['Arf arf arf!'], seagull: ['Squawk!'], robot: ['Recalculating.', 'Obstacle detected.'],
};
const LOCAL = {
  sf: { staffer: ['We\'re pivoting!', 'This is a growth ball!'], lobbyist: ['I\'d like to invest!', 'What\'s the valuation?!'] },
  seattle: { staffer: ['It works on my machine!', 'I have a stand-up in five!'], lobbyist: ['Let\'s circle back!', 'Is this on the roadmap?'], p3: ['Is it always this rainy?', 'Which way is the Needle?!'] },
  amsterdam: { staffer: ['Mind the Vermeers!', 'This is not on the tour!'], lobbyist: ['My carats!', 'I know my rights!'], p1: ['Fietspad! FIETSPAD!', 'Doe normaal!'], p2: ['Not my bicycle!', 'Godverdorie!'], p3: ['Is this the queue for the museum?', 'Into the canal! Quick!'] },
  newyork: { staffer: ['Sell! SELL!', 'I know a guy!'], lobbyist: ['You\'ll never roll in this town again!', 'I smell a musical!'], p1: ['Hey! I\'m walking here!', 'Forget about it!'], p2: ['That\'s rent controlled!', 'Every single day!'], p3: ['Is this the line for the show?', 'Get a photo! Run!'] },
};
const ANY = ['Run!', 'AAAH!', 'It\'s getting bigger!', 'Is that a sofa?!', 'Somebody call someone!'], SMALL = ['Ooh, a ball!', 'Aww, a tiny ball.', 'Is that yours?', 'Careful, little ball.'], CAUGHT = ['Wheee!', 'Put me down!', 'I can see my house!', 'This is my stop!', 'I\'m in a meeting!', 'Tell my cat!', 'Actually, this is nice.'];
const WINGS = new Set(['sparrow', 'pigeon', 'seagull', 'mallard', 'goose']), any = (a) => a[Math.floor(Math.random() * a.length)];
export const caught = () => any(CAUGHT);
export const person = (t) => t.legs > 0;

// One creature, one frame. It wanders in a small circle until something startles it, then runs for it.
export function live(o, dt, time, ball, pace, city, say) {
  const t = o.t, R = t.size * 2.2, dx = o.px - ball.pos.x, dz = o.pz - ball.pos.z, L = Math.hypot(dx, dz) || 1, r = o.run; let speed = t.mv; o.lift = 0;
  if (!r) {
    const closing = (ball.vel.x * dx + ball.vel.z * dz) / L, big = ball.d > t.size * .45;
    if (big ? L < ball.d / 2 + t.size * 1.5 + Math.min(Math.max(0, closing) * .8, ball.d * 3) : !o.met && person(t) && L < t.size * 1.8 && ball.d > t.size * .07) {
      o.run = { t: 0, h: Math.atan2(dz, dx), look: big ? 0 : 1.8 }; if (big) { if (say) say(o, Math.random() < .3 && person(t) ? any(ANY) : any(LOCAL[city.plan.file]?.[t.key] || SAY[t.key] || ANY)); } else { o.met = true; if (say && Math.random() < .5) say(o, any(SMALL)); }
    } else { const a = o.ph + time * t.mv / R; o.px = o.x + Math.cos(a) * R; o.pz = o.z + Math.sin(a) * R; o.hx = -Math.sin(a); o.hz = Math.cos(a); }
  }
  if (o.run) {
    const r = o.run; r.t += dt; speed = 0;
    if (r.t < (r.look || .28)) { o.hx = -dx / L; o.hz = -dz / L; o.lift = r.look ? 0 : Math.sin(r.t / .28 * Math.PI) * t.h * .22; } // stop and stare
    else if (r.look) o.run = null;
    else {
      const wings = WINGS.has(t.key); speed = Math.min(pace * .6, t.size * 6 + .5); let want = Math.atan2(dz, dx) + Math.sin(time * 3.1 + o.ph) * .55 + (r.veer ?? 0);
      r.h += Math.atan2(Math.sin(want - r.h), Math.cos(want - r.h)) * Math.min(1, dt * 7); o.hx = Math.cos(r.h); o.hz = Math.sin(r.h);
      const x = o.px + o.hx * speed * dt, z = o.pz + o.hz * speed * dt, ahead = t.r + speed * .25;
      if (city.buildingAt(x + o.hx * ahead, z + o.hz * ahead, t.r * .5) || (!wings && city.inWater(x + o.hx * ahead, z + o.hz * ahead))) { r.veer = (r.veer || (Math.sin(o.ph * 9) > 0 ? .4 : -.4)) * 1.12; speed = 0; r.h += Math.sign(r.veer) * dt * 5; if (Math.abs(r.veer) > 2.6) r.veer = 0; }
      else { o.px = x; o.pz = z; if (r.veer) r.veer *= 1 - dt; }
      if (wings) o.lift = (1 - Math.exp(-(r.t - .28) * 2.5)) * t.h * (1.1 + .25 * Math.sin(time * 14 + o.ph));
      if (r.t > 1.2 && L > ball.d * 2.4 + t.size * 4) { const a = Math.atan2(-o.hx, o.hz); o.run = null; o.ph = a - time * t.mv / R; o.x = o.px - Math.cos(a) * R; o.z = o.pz - Math.sin(a) * R; } // far enough: calm down and wander here instead
    }
  }
  o.a = Math.atan2(-o.hz, o.hx); o.speed = speed; o.gait = (o.gait ?? o.ph) + speed * dt * 9.2 / t.h;
  o.lean = Math.min(.3, speed / t.h * .035); o.rock = speed ? Math.sin(person(t) ? o.gait : o.gait * .8) * (person(t) ? .035 : .1) : 0; if (!person(t) && speed) o.lift += Math.abs(Math.sin(o.gait * .8)) * t.h * .07; else if (speed) o.lift += Math.abs(Math.cos(o.gait)) * t.h * .018;
}

// ---------- Speech bubbles: three at most, and never in a rush ----------
const live3 = [], spare = [], p = new THREE.Vector3(); let quiet = 0;
export function bubbles(box) {
  for (let i = 0; i < 3; i++) { const el = document.createElement('span'); el.hidden = true; box.append(el); spare.push(el); }
  return {
    say(o, text, top) { if (quiet > 0 || !spare.length) return; quiet = .55; const el = spare.pop(); el.textContent = text; live3.push({ el, o, top, t: 1.9 }); },
    draw(dt, camera, w, h) {
      quiet -= dt; for (let i = live3.length - 1; i >= 0; i--) {
        const b = live3[i], { o, el } = b; b.t -= dt; if (b.top) b.top(p); else p.set(o.px, o.y + o.lift + o.t.h * 1.12, o.pz); p.project(camera);
        if (b.t <= 0 || p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.1 || (!b.top && !o.alive)) { el.hidden = true; el.classList.remove('on'); live3.splice(i, 1); spare.push(el); continue; }
        const half = el.offsetWidth / 2 + 8; el.style.translate = `${Math.round(Math.min(w - half, Math.max(half, (p.x + 1) / 2 * w)))}px ${Math.round(Math.max(44, (1 - p.y) / 2 * h))}px`; if (el.hidden) { el.hidden = false; el.classList.add('on'); }
      }
    },
  };
}

// ---------- Walking: the models are all caught mid-stride, so find each leg and arm and how far it has swung ----------
const PEOPLE = new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'staffer', 'lobbyist', 'jogger', 'runner', 'courier', 'builder', 'nurse']);
export function walks(t, room) { // limb: how much of the swing each point takes (left and right opposite), and the swing it already has
  if (!PEOPLE.has(t.key)) return; t.legs = 1; const g = t.geo, P = g.attributes.position, n = P.count, h = t.h, limb = new Float32Array(n * 2), part = (i) => { const y = P.getY(i) / h, z = P.getZ(i), side = z > 0 ? 1 : -1; if (Math.abs(z) > h * .098 && y > .4 && y < .8) return [2, side, (.8 - y) / .36]; return y < .5 ? [1, own(i) || side, (.5 - y) / .5] : null; }, sum = {};
  // Legs cross in mid-stride, so which side a point is on does not say whose it is. Follow the surface up from each foot instead.
  const up = new Int32Array(n).map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), low = (i) => P.getY(i) < h * .41, I = g.index.array;
  for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 250)},${Math.round(P.getY(i) * 250)},${Math.round(P.getZ(i) * 250)}`; if (same.has(k)) up[root(i)] = root(same.get(k)); else same.set(k, i); }
  for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]]]) if (low(a) && low(b)) up[root(a)] = root(b);
  const leg = new Map(); for (let i = 0; i < n; i++) if (low(i)) { const l = leg.get(root(i)) ?? [0, 0]; l[0] += P.getZ(i); l[1]++; leg.set(root(i), l); }
  const own = (i) => { const l = low(i) && leg.get(root(i)); return l && l[1] > 4 && Math.abs(l[0] / l[1]) > h * .008 ? Math.sign(l[0]) : 0; };
  let mid = 0, c = 0; for (let i = 0; i < n; i++) { const y = P.getY(i) / h; if (y > .5 && y < .62 && Math.abs(P.getZ(i)) < h * .08) { mid += P.getX(i); c++; } } mid /= c || 1;
  for (let i = 0; i < n; i++) { const q = part(i); if (q && q[2] > .8) { const s = (sum[q[0] * q[1]] ??= [0, 0]); s[0] += P.getX(i) - mid; s[1]++; } }
  for (let i = 0; i < n; i++) { const q = part(i); if (!q) continue; const k = Math.min(1, Math.max(0, q[2])), s = sum[q[0] * q[1]]; limb[i * 2] = k * q[1] * (q[0] === 1 ? .155 : -.11) * h; limb[i * 2 + 1] = s ? k * s[0] / s[1] : 0; }
  g.setAttribute('limb', new THREE.BufferAttribute(limb, 2)); g.setAttribute('gait', new THREE.InstancedBufferAttribute(new Float32Array(room), 1).setUsage(THREE.DynamicDrawUsage));
}
export const STRIDE = { pars: '\nattribute vec2 limb; attribute float gait;', move: '\nif (gait != 0.) { transformed.x += limb.x * sin(gait) - limb.y; transformed.y += abs(limb.x) * .16 * max(0., cos(gait) * sign(limb.x)); }' };
