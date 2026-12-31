# Roll Estate

Start as a 10 cm ball outside Eastern Market in Washington, DC. Roll over anything smaller than you, get bigger, and finish by rolling up the Capitol, the White House, the Library of Congress, the Lincoln Memorial and the Washington Monument.

The streets, trees and 5,849 buildings are real, at their real sizes.

| | Roll | Look | Dash | Stuck |
|---|---|---|---|---|
| Keyboard | WASD or arrows | drag, or Q and E | Space | T |
| Touch | left thumb | right thumb | Dash button | Tow button |
| Gamepad | left stick | right stick | A | |

## Run it

```sh
npm install
npm run dev      # play while you edit
npm run build    # static files in dist/, which run from any folder on any web host
```

## How it works

| File | What it does |
|---|---|
| `src/main.js` | Rules, input, camera, signs and the main loop. The numbers that set the pace are at the top |
| `src/city.js` | Ground, buildings and trees. One mesh per 400 m square; eating a building blanks its run of the index buffer |
| `src/ball.js` | The ball. Everything stuck to it shares one vertex buffer, so it is two draw calls at any size |
| `src/items.js` | Scatters props around the ball, only in the sizes that matter right now, themed by the shops nearby |
| `src/props.js` | The props: 131 real NVIDIA objects, plus people, animals and traffic built from simple shapes |
| `src/audio.js` | Music and sounds, made in the browser |
| `tools/bake-city.mjs` | Turns an OpenCities place into `public/data/dc.json` |
| `tools/bake-props.py` | Downloads NVIDIA SimReady objects and shrinks them into `public/data/props.*`. Pick objects in the list at its top |

**Testing:** `?bot` plays by itself and adds `sim(seconds)` to the console, which runs the rules fast without drawing. `?d=30&at=-400,200` starts at a size and a spot (metres east and south of the start). The corner readout shows frame rate, script time, draw calls and triangles. Resolution drops by itself when the frame rate does; `?fixed` turns that off.

## Credits and licenses

- **Code:** MIT.
- **City data** (`public/data/dc.json`): [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). It is a cropped and simplified version of the OpenCities map of Washington, DC, made by `tools/bake-city.mjs`, and also includes data from [DC GIS](https://opendata.dc.gov/) and DC Urban Forestry (CC BY 4.0), G. Edward Johnson (CC BY 4.0), the National Park Service and the USGS. The game shows this credit on screen: keep it there.
- **Objects** (`public/data/props.*`): [NVIDIA SimReady Assets](https://huggingface.co/datasets/nvidia/simready-assets), © NVIDIA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Simplified, with their textures baked into one picture. `props.json` names the original of each.
- **Fonts:** Titan One and Nunito Sans, SIL Open Font License.
