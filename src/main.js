import * as THREE from 'three';
import './style.css';
import { loadCity, loadPhotos, noise, leafDepth, nearestWall, cityMaterial, see, atlas, leaves, photos, garages, gap } from './city.js';
import { CITIES } from './cities.js';
import * as bag from './collection.js';
import { Ball } from './ball.js';
import { makeProps, makeTrees } from './props.js';
import { Items, turned } from './items.js';
import * as audio from './audio.js';
import * as light from './light.js';
import * as crowd from './crowd.js';
import * as card from './card.js';
import * as puff from './puff.js';
import * as jobs from './jobs.js';
import { flocks, sharpness } from './glow.js';

// ---------- Rules ----------
const START_D = .1;
const BITE = .72;        // you can take anything that feels smaller than this share of the ball
// How much of a thing's bulk the ball gains: more between a bench and a house, where small things run thin.
const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const lull = (d) => ramp(13, 20, d) * (1 - ramp(36, 60, d)); // downtown has little that is the right size for a ball this big, so each thing counts for more
const gain = (d) => .36 + .3 * ramp(.9, 1.8, d) * (1 - ramp(10, 18, d)) + .3 * lull(d);
const gainCity = (d) => .2 * (1 + 1.1 * lull(d));
const top = (d) => 3.3 * d ** .74; // top speed in metres a second
const GOALS = [[.3, 'On a roll'], [1, 'Rolling right along'], [3, 'Rolling deep'], [10, 'Steamroller'], [30, 'High roller'], [80, 'Rolling thunder'], [150, 'Roll model']];

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const SKY = new THREE.Color('#bfe6f5');
renderer.setClearColor(SKY); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82; // film's way with bright light: it rolls off instead of clipping
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(SKY, 100, 400);
const camera = new THREE.PerspectiveCamera(52, 1, .01, 400);
const birds = flocks(), sky = light.makeSky(noise()); scene.add(sky, birds.mesh, puff.cloud, ...light.lamps);

// ---------- Resolution follows the frame rate ----------
const cap = Math.min(devicePixelRatio || 1, 1.5); let ratio = cap; const kept = (() => { try { return JSON.parse(localStorage.getItem('roll-estate-speed')); } catch { return null; } })(); if (params.has('q')) light.quality.level = +params.get('q'); else if (kept && !params.has('fixed')) { ratio = Math.min(cap, kept.ratio); light.quality.level = kept.level; } // what this device settled on last time
const keep = () => { try { localStorage.setItem('roll-estate-speed', JSON.stringify({ ratio, level: light.quality.level })); } catch { /* not kept here */ } };
const fit = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 66 : 52; camera.updateProjectionMatrix(); };
addEventListener('resize', fit); fit();

let city, ball, items, state = 'title', yaw = 0, camPitch = .4, camDist = 1, clock = 0, goal = 0, dashT = 0, dashWait = 0, bumpWait = 0, count = 0, bot = params.has('bot');
// A round smudge, dark in the middle, where the ball meets the ground.
function soft() { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 64; const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#ffff'); g.addColorStop(.35, '#fffb'); g.addColorStop(.7, '#fff4'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const flying = [], shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft(), color: '#141a2c', transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6000 }));
const say = (n) => (n < 1 ? `${(n * 100).toFixed(n < .2 ? 1 : 0)} cm` : `${n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0)} m`);

// ---------- Input ----------
const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0 };
const KEY = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', KeyQ: 'ql', KeyE: 'qr' };
addEventListener('keydown', (e) => {
  if (!$('pick').hidden) { if (e.code === 'Escape' || (e.code === 'KeyP' && state === 'pause')) $('back').click(); return; } // a menu is up: Escape goes back a step
  if (e.code === 'Space') { if (state === 'play') { e.preventDefault(); dash(); } }
  else if (e.code === 'KeyR' || e.code === 'KeyT') { if (state === 'play') tow(); }
  else if (!$('card').hidden) { if (e.code === 'Escape') card.hide(); }
  else if (e.code === 'KeyC' || (e.code === 'Escape' && state === 'bag')) { if (state === 'play' || state === 'pause' || state === 'bag') collection(); }
  else if (e.code === 'Escape' || e.code === 'KeyP') pause();
  else if (KEY[e.code]) { keys.add(KEY[e.code]); if (state === 'play') e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(KEY[e.code])); addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'play') return; canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch') document.body.classList.add('touch');
  if (e.pointerType === 'touch' && e.clientX < innerWidth * .6 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; }
  else Object.assign(look, { id: e.pointerId, x: e.clientX });
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) { let x = (e.clientX - stick.ox) / 56, y = (e.clientY - stick.oy) / 56; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; $('stick').firstElementChild.style.transform = `translate(${x * 46}px,${y * 46}px)`; }
  else if (e.pointerId === look.id) { yaw -= (e.clientX - look.x) * .006; look.x = e.clientX; }
});
const up = (e) => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').style.display = 'none'; } if (e.pointerId === look.id) look.id = null; };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
document.querySelector('.keys').textContent = document.body.classList.contains('touch') ? 'Left thumb rolls, right thumb looks around.' : 'WASD or arrow keys to roll. Space to dash. Drag to look around.';

function input() {
  let x = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stick.x, y = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) - stick.y, t = (keys.has('qr') ? 1 : 0) - (keys.has('ql') ? 1 : 0);
  const p = navigator.getGamepads?.()[0];
  if (p) { const z = (v) => (Math.abs(v) < .15 ? 0 : v); x += z(p.axes[0]); y -= z(p.axes[1]); t += z(p.axes[2] ?? 0); if (p.buttons[0]?.pressed) dash(); }
  const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l, t } : { x, y, t };
}
function dash() { if (dashWait > 0 || state !== 'play') return; dashT = .45; dashWait = 1.8; audio.whoosh(); }

