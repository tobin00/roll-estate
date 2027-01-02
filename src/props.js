// Everything small you can roll up, at its real size in metres, standing on y = 0 and facing +x.
// Nearly all are real models, shrunk by tools/bake-props.py. The few built here from primitives are
// local jokes that no library has.
import * as THREE from 'three';
import { load, mediaUrl } from './data.js';
import { openShapes } from './pack.js';
import trees from '../data/trees.json';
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


// where: any, walk (off the road), road (parked at the kerb), park. mv: metres per second it wanders at.
// shop: the kinds of shop whose doorstep it piles up on. n: how often it turns up.
const T = {
  penny: ['Lucky Penny', () => [cyl('#c9793f', .0095, .0095, .003, [0, .0015, 0], undefined, 10)]],
  mailbox: ['Mailbox', () => [...[[.2, .2], [.2, -.2], [-.2, .2], [-.2, -.2]].map(([x, z]) => box('#1d3566', .07, .16, .07, [x, .08, z])), box('#27488c', .56, .74, .56, [0, .52, 0]), cyl('#27488c', .28, .28, .56, [0, .89, 0], [PI / 2, 0, 0], 24), cyl('#1d3566', .283, .283, .03, [0, .89, .27], [PI / 2, 0, 0], 24), cyl('#1d3566', .283, .283, .03, [0, .89, -.27], [PI / 2, 0, 0], 24), box('#1d3566', .575, .035, .575, [0, .165, 0]), box('#1d3566', .575, .03, .575, [0, .88, 0]), // a street box: round top, a flap to pull, a label and a door for the postman
    box('#3a61b0', .03, .17, .44, [.262, .985, 0], [0, 0, .36]), box('#c9ced6', .05, .025, .24, [.315, .93, 0]), box('#f4f5f2', .012, .2, .3, [.281, .7, 0]), box('#27488c', .014, .03, .24, [.282, .75, 0]), box('#9aa4b5', .014, .014, .24, [.282, .7, 0]), box('#9aa4b5', .014, .014, .24, [.282, .665, 0]), box('#2f549f', .014, .3, .42, [.281, .38, 0]), box('#c9ced6', .03, .04, .04, [.285, .47, .16])], { not: 'amsterdam' }],
  cheese: ['Wheel of Gouda', () => [cyl('#e0a63a', .17, .17, .09, [0, .065, 0], undefined, 20), cyl('#e9b64e', .15, .17, .02, [0, .12, 0], undefined, 20), cyl('#d3962f', .17, .15, .02, [0, .01, 0], undefined, 20), cyl('#b8322c', .06, .06, .004, [0, .132, 0], undefined, 12)], { n: 2.4, only: 'amsterdam' }],
  tulips: ['Bunch of Tulips', () => { const out = [cyl('#d9c9a4', .05, .03, .16, [0, .08, 0], undefined, 8)]; [['#e0342f', 0, 0], ['#f4c430', .045, .02], ['#e0342f', -.04, .03], ['#f2f0ea', .01, -.05], ['#c452a0', -.035, -.03], ['#f4c430', .03, .055]].forEach(([c, x, z], i) => { const y = .3 + (i % 3) * .025; out.push(cyl('#4f8a3c', .004, .004, y - .1, [x * .8, (y + .1) / 2, z * .8], undefined, 4), cyl(c, .014, .021, .045, [x, y + .02, z], undefined, 6), cyl(c, .021, .01, .012, [x, y - .008, z], undefined, 6), box('#5d9a48', .004, .13, .02, [x + .015, .2, z], [0, i, .25])); }); return out; }, { n: 2.6, only: 'amsterdam' }],
  delft: ['Delft Vase', () => [cyl('#f3f4f2', .05, .06, .03, [0, .015, 0], undefined, 14), cyl('#f3f4f2', .11, .055, .13, [0, .095, 0], undefined, 14), cyl('#2d56a5', .113, .113, .03, [0, .165, 0], undefined, 14), cyl('#f3f4f2', .05, .11, .1, [0, .23, 0], undefined, 14), cyl('#2d56a5', .052, .052, .014, [0, .285, 0], undefined, 14), cyl('#f3f4f2', .065, .045, .05, [0, .315, 0], undefined, 14)], { n: 1.4, only: 'amsterdam' }],
  tram: ['Tram', () => { const out = []; for (const o of [-4.9, 4.9]) { out.push(box('#f4f4f1', 9.5, 1.15, 2.4, [o, 1, 0]), box('#1f4f9c', 9.5, .5, 2.42, [o, .55, 0]), box('#1f2830', 9.3, 1.05, 2.43, [o, 2.05, 0]), box('#f4f4f1', 9.5, .45, 2.4, [o, 2.8, 0]), box('#c9ccce', 5, .3, 1.5, [o, 3.15, 0])); for (const x of [-2.6, 2.6]) for (const z of [-1, 1]) out.push(cyl('#33373b', .33, .33, .2, [o + x, .33, z], [PI / 2, 0, 0], 12)); for (const x of [-3, 0, 3]) out.push(box('#e9e9e4', .1, 1.05, 2.45, [o + x, 2.05, 0])); } out.push(box('#3a4046', .7, 2.3, 2.1, [0, 1.7, 0]), box('#1f2830', .1, 1.3, 2, [9.68, 2, 0]), box('#1f2830', .1, 1.3, 2, [-9.68, 2, 0]), box('#ffd24a', .12, .3, 1.4, [9.7, 2.85, 0])); return out; }, { where: 'road', n: 1.4, only: 'amsterdam' }],
  pin: ['Campaign Button', () => [cyl('#3566c9', .028, .03, .006, [0, .003, 0], undefined, 14), cyl('#ffffff', .018, .018, .007, [0, .004, 0]), box('#e2443f', .034, .0085, .009, [0, .0045, 0])], { n: 1.5 }],
  farecard: ['Metro Card', () => [box('#2c62b8', .085, .003, .054, [0, .002, 0]), box('#f6c33b', .085, .0034, .012, [0, .002, .01])], { names: { sf: 'Clipper Card', seattle: 'ORCA Card', newyork: 'MetroCard', amsterdam: 'OV-chipkaart' } }],
  podium: ['Unattended Podium', () => [box('#7d4f2f', .6, 1.05, .45, [0, .53, 0]), box('#935f3a', .72, .08, .55, [0, 1.1, 0], [0, 0, 0]), cyl('#3566c9', .15, .15, .02, [0, .72, .235], [PI / 2, 0, 0], 12), cyl('#26262e', .01, .01, .25, [.08, 1.25, 0], undefined, 4), cyl('#26262e', .01, .01, .25, [-.08, 1.25, 0], undefined, 4)], { only: 'dc' }],
  yardsign: ['Yard Sign', () => [box('#ffffff', .07, 1.7, .07, [-.4, .85, 0]), box('#ffffff', .95, .07, .07, [0, 1.6, 0]), box('#e2443f', .72, .55, .04, [.07, 1.22, 0]), box('#ffffff', .55, .1, .05, [.07, 1.28, 0])], { n: 1.6 }],
  cablecar: ['Cable Car', () => { // California Street colours: closed in the middle, open benches at the ends
    const red = '#7d1f2c', cream = '#f3e4bf', blue = '#28467a', wood = '#8a5a34', dark = '#2a2a30', glass = '#a9c6d6', out = [box(dark, 8, .28, 1.5, [0, .42, 0]), box(red, 8.3, .2, 2.3, [0, .68, 0]), box(cream, 8.5, .13, 2.5, [0, 2.95, 0]), box(cream, 7.6, .22, 1.35, [0, 3.12, 0]), box(red, 8.6, .09, 2.58, [0, 2.87, 0]),
      box(red, 3.6, .85, 2.2, [0, 1.2, 0]), box(cream, 3.62, .1, 2.24, [0, 1.63, 0]), box(glass, 3.5, .95, 2.12, [0, 2.15, 0]), box(blue, 3.64, .22, 2.26, [0, 2.74, 0]), box(cream, 1.9, .2, 2.28, [0, 1.25, 0])];
    for (const x of [-1.75, -1.05, -.35, .35, 1.05, 1.75]) for (const z of [-1.08, 1.08]) out.push(box(cream, .09, 1.05, .07, [x, 2.15, z]));
    for (const e of [-1, 1]) {
      out.push(box(red, .12, 1.15, 2.3, [e * 4.1, 1.3, 0]), box(cream, .14, .3, 1.5, [e * 4.1, 1.45, 0]), box(glass, .08, .8, 1.9, [e * 4.1, 2.35, 0]), cyl('#ffe9a8', .13, .13, .1, [e * 4.19, 1.05, 0], [0, 0, PI / 2], 10), cyl(dark, .05, .05, 1.1, [e * 3.4, 1.3, 0], undefined, 6));
      for (const z of [-1, 1]) { out.push(box(wood, 1.9, .1, .42, [e * 2.95, 1.12, z * .55]), box(wood, 1.9, .55, .08, [e * 2.95, 1.45, z * .32]), box(dark, 1.9, .06, .3, [e * 2.95, .6, z * 1.25])); for (const x of [2.05, 2.95, 3.85]) out.push(cyl('#d9b25a', .025, .025, 2.1, [e * x, 1.85, z * 1.1], undefined, 5)); }
      for (const z of [-.55, .55]) out.push(cyl('#55565e', .3, .3, .12, [e * 2.5, .3, z], [PI / 2, 0, 0], 12), cyl('#55565e', .3, .3, .12, [e * 1.5, .3, z], [PI / 2, 0, 0], 12));
    } return out; }, { where: 'road', n: 2.6, only: 'sf' }],
  potty: ['Porta-Potty', () => [box('#3f9fc9', 1.15, 2.1, 1.15, [0, 1.05, 0]), box('#f1ead9', 1.22, .16, 1.22, [0, 2.18, 0]), box('#2f7fa5', .75, 1.8, .03, [0, 1, .58]), cyl('#f1ead9', .06, .06, .4, [.4, 2.35, -.4])], { n: 1.8 }],
  statue: ['Forgotten General', () => [box('#cfc8ba', 1.1, 1.1, 1.1, [0, .55, 0]), box('#e0dacd', 1.3, .15, 1.3, [0, 1.15, 0]), box('#5f8f80', .3, .8, .45, [0, 1.6, 0]), box('#5f8f80', .4, .75, .6, [0, 2.3, 0]), ball('#5f8f80', .17, [0, 2.85, 0]), box('#5f8f80', .45, .06, .3, [0, 3, 0]), box('#5f8f80', .8, .1, .1, [.4, 2.5, .3], [0, 0, .4])], { n: 1.8, names: { sf: 'Emperor Norton', seattle: 'Forgotten Founder', amsterdam: 'Forgotten Admiral' } }],
};

