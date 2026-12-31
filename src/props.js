// Everything small you can roll up, at its real size in metres, standing on y = 0. About half are
// real NVIDIA SimReady objects, shrunk by tools/bake-props.py. The rest are built here from a few
// primitives: mostly the living and the local, which that library doesn't have.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI } = Math;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), C = new THREE.Color();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function part(geo, color, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], s = [1, 1, 1]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(M.compose(V(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), V(...s)));
  g.computeVertexNormals(); // flat faces
  C.set(color);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) C.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}
const box = (c, w, h, d, p, r) => part(new THREE.BoxGeometry(w, h, d), c, p, r);
const cyl = (c, r1, r2, h, p, r, n = 8) => part(new THREE.CylinderGeometry(r1, r2, h, n), c, p, r);
const ball = (c, r, p, s, d = 1) => part(new THREE.IcosahedronGeometry(r, d), c, p, undefined, s);
const cone = (c, r, h, p, rot, n = 8) => part(new THREE.ConeGeometry(r, h, n), c, p, rot);
const tor = (c, r, t, p, rot, n = 10) => part(new THREE.TorusGeometry(r, t, 5, n), c, p, rot);
const wheel = (r, w, p) => cyl('#26262e', r, r, w, p, [PI / 2, 0, 0], 10);

const person = (shirt, legs, skin, hair) => () => [
  box(legs, .15, .82, .17, [0, .41, .1]), box(legs, .15, .82, .17, [0, .41, -.1]),
  box(shirt, .26, .6, .44, [0, 1.12, 0]), box(shirt, .13, .55, .12, [.04, 1.12, .3], [0, 0, .25]), box(shirt, .13, .55, .12, [-.04, 1.12, -.3], [0, 0, -.25]),
  ball(skin, .145, [0, 1.58, 0]), ball(hair, .155, [-.03, 1.64, 0], [1, .75, 1]),
];
const dog = (c, d) => () => [
  box(c, .5, .24, .2, [0, .38, 0]), box(c, .22, .2, .19, [.32, .56, 0]), box(d, .12, .1, .11, [.47, .52, 0]),
  ...[[.2, .07], [.2, -.07], [-.2, .07], [-.2, -.07]].map(([x, z]) => box(d, .07, .28, .07, [x, .14, z])),
  box(d, .06, .12, .05, [.28, .69, .07]), box(d, .06, .12, .05, [.28, .69, -.07]), box(c, .22, .05, .05, [-.33, .53, 0], [0, 0, -.7]),
];
const car = (c, taxi) => () => [
  box(c, 4.3, .62, 1.75, [0, .62, 0]), box('#a9d3e6', 2.2, .55, 1.55, [-.15, 1.18, 0]), box(c, 1.9, .08, 1.5, [-.15, 1.48, 0]),
  ...[[1.35, .8], [1.35, -.8], [-1.35, .8], [-1.35, -.8]].map(([x, z]) => wheel(.33, .22, [x, .33, z])),
  box('#fff6cf', .06, .16, .35, [2.16, .72, .55]), box('#fff6cf', .06, .16, .35, [2.16, .72, -.55]),
  box('#d8383f', .06, .14, .35, [-2.16, .74, .55]), box('#d8383f', .06, .14, .35, [-2.16, .74, -.55]),
  ...(taxi ? [box('#ffffff', .3, .18, .7, [-.15, 1.6, 0])] : []),
];
const bus = (c, stripe, h = 3) => () => [
  box(c, 11.4, h - .5, 2.5, [0, h / 2 + .3, 0]), box('#8fc4dd', 10.4, .95, 2.54, [-.2, h * .66 + .1, 0]), box(stripe, 11.44, .28, 2.56, [0, 1.05, 0]),
  box('#8fc4dd', .06, 1.3, 2.2, [5.7, h * .62, 0]),
  ...[[3.8, 1.15], [3.8, -1.15], [-3.6, 1.15], [-3.6, -1.15]].map(([x, z]) => wheel(.5, .3, [x, .5, z])),
];
const truck = (c, awn) => () => [
  box(c, 4.6, 2.3, 2.2, [-.8, 1.7, 0]), box(c, 1.5, 1.6, 2.1, [2.2, 1.3, 0]), box('#a9d3e6', .06, .75, 1.8, [2.96, 1.65, 0]),
  box('#3b3b46', 2.4, .9, .06, [-.8, 1.95, 1.11]), box(awn, 2.7, .08, .9, [-.8, 2.6, 1.5], [.35, 0, 0]), box('#f3e7cf', 2.5, .07, .4, [-.8, 1.45, 1.28]),
  ...[[1.9, .95], [1.9, -.95], [-2.2, .95], [-2.2, -.95]].map(([x, z]) => wheel(.42, .28, [x, .42, z])),
  cone('#f5b83d', .38, .8, [-1.6, 3.2, 0]), ball('#ff8fa8', .42, [-1.6, 3.75, 0]),
];
const bottle = (c, l) => () => [cyl(c, .035, .035, .15, [0, .075, 0]), cyl(c, .013, .034, .06, [0, .18, 0]), cyl('#f4f4f4', .015, .015, .02, [0, .22, 0]), cyl(l, .0365, .0365, .06, [0, .08, 0])];
const can = (c) => () => [cyl(c, .033, .033, .11, [0, .06, 0]), cyl('#d9dde2', .028, .033, .01, [0, .12, 0]), cyl('#d9dde2', .033, .028, .01, [0, .005, 0])];