// ---------- Taking things ----------
const talk = crowd.bubbles($('talk')), speak = (o, text) => { if (o.t.size > ball.d * .1 && Math.hypot(o.px - camera.position.x, o.pz - camera.position.z) < ball.d * 7 + o.t.size * 9 && (o.px - camera.position.x) * flat.x + (o.pz - camera.position.z) * flat.z > 0) talk.say(o, text); };
const at = new THREE.Vector3(), half = new THREE.Vector3();
const canTake = (size) => size < ball.d * (BITE + .15 * ramp(12, 18, ball.d) * (1 - ramp(28, 36, ball.d))); // a wider bite while the streets are only just wide enough
let gotT = 0, biggest = START_D, idle = 0;
function got(name, size, shape, place) { count++; bag.add(name, size, shape, place); idle = 0; biggest = Math.max(biggest, ball.d); const el = $('got'); el.textContent = name; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); gotT = 1.6; if (jobs.tell(name)) { ball.vol *= 1.13; sign(jobs.text(), 'Side job done. You grew a little!', 1.8); audio.fanfare(); puff.party(ball.pos, ball.d * .7); } }
function takeItem(o) {
  const t = o.t; items.take(o); at.set(o.px, o.y + t.h / 2, o.pz); half.set(t.r, t.h / 2, t.r);
  ball.stick(turned(t.data, o.a), at, half, t); ball.vol += t.vol * 1.91 * gain(ball.d); got(t.name, Math.max(t.r * 2, t.h), t.geo); audio.pop(Math.min(1, t.size / ball.d)); if (crowd.person(t) && Math.random() < .4) talk.say(o, crowd.caught(), (p) => p.copy(ball.pos).setY(ball.pos.y + ball.d * .58));
}
const TREE = { cherry: 'Cherry Tree', oak: 'Oak', maple: 'Maple', urban: 'Street Tree' }, treeName = (k) => TREE[k] ?? city.plan.trees?.[k] ?? 'Tree';
function takeTree(t) {
  t.alive = false; at.set(t.x, t.y + t.h / 2, t.z); half.set(t.h * .25, t.h / 2, t.h * .25);
  ball.stick(turned(t.type.data, t.i, t.h, t.color), at, half); ball.vol += t.vol * 1.91 * gain(ball.d); got(treeName(t.type.kind), t.h, t.type.mesh.geometry); audio.pop(Math.min(1, t.size / ball.d));
}
const house = () => city.plan.house;
function takeBuilding(b) {
  const data = city.lift(b), shape = { ...data, pos: data.pos.slice(), nor: data.nor.slice() }; at.set(b.cx, b.y + b.h / 2, b.cz); half.set((b.x1 - b.x0) / 2, b.h / 2, (b.z1 - b.z0) / 2);
  if (b.wrap) ball.wrap(data); else ball.stick(data, at, half); ball.vol += b.vol * 1.91 * gainCity(ball.d);
  got(b.name ?? (b.h < 17 && b.vol < 4000 ? house() : b.h > 26 ? 'Office Block' : 'Building'), Math.max(b.x1 - b.x0, b.z1 - b.z0, b.h), shape, !!b.name); audio.crunch(b.size > ball.d * .4); light.stale(); if (b.h < ball.d * 3) puff.dust({ x: b.cx, z: b.cz }, b.y, Math.min(ball.d * 1.2, Math.max(b.x1 - b.x0, b.z1 - b.z0)), Math.min(ball.d, b.h));
  if (b.mark) { sign(b.name, `Landmark ${owned()} of ${city.landmarks.length} rolled up`, 3.6); audio.fanfare(true); puff.party(ball.pos, ball.d); marks(); if (city.landmarks.every((l) => !l.alive)) setTimeout(win, 3800); }
  else if (b.name && b.size > ball.d * .22) sign(b.name, 'You rolled up', 1.5);
}
function bump(speed) {
  if (bumpWait > 0 || speed < top(ball.d) * .55) return;
  bumpWait = .9; audio.thud();
  for (let i = 0; i < 2; i++) {
    const t = ball.drop(); if (!t) break;
    ball.vol = Math.max(ball.vol - t.vol * 1.91 * gain(ball.d), (biggest * .9) ** 3); // a knock costs a little, never the game
    const m = new THREE.Mesh(t.geo, items.types[0].mesh.material), a = Math.random() * 6.28, s = Math.sqrt(9.8 * ball.d);
    m.position.copy(ball.pos).y += ball.d * .4; scene.add(m); flying.push({ m, v: new THREE.Vector3(Math.cos(a) * s * .7, s, Math.sin(a) * s * .7), t: 1.6 });
  }
}

