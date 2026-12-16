# coast run: progress

## What it is (declare block)

- Place: the last corniche before a small Ligurian or Amalfi harbour town. Road cut into limestone, low stone wall, sea 40-60 m below.
- Time: golden hour, sun 15 degrees up in the west-southwest, straight down the road as the car comes home.
- Camera: a chase car, a drone, and a lens down by the wheels. Car commercial, not video game.
- Subject: one low red mid-engine supercar, its own design, flat out. Everything else is there to be passed.
- Never: night, rain, grey, glow for its own sake, toy proportions, a held empty shot.

## Map

Start on the headland (x 1690) -> cliff road -> bay -> tunnel (s 1261-1360) -> town gate (s 1860) -> first street, market
square, second street, lane -> quay (s 2091) -> breakwater -> round mole with the lighthouse (s 2425). `src/road/path.js` is
the one source for all of it. `node tools/map.mjs` draws it from above.

## Film (45 s, two hard cuts at 3.1 and 15.5)

`src/car/run.js` drives the car, `src/film/camera.js` flies the camera, `src/film/shots.js` names the moments.

## Log

- World copied from sky-whale; whale, ride mode and near clouds removed. Road, walls, tunnel, finer ground beside the road,
  second shadow map for the coast, town cleared for the road, breakwater widened, round mole. First pictures OK.

## Next step

Car in Blender: `tools/blender/car.py` -> `tools/blender/pack.mjs` -> `src/car/car.glb`, then its material and reflections.
