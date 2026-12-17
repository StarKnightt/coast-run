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

## Where things are

- Road: `src/road/`. Car: `tools/blender/car.py` -> `pack.mjs` -> `src/car/car.glb`, material and glass in `src/car/material.js`,
  what it mirrors in `src/car/probe.js`. Others on the road: `tools/blender/traffic.py`, `src/car/traffic.js`, `src/car/cast.js`.
- Film (45 s, three hard cuts at 3.1, 15.5 and 24.2): `src/car/run.js` drives, `src/film/camera.js` flies the camera,
  `src/film/shots.js` names the moments, `src/film/exposure.js` sets the brightness.
- Driving: `src/drive/`. Sound: `src/audio/engine.js`, `soundscape.js`, `score.js`.
- Rebuild the car: `blender --background --factory-startup --python tools/blender/car.py -- raw.glb`, then
  `node tools/blender/pack.mjs raw.glb src/car/car.glb`.

## Checks

| Command | What it tells |
| --- | --- |
| `node tools/shot.mjs --t 5.6 --bench --size 1920x1080` | stills and frame time of the film |
| `node tools/drive-check.mjs` | drives the whole road, frame times and resets |
| `node tools/ui-check.mjs` | page on desktop and two phones: film, pedals, cameras, reset |
| `node tools/road-clear.mjs` | anything standing over the asphalt |
| `node tools/audio-check.mjs` | loudness and a spectrogram of the film's sound |
| `node tools/critic-set.mjs N` | the picture set a critic judges |

Frame times only count when no game is running on this PC. Check with `nvidia-smi pmon -c 1` first.

## Critic rounds (a separate agent, never me)

### Round 1: "a very good racing game, not a real commercial"

| # | Worst first | What was done |
| --- | --- | --- |
| 1 | Tyres not drawn (faces turned inward), daylight through the wheel arch | turned out, arch liner closed |
| 2 | Exhaust shimmer bends the car itself | only bends what lies well beyond the tail, a third of the strength, gone when stopped |
| 3 | Town too dark | metering opened, warm bounce between house fronts, fill light in deep shade |
| 4 | Two thirds of the film looks at the car's back | passes low beside the car in the square, flies alongside on the breakwater, arcs round it at the end |
| 5 | Sunlit paint a flat clipped orange-red | deeper pigment, less flake, tone curve no longer clips pure red |
| 6 | Shaded flanks like marbled chrome | calmer door sculpting, reflection distance read from a soft copy |
| 7 | Windows opaque black | real cabin with seats, dash, wheel and driver behind see-through glass |
| 8 | Street props and people primitive | new chairs, tables with cups and bottles, trees, rider; dark contact under traffic |
| 9 | Same quilted stone on every wall | coursed rubble, uneven rows, mortar, single dressed stones for trims and copings |
| 10 | Motion blur breaks at outlines | near things smear past their own outline; tighter car mask |
| 11 | Rock and cracks like contour lines | half-float noise, branching cracks; the rings came from a block size that varied with noise |
| 12 | Vegetation too lime | darker olive |
| 13 | Thin car detail | door handle, bumper seam, brighter tips, white plate |
| 14 | Harbour lamps are cubes on sticks | modelled lanterns |

### Round 2: "light, sky and town could pass for a second; a very good racing game"

| # | Severity | Fault | What was done |
|---|---|---|---|
| 1 | major | Paint turns to dark red chrome in shade | pigment lit by the whole sky, deeper red (the real cause was found in round 3) |
| 2 | major | Car side lumpy, door line and handle look drawn on, skirt floats | flank, door cut, handle and sills remodelled in Blender |
| 3 | major | Stone walls read as planks or brick: dark even joints | walls rewritten as rubble: uneven stones, pale joints |
| 4 | major | Cliff a smooth slab with inked cracks | bedded, blocky rock with ledges; cracks much fainter; shrubs in the face |
| 5 | major | Last 7 s held, no slide smoke, no lighthouse at the end, sail behind windscreen | new ending: slides toward the lens past the lighthouse with smoke and tyre marks, then swings round to the sun |
| 6 | major | People: black bar across the eyes, driver a bare head | black bar gone (doubled the rings where colour changes), real heads, hair, clothes, poses; driver wears a helmet |
| 7 | major | Wheels: caliper smears, hub a tan disc, no tread, stance too high | dark hub, tread, lower stance, calliper stays put |
| 8 | major | Passing van has a razor edge while blurred, blank side | the van blurs past its own outline, has lettering, duller paint |
| 9 | major | Road looks wet toward the sun | rougher at low angles, reflection held back |
| 10 | major | Tunnel too dark for 1.5 s, no lamp streaks on the car | lamps every 8 m, seen in paint and glass, exposure opens before the mouth |
| 11 | major | Slopes by the road like felt, acid bushes | dry grass, 9,000 verge shrubs, olive and grey-green leaves |
| 12 | major | Streets empty: black shop openings, no scooters, goods, walkers | lit shops with goods, crates of fruit, parked scooters, walkers |
| 13 | minor | Boats: orange cubes on posts | small faded floats, thin sagging stays |
| 14 | minor | Dotted edges on posts and car outline | more blur samples; finished in round 3 |
| 15 | minor | Plate lettering, white dot in the grille, flat fins | new plate lettering, grille and fins |