// ---------- Moving ----------
const dir = new THREE.Vector2(), hill = { x: 0, y: 0 };
function step(dt, inp) {
  const d = ball.d, v = ball.vel, max = top(d) * (dashT > 0 ? 1.9 : 1);
  dashT -= dt; dashWait -= dt; bumpWait -= dt;
  yaw -= (inp.t * 2.2 + inp.x * (1.15 + .5 * Math.max(0, inp.y))) * dt;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); dir.set(fx * inp.y - fz * inp.x, fz * inp.y + fx * inp.x);
  if (dashT > 0 && dir.lengthSq() < .01) dir.set(fx, fz);
  let gx = 0, gz = 0, go = max; if (city.hills) { // slower up a hill, faster down it, and it rolls away if you let go
    city.hills.slope(ball.pos.x, ball.pos.z, d * .6, hill); const climb = dir.x * hill.x + dir.y * hill.y, steep = Math.hypot(hill.x, hill.y); go *= climb > 0 ? 1 / (1 + climb * 1.7) : Math.min(1.7, 1 - climb * 2.2);
    if (steep > .035) { const pull = Math.min(.5, steep * 1.5) * max; gx = -hill.x / steep * pull; gz = -hill.y / steep * pull; if (dir.lengthSq() > .01) { gx *= .35; gz *= .35; } }
  }
  const k = 1 - Math.exp(-dt * (dir.lengthSq() > .01 ? 3.6 : 2.2)); v.x += (dir.x * go + gx - v.x) * k; v.z += (dir.y * go + gz - v.z) * k;
  const n = Math.max(1, Math.ceil(Math.hypot(v.x, v.z) * dt / (d * .25))), h = dt / n;
  for (let i = 0; i < n; i++) { const x = ball.pos.x, z = ball.pos.z; ball.roll(v.x * h, v.z * h, h, city.rest); touch(); walls(x, z); }
  const [x0, z0, x1, z1] = city.box, r = ball.d / 2; ball.pos.x = Math.min(x1 - r, Math.max(x0 + r, ball.pos.x)); ball.pos.z = Math.min(z1 - r, Math.max(z0 + r, ball.pos.z));
}
function push(nx, nz, depth) { // out of something solid, along (nx, nz)
  ball.pos.x += nx * depth; ball.pos.z += nz * depth; const into = -(ball.vel.x * nx + ball.vel.z * nz);
  if (into > 0) { bump(into); const k = into > top(ball.d) * .3 ? 1.3 : 1; ball.vel.x += nx * into * k; ball.vel.z += nz * into * k; } // a hard hit bounces, a gentle one slides
}
const reach = (r, h) => (h >= r ? r : Math.sqrt(r * r - (r - h) * (r - h))); // how far out the ball touches something h tall
function touch() {
  const p = ball.pos; let r = ball.d / 2;
  items.each((o) => {
    const t = o.t, dx = p.x - o.px, dz = p.z - o.pz, lim = r + t.r; if (dx > lim || dx < -lim || dz > lim || dz < -lim) return;
    const l = Math.hypot(dx, dz);
    if (canTake(t.size)) { if (l < reach(r, t.h * 1.3) + t.r * .75) { takeItem(o); r = ball.d / 2; } }
    else {
      const m = reach(r, t.h) + t.r * .72; if (l >= m) return; const nx = dx / (l || 1), nz = dz / (l || 1), give = t.size < ball.d * 1.7 ? .75 : 0; // things only a bit too big get shoved
      o.x -= nx * (m - l) * give; o.z -= nz * (m - l) * give; o.px -= nx * (m - l) * give; o.pz -= nz * (m - l) * give; push(nx, nz, (m - l) * (1 - give));
    }
  });
  for (const t of items.nearTrees) {
    if (!t.alive) continue; const dx = p.x - t.x, dz = p.z - t.z, lim = r + t.h * .3; if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue;
    const l = Math.hypot(dx, dz);
    if (canTake(t.size)) { if (l < r + t.h * .06) { takeTree(t); r = ball.d / 2; } } else if (l < r + t.h * .045) push(dx / (l || 1), dz / (l || 1), r + t.h * .045 - l);
  }
}
const above = (b) => b.y + b.h - ball.base; // how far a building stands up past the ball's foot, as one of them may be up a hill
// Buildings are solid. Take the ones small enough, roll over the very low ones, and stay outside the rest.
function walls(x0, z0) {
  const p = ball.pos; let r = ball.d / 2;
  for (let pass = 0; pass < 4; pass++) {
    let deep = 0, nx = 0, nz = 0; ball.over = 0;
    city.near(p.x, p.z, r, (b) => {
      const tall = above(b), m = tall > .01 ? reach(r, tall) : canTake(b.size) ? r * .5 : 0; if (p.x < b.x0 - m || p.x > b.x1 + m || p.z < b.z0 - m || p.z > b.z1 + m) return;
      const w = nearestWall(b.deck && canTake(b.size) ? b.deck : b, p.x, p.z); if (w.d >= m) return;
      if (canTake(b.size)) { takeBuilding(b); r = ball.d / 2; }
      else if (tall < r * .55) ball.over = Math.max(ball.over, tall * Math.min(1, (m - w.d) / m)); // low enough to roll across the roof
      else if (m - w.d > deep) { deep = m - w.d; nx = w.nx; nz = w.nz; }
    });
    if (deep < r * 1e-3) return;
    push(nx, nz, deep);
  }
  // Wedged in a corner or a gap: stay where it last fitted, unless it has just outgrown that too.
  if (wedged(p.x, p.z) > wedged(x0, z0)) { p.x = x0; p.z = z0; ball.vel.multiplyScalar(.5); }
}
function wedged(x, z) {
  const r = ball.d / 2; let deep = 0;
  city.near(x, z, r, (b) => { const tall = above(b); if (tall >= r * .55 && !canTake(b.size)) deep = Math.max(deep, reach(r, tall) - nearestWall(b, x, z).d); });
  return deep;
}

// Rolled into a back yard and grew too big to leave? Back to the nearest street with room.
function tow() {
  const p = ball.pos, r = ball.d / 2, hop = Math.max(50, Math.round(ball.d / 100) * 50), least = Math.min(ball.d * 8 + 12, 150 + ball.d * 1.2); let best = 1e9, bx, bz; // anything small enough to roll up is not in the way
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) for (const s of city.roadsIn(p.x + i * hop, p.z + j * hop)) for (const q of [.1, .3, .5, .7, .9]) {
    const x = s[0] + (s[2] - s[0]) * q, z = s[1] + (s[3] - s[1]) * q, l = Math.hypot(x - p.x, z - p.z);
    if (l < best && l > least) { let ok = !city.inWater(x, z); if (ok) city.near(x, z, r * 1.2, (b) => { if (!canTake(b.size) && above(b) > r * .5 && nearestWall(b, x, z).d < r * 1.15) ok = false; }); if (ok) { best = l; bx = x; bz = z; } }
  }
  idle = 0; if (best > 1e8) return; p.x = bx; p.z = bz; ball.vel.set(0, 0, 0); items.stream(p.x, p.z, ball.d); audio.whoosh(); view(0, true);
}