// Baked models, by their key in tools/bake-props.py
const REAL = {
  marble: ['Marble'], battery: ['9-Volt Battery'], spark: ['Spark Plug', { shop: 'car_repair' }], matches: ['Matchbox', { shop: 'bar tobacco' }], strawberry: ['Strawberry', { shop: 'greengrocer supermarket' }],
  rubik: ['Puzzle Cube', { shop: 'toys gift' }], gear: ['Mystery Gear', { shop: 'bicycle hardware' }], baseball: ['Foul Ball', { where: 'park', n: 1.6 }], cassette: ['Mixtape', { shop: 'music pawnbroker' }], keys: ["Somebody's Keys"],
  donut: ['Donut', { shop: 'cafe bakery pastry' }], cake: ['Slice of Cake', { shop: 'cafe bakery pastry restaurant' }], croissant: ['Croissant', { shop: 'cafe bakery pastry', n: 1.3 }], banana: ['Banana', { shop: 'greengrocer supermarket convenience', n: 1.3 }],
  can: ['Soda Can', { shop: 'fast_food convenience food_court' }], soup: ['Tomato Soup', { shop: 'supermarket convenience' }], coffee: ['Coffee To Go', { shop: 'cafe', n: 1.4 }],
  alarm: ['Alarm Clock', { shop: 'gift pawnbroker' }], mustard: ['Mustard', { shop: 'fast_food' }], beer: ['IPA', { shop: 'bar pub nightclub alcohol' }], crackers: ['Box of Crackers', { shop: 'supermarket convenience' }],
  jensen: ['Leather Jacket Figurine', { shop: 'mobile_phone electronics', n: .5 }], frog: ['Bronze Frog', { shop: 'gift' }], lion: ['Bronze Lion', { shop: 'gift' }], drill: ['Power Drill', { shop: 'hardware car_repair' }],
  spray: ['Spray Cleaner', { shop: 'laundry dry_cleaning' }], book: ['Coffee Table Book', { shop: 'books' }], phone: ['Wall Phone', { shop: 'mobile_phone' }], clogs: ['Pair of Clogs', { shop: 'shoes pharmacy', names: { amsterdam: 'Pair of Clogs' } }],
  trout: ['Rainbow Trout', { shop: 'seafood restaurant' }], hardhat: ['Hard Hat', { shop: 'hardware' }], cooker: ['Rice Cooker', { shop: 'restaurant' }], radio: ['Boombox', { shop: 'pawnbroker' }], fan: ['Desk Fan'],
  extinguisher: ['Fire Extinguisher'], sledge: ['Sledgehammer', { shop: 'hardware' }], garbage: ['Garbage Bag', { n: 1.5 }], duffel: ['Duffel Bag', { shop: 'clothes' }], tire: ['Spare Tire', { shop: 'car_repair bicycle', n: 1.3 }],
  wetfloor: ['Wet Floor Sign', { shop: 'restaurant fast_food' }], cone: ['Traffic Cone', { n: 1.8 }], toilet: ['Toilet'], guitar: ["Busker's Guitar"], tricycle: ['Red Tricycle', { n: 1.5 }], barrel: ['Blue Barrel'],
  greenbin: ['Wheelie Bin', { n: 1.5 }], v12: ['V12 Engine', { shop: 'car_repair' }], tv: ['Vintage TV', { shop: 'pawnbroker' }], cooler: ['Water Cooler'], wheelbarrow: ['Wheelbarrow'], oven: ['Gas Range'],
  wheelchair: ['Wheelchair', { shop: 'pharmacy' }], compressor: ['Air Compressor'], pallet: ['Pallet of Boxes', { n: 1.4 }], bicycle: ['Pink Bicycle', { shop: 'bicycle', n: 1.6 }], vending: ['Vending Machine', { n: 1.4 }],
  scooter: ['White Scooter', { n: 1.5 }], bed: ['Hospital Bed', { n: 1.3 }], surgeon: ['Surgical Robot', { n: 1.2 }], scaffold: ['Rolling Scaffold', { n: 1.4 }], forklift: ['Forklift', { n: 1.6 }],
  chassis: ['Half a Car', { where: 'road', n: 1.2 }],
  egg: ['Egg', { shop: 'supermarket greengrocer cafe' }],
  cupcake: ['Cupcake', { shop: 'cafe bakery pastry' }],
  golf: ['Golf Ball', { where: 'park' }],
  apple: ['Apple', { shop: 'greengrocer supermarket' }],
  cola: ['Cola', { shop: 'fast_food convenience food_court' }],
  seltzer: ['Seltzer', { shop: 'convenience restaurant' }],
  wine: ['White Wine', { shop: 'restaurant alcohol' }],
  bubbly: ['Bubbly', { shop: 'bar alcohol restaurant' }],
  hotdog: ['Half-Smoke', { shop: 'fast_food restaurant food_court', n: 1.5, names: { sf: 'Hot Dog', seattle: 'Seattle Dog', newyork: 'Street Cart Hot Dog', amsterdam: 'Broodje Worst' } }],
  slipper: ['Red Slide', { shop: 'shoes clothes' }],
  slipper2: ['Yellow Slide', { shop: 'shoes clothes' }],
  squash: ['Squash', { shop: 'greengrocer supermarket' }],
  dragonfruit: ['Dragon Fruit', { shop: 'greengrocer supermarket' }],
  orchid: ['Potted Orchid', { shop: 'florist cafe' }],
  potted: ['House Plant', { shop: 'florist cafe' }],
  pachira: ['Money Tree', { shop: 'florist bank' }],
  shopper: ['Market Bag', { shop: 'supermarket clothes gift', n: 1.3 }],
  paperbag: ['Paper Bag', { shop: 'fast_food supermarket' }],
  oranges: ['Produce Box', { shop: 'greengrocer supermarket', n: 1.3 }],
  bluebin: ['Litter Bin', { n: 1.4 }],
  hexbin: ['Park Bin', { where: 'park', n: 1.4 }],
  case: ['Mystery Case', { shop: 'pawnbroker' }],
  bench: ['Little Bench', { n: 1.3 }],
  dumpster: ['Dumpster', { n: 1.6 }],
  bolt: ['Big Bolt', { shop: 'hardware car_repair' }],
  block: ['Red Block', { shop: 'toys gift' }],
  waffle: ['Waffle', { shop: 'cafe restaurant', names: { amsterdam: 'Stroopwafel' } }],
  avocado: ['Avocado', { shop: 'greengrocer cafe' }],
  bagel: ['Everything Bagel', { shop: 'cafe bakery', n: 1.3 }],
  corn: ['Corn', { shop: 'greengrocer supermarket' }],
  broccoli: ['Broccoli', { shop: 'greengrocer supermarket' }],
  orange: ['Half an Orange', { shop: 'greengrocer cafe' }],
  carrot: ['Carrot', { shop: 'greengrocer' }],
  mushroom: ['Mushroom', { where: 'park' }],
  lemon: ['Lemon', { shop: 'greengrocer bar' }],
  chips: ['Bag of Chips', { shop: 'convenience supermarket' }],
  cereal: ['Cereal', { shop: 'supermarket' }],
  milk: ['Milk', { shop: 'supermarket convenience' }],
  scissors: ['Scissors', { shop: 'hairdresser tailor' }],
  headphones: ['Headphones', { shop: 'mobile_phone' }],
  paddle: ['Ping-Pong Paddle', { where: 'park' }],
  parcel: ['Stolen Parcel', { n: 1.4 }],
  chair: ['Bistro Chair', { shop: 'restaurant cafe', n: 1.4 }],
  sofa: ['Curbside Sofa', { n: 1.4 }],
  stool: ['Bar Stool', { shop: 'bar pub' }],
  fridge: ['Refrigerator', { n: 1.2 }],
  bigplant: ['Lobby Plant', { n: 1.3 }],
  drum: ['Steel Drum'],
  jug: ['Water Drum'],
  post: ['Lane Post', { n: 1.4 }],
  barrier: ['Orange Barrier', { n: 1.4 }],
  barricade: ['Barricade', { n: 1.4 }],
  tank: ['Caged Tank', { n: 1.3 }],
  luggage: ['Luggage Cart', { n: 1.2 }],
  conveyor: ['Conveyor', { n: 1.2 }],
  kitchenette: ['Studio Kitchen', { n: 1.5 }],
  lift: ['Portable Lift'],
  carlift: ['Car Lift', { n: .7 }],
  lathe: ['Brake Lathe', { shop: 'car_repair' }],
  toolbox: ['Tool Cabinet', { shop: 'hardware car_repair' }],
  forklift2: ['Blue Forklift', { n: 1.4 }],
  forklift3: ['Red Forklift', { n: 1.4 }],
  rack: ['Warehouse Rack', { n: 2 }],
  ladder: ['Rolling Ladder', { n: 1.2 }],
  basket: ['Purple Crate', { n: 1.2 }],
  danger: ['Danger Sign'],
  handtruck: ['Hand Truck'],
  bucket: ['Green Bucket'],
  // From Objaverse and Microsoft Rocketbox
  cap: ['Bottle Cap', { shop: 'bar pub nightclub' }],
  acorn: ['Acorn', { where: 'park' }],
  cherry: ['Cherry'],
  tennis: ['Tennis Ball', { where: 'park' }],
  pizza: ['Jumbo Slice', { shop: 'fast_food', n: 1.2 }],
  crab: ['Maryland Crab', { shop: 'seafood restaurant', mv: .15, names: { sf: 'Dungeness Crab', seattle: 'Dungeness Crab', newyork: 'Blue Crab', amsterdam: 'North Sea Crab' } }],
  sparrow: ['Sparrow', { mv: .4, n: 1.4 }],
  pigeon: ['Pigeon', { mv: .3, n: 2 }],
  rat: ['Alley Rat', { mv: .9 }],
  squirrel: ['Squirrel', { where: 'park', mv: .7, n: 1.6 }],
  football: ['Football', { where: 'park' }],
  teddy: ['Lost Teddy', { shop: 'gift toys' }],
  cat: ['Rowhouse Cat', { mv: .4 }],
  beagle: ['Beagle', { mv: .8, n: 1.5 }],
  shepherd: ['German Shepherd', { mv: .9, n: 1.3 }],
  mallard: ['Mallard', { where: 'park', mv: .3, n: 1.5 }],
  goose: ['Mall Goose', { where: 'park', mv: .4, n: 1.5 }],
  hydrant: ['Fire Hydrant', { not: 'amsterdam' }],
  meter: ['Parking Meter', { not: 'amsterdam' }],
  newsbox: ['Newspaper Box'],
  stop: ['Stop Sign', { not: 'amsterdam' }],
  signal: ['Traffic Light'],
  lamp: ['Street Lamp', { n: 1.2 }],
  parkbench: ['Park Bench', { where: 'walk', n: 1.4 }],
  p1: ['Local', { mv: 1.2, n: 1.2 }],
  p2: ['Neighbor', { mv: 1.1, n: 1.2 }],
  p3: ['Tourist', { mv: .8, n: 1.2 }],
  p4: ['Commuter', { mv: 1.5, n: 1.2 }],
  p5: ['Barista', { mv: 1.2, n: 1.2 }],
  p6: ['Intern', { mv: 1.6, n: 1.2 }],
  p7: ['Regular', { mv: 1.1, n: 1.2 }],
  staffer: ['Hill Staffer', { mv: 1.5, n: 1.5, names: { sf: 'Startup Founder', seattle: 'Software Engineer', newyork: 'Investment Banker', amsterdam: 'Museum Guide' } }],
  lobbyist: ['Lobbyist', { mv: 1.1, n: 1.5, names: { sf: 'Venture Capitalist', seattle: 'Product Manager', newyork: 'Broadway Producer', amsterdam: 'Diamond Dealer' } }],
  jogger: ['Jogger', { mv: 2.4, n: 1.2 }],
  runner: ['Serious Runner', { mv: 2.8 }],
  courier: ['Courier', { mv: 1.4 }],
  builder: ['Construction Worker', { mv: 1 }],
  nurse: ['Nurse', { mv: 1.3, shop: 'pharmacy' }],
  stall: ['Market Stall', { n: 1.4 }],
  golfcart: ['Golf Cart', { n: 1.4 }],
  compact: ['Compact', { where: 'road', n: 1.3 }],
  coupe: ['Coupe', { where: 'road', n: 1.2 }],
  hatch: ['Hatchback', { where: 'road', n: 1.3 }],
  sedan: ['Sedan', { where: 'road', n: 1.4 }],
  wagon: ['Family Wagon', { where: 'road', n: 1.2 }],
  minivan: ['Minivan', { where: 'road', n: 1.2 }],
  offroad: ['Off-Roader', { where: 'road' }],
  pickup: ['Pickup Truck', { where: 'road', n: 1.2 }],
  suv: ['SUV', { where: 'road', n: 1.4 }],
  smaland: ['Old Reliable', { where: 'road' }],
  taxi: ['Taxi', { where: 'road', n: 1.3 }],
  police: ['Police Cruiser', { where: 'road', n: 1.2, not: 'amsterdam' }],
  ambulance: ['Ambulance', { where: 'road' }],
  food: ['Food Truck', { where: 'road', n: 1.6 }],
  icecream: ['Ice Cream Truck', { where: 'road', n: 1.6 }],
  citybus: ['City Bus', { where: 'road', n: 1.8, names: { sf: 'Muni Bus', seattle: 'Metro Bus', newyork: 'MTA Bus', amsterdam: 'GVB Bus' } }],
  school: ['School Bus', { where: 'road', n: 1.5, not: 'amsterdam' }],
  decker: ['Tour Bus', { where: 'road', n: 1.4 }],
  heli: ['Parked Helicopter', { where: 'park', n: .12 }],
  sealion: ['Sea Lion', { n: 1.4, only: 'sf seattle', mv: .25 }], seagull: ['Seagull', { n: 1.5, mv: .5 }], surfboard: ['Surfboard', { n: 1.4, only: 'sf' }], sailboat: ['Sailboat', { where: 'water', n: 1.6 }], yacht: ['Yacht', { where: 'water' }],
  sourdough: ['Sourdough', { shop: 'bakery cafe', n: 1.4, only: 'sf' }], dimsum: ['Dim Sum', { shop: 'restaurant', n: 1.4, only: 'sf seattle newyork' }], skateboard: ['Skateboard', { n: 1.3 }], escooter: ['Abandoned E-Scooter', { n: 1.7 }],
  guardian: ['Guardian Lion', { n: 1.1, only: 'sf newyork' }], lantern: ['Paper Lantern', { shop: 'restaurant gift', n: 1.2, only: 'sf seattle newyork' }], vwbus: ['Hippie Van', { where: 'road', n: 1.5, only: 'sf seattle' }], beetle: ['Beetle', { where: 'road' }],
  burrito: ['Mission Burrito', { shop: 'restaurant fast_food', n: 1.6, only: 'sf' }], vinyl: ['Record', { shop: 'music books', n: 1.2 }], jukebox: ['Jukebox', { shop: 'bar pub' }], robot: ['Delivery Robot', { n: 1.5, mv: .8 }],
  fishboat: ['Fishing Boat', { where: 'water', n: 1.6 }], rowboat: ['Rowboat', { where: 'water', n: 1.6 }], clam: ['Clam', { shop: 'seafood', only: 'sf seattle newyork' }], artlion: ['Painted Sea Lion', { only: 'sf' }],
  balloon: ['Hot Air Balloon', { where: 'park', n: 1.5 }],
  crane: ['Tower Crane', { where: 'walk', n: 1.4 }],
};

