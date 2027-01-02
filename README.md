# Roll Estate

**Play it:** https://coziahr.com/projects/rollestate/

Start as a 10 cm ball on a city pavement. Roll over anything smaller than you, get bigger, and finish by rolling up every landmark in town.

- **Washington, DC:** 5,849 real buildings, ending with the Capitol, the White House, the Library of Congress, the Lincoln Memorial and the Washington Monument.
- **San Francisco:** 34,143 real buildings on real hills, ending with the Golden Gate Bridge.
- **Seattle:** 20,130 real buildings, ending with the Space Needle.
- **New York City:** 35,187 real buildings, from the Flatiron to One World Trade Center, with the Statue of Liberty out in the harbor.
- **Amsterdam:** 39,510 real buildings around sunken canals, with the Royal Palace, the Rijksmuseum and a windmill.

| | Roll | Look | Dash | Reset |
|---|---|---|---|---|
| Keyboard | WASD or arrows | drag, or Q and E | Space | R |
| Touch | left thumb | right thumb | Dash button | Reset button |
| Gamepad | left stick | right stick | A | |

## Run it

```sh
npm install
npm run dev      # play while you edit
npm run build    # static files in dist/, which run from any folder on any web host
```

## Publishing

Every push to `main` is built by GitHub and sent to DreamHost (`.github/workflows/deploy.yml`), with a key that can write only to that one folder. `tools/setup-deploy.sh` makes the key. It only needs to be run once.

## Data files

`data/*.json` is what the tools write. Before every build, `tools/pack.mjs` packs it into `src/packed/*.bin`: columns of numbers, each stored as the step from the one before, then gzipped. San Francisco goes from 8 MB to 1.3 MB. `npm run check` proves nothing is lost. `TEXT=1 npm run build` writes the same data as JSON, for hosts that will not serve binary files.

## How it works

| File | What it does |
|---|---|
| `src/main.js` | Rules, input, camera, signs and the main loop. The numbers that set the pace are at the top |
| `src/city.js` | Ground, buildings and trees. One mesh per 400 m square; eating a building blanks its run of the index buffer |
| `src/ball.js` | The ball. Everything stuck to it shares one vertex buffer, so it is two draw calls at any size |
| `src/items.js` | Scatters props around the ball, only in the sizes that matter right now, themed by the shops nearby |
| `src/props.js` | Names and places for 193 baked models, a few built from simple shapes, and the trees |
| `src/cities.js` | The cities, and where you can start in each. Add one here, and in `public/share.php` |
| `src/hills.js` | Ground with real heights, and streets and parks laid on it |
| `src/light.js` | Sun, sky, shadows and haze, and the day that goes by as you grow. Every material is finished here. Three quality levels, chosen by frame rate |
| `src/glow.js`, `src/puff.js` | Street lights, traffic seen from afar, birds; dust and confetti |
| `src/crowd.js`, `src/traffic.js` | People and animals that stare, run and complain; cars that drive, honk and flee |
| `src/jobs.js` | Side jobs. Add one with a line in the list at its top |
| `src/card.js` | The share card |
| `src/marks.js` | The Capitol, the Golden Gate Bridge, the Space Needle and others, built from their real dimensions when the city loads, and any suspension bridge OpenCities describes |
| `src/canal.js` | Quay walls, arched bridges and Dutch gables |
| `src/pack.js`, `src/data.js` | The binary file format, and loading it |
| `public/share.php` | What a shared link shows: a page and a picture drawn from the numbers in the link |
| `src/collection.js` | The screen that shows everything you have rolled up |
| `src/audio.js` | Plays the music (a random song each game) and sound effects, and keeps pickups in tune with the band |
| `tools/bake-city.mjs` | Turns an OpenCities place into `data/dc.json` |
| `tools/bake-props.py` | Downloads models (NVIDIA SimReady, Objaverse, Microsoft Rocketbox) and shrinks them into one picture and one JSON of shapes. Pick models in the list at its top. Run `tools/fix-beetle.py` after it |
| `tools/from-blender.py` | Reads .glb and .fbx files for it, and poses people mid-stride |
| `tools/bake-trees.py` | Photographs real tree models and turns them into light cut-out cards |
| `tools/bake-looks.py` | Works out what each building is made of (DC tax assessor), its roof color (2025 aerial photo), and makes the wall photos. Run it after `npm run bake` |
| `tools/map.mjs sf`, `tools/bake-sf.py` | San Francisco, in two steps: streets, hills and landmarks from OpenCities, then every house from the city's open data |
| `tools/map.mjs`, `tools/bake.py`, `tools/places.json` | **Any other city** (Seattle, New York and Amsterdam so far). Describe it in `places.json`, then run the steps at the top of `bake.py` |
| `tools/statue.py` | Shrinks the Statue of Liberty |
| `tools/rebake.py` | Bakes a few models again without touching the rest: `python tools/rebake.py toolbox fridge` |
| `tools/sheet.cjs` | Photographs every model front and back. Look it over after baking any |
| `tools/check-ground.cjs` | Looks for ground that flickers, in every city and at every size |
| `tools/make-sound.py`, `tools/make-songs.py` | Write and play the music: the first song and the sound effects, then the other four. `tools/band.py` is what they share |

**Testing:** `?bot` plays by itself and adds two functions to the console: `sim(seconds)` runs the rules fast without drawing, and `ram(size)` drives a ball of that size into buildings and counts how often it gets inside or stuck. `?d=30&at=-400,200` starts at a size and a spot (metres east and south of the start). The corner readout shows frame rate, script time, draw calls and triangles. Quality and resolution drop by themselves when the frame rate does; `?fixed` turns that off, `?q=0` to `?q=2` picks a quality, and `?day=0` to `?day=1` picks the time of day.

## Credits and licenses

- **Code:** MIT.
- **City data** (`data/dc.json`): [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). It is a cropped and simplified version of the OpenCities map of Washington, DC, made by `tools/bake-city.mjs`, and also includes data from [DC GIS](https://opendata.dc.gov/) and DC Urban Forestry (CC BY 4.0), G. Edward Johnson (CC BY 4.0), the National Park Service and the USGS. The game shows this credit on screen: keep it there.
- **San Francisco** (`sf.json`): ODbL, from OpenCities and OpenStreetMap, with houses and trees from [DataSF](https://data.sf.gov/) and heights from the USGS (both public domain). Full list in [credits.html](public/credits.html).
- **Seattle and New York** (`seattle.json`, `newyork.json`): ODbL, from OpenCities and OpenStreetMap. The Empire State Building is by sqcgl and the Statue of Liberty by 3Dystopia (both CC BY 4.0). Full list in [credits.html](public/credits.html).
- **Amsterdam** (`amsterdam.json`): ODbL, from OpenCities and OpenStreetMap, with heights and roofs from 3DBAG (CC BY 4.0).
- **Buildings** (`looks.json`, `walls.webp`): materials and roof colors from [DC GIS](https://opendata.dc.gov/) (CC BY 4.0), photos from Poly Haven and ambientCG (CC0).
- **Sound** (`music.mp3`, `song-*.mp3`, `sounds.mp3`): original, played by the FluidR3 instruments (CC BY 3.0).
- **Models** (`props.*`, `shapes.json` and `trees.*` in `data` and `src/media`): [NVIDIA SimReady](https://huggingface.co/datasets/nvidia/simready-assets) (CC BY 4.0), [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT), and 39 models by Sketchfab artists (CC BY 4.0 or CC0). Every artist is listed in [credits.html](public/credits.html), which the game links to: keep that link.
- **Fonts:** Titan One and Nunito Sans, SIL Open Font License.