// ---------- Camera ----------
const UP = new THREE.Vector3(0, 1, 0), leanTo = new THREE.Vector3();
// Cornices and bay windows are only worth drawing up close.
function detail(d) { const near = Math.max(260, Math.min(900, d * 34)); for (const m of city.trims.values()) { const s = m.geometry.boundingSphere; m.visible = s.center.distanceTo(camera.position) - s.radius < near; } }
const eye = new THREE.Vector3(), aim = new THREE.Vector3(), flat = new THREE.Vector3();
function view(dt, snap) {
  const d = ball.d, want = d * (d < 1 ? 4.6 : 4.6 - Math.min(1.7, Math.log10(d) * .85)); camDist += (want - camDist) * (snap ? 1 : 1 - Math.exp(-dt * 2.5));
  // Tip up over any building between the ball and the eye.
  let need = .36 + .2 * ramp(2, 4.5, d) * (1 - ramp(14, 30, d)); // higher at tree size, to see over them
  const bx = Math.sin(yaw), bz = Math.cos(yaw);
  for (let i = 1; i <= 8; i++) { const s = camDist * i / 8, b = city.buildingAt(ball.pos.x + bx * s, ball.pos.z + bz * s, d * .06); const over = (b ? above(b) : 0) + d * .15 - d * .5; if (b) need = Math.max(need, Math.min(.95, Math.atan2(over, s) + .04));
    if (city.uneven) need = Math.max(need, Math.min(1.1, Math.atan2(city.ground(ball.pos.x + bx * s, ball.pos.z + bz * s) - ball.base - d * .2, s) + .05)); }
  camPitch += (need - camPitch) * (snap ? 1 : 1 - Math.exp(-dt * (need > camPitch ? 7 : 2)));
  aim.set(ball.pos.x, ball.base + d * .62, ball.pos.z); eye.set(bx * Math.cos(camPitch), Math.sin(camPitch), bz * Math.cos(camPitch)).multiplyScalar(camDist).add(aim);
  camera.position.copy(eye); see.value.set(ball.pos.x, ball.pos.y, ball.pos.z, d / 2); camera.lookAt(aim);
  const far = Math.min(city.plan.far, Math.max(420, d * 75)); camera.near = Math.max(.008, d * .12); camera.far = far; scene.fog.near = far * .12; scene.fog.far = far * .97; camera.updateProjectionMatrix();
  flat.set(-bx, 0, -bz); shadow.position.set(ball.pos.x, ball.base, ball.pos.z); if (city.hills) { city.hills.slope(ball.pos.x, ball.pos.z, d * .5, hill); shadow.quaternion.setFromUnitVectors(UP, leanTo.set(-hill.x, 1, -hill.y).normalize()); } detail(d); shadow.scale.setScalar(d * (light.quality.level ? .5 : .62));
}

// ---------- Signs ----------
let signT = 0;
function sign(name, small, t) { const el = $('sign'); el.querySelector('small').textContent = small; el.querySelector('strong').textContent = name; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); signT = t; }
// The goal: every landmark, smallest first, with the size you need to be.
const owned = () => city.landmarks.filter((l) => !l.alive).length;
function marks() { $('marks').firstElementChild.textContent = `Landmarks: ${owned()} of ${city.landmarks.length}`; $('marks').querySelector('ol').replaceChildren(...[...city.landmarks].sort((a, b) => a.size - b.size).map((b) => { const li = document.createElement('li'); li.className = b.alive ? (canTake(b.size) ? 'ok' : '') : 'done'; li.append(b.name); const s = document.createElement('span'); s.textContent = b.alive ? (canTake(b.size) ? 'Ready!' : `at ${say(b.size / BITE)}`) : 'Rolled!'; li.append(s); return li; })); }
let shown = '', lastReady = -1;
function hud(dt) {
  where(dt); jobs.tick(dt, ball.d);
  const d = ball.d, s = say(d); if (s !== shown) $('dia').textContent = shown = s;
  while (goal < GOALS.length && d >= GOALS[goal][0]) { sign(GOALS[goal][1], `You grew to ${say(GOALS[goal][0]).replace(/\.0+(?= )/, '')}`, 1.8); audio.fanfare(); puff.party(ball.pos, d * .8); goal++; }
  const a = goal ? GOALS[goal - 1][0] : START_D, b = GOALS[goal]?.[0]; $('goal').textContent = b ? `Next: ${say(b).replace(/\.0+(?= )/, '')}` : 'Landmark time'; $('bar').style.transform = `scaleX(${b ? Math.log(d / a) / Math.log(b / a) : 1})`;
  const ready = city.landmarks.filter((l) => l.alive && canTake(l.size)).length; if (ready !== lastReady) { lastReady = ready; marks(); }
  if (gotT > 0 && (gotT -= dt) <= 0) $('got').textContent = ''; if (signT > 0 && (signT -= dt) <= 0) $('sign').classList.remove('on');
  $('dash').classList.toggle('wait', dashWait > 0); idle += dt; $('tow').classList.toggle('call', idle > 14);
  const el = $('arrow'); let n = null, D = 1e9; if (d > 12) for (const l of city.landmarks) if (l.alive) { const q = Math.hypot(l.cx - ball.pos.x, l.cz - ball.pos.z) + (canTake(l.size) ? 0 : 9000); if (q < D) { D = q; n = l; } }
  el.style.display = n ? 'flex' : 'none'; if (n) { const x = n.cx - ball.pos.x, z = n.cz - ball.pos.z; el.firstElementChild.style.transform = `rotate(${Math.atan2(x * Math.cos(yaw) - z * Math.sin(yaw), -x * Math.sin(yaw) - z * Math.cos(yaw))}rad)`; el.lastElementChild.textContent = `${n.name}, ${Math.round(Math.hypot(x, z) / 10) * 10} m`; }
}
// The nearest neighbourhood and corner, checked twice a second.
let whereT = 0, here = '';
// "7th St SE" and "C St SE" make "7th & C St SE"
const corner = (a, b) => { const A = a.split(' '), B = b.split(' '); while (A.length > 1 && B.length > 1 && A.at(-1) === B.at(-1)) { A.pop(); B.pop(); } return `${A.join(' ')} & ${b}`; };
function where(dt) {
  if ((whereT -= dt) > 0) return; whereT = .5; const { x, z } = ball.pos;
  const close = (list) => { let best = 1e18, r; for (const o of list) { const d = (o[0] - x) ** 2 + (o[1] - z) ** 2; if (d < best) { best = d; r = o; } } return r; };
  const c = close(city.corners), s = `${close(city.hoods)[2]}|${corner(city.streets[c[2]], city.streets[c[3]])}`; if (s === here) return;
  here = s; const [hood, streets] = s.split('|'), el = $('where'); if (el.firstElementChild.textContent !== hood) { el.classList.remove('new'); void el.offsetWidth; el.classList.add('new'); } el.firstElementChild.textContent = hood; el.lastElementChild.textContent = streets;
}
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
let wonAt = 0;
const bestTime = (file) => { try { return +localStorage.getItem(`roll-estate-best-${file}`) || 0; } catch { return 0; } };
function win() {
  wonAt = clock;  state = 'won'; $('wonhead').innerHTML = `You rolled <br>${city.plan.short}`; $('wontop').textContent = `All ${NUM[city.landmarks.length]} landmarks, rolled up`; $('sign').classList.remove('on'); $('hud').hidden = true; $('won').hidden = false; audio.fanfare(true); $('again').focus();
  $('score').textContent = `${count.toLocaleString()} things in ${mmss(clock)}, and you're ${say(ball.d)} wide.${jobs.finished() ? ` Side jobs done: ${jobs.finished()}.` : ''}`; const old = bestTime(city.plan.file); $('wontime').textContent = !old ? 'That is your time to beat.' : clock < old ? `New best time! It was ${mmss(old)}.` : `Your best time is ${mmss(old)}.`; if (!old || clock < old) try { localStorage.setItem(`roll-estate-best-${city.plan.file}`, clock); } catch { /* not kept here */ }
}
$('again').onclick = () => pickCity();
$('on').onclick = () => { $('won').hidden = true; $('hud').hidden = false; state = 'play'; $('on').blur(); };