async function loadReal() {
  const [bytes, atlas] = await Promise.all([load('shapes'), new THREE.TextureLoader().loadAsync(mediaUrl('props.webp'))]);
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  return { atlas, props: openShapes(bytes).filter((p) => REAL[p.key]).map(({ key, pos, nor, wall, idx }) => { // see cityMaterial for what wall means
    const g = new THREE.BufferGeometry(), v = pos.length / 3; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(v * 3).fill(1), 3)); g.setAttribute('wall', new THREE.BufferAttribute(wall, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    return [key, REAL[key][0], g, REAL[key][1]];
  }) };
}
const plain = (g) => g.setAttribute('wall', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2));

// How big something feels: half its bulk, a quarter each its longest side and its height.
// A flagpole and a refrigerator of the same height should not need the same ball.
export const feel = (vol, long, h) => .5 * Math.cbrt(vol) + .25 * long + .25 * h;

const SIDEWAYS = new Set(['offroad', 'suv', 'icecream']);
export async function makeProps() {
  const real = await loadReal();
  const types = [...Object.entries(T).map(([key, [name, build, o]]) => [key, name, plain(mergeGeometries(build())), o]), ...real.props].map(([key, name, geo, o = {}]) => {
    if (SIDEWAYS.has(key)) geo.rotateY(-Math.PI / 2); // every car should face along x
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(V()), vol = s.x * s.y * s.z * .5;
    return {
      key, name, plain: name, names: o.names, geo, vol, size: feel(vol, Math.max(s.x, s.z), s.y), r: Math.max(s.x, s.z) / 2, h: s.y,
      only: o.only?.split(' '), not: o.not?.split(' '), where: o.where ?? 'any', mv: o.mv ?? 0, n: o.n ?? 1, shop: o.shop ? o.shop.split(' ') : [],
    };
  }).sort((a, b) => a.size - b.size);
  return { types, atlas: real.atlas };
}