// where: any, walk (off the road), road (parked at the kerb), park. mv: metres per second it wanders at.
// shop: the kinds of shop whose doorstep it piles up on. n: how often it turns up.
const T = {
  // Pocket change
  penny: ['Lucky Penny', () => [cyl('#c9793f', .0095, .0095, .003, [0, .0015, 0], undefined, 10)]],
  cap: ['Bottle Cap', () => [cyl('#e2443f', .013, .016, .007, [0, .0035, 0], undefined, 9)], { shop: 'bar pub nightclub' }],
  acorn: ['Acorn', () => [ball('#b9793e', .011, [0, .012, 0], [1, 1.25, 1], 0), cyl('#6d4a2c', .008, .013, .009, [0, .024, 0])], { where: 'park' }],
  die: ['Lost Die', () => [box('#ffffff', .016, .016, .016, [0, .008, 0]), box('#e2443f', .005, .001, .005, [0, .0165, 0])]],
  cherry: ['Cherry', () => [ball('#d3213f', .012, [0, .012, 0]), ball('#d3213f', .012, [.022, .012, .008]), box('#4f8f3a', .002, .03, .002, [.006, .034, .002], [0, 0, -.35])]],
  mint: ['Peppermint', () => [cyl('#ffffff', .012, .012, .008, [0, .004, 0]), box('#ec3b4d', .024, .0085, .006, [0, .0045, 0])]],
  // Snacks
  pin: ['Campaign Button', () => [cyl('#3566c9', .028, .03, .006, [0, .003, 0], undefined, 14), cyl('#ffffff', .018, .018, .007, [0, .004, 0]), box('#e2443f', .034, .0085, .009, [0, .0045, 0])], { n: 1.5 }],
  farecard: ['Metro Card', () => [box('#2c62b8', .085, .003, .054, [0, .002, 0]), box('#f6c33b', .085, .0034, .012, [0, .002, .01])]],
  egg: ['Egg', () => [ball('#f8ead2', .022, [0, .028, 0], [1, 1.28, 1])], { shop: 'supermarket greengrocer cafe' }],
  cupcake: ['Cupcake', () => [cyl('#5cb7c9', .032, .023, .035, [0, .018, 0]), ball('#ffe3ee', .034, [0, .045, 0], [1, .7, 1]), ball('#d3213f', .009, [0, .073, 0], undefined, 0)], { shop: 'cafe bakery pastry' }],
  golf: ['Golf Ball', () => [ball('#ffffff', .0214, [0, .0214, 0])], { where: 'park' }],
  tennis: ['Tennis Ball', () => [ball('#d2e63c', .033, [0, .033, 0])], { where: 'park' }],
  apple: ['Apple', () => [ball('#d93a35', .038, [0, .036, 0], [1, .92, 1]), cyl('#6d4a2c', .003, .003, .02, [0, .077, 0])], { shop: 'greengrocer supermarket' }],
  seltzer: ['Seltzer', can('#49b8a8'), { shop: 'convenience restaurant' }],
  wine: ['Wine Bottle', () => [cyl('#234d33', .038, .038, .19, [0, .095, 0]), cyl('#234d33', .014, .037, .05, [0, .215, 0]), cyl('#8c1f38', .015, .015, .06, [0, .265, 0]), cyl('#f5ead2', .039, .039, .08, [0, .1, 0])], { shop: 'restaurant alcohol' }],
  halfsmoke: ['Half-Smoke', () => [box('#e3b36b', .17, .04, .062, [0, .02, 0]), cyl('#a5402a', .016, .016, .185, [0, .044, 0], [0, 0, PI / 2]), box('#f6c33b', .15, .006, .008, [0, .06, 0], [0, .12, 0])], { shop: 'fast_food restaurant food_court', n: 1.4 }],
  pizza: ['Jumbo Slice', () => [part(new THREE.CylinderGeometry(.3, .3, .015, 3, 1, false, 0, .8), '#f2b84b', [0, .0075, 0]), ball('#c8372d', .03, [.06, .015, .12], [1, .25, 1]), ball('#c8372d', .03, [.1, .015, .2], [1, .25, 1])], { shop: 'fast_food' }],
  // Market stall
  crab: ['Blue Crab', () => [ball('#4f8fc4', .075, [0, .05, 0], [.75, .4, 1.15]), ...[1, -1].flatMap((s) => [box('#4f8fc4', .1, .02, .025, [.06, .05, .1 * s], [0, .5 * s, 0]), ball('#e8663f', .028, [.12, .055, .11 * s], [1.3, .6, .8], 0), ...[0, 1, 2].map((i) => box('#3f79aa', .015, .015, .09, [-.05 + i * .035, .03, .11 * s], [.4 * s, 0, 0]))])], { shop: 'seafood restaurant', mv: .15 }],
  shoe: ['Sneaker', () => [box('#ffffff', .29, .03, .1, [0, .015, 0]), box('#e2443f', .27, .05, .09, [0, .05, 0]), box('#e2443f', .13, .06, .088, [-.065, .1, 0])], { shop: 'shoes clothes' }],
  gourd: ['Pumpkin', () => [ball('#f08a2c', .14, [0, .11, 0], [1, .78, 1]), cyl('#4f7f3a', .013, .02, .06, [0, .235, 0])], { shop: 'greengrocer supermarket' }],
  melon: ['Watermelon', () => [ball('#3f9a4a', .13, [0, .13, 0], [1.4, 1, 1]), tor('#a6d86b', .13, .008, [0, .13, 0], [0, PI / 2, 0]), tor('#a6d86b', .118, .008, [.07, .13, 0], [0, PI / 2, 0]), tor('#a6d86b', .118, .008, [-.07, .13, 0], [0, PI / 2, 0])], { shop: 'greengrocer supermarket' }],
  flowers: ['Flower Pot', () => [cyl('#c96a43', .09, .065, .14, [0, .07, 0]), ...[['#ff6f91', 0, .05], ['#ffd44d', .05, -.04], ['#b58bff', -.055, -.03]].flatMap(([c, x, z]) => [cyl('#4f8f3a', .006, .006, .16, [x, .2, z], undefined, 4), ball(c, .045, [x, .29, z], [1, .7, 1], 0)])], { shop: 'florist cafe', n: 1.2 }],
  pigeon: ['Pigeon', () => [ball('#8d95a8', .085, [0, .13, 0], [1.4, .9, .9]), ball('#5f7f86', .045, [.12, .22, 0]), cone('#f0a03c', .012, .035, [.17, .22, 0], [0, 0, -PI / 2], 4), box('#6d7488', .1, .02, .07, [-.15, .14, 0]), box('#e0705a', .01, .07, .01, [0, .035, .025]), box('#e0705a', .01, .07, .01, [0, .035, -.025])], { mv: .3, n: 2 }],
  rat: ['Alley Rat', () => [ball('#7c6f6a', .06, [0, .055, 0], [1.6, .9, .9]), cone('#7c6f6a', .035, .08, [.12, .055, 0], [0, 0, -PI / 2], 6), ball('#f2a9a4', .018, [.07, .1, .03], undefined, 0), ball('#f2a9a4', .018, [.07, .1, -.03], undefined, 0), box('#f2a9a4', .16, .01, .01, [-.16, .04, 0])], { mv: .9 }],
  squirrel: ['Squirrel', () => [ball('#a9744a', .06, [0, .08, 0], [1.1, 1.25, .9]), ball('#a9744a', .042, [.06, .18, 0]), ball('#c89468', .065, [-.09, .16, 0], [.7, 1.6, .7])], { where: 'park', mv: .7, n: 1.6 }],
  football: ['Football', () => [ball('#8a4a2b', .09, [0, .09, 0], [1.6, 1, 1]), box('#ffffff', .1, .01, .015, [0, .18, 0])], { where: 'park' }],
  teddy: ['Lost Teddy', () => [ball('#c08a55', .1, [0, .1, 0]), ball('#c08a55', .08, [0, .25, 0]), ball('#e4c094', .035, [.07, .235, 0], undefined, 0), ...[1, -1].flatMap((s) => [ball('#c08a55', .03, [0, .32, .055 * s], undefined, 0), ball('#c08a55', .04, [.05, .14, .1 * s], undefined, 0), ball('#c08a55', .045, [.09, .04, .06 * s], undefined, 0)])], { shop: 'gift toys' }],
  bag: ['Shopping Bag', () => [box('#ff9f68', .26, .3, .12, [0, .15, 0]), box('#ffffff', .12, .1, .124, [0, .16, 0]), tor('#8a4a2b', .05, .005, [0, .31, .04]), tor('#8a4a2b', .05, .005, [0, .31, -.04])], { shop: 'clothes gift beauty' }],
  // Sidewalk
  cat: ['Rowhouse Cat', () => [box('#f0a24a', .34, .16, .14, [0, .22, 0]), ball('#f0a24a', .085, [.21, .33, 0]), cone('#f0a24a', .03, .06, [.2, .42, .045], undefined, 4), cone('#f0a24a', .03, .06, [.2, .42, -.045], undefined, 4), box('#ffffff', .04, .16, .04, [.13, .08, .04]), box('#ffffff', .04, .16, .04, [.13, .08, -.04]), box('#ffffff', .04, .16, .04, [-.13, .08, .04]), box('#ffffff', .04, .16, .04, [-.13, .08, -.04]), box('#d9822f', .04, .28, .04, [-.2, .38, 0], [0, 0, .3])], { mv: .4 }],
  dog1: ['Good Dog', dog('#d9a566', '#8a5a34'), { mv: .7, n: 1.3 }], dog2: ['Very Good Dog', dog('#4a4550', '#f4f0e8'), { mv: .8 }],
  hydrant: ['Fire Hydrant', () => [cyl('#e2443f', .11, .13, .5, [0, .27, 0]), ball('#f6c33b', .12, [0, .55, 0], [1, .8, 1]), cyl('#f6c33b', .05, .05, .36, [0, .4, 0], [PI / 2, 0, 0]), cyl('#e2443f', .17, .17, .05, [0, .025, 0])]],
  suitcase: ['Carry-On', () => [box('#4aa3a2', .22, .52, .36, [0, .31, 0]), box('#2f6f70', .225, .04, .365, [0, .4, 0]), tor('#4a4550', .07, .01, [0, .58, 0], [0, PI / 2, 0]), box('#26262e', .2, .05, .05, [0, .025, .13]), box('#26262e', .2, .05, .05, [0, .025, -.13])]],
  crate: ['Produce Crate', () => [box('#c99a5b', .55, .28, .4, [0, .14, 0]), ...[[-.15, -.08], [.02, .08], [.17, -.06], [-.08, .1], [.1, -.1]].map(([x, z], i) => ball(['#e2443f', '#f08a2c', '#7fb84a'][i % 3], .085, [x, .29, z], undefined, 0))], { shop: 'greengrocer supermarket restaurant', n: 1.3 }],
  trash: ['Trash Can', () => [cyl('#3f6b57', .27, .23, .8, [0, .4, 0]), cyl('#2c4d3f', .29, .29, .08, [0, .84, 0]), ball('#2c4d3f', .27, [0, .88, 0], [1, .4, 1])], { n: 1.4 }],
  scooter: ['Rental Scooter', () => [box('#2fc48d', .8, .06, .16, [0, .14, 0]), box('#2fc48d', .05, 1, .05, [.42, .62, 0], [0, 0, .12]), box('#26262e', .05, .05, .45, [.36, 1.12, 0]), wheel(.11, .05, [.48, .11, 0]), wheel(.11, .05, [-.42, .11, 0])], { n: 1.4 }],
  meter: ['Parking Meter', () => [cyl('#7d8590', .03, .03, 1.05, [0, .52, 0]), box('#5a6270', .16, .26, .2, [0, 1.16, 0]), ball('#5a6270', .1, [0, 1.3, 0], [.8, .8, 1]), box('#b9e4f0', .17, .1, .13, [.005, 1.2, 0])]],
  newsbox: ['Newspaper Box', () => [box('#e8b73a', .45, .75, .45, [0, .65, 0]), box('#fdf7e6', .02, .35, .34, [.23, .75, 0]), box('#7a5a1c', .34, .3, .34, [0, .15, 0])]],
  // Street level
  mailbox: ['Mailbox', () => [box('#2f5fae', .52, .75, .55, [0, .72, 0]), cyl('#2f5fae', .275, .275, .52, [0, 1.08, 0], [0, 0, PI / 2], 12), ...[[.2, .2], [.2, -.2], [-.2, .2], [-.2, -.2]].map(([x, z]) => box('#24487f', .06, .36, .06, [x, .18, z])), box('#ffffff', .02, .14, .3, [.265, .8, 0])]],
  bench: ['Park Bench', () => [...[-.14, 0, .14].map((z) => box('#b0763f', 1.6, .05, .12, [0, .45, z])), ...[.62, .78].map((y) => box('#b0763f', 1.6, .12, .05, [0, y, -.24])), ...[-.65, .65].map((x) => box('#33333c', .06, .85, .45, [x, .42, -.05]))], { where: 'walk', n: 1.4 }],
  p1: ['Hill Staffer', person('#3b4a6b', '#2a3145', '#e0aa82', '#4a3226'), { mv: 1.3, n: 2 }],
  p2: ['Tourist', person('#ff7f6b', '#d8c39a', '#f2c9a4', '#d9a441'), { mv: .8, n: 2 }],
  p3: ['Jogger', person('#35c0a4', '#33333c', '#8d5a3c', '#201a1a'), { mv: 2.6, n: 2 }],
  p4: ['Lobbyist', person('#6b6f7a', '#4a4d57', '#c98f68', '#8f8f94'), { mv: 1.1, n: 1.5 }],
  p5: ['Intern', person('#f7d154', '#33518f', '#5f3b28', '#17120f'), { mv: 1.7, n: 1.5 }],
  podium: ['Unattended Podium', () => [box('#7d4f2f', .6, 1.05, .45, [0, .53, 0]), box('#935f3a', .72, .08, .55, [0, 1.1, 0], [0, 0, 0]), cyl('#3566c9', .15, .15, .02, [0, .72, .235], [PI / 2, 0, 0], 12), cyl('#26262e', .01, .01, .25, [.08, 1.25, 0], undefined, 4), cyl('#26262e', .01, .01, .25, [-.08, 1.25, 0], undefined, 4)]],
  yardsign: ['For Sale Sign', () => [box('#ffffff', .07, 1.7, .07, [-.4, .85, 0]), box('#ffffff', .95, .07, .07, [0, 1.6, 0]), box('#e2443f', .72, .55, .04, [.07, 1.22, 0]), box('#ffffff', .55, .1, .05, [.07, 1.28, 0])], { n: 1.6 }],
  picnic: ['Picnic Table', () => [box('#c08a4d', 1.8, .06, .75, [0, .74, 0]), box('#c08a4d', 1.8, .05, .26, [0, .44, .62]), box('#c08a4d', 1.8, .05, .26, [0, .44, -.62]), box('#8f6233', .07, .08, 1.4, [.65, .42, 0]), box('#8f6233', .07, .08, 1.4, [-.65, .42, 0]), box('#8f6233', .07, .75, .5, [.65, .37, 0]), box('#8f6233', .07, .75, .5, [-.65, .37, 0])], { where: 'park', n: 1.5 }],
  stop: ['Stop Sign', () => [cyl('#a8aeb8', .035, .035, 2.2, [0, 1.1, 0], undefined, 6), cyl('#d8303a', .38, .38, .04, [0, 2.35, 0], [PI / 2, PI / 8, 0]), box('#ffffff', .5, .12, .05, [0, 2.35, 0])]],
  moped: ['Delivery Moped', () => [box('#f08a2c', .9, .3, .3, [0, .55, 0]), box('#f08a2c', .12, .7, .4, [.55, .7, 0], [0, 0, .3]), box('#26262e', .6, .1, .3, [-.2, .76, 0]), box('#e2443f', .45, .45, .45, [-.5, 1.05, 0]), box('#26262e', .06, .06, .65, [.42, 1.12, 0]), wheel(.26, .12, [.68, .26, 0]), wheel(.26, .12, [-.55, .26, 0])], { where: 'walk', n: 1.6 }],
  dumpster: ['Alley Dumpster', () => [box('#3f7a52', 1.8, 1, 1.1, [0, .65, 0]), box('#2c5a3b', 1.86, .1, 1.16, [0, 1.2, 0], [.06, 0, 0]), box('#2c5a3b', 1.86, .12, 1.14, [0, .75, 0]), box('#ffd24a', .5, .35, .02, [.4, .95, .56])], { where: 'walk', n: 1.8 }],
  potty: ['Porta-Potty', () => [box('#3f9fc9', 1.15, 2.1, 1.15, [0, 1.05, 0]), box('#f1ead9', 1.22, .16, 1.22, [0, 2.18, 0]), box('#2f7fa5', .75, 1.8, .03, [0, 1, .58]), cyl('#f1ead9', .06, .06, .4, [.4, 2.35, -.4])], { n: 1.8 }],
  golfcart: ['Golf Cart', () => [box('#f1ead9', 2.3, .45, 1.15, [0, .5, 0]), box('#c98f68', .6, .5, 1.05, [-.3, .95, 0]), box('#2f8f6b', 1.7, .08, 1.2, [-.15, 1.85, 0]), ...[[.65, .5], [.65, -.5], [-.95, .5], [-.95, -.5]].map(([x, z]) => box('#c4c9d0', .05, 1.2, .05, [x, 1.25, z])), ...[[.75, .5], [.75, -.5], [-.75, .5], [-.75, -.5]].map(([x, z]) => wheel(.24, .18, [x, .24, z]))], { n: 1.8 }],
  statue: ['Forgotten General', () => [box('#cfc8ba', 1.1, 1.1, 1.1, [0, .55, 0]), box('#e0dacd', 1.3, .15, 1.3, [0, 1.15, 0]), box('#5f8f80', .3, .8, .45, [0, 1.6, 0]), box('#5f8f80', .4, .75, .6, [0, 2.3, 0]), ball('#5f8f80', .17, [0, 2.85, 0]), box('#5f8f80', .45, .06, .3, [0, 3, 0]), box('#5f8f80', .8, .1, .1, [.4, 2.5, .3], [0, 0, .4])], { n: 1.8 }],
  // Traffic
  cart: ['Hot Dog Cart', () => [box('#d7dce2', 1.6, .75, .85, [0, .8, 0]), wheel(.3, .08, [.45, .3, .45]), wheel(.3, .08, [.45, .3, -.45]), cyl('#d7dce2', .025, .025, 1.3, [0, 1.75, 0], undefined, 5), cone('#e2443f', 1.15, .45, [0, 2.5, 0], undefined, 8), cyl('#f6c33b', 1.16, 1.16, .06, [0, 2.27, 0], undefined, 8)], { n: 1.6 }],
  stall: ['Market Stall', () => [box('#b0763f', 2.6, .85, 1.1, [0, .43, 0]), ...[[-1.25, -.55], [1.25, -.55], [-1.25, .65], [1.25, .65]].map(([x, z]) => box('#f3ece0', .07, 2.4, .07, [x, 1.2, z])), ...[0, 1, 2, 3, 4].map((i) => box(i % 2 ? '#ffffff' : '#2fa57c', .56, .07, 1.7, [-1.12 + i * .56, 2.5, .05], [.16, 0, 0])), ...[-.9, -.45, 0, .45, .9].map((x, i) => ball(['#e2443f', '#f08a2c', '#7fb84a', '#f6d13b', '#a05bb5'][i], .22, [x, .92, .1], [1, .6, 1.4], 0))], { n: 1.4 }],
  lamp: ['Street Lamp', () => [cyl('#2e4a42', .06, .12, 3.8, [0, 1.9, 0]), cyl('#2e4a42', .22, .26, .25, [0, .12, 0]), ball('#fff3c4', .26, [0, 4.05, 0], [1, 1.25, 1]), cone('#2e4a42', .15, .18, [0, 4.45, 0])], { n: 1.2 }],
  car1: ['Hatchback', car('#e2574c'), { where: 'road', n: 1.6 }], car2: ['Sedan', car('#4a8fd1'), { where: 'road', n: 1.6 }], car3: ['Family Wagon', car('#f1ead9'), { where: 'road', n: 1.6 }],
  taxi: ['Taxi', car('#e5343d', true), { where: 'road', n: 1.6 }], suv: ['Black Motorcade SUV', () => [box('#23232b', 5, .95, 2, [0, .95, 0]), box('#3f4a58', 3.4, .65, 1.8, [-.5, 1.7, 0]), box('#23232b', 3.3, .08, 1.8, [-.5, 2.05, 0]), ...[[1.6, .9], [1.6, -.9], [-1.6, .9], [-1.6, -.9]].map(([x, z]) => wheel(.42, .28, [x, .42, z])), box('#3f7bff', .3, .12, .5, [.4, 2.12, .3]), box('#ff3f4d', .3, .12, .5, [.4, 2.12, -.3])], { where: 'road', n: 1.2 }],
  icecream: ['Ice Cream Truck', truck('#fff4f7', '#ff8fb4'), { where: 'road', n: 1.6 }], taco: ['Taco Truck', truck('#38b6a3', '#f6c33b'), { where: 'road', n: 1.6 }],
  bus: ['City Bus', bus('#f1f1ee', '#e2443f'), { where: 'road', n: 1.8 }], tour: ['Tour Bus', bus('#e2443f', '#f6c33b', 4), { where: 'road', n: 1.5 }], school: ['School Bus', bus('#f6b92e', '#33333c'), { where: 'road', n: 1.6 }],
  heli: ['Parked Helicopter', () => [ball('#2f5a46', 1.5, [1.5, 1.9, 0], [1.9, 1, .9]), box('#2f5a46', 6.5, .5, .4, [-3.6, 2.3, 0]), box('#ffffff', 5, .35, 2.4, [1.3, 2.9, 0]), box('#2f5a46', .9, 1.7, .15, [-6.7, 3, 0]), cyl('#33333c', .12, .12, .6, [1.2, 3.4, 0]), box('#33333c', 13, .06, .4, [1.2, 3.7, 0], [0, .5, 0]), box('#33333c', 13, .06, .4, [1.2, 3.7, 0], [0, .5 + PI / 2, 0]), wheel(.4, .3, [2.6, .4, .9]), wheel(.4, .3, [2.6, .4, -.9])], { where: 'park', n: 2 }],
  // Big, so there is always something between a bus and a block
  balloon: ['Hot Air Balloon', () => [part(new THREE.SphereGeometry(8, 12, 9), '#ff7f6b', [0, 16, 0], undefined, [1, 1.12, 1]), ...[0, 1, 2].map((i) => tor(['#ffd44d', '#ffffff', '#49b8a8'][i], [7.4, 8.02, 7.2][i], .45, [0, [12.6, 16, 19.8][i], 0], [PI / 2, 0, 0], 14)), cone('#ff7f6b', 4.6, 6, [0, 7, 0], [PI, 0, 0], 12), box('#a8703c', 2.2, 1.8, 2.2, [0, .9, 0]), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box('#6d4a2c', .08, 4, .08, [x, 3.4, z]))], { where: 'park', n: 1.5 }],
  crane: ['Tower Crane', () => [...[0, 1, 2, 3, 4, 5].map((i) => box(i % 2 ? '#f6b92e' : '#e8a51d', 2, 6, 2, [0, 3 + i * 6, 0])), box('#f6b92e', 34, 1.4, 1.4, [8, 36, 0]), box('#8c9099', 4, 3, 2.6, [-7.5, 35, 0]), box('#ffffff', 2.2, 2.4, 2.4, [1.5, 34, 1.6]), box('#33333c', .15, 14, .15, [20, 28.5, 0]), box('#e2443f', 3, 2, 2, [20, 21, 0])], { where: 'walk', n: 1.4 }],
};