// ---------- Autopilot, for testing: heads for the best thing in reach ----------
let botT = 0, botAt = null;
pilot.bad = new Set();
function pilot(dt) {
  botT -= dt; pilot.idle = pilot.n === count ? pilot.idle + dt : 0; pilot.n = count; if (pilot.idle > 12) { tow(); pilot.tows = (pilot.tows ?? 0) + 1; pilot.idle = 0; pilot.bad.clear(); }
  if (botT <= 0 || !botAt?.alive) {
    botT = 1.2; let best = 0; botAt = null; const p = ball.pos, d = ball.d;
    const see = (o, x, z, size, vol) => { if (!canTake(size) || pilot.bad.has(o)) return; const l = Math.hypot(x - p.x, z - p.z), s = Math.cbrt(vol) ** 1.5 / (l + d * 1.5); if (s > best) { best = s; botAt = o; o.tx = x; o.tz = z; } };
    items.each((o) => see(o, o.px, o.pz, o.t.size, o.t.vol)); for (const t of items.nearTrees) if (t.alive) see(t, t.x, t.z, t.size, t.vol);
    if (d > 6) { city.near(p.x, p.z, d * 14, (b) => see(b, b.cx, b.cz, b.size, b.vol)); for (const l of city.landmarks) if (l.alive && canTake(l.size)) { botAt = l; l.tx = l.cx; l.tz = l.cz; } }
    if (pilot.last && Math.hypot(pilot.last.x - p.x, pilot.last.z - p.z) < d * .6) { if (botAt) pilot.bad.add(botAt); pilot.dodge = .8 + Math.random() * 2.5; pilot.side = Math.random() < .5 ? 1 : -1; pilot.fwd = Math.random() - .6; } pilot.last = { x: p.x, z: p.z };
  }
  if (pilot.dodge > 0) { pilot.dodge -= dt; return { x: pilot.side, y: pilot.fwd, t: 0 }; }
  if (!botAt) return { x: .2, y: 1, t: 0 };
  let a = Math.atan2(-(botAt.tx - ball.pos.x), -(botAt.tz - ball.pos.z)) - yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); return { x: -Math.sin(a), y: Math.cos(a), t: 0 };
}

