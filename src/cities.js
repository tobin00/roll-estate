// The cities you can roll through. Starting spots are metres east and south of each map's zero point.
// ridge: how strongly the far hills show, 0 to 1. house: what a small house is called. trees: names for trees that only some cities have
export const CITIES = {
  dc: {
    name: 'Washington, DC', short: 'DC', note: 'Flat, marble and full of pigeons', file: 'dc', far: 7500, ridge: .35, house: 'Rowhouse',
    view: { mark: 0, away: 430, up: 150, look: 45 }, // what the title screen circles
    starts: [
      ['Eastern Market', 'Rowhouses, brunch and the farm stands', 31, -262], ['Navy Yard', 'Down by the ballpark and the river', -620, 960], ['Chinatown', 'Right in the thick of downtown', -2180, -1680],
      ['National Mall', 'Museums and a great deal of grass', -2560, -560], ['Foggy Bottom', 'College kids and diplomats', -4480, -1560],
    ],
  },
  sf: {
    name: 'San Francisco', short: 'San Francisco', note: 'Hills, Victorians and a very big bridge', file: 'sf', far: 5200, ridge: 1, house: 'Victorian', garages: 1, trees: { palm: 'Palm Tree', cypress: 'Cypress' },
    view: { mark: 4, away: 640, up: 300, look: 110 },
    starts: [
      ['North Beach', 'Washington Square, under Coit Tower', 40, 12], ['The Marina', 'By the bay, and mercifully flat', -2349, -560], ['Alamo Square', 'Next door to the Painted Ladies', -2090, 2690],
      ['Union Square', 'Shops, cable cars and a steep climb', 230, 1440], ['South Beach', 'Beside the ballpark', 1640, 2290],
    ],
  },
  seattle: {
    name: 'Seattle', short: 'Seattle', note: 'Coffee, drizzle and a flying saucer on legs', file: 'seattle', far: 5200, ridge: 1, house: 'Craftsman House', trees: { cypress: 'Evergreen' },
    view: { mark: 5, away: 430, up: 170, look: 70 },
    starts: [
      ['Pike Place Market', 'Fish, flowers and the first coffee', 90, 67], ['Seattle Center', 'At the foot of the Space Needle', -398, -1056], ['Capitol Hill', 'Record shops and late nights', 1666, -589],
      ['Pioneer Square', 'Old brick, near the ferries', 615, 889], ['Queen Anne', 'The view from Kerry Park', -1261, -2223],
    ],
  },
  amsterdam: {
    name: 'Amsterdam', short: 'Amsterdam', note: 'Canals, gables and ten thousand bicycles', file: 'amsterdam', far: 4600, ridge: 0, house: 'Canal House', gables: 1900, more: { bicycle: 9, rowboat: 2.2, seagull: 1.6, mallard: 2, yacht: .1, sailboat: .5, offroad: .1, pickup: .1, suv: .3, clogs: 3 },
    view: { mark: 1, away: 250, up: 95, look: 34 },
    starts: [
      ['Dam Square', 'Pigeons, in front of the Royal Palace', 95, 22], ['Prinsengracht', 'On the canal, by the Westerkerk', -571, -233], ['Museumplein', 'Behind the Rijksmuseum', -680, 1623],
      ['De Pijp', 'Market stalls and brown cafés', 20, 1900], ['Plantage', 'Leafy streets and a windmill nearby', 1414, 700],
    ],
  },
  newyork: {
    name: 'New York City', short: 'New York', note: 'Taxis, brownstones and a great deal of up', file: 'newyork', far: 6500, ridge: .25, house: 'Brownstone',
    view: { mark: 4, away: 760, up: 330, look: 190 },
    starts: [
      ['Times Square', 'Bright lights and no elbow room', 0, 0], ['Central Park', 'Grass, dogs and pretzels', 759, -1222], ['Greenwich Village', 'Stoops around Washington Square', -995, 2978],
      ['Chinatown', 'Dumplings by the Manhattan Bridge', -1012, 4723], ['Dumbo', 'Brooklyn, between the two bridges', -253, 6112],
    ],
  },
};
