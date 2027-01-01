// The cities you can roll through. Starting spots are metres east and south of each map's zero point.
export const CITIES = {
  dc: {
    name: 'Washington, DC', short: 'DC', note: 'Flat, marble and full of pigeons', file: 'dc', looks: 'looks', far: 7500,
    view: { mark: 0, away: 430, up: 150, look: 45 }, // what the title screen circles
    starts: [
      ['Eastern Market', 'Rowhouses, brunch and the farm stands', 31, -262], ['Navy Yard', 'Down by the ballpark and the river', -620, 960], ['Chinatown', 'Right in the thick of downtown', -2180, -1680],
      ['National Mall', 'Museums and a great deal of grass', -2560, -560], ['Foggy Bottom', 'College kids and diplomats', -4480, -1560],
    ],
  },
  sf: {
    name: 'San Francisco', short: 'San Francisco', note: 'Hills, Victorians and a very big bridge', file: 'sf', far: 5200, garages: 1,
    view: { mark: 4, away: 640, up: 300, look: 110 },
    starts: [
      ['North Beach', 'Washington Square, under Coit Tower', 40, 12], ['The Marina', 'By the bay, and mercifully flat', -2349, -560], ['Alamo Square', 'Next door to the Painted Ladies', -2090, 2690],
      ['Union Square', 'Shops, cable cars and a steep climb', 230, 1440], ['South Beach', 'Beside the ballpark', 1640, 2290],
    ],
  },
};