// ---------- Loop ----------
let prev = 0, slow = 0, frames = 0, acc = 0, cpu = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - prev) / 1000; prev = now; if (!city) return; const dt = Math.min(.05, raw || .016), t0 = performance.now();
  if (state === 'play') {
    clock += dt; items.step(dt, ball, top(ball.d), speak); step(dt, bot && !params.has('still') ? pilot(dt) : input()); items.stream(ball.pos.x, ball.pos.z, ball.d); hud(dt); view(dt);
    if (bot && window.eyeAt) { camera.position.set(...window.eyeAt[0]); aim.set(...window.eyeAt[1]); camera.lookAt(aim); camera.near = 1; camera.far = 5000; camera.updateProjectionMatrix(); camera.getWorldDirection(flat).setY(0).normalize(); see.value.w = .01; } // a free camera, for looking at landmarks
    if (dashT > 0) puff.trail(ball.pos.x, ball.base, ball.pos.z, ball.d); kick += ((dashT > 0 ? 9 : 0) - kick) * (1 - Math.exp(-dt * 6)); camera.fov = (camera.aspect < 1 ? 66 : 52) + kick;
    for (let i = flying.length - 1; i >= 0; i--) { const f = flying[i]; f.t -= dt; f.v.y -= 9.8 * ball.d * .9 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.x += dt * 9; f.m.rotation.z += dt * 6; f.m.scale.setScalar(Math.min(1, f.t * 2)); if (f.t <= 0) { scene.remove(f.m); flying.splice(i, 1); } }
  } else if (state === 'title') {
    const v = city.plan.view, c = city.landmarks[v.mark], a = now * .00004 + 2.1; camera.position.set(c.cx + Math.cos(a) * v.away, c.y + v.up, c.cz + Math.sin(a) * v.away); aim.set(c.cx, c.y + v.look, c.cz); camera.lookAt(aim); detail(40);
    if (camera.aspect > 1) camera.rotateY(.3); camera.near = 5; camera.far = 5000; scene.fog.near = 700; scene.fog.far = 4800; camera.updateProjectionMatrix(); camera.getWorldDirection(flat).setY(0).normalize(); items.stream(c.cx, c.cz, 30);
  }
  if (state === 'bag') { light.studio(true); bag.tick(renderer, looksLike); light.studio(false); }
  if (state !== 'pause' && state !== 'bag') {
    ball.draw(); const hw = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.hypot(1, camera.aspect)); // corner of the view
    const title = state === 'title', mark = city.landmarks[city.plan.view.mark], X = title ? mark.cx : ball.pos.x, Y = title ? mark.y : ball.base, Z = title ? mark.cz : ball.pos.z, d = title ? 30 : ball.d;
    const size = title ? 1100 : Math.min(1400, Math.max(110, d * 26)), wide = light.wideDue(X, Z, size); items.d = d;
    items.draw(X, Z, camera.position, flat, camPitch > .8 && !title ? -1 : Math.cos(Math.min(1.5, hw * 1.2)), wide);
    birds.follow(X, Y, Z, title ? 60 : d); sharpness(canvas.height / 2 / Math.tan(camera.fov * Math.PI / 360));
    const late = title ? .76 : Math.min(1, Math.max(0, Math.log(d / .1) / Math.log(1800))) ** 1.2; day += (late - day) * (day < 0 ? 1 : 1 - Math.exp(-dt * .5)); light.setDay(params.has('day') ? +params.get('day') : day);
    light.shine(camera, X, Y, Z, title ? 320 : d * 8 + .5, size, wide, dt); shadow.material.opacity = light.quality.level ? .6 : .7;
    cpu += performance.now() - t0; puff.step(dt, canvas.height / 2 / Math.tan(camera.fov * Math.PI / 360)); renderer.render(scene, camera); talk.draw(state === 'play' ? dt : 9, camera, innerWidth, innerHeight);
  }
  // Frame rate readout, and resolution that gives way when the device is struggling.
  frames++; acc += raw; if (acc > 1) {
    const fps = frames / acc; if (bot || params.has('fps')) $('fps').value = `${Math.round(fps)} fps  ${(cpu / frames).toFixed(1)} ms\n${renderer.info.render.calls} calls  ${Math.round(renderer.info.render.triangles / 1000)}k tris\n${ratio.toFixed(2)}x`;
    if (state === 'play' && document.visibilityState === 'visible' && !params.has('fixed')) { slow = fps < 45 ? slow + 1 : fps > 57 ? Math.max(-6, slow - 1) : 0; if (slow >= 2 && (ratio > .7 || light.quality.level)) { const q = light.quality; if (q.level !== 1) ratio = Math.max(.7, ratio - .2); q.level = Math.max(0, q.level - 1); slow = 0; fit(); if (q.level === 0) items.treeCap = 2500; keep(); } else if (slow <= -6 && (ratio < cap || light.quality.level < 2) && !fit.once) { if (light.quality.level < 2) { light.quality.level++; light.redraw(); } else ratio = Math.min(cap, ratio + .1); slow = 0; fit(); keep(); } }
    if (slow >= 1) fit.once = true; frames = 0; acc = 0; cpu = 0;
  }
}
function pause() {
  if (state !== 'play') return; state = 'pause'; audio.pause(true); keys.clear(); dashT = 0; stick.id = look.id = null; stick.x = stick.y = 0; $('stick').style.display = 'none'; $('sign').classList.remove('on'); $('hud').hidden = true; menu();
}
function resume() { $('pick').hidden = true; $('hud').hidden = false; state = 'play'; audio.pause(false); document.activeElement?.blur(); }
// The pause menu. The ball is safe until a new starting spot is chosen, so there is nothing to confirm on the way
const phone = matchMedia('(max-width: 640px), (max-height: 560px)'); // as in style.css. There, the menu also holds what has no room on screen
function menu() {
  const extra = phone.matches ? [['Reset', 'Stuck? Jump to the nearest street', () => { resume(); tow(); }], [muted() ? 'Sound on' : 'Sound off', muted() ? 'Bring back the band' : 'Hush', () => { $('mute').click(); menu(); }]] : [];
  choices('Taking a breather', [['Roll on', `${say(ball.d)} wide, with ${owned()} of ${city.landmarks.length} landmarks`, resume], ...extra, ['Your collection', `${bag.count()} kinds of thing so far, and sharing`, collection],
    ['Start over', `A fresh ball in ${city.plan.short}`, () => pickSpot(city.plan.file, menu)], ['Quit and pick another city', `${cityKeys.length} to choose from`, pickCity]], resume, 'Roll on'); if (phone.matches) { $('goals').replaceChildren(...[...$('marks').querySelector('ol').children].map((li) => li.cloneNode(true))); $('goals').hidden = false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
$('pause').onclick = pause; $('tow').onclick = () => { if (state === 'play') tow(); }; const muted = () => $('mute').classList.contains('off'); $('mute').onclick = (e) => e.currentTarget.classList.toggle('off', !audio.toggle()); $('dash').addEventListener('pointerdown', dash);

// The collection: a pause with something to look at.
let before = 'play';
function collection() {
  if (state === 'bag') { $('bag').hidden = true; state = before; if (before === 'won') $('won').hidden = false; else { $('hud').hidden = false; if (before === 'play') audio.pause(false); } return; }
  before = state === 'pause' ? 'play' : state; state = 'bag'; audio.pause(true); $('pick').hidden = true; $('hud').hidden = true; $('won').hidden = true; $('sign').classList.remove('on'); keys.clear();
  const first = (k) => items.trees.find((t) => t.kind === k).mesh.geometry;
  bag.open([...items.types.map((t) => ({ name: t.name, size: Math.max(t.r * 2, t.h), shape: t.geo })), ...['urban', 'oak', 'maple', 'cherry', ...Object.keys(city.plan.trees ?? {})].map((k) => ({ name: treeName(k), size: 9, shape: tall(first(k)) }))], count); $('shut').focus();
}
// A portrait of the ball for the share card, taken from the side with the best light and the clearest view.
function portrait() {
  const { w, h } = card.photo, d = ball.d, far = d * 2.5, was = { near: camera.near, far: camera.far, fog: [scene.fog.near, scene.fog.far] }; let best = 1e9, turn = 0, up = .3;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); let need = .24;
    for (let k = 1; k <= 8; k++) { const s = far * k / 8, X = ball.pos.x + x * s, Z = ball.pos.z + z * s, b = city.buildingAt(X, Z, d * .05); need = Math.max(need, Math.atan2(Math.max(b ? above(b) : 0, city.ground?.(X, Z) - ball.base || 0) - d * .3, s)); }
    const sunny = (x * light.SUN.x + z * light.SUN.z) / Math.hypot(light.SUN.x, light.SUN.z), cost = need * 2.2 - sunny * .45 - (Math.abs(sunny) < .9 ? .1 : 0); if (cost < best) { best = cost; turn = a; up = Math.min(.95, need + .05); } }
  aim.set(ball.pos.x, ball.base + d * .6, ball.pos.z); camera.position.set(Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)).multiplyScalar(far).add(aim); camera.aspect = w / h; camera.fov = 40; camera.near = d * .12; camera.far = city.plan.far; scene.fog.near = Math.max(300, d * 9); scene.fog.far = city.plan.far * .97; camera.lookAt(aim); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.getWorldDirection(flat).setY(0).normalize();
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); ball.draw(); const size = Math.min(1400, Math.max(110, d * 26)); items.d = d; light.redraw(); items.draw(ball.pos.x, ball.pos.z, camera.position, flat, .5, true); light.shine(camera, ball.pos.x, ball.base, ball.pos.z, d * 8 + .5, size, true, 0); detail(d * 2); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(canvas, 0, 0); // at once, before the browser clears it
  [scene.fog.near, scene.fog.far] = was.fog; camera.near = was.near; camera.far = was.far; fit(); light.redraw(); return c;
}
async function brag() {
  const n = owned(), all = city.landmarks.length, done = n === all, picture = portrait(); light.studio(true); const finds = card.oddest(bag.found).map((c) => ({ name: c.name, n: c.n, pic: bag.picture(renderer, looksLike, c) })); light.studio(false); if (state === 'won') view(0, true);
  const facts = [`${say(ball.d)} wide`, `${count.toLocaleString()} things`, done ? mmss(wonAt) : `${n} of ${all} landmarks`];
  card.show(await card.draw({ picture, head: done ? 'I rolled up all of' : 'I\'m rolling up', name: city.plan.name, facts, finds }), { c: city.plan.file, w: Math.max(1, Math.round(ball.d)), n: count, t: done ? Math.round(wonAt) : 0, m: n }, done ? `I rolled up all of ${city.plan.name} in ${mmss(wonAt)}. Can you beat that?` : `I'm rolling up ${city.plan.name}, one lucky penny at a time.`);
}
$('brag').onclick = brag; $('brag2').onclick = brag; $('cardshut').onclick = card.hide;
const talls = new Map(), tall = (g) => { if (!talls.has(g)) talls.set(g, g.clone()); return talls.get(g); };
$('open').onclick = collection; $('shut').onclick = collection; $('see').onclick = collection;

