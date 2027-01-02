// Side jobs: one small errand at a time, fitted to your size. Finishing one makes you a little bigger.
// what it says, how many, how big a ball it suits (from, to, in metres), and what counts: prop keys, or names of trees and buildings
const JOBS = [
  ['Find loose change', 8, .1, .25, 'penny cap'], ['Bin the batteries', 4, .1, .35, 'battery spark'], ['Have dessert', 4, .15, .8, 'donut cake cupcake waffle icecream'], ['Eat your fruit', 8, .12, .7, 'strawberry cherry apple banana orange lemon avocado dragonfruit'], ['Have lunch', 4, .2, 1.1, 'pizza hotdog burrito soup bagel corn sourdough dimsum croissant'],
  ['Get a drink', 6, .15, 1, 'can cola seltzer coffee milk beer wine bubbly jug'], ['Play ball', 4, .1, .8, 'baseball golf tennis football marble'], ['Pest control: rats', 3, .4, 2, 'rat'], ['Count the birds', 6, .25, 2.4, 'sparrow pigeon seagull mallard goose'], ['Seafood night', 4, .25, 1.6, 'crab trout clam sealion'],
  ['Walk the dogs', 4, .9, 5, 'beagle shepherd'], ['Adopt some cats', 3, .5, 3, 'cat'], ['End the roadworks', 8, .7, 6, 'cone barrier barricade danger wetfloor post hardhat'], ['Take out the trash', 5, .7, 6, 'garbage greenbin bluebin hexbin dumpster litter'], ['Furnish a flat', 6, 1, 8, 'chair sofa stool bench parkbench fridge oven tv bed cooler'],
  ['Water the plants', 4, .6, 5, 'orchid potted pachira bigplant'], ['Start a band', 3, .5, 4, 'guitar radio jukebox vinyl cassette headphones'], ['Steal some signs', 4, 1.5, 9, 'stop yardsign signal meter'], ['Meet the locals', 6, 1.8, 12, 'p1 p2 p3 p4 p5 p6 p7 staffer lobbyist courier builder nurse'], ['Win a marathon', 3, 1.8, 12, 'jogger runner'],
  ['Cancel rush hour', 6, 4.5, 30, 'compact coupe hatch sedan wagon minivan offroad pickup suv smaland taxi police beetle vwbus'], ['Hail some taxis', 2, 5, 32, 'taxi'], ['Catch the bus', 2, 9, 45, 'citybus school decker'], ['Treat the block', 2, 6, 32, 'food icecream stall'], ['Ride a cable car', 2, 8, 42, 'cablecar'], ['Catch the tram', 2, 10, 48, 'tram'], ['Steal some bikes', 6, 1.6, 12, 'bicycle'], ['Say it with tulips', 6, .3, 2, 'tulips'], ['Cheese market', 5, .3, 2.2, 'cheese'], ['Go island hopping', 2, 14, 60, 'sailboat yacht fishboat'],
  ['Take the trees with you', 15, 9, 80, '', ['Cherry Tree', 'Oak', 'Maple', 'Street Tree', 'Palm Tree', 'Cypress', 'Evergreen']], ['Flip some houses', 12, 17, 120, '', ['Rowhouse', 'Victorian', 'Craftsman House', 'Brownstone', 'Canal House']], ['Redevelop a block', 15, 25, 160, '', ['Building']], ['Buy up downtown', 6, 60, 400, '', ['Office Block']], ['Go ballooning', 2, 22, 150, 'balloon'], ['Stop construction', 1, 50, 260, 'crane'],
];
const $ = (id) => document.getElementById(id), past = []; let job = null, wait = 3, types = [], done = 0;
export const finished = () => done;
export function start(kinds) { types = kinds; job = null; wait = 3; past.length = 0; done = 0; $('job').hidden = true; }
function pick(d) {
  const fits = JOBS.filter((j) => d > j[2] * 1.02 && d < j[3] * .55 && !past.includes(j) && (j[5] || types.some((t) => j[4].split(' ').includes(t.key)))); if (!fits.length) return false;
  const j = fits[Math.floor(Math.random() * fits.length)]; past.push(j); if (past.length > 12) past.shift();
  job = { text: j[0], need: j[1], n: 0, to: j[3], names: new Set(j[5] ?? types.filter((t) => j[4].split(' ').includes(t.key)).map((t) => t.name)) }; show(); return true;
}
function show() { const el = $('job'); el.hidden = false; el.classList.toggle('done', job.n >= job.need); el.children[1].textContent = job.text; el.children[2].textContent = job.n >= job.need ? 'Done!' : `${job.n}/${job.need}`; }
// something was rolled up. True when that finishes the job
export function tell(name) { if (!job || job.n >= job.need || !job.names.has(name)) return false; job.n++; show(); if (job.n < job.need) return false; done++; wait = 3.5; return true; }
export const text = () => job?.text;
export function tick(dt, d) { if (job && job.n < job.need && d > job.to) { job = null; wait = .5; } if ((!job || job.n >= job.need) && (wait -= dt) <= 0) { wait = 4; if (!pick(d)) { job = null; $('job').hidden = true; } } }