// NVIDIA's objects, by their key in tools/bake-props.py
const REAL = {
  marble: ['Marble'], battery: ['9-Volt Battery'], spark: ['Spark Plug', { shop: 'car_repair' }], matches: ['Matchbox', { shop: 'bar tobacco' }], strawberry: ['Strawberry', { shop: 'greengrocer supermarket' }],
  rubik: ['Puzzle Cube', { shop: 'toys gift' }], gear: ['Mystery Gear', { shop: 'bicycle hardware' }], baseball: ['Foul Ball', { where: 'park', n: 1.6 }], cassette: ['Mixtape', { shop: 'music pawnbroker' }], keys: ["Somebody's Keys"],
  donut: ['Donut', { shop: 'cafe bakery pastry' }], cake: ['Slice of Cake', { shop: 'cafe bakery pastry restaurant' }], croissant: ['Croissant', { shop: 'cafe bakery pastry', n: 1.3 }], banana: ['Banana', { shop: 'greengrocer supermarket convenience', n: 1.3 }],
  can: ['Soda Can', { shop: 'fast_food convenience food_court' }], soup: ['Tomato Soup', { shop: 'supermarket convenience' }], coffee: ['Coffee To Go', { shop: 'cafe', n: 1.4 }],
  alarm: ['Alarm Clock', { shop: 'gift pawnbroker' }], mustard: ['Mustard', { shop: 'fast_food' }], beer: ['IPA', { shop: 'bar pub nightclub alcohol' }], crackers: ['Box of Crackers', { shop: 'supermarket convenience' }],
  jensen: ['Leather Jacket Figurine', { shop: 'mobile_phone electronics', n: .5 }], frog: ['Bronze Frog', { shop: 'gift' }], lion: ['Bronze Lion', { shop: 'gift' }], drill: ['Power Drill', { shop: 'hardware car_repair' }],
  spray: ['Spray Cleaner', { shop: 'laundry dry_cleaning' }], book: ['Coffee Table Book', { shop: 'books' }], phone: ['Wall Phone', { shop: 'mobile_phone' }], clogs: ['Pair of Clogs', { shop: 'shoes pharmacy' }],
  trout: ['Rainbow Trout', { shop: 'seafood restaurant' }], hardhat: ['Hard Hat', { shop: 'hardware' }], cooker: ['Rice Cooker', { shop: 'restaurant' }], radio: ['Boombox', { shop: 'pawnbroker' }], fan: ['Desk Fan'],
  extinguisher: ['Fire Extinguisher'], sledge: ['Sledgehammer', { shop: 'hardware' }], garbage: ['Garbage Bag', { n: 1.5 }], duffel: ['Duffel Bag', { shop: 'clothes' }], tire: ['Spare Tire', { shop: 'car_repair bicycle', n: 1.3 }],
  wetfloor: ['Wet Floor Sign', { shop: 'restaurant fast_food' }], cone: ['Traffic Cone', { n: 1.8 }], toilet: ['Toilet'], guitar: ["Busker's Guitar"], tricycle: ['Red Tricycle', { n: 1.5 }], barrel: ['Blue Barrel'],
  greenbin: ['Wheelie Bin', { n: 1.5 }], v12: ['V12 Engine', { shop: 'car_repair' }], tv: ['Vintage TV', { shop: 'pawnbroker' }], cooler: ['Water Cooler'], wheelbarrow: ['Wheelbarrow'], oven: ['Gas Range'],
  wheelchair: ['Wheelchair', { shop: 'pharmacy' }], compressor: ['Air Compressor'], pallet: ['Pallet of Boxes', { n: 1.4 }], bicycle: ['Pink Bicycle', { shop: 'bicycle', n: 1.6 }], vending: ['Vending Machine', { n: 1.4 }],
  scooter: ['White Scooter', { n: 1.5 }], bed: ['Hospital Bed', { n: 1.3 }], surgeon: ['Surgical Robot', { n: 1.2 }], scaffold: ['Rolling Scaffold', { n: 1.4 }], forklift: ['Forklift', { n: 1.6 }],
  chassis: ['Half a Car', { where: 'road', n: 1.2 }],
};