// ---------- Choosing where to start ----------
let kick = 0, day = -1, parts, looksLike, loading = null;
const cityKeys = Object.keys(CITIES), chosen = CITIES[params.get('city')] ? params.get('city') : cityKeys[Math.floor(Math.random() * cityKeys.length)];
async function visit(key, fresh) { // put a city on screen, in place of the last one. fresh: even if it is the same one, to put everything back
  if (!fresh && city?.plan === CITIES[key]) return; const turn = (loading = {}), c = await loadCity(CITIES[key]); if (loading !== turn) { c.group.traverse((m) => m.geometry?.dispose()); return; }
  if (city) { scene.remove(city.group); city.group.traverse((m) => m.geometry?.dispose()); items.dispose(); }
  const { propMat, props, trees } = parts; garages.value = CITIES[key].garages ?? 0; items = new Items(c, propMat, looksLike, props.types, trees.geos); scene.add(c.group, items.group); audio.fetchAll(); city = c; light.U.ridge.value = c.plan.ridge; lastReady = -1; here = ''; light.redraw();
  $('town').textContent = c.plan.name; $('credit').innerHTML = `${c.credit}. Models: NVIDIA SimReady, Microsoft Rocketbox and Sketchfab artists. <a href="credits.html" target="_blank" rel="noopener">All credits</a>`;
}
function choices(title, list, back, leave = 'Back') { // list: [name, note, what to do]
  $('title').hidden = true; $('won').hidden = true; $('pick').hidden = false; $('pick').firstElementChild.scrollTop = 0; $('back').textContent = leave; $('back').hidden = leave === 'Roll on'; $('picking').textContent = title; $('goals').hidden = true; $('back').onclick = back;
  $('choices').replaceChildren(...list.map(([name, note, go]) => { const b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = name; s.textContent = note; b.append(n, s); b.onclick = () => go(b); return b; })); $('choices').firstElementChild.focus({ preventScroll: true });
}
let coming = null; // the city on its way, if one was picked on the title screen. In the middle of a game nothing is fetched until the starting spot is picked, as the old city is still in play
const pickCity = () => choices('Pick a city', cityKeys.map((k) => [CITIES[k].name, CITIES[k].note + (bestTime(CITIES[k].file) ? `. Your best: ${mmss(bestTime(CITIES[k].file))}` : ''), () => { if (state === 'title') coming = visit(k); pickSpot(k, pickCity); }]), () => { if (state === 'pause') return menu(); $('pick').hidden = true; $(state === 'won' ? 'won' : 'title').hidden = false; });
const pickSpot = (k, back) => choices(`Where in ${CITIES[k].short}?`, CITIES[k].starts.map((s) => [s[0], s[1], async (b) => {
  if (b.parentElement.classList.contains('busy')) return; b.parentElement.classList.add('busy'); b.lastElementChild.textContent = 'Rolling out the streets…';
  $('back').hidden = true; await new Promise((r) => setTimeout(r, 30));
  try { if (state === 'title') await coming; else { await visit(k, true); clear(); } begin(s[2], s[3]); } catch (e) { console.error(e); b.lastElementChild.textContent = 'That city didn\'t load. Tap to try again'; if (state === 'title') coming = visit(k); }
  b.parentElement.classList.remove('busy'); $('back').hidden = false;
}]), back);
// Back to a lucky penny
function clear() {
  audio.change(); ball.bare(START_D); bag.empty(); for (const f of flying) scene.remove(f.m); flying.length = 0; clock = goal = dashT = dashWait = bumpWait = count = wonAt = idle = gotT = signT = 0; biggest = START_D; day = -1; camPitch = .4; camDist = 1; $('got').textContent = ''; $('sign').classList.remove('on'); pilot.bad.clear();
}
// The nearest bit of pavement with room for the ball.
function spot(x, z, r) {
  let best = 1e9, out = { x, z, yaw: 0 };
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (const s of city.roadsIn(x + i * 50, z + j * 50)) for (const q of [.15, .3, .5, .7, .85]) for (const side of [-1, 1]) {
    const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, o = side * (s[4] / 2 + 1.4), X = s[0] + dx * q - dz / l * o, Z = s[1] + dz * q + dx / l * o, d = Math.hypot(X - x, Z - z);
    if (d < best && !city.inWater(X, Z) && !city.buildingAt(X, Z, r + 1.2)) { best = d; out = { x: X, z: Z, yaw: Math.atan2(-dx, -dz) }; }
  }
  return out;
}
function begin(x, z) {
  const d = ball.d, p = params.has('at') ? (([a, b]) => ({ x: a, z: b, yaw: 0 }))(params.get('at').split(',').map(Number)) : spot(x, z, d / 2); ball.pos.set(p.x, d / 2, p.z); yaw = +(params.get('yaw') ?? p.yaw); ball.roll(0, 0, 1, city.rest);
  while (goal < GOALS.length && d >= GOALS[goal][0]) goal++;
  for (const id of ['title', 'pick']) $(id).hidden = true; $('hud').hidden = false; state = 'play'; audio.pause(false); document.activeElement?.blur(); items.stream(p.x, p.z, d); marks(); jobs.start(items.types); view(0, true); sign(`Roll up all ${NUM[city.landmarks.length]} landmarks`, 'To win', 4.5);
}
$('play').onclick = () => { audio.start(); pickCity(); };