Leave alone: grade, hazy ridges, sun glow, 06-gate, house fronts, car in direct sun, tail lamps, glass, road blur.

### Round 3, the last: "a very good racing game, not a filmed commercial"

The critic's pictures were taken before the fixes in the right-hand column. No critic has seen those fixes.

| # | Severity | Fault | What was done |
|---|---|---|---|
| 1 | major | Paint like crumpled foil | cause found: the mirror cube never had its blurred copies, so every soft look into it came back razor sharp. Fixed in `src/car/probe.js` |
| 2 | major | Red has no green or blue in it, glows in shade | lifted pigment, less light added in shade |
| 3 | major | 9 s of chase camera | street re-shot: the drone dives over the roof, leads from the front, drops back along the flank. About 3.5 s from behind are left round the tunnel |
| 4 | major | Car looks parked in the square | camera now turns with the street, so the square streaks past |
| 5 | major | Sills and diffuser like stuck-on boards | both grown out of the body in Blender |
| 6 | major | Sharp tyre lettering on blurred wheels, mirror shards in the rims, a real model name | lettering fades into a ring, satin rims, name changed to one I made up |
| 7 | major | Woven grid in the asphalt | grain from layers at different sizes and angles |
| 8 | major | Harbour water brown | teal water, the town lies in it in broken streaks |
| 9 | major | Road into town floats on slabs | stone wall under the paving, parapet on top |
| 10 | major | Rock looks painted on | lines nearly gone, blocks shown by light. Still the weakest surface up close |
| 11 | major | People like mannequins | blurred with the square now; still stiff if you stop and look |
| 12 | minor | Leaves too vivid | a third less colour |
| 13 | minor | Lamps flat | not done |
| 14 | minor | Smoke one smooth cloud, no marks at the stop | ragged smoke, joined marks in the last shot |
| 15 | minor | Dotted edges, stray shadows | one bright pixel no longer decides a smear; the door line under the mirror still has a small jog |

Leave alone: light and sky, the town across the water, old plaster and roofs, stance, the van wipe, road-level blur.

## Log

- World copied from sky-whale; whale, ride mode and near clouds removed. Road, walls, tunnel, second shadow map, town cleared.
- Car and traffic modelled in Blender, live reflections, film drive, driving, dashboard, sound.
- Road scan (`road-clear`) found the fountain, two villas and quay stones standing on the asphalt: moved.
- Second road scan: a café umbrella in the square (s 1935), a mooring bollard (s 2255) and a lamp post (s 2373) reached into the lane: gone. Only pot leaves by the kerb are left at car height. Not seen in pictures yet.
- Phones: three.js gives Android no comparison samplers, so every shadow shader failed there. Fixed in `src/sky/lib.js`.
  F:\sky-whale has the same fault and was not touched.
- GO given 17 December 12:25. First render checked frame by frame: double exposure on the first frame of each cut (`src/film/record.js`),
  the car's heading blended the long way round at nine moments (`src/car/run.js`, also on the live page), parked scooters flashing
  past the lens (`src/car/traffic.js`). All fixed, whole film rendered again and checked.
- Title on the start screen had lost its style: the CSS minifier folds `font-stretch` into `font` as a percentage, which browsers reject.
- Stills, social image, preview strip, 71 MB copy of the film for the repo, README, Pages workflow, root `index.html`, DONE.md.

## Next step

Nothing. It is finished and committed locally, not pushed. `DONE.md` says how to publish it.