async function loadReal() {
  const [list, bin, atlas] = await Promise.all([
    fetch('data/props.json').then((r) => r.json()), fetch('data/props.bin').then((r) => r.arrayBuffer()), new THREE.TextureLoader().loadAsync('data/props.webp')]);
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  return { atlas, props: list.map(({ key, size: [w, h, d], at, v, t }) => {
    const q = new Uint16Array(bin, at, v * 5), idx = new Uint16Array(bin, at + v * 10, t * 3), nor = new Int8Array(bin, at + v * 10 + t * 6, v * 3);
    const pos = new Float32Array(v * 3), wall = new Float32Array(v * 2);
    for (let i = 0; i < v; i++) {
      pos[i * 3] = (q[i * 3] / 65535 - .5) * w; pos[i * 3 + 1] = q[i * 3 + 1] / 65535 * h; pos[i * 3 + 2] = (q[i * 3 + 2] / 65535 - .5) * d;
      wall[i * 2] = -2 - q[v * 3 + i * 2] / 65535; wall[i * 2 + 1] = q[v * 3 + i * 2 + 1] / 65535; // see cityMaterial for what wall means
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nor, (x) => x / 127), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(v * 3).fill(1), 3)); g.setAttribute('wall', new THREE.BufferAttribute(wall, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    return [key, REAL[key][0], g, REAL[key][1]];
  }) };
}
const plain = (g) => g.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2));