(async () => {
  const [props, trees, walls] = await Promise.all([makeProps(), makeTrees(), loadPhotos()]); photos.value = walls; atlas.value = props.atlas; leaves.value = trees.leaves;
  looksLike = cityMaterial(false, true); parts = { propMat: cityMaterial(false), props, trees }; looksLike.shadow = leafDepth(); ball = new Ball(looksLike, +(params.get('d') ?? START_D)); ball.group.children[0].customDepthMaterial = looksLike.shadow; scene.add(shadow, ball.group); await visit(chosen);
  const b = $('play'); b.disabled = false; b.textContent = 'Start rolling';
  if (params.has('go')) { const s = city.plan.starts[+(params.get('start') ?? 0)]; begin(s[2], s[3]); }
  // For tests: run the rules without drawing. ram(d) drives a ball of size d hard into 60 buildings it can't take.
  if (params.has('bot')) window.ram = (d) => {
    const out = { runs: 0, inside: 0, jumps: 0, stuck: 0 }, big = city.buildings.filter((b) => b.alive && b.h > d && b.size > d * 1.2);
    for (let i = 0; i < 60; i++) {
      const b = big[(i * 7919) % big.length], a = i * 2.4, R = Math.max(b.x1 - b.x0, b.z1 - b.z0) / 2 + d * 3 + 2; ball.vol = d ** 3; ball.pos.set(b.cx + Math.cos(a) * R, d / 2, b.cz + Math.sin(a) * R); ball.base = city.rest(ball.pos.x, ball.pos.z, d / 2); if (wedged(ball.pos.x, ball.pos.z) > 0) continue;
      out.runs++; ball.vel.set(0, 0, 0); let jump = 0; const go = (x, z, sec) => { for (let t = 0; t < sec; t += 1 / 60) { yaw = Math.atan2(-x, -z); const q = ball.pos.clone(); step(1 / 60, { x: 0, y: 1, t: 0 }); jump = Math.max(jump, Math.hypot(q.x - ball.pos.x, q.z - ball.pos.z) / (top(ball.d) / 60 + ball.d * .02)); ball.vol = d ** 3; } };
      go(b.cx - ball.pos.x, b.cz - ball.pos.z, 1 + R / top(d)); if (wedged(ball.pos.x, ball.pos.z) > d * .06) out.inside++; if (jump > 3) out.jumps++;
      const q = ball.pos.clone(); let free = false; for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { go(x, z, 1.2); free ||= Math.hypot(q.x - ball.pos.x, q.z - ball.pos.z) > d * .5; } if (!free) out.stuck++; if ((wedged(ball.pos.x, ball.pos.z) > d * .06 || !free) && params.has('why')) (out.why ??= []).push([b.id, b.name, Math.round(ball.pos.x), Math.round(ball.pos.z), +wedged(ball.pos.x, ball.pos.z).toFixed(2), +above(b).toFixed(1)]);
    } return out;
  };
  if (params.has('bot')) Object.defineProperty(window, 'city', { get: () => city }), window.groundGap = gap, window.three = { scene, renderer, camera }, window.photo = (name, shape) => { light.studio(true); const c = bag.picture(renderer, looksLike, { name, shape }); light.studio(false); return c; }, window.ballRef = ball, window.itemsRef = items, window.sim = (sec, ui = 0) => { for (let t = 0; t < sec; t += 1 / 30) { clock += 1 / 30; items.step(1 / 30, ball, top(ball.d)); step(1 / 30, pilot(1 / 30)); items.stream(ball.pos.x, ball.pos.z, ball.d); } hud(ui ? sec : 0); return { t: Math.round(clock), d: +ball.d.toFixed(3), count, tows: pilot.tows, x: Math.round(ball.pos.x), z: Math.round(ball.pos.z), marks: city.landmarks.filter((l) => !l.alive).map((l) => l.name), need: city.landmarks.map((l) => +(l.size / BITE).toFixed(0)) }; };
})().catch((e) => { console.error(e); $('play').textContent = 'The city didn’t load. Refresh to try again'; });
requestAnimationFrame(frame);