// Trees: cut-out photographs of real ones (tools/bake-trees.py) on crossed cards, one metre tall. The
// normals all point up, so the light in the photograph is the light you see.
export async function makeTrees() {
  const { side, kinds } = trees, leaves = await new THREE.TextureLoader().loadAsync(mediaUrl('trees.webp'));
  leaves.flipY = false; leaves.colorSpace = THREE.SRGBColorSpace; leaves.anisotropy = 4;
  const geos = kinds.map(({ kind, tiles, wide, stem, crown, bark }) => {
    const pos = [], wall = [], nor = [], col = [], h = wide / 2, c = new THREE.Color().setRGB(...bark, THREE.SRGBColorSpace);
    const quad = (tile, corners) => { for (const [x, y, z, u, v] of [0, 1, 2, 0, 2, 3].map((i) => corners[i])) { pos.push(x, y, z); wall.push(-4 - (tiles[tile][0] + (.015 + u * .97) / side), tiles[tile][1] + (.015 + v * .97) / side); /* a hair inside the picture, or its neighbour shows as a line */ nor.push(0, 1, 0); col.push(1, 1, 1); } };
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4, x = Math.cos(a) * h, z = -Math.sin(a) * h; quad(i === 0 || i === 1 ? 0 : 1, [[-x, 0, -z, 0, 1], [x, 0, z, 1, 1], [x, wide, z, 1, 0], [-x, wide, -z, 0, 0]]); }
    for (const [y, k] of [[crown + (1 - crown) * .3, 1], [crown + (1 - crown) * .68, .72]]) quad(2, [[-h * k, y, -h * k, 0, 0], [h * k, y, -h * k, 1, 0], [h * k, y, h * k, 1, 1], [-h * k, y, h * k, 0, 1]]);
    const trunk = new THREE.CylinderGeometry(stem * .75, stem, crown * 1.05, 6, 1, true).translate(0, crown * .52, 0).toNonIndexed(), T = trunk.attributes;
    for (let i = 0; i < T.position.count; i++) { pos.push(T.position.getX(i), T.position.getY(i), T.position.getZ(i)); nor.push(T.normal.getX(i), T.normal.getY(i), T.normal.getZ(i)); wall.push(-1, 0); col.push(c.r, c.g, c.b); }
    const g = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['wall', wall, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    return { kind, geo: g };
  });
  return { leaves, geos };
}