// How big something feels: half its bulk, a quarter each its longest side and its height.
// A flagpole and a refrigerator of the same height should not need the same ball.
export const feel = (vol, long, h) => .5 * Math.cbrt(vol) + .25 * long + .25 * h;

export async function makeProps() {
  const real = await loadReal();
  const types = [...Object.entries(T).map(([key, [name, build, o]]) => [key, name, plain(mergeGeometries(build())), o]), ...real.props].map(([key, name, geo, o = {}]) => {
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(V()), vol = s.x * s.y * s.z * .5;
    return {
      key, name, geo, vol, size: feel(vol, Math.max(s.x, s.z), s.y), r: Math.max(s.x, s.z) / 2, h: s.y,
      where: o.where ?? 'any', mv: o.mv ?? 0, n: o.n ?? 1, shop: o.shop ? o.shop.split(' ') : [],
    };
  }).sort((a, b) => a.size - b.size);
  return { types, atlas: real.atlas };
}

export function makeTree() {
  const geo = mergeGeometries([
    cyl('#8a6a4d', .035, .05, .45, [0, .22, 0], undefined, 5),
    part(new THREE.IcosahedronGeometry(.3, 0), '#ffffff', [0, .62, 0], [0, .4, 0], [1, 1.2, 1]),
    part(new THREE.IcosahedronGeometry(.2, 0), '#e9f0e4', [.17, .5, .1], [.5, 0, 0]),
    part(new THREE.IcosahedronGeometry(.18, 0), '#f3f7ee', [-.17, .55, -.08], [0, 1, .4]),
  ]);
  return plain(geo); // one metre tall, white crown: tinted per tree
}
