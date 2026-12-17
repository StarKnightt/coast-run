# Coast Run

A low red supercar flat out along a cliff road above a gold sea, through a tunnel, down the narrow streets of
a seaside town and out along the harbour to the lighthouse. One golden hour, 45 seconds, running in a browser tab.
Watch the film, then take the wheel and drive the whole road yourself. The coast, the town, the sea, the light, the
driving and the sound are all made in code, with three.js on WebGPU. The car was modelled by a Python script in Blender.

![Moments from the film: the cliff road, the drone, the tunnel, the town, the harbour, the slide, the sunset](media/reel.webp)

*Frames from the film, which `tools/record.mjs` draws one at a time from the page itself. Nothing is
retouched or composited.*

<p align="center">
  <a href="https://starknightt.github.io/coast-run/"><img src="https://img.shields.io/badge/drive_it-live-e8a860" alt="Drive it live"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e8a860" alt="MIT license"></a>
  <a href="https://github.com/StarKnightt/coast-run/stargazers"><img src="https://img.shields.io/github/stars/StarKnightt/coast-run?style=flat&color=e8a860" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/prasenx"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/bmc-button.png" alt="Buy me a coffee" height="44"></a>&nbsp;&nbsp;<a href="https://github.com/sponsors/StarKnightt"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/github-sponsor.svg" alt="Sponsor on GitHub" height="44"></a>
</p>

**Play it: https://starknightt.github.io/coast-run/**

**Watch the film: [coast-run-film.mp4](https://github.com/StarKnightt/coast-run/raw/main/media/coast-run-film.mp4)**
(1080p, 60 fps, with sound).

**Read the brief it was built from: [PROMPT.md](PROMPT.md).** Unedited.

It needs WebGPU, so use a current Chrome or Edge. Other browsers with WebGPU may work but are untested, and a browser
without it plays the recording instead. It was built and measured on an RTX 4060. Phones get a lighter version.

| | |
|---|---|
| ![Low beside the red car on the cliff road, the tunnel ahead](media/stills/01-cliff-road.jpg) | ![The car comes out of the narrow street into the square](media/stills/02-into-the-square.jpg) |
| ![The car on the breakwater with the town across the harbour](media/stills/04-across-the-harbour.jpg) | ![The car slides past the foot of the lighthouse](media/stills/05-the-slide.jpg) |

## Running it locally

`index.html` is one self-contained file. Open it from disk in Chrome or Edge.

To change it:

```
git clone https://github.com/StarKnightt/coast-run.git
cd coast-run
pnpm install
pnpm dev        # live development server
pnpm build      # rebuilds index.html
```

GitHub Pages serves the root `index.html` from `main`.

## Controls

Press **play the film**, or **drive it yourself**. During the film, "take the wheel" puts you in the car where the film has got to.

| Key | What it does |
|---|---|
| **W** or up arrow | Accelerate |
| **S** or down arrow | Brake, then reverse |
| **A** **D** or left and right arrows | Steer |
| **Shift** | Boost |
| **Space** | Handbrake. During the film, pause |
| **C** | Camera: chase, bumper, drone |
| **R** | Back onto the road |
| **M** | Sound on and off |

A gamepad should work too, but it is untested: left stick, triggers, A for boost and B for the handbrake. On a touch screen you get
two steering buttons and two pedals. Walls and kerbs hold the car, so you can't go off the cliff or through a house.

| URL option | Effect |
|---|---|
| `hud=0` | Recording mode: the film over and over with no interface at all |
| `t=30` | Opens frozen on that second of the film |
| `cam=tunnel` | With `hud=0`, holds on one moment: `opening`, `drone`, `wheel`, `tunnel`, `burst`, `gate`, `street`, `square`, `lead`, `lane`, `harbour`, `mole` or `ending` |
| `q=low` / `q=high` / `q=film` | Forces a quality setting |

## What is in it

- **One road, 2.4 km long**: a cliff road with a stone wall and a drop to the sea, a 99 m tunnel, two narrow streets, a market
  square, a lane, the harbour front and a breakwater with a lighthouse at the end.
- **One red car of nobody's make**: 219,000 triangles, with a cabin and a driver, wheels that spin and steer, brake lights,
  ten cylinders and gears.
- **Others to overtake**: two old hatchbacks, two scooters and a delivery van.
- **A town of 251 houses** with lit shops, café tables, laundry lines, fruit crates and parked scooters.
- **844 people**, **94 boats**, **293 birds** and about **52,000 trees and shrubs**.
- About 9,150 lines of JavaScript in `src/` and 1,300 lines of Python for the vehicles.

The sea, the sky and the town come from [Sky Whale](https://github.com/StarKnightt/sky-whale), which was built the day before. The
road, the vehicles, the driving, the film and the engine are new.

## How it works

### The car

`tools/blender/car.py` runs in Blender with no window. It draws the body as a cage of guide lines and rounds it off, cuts the
arches, intakes, lamps and panel gaps along drawn lines, adds the glass, splitter, sills, diffuser and wheels, and bakes
the shading on the GPU. Nothing in it is downloaded. The page paints it: red pigment under a clear coat.

### What the paint mirrors

The world round the car is drawn small into the six sides of a cube that travels with it. Each side remembers where it was
taken from and how far away everything in it is, so the wall, the houses and the lamps slide over the paint where they should,
even when the picture is a few frames old.

### Driving

Two axles that can each let go, a heavy body that rolls and pitches, a gearbox, and walls that give a little and take
speed for it. It is worked out 120 times a second, whatever the screen does.

### Speed

The picture is smeared along the path each point took since the last frame. The car is smeared by its own movement, not the
road's, so it stays sharp while the wall streaks past. The camera shakes more the faster it goes, and the view widens under boost.

### The film

`src/car/run.js` drives and `src/film/camera.js` flies the camera, with three hard cuts. Everything that moves is a function of
film time, so any frame can be drawn on its own.

### Sound without samples

The engine is worked out one firing at a time for ten cylinders, once pulling hard and once off the throttle, then
played faster or slower with the revs. Tyres, wind, sea, gulls, the church bell and the town are built from oscillators and
noise through Web Audio.

## Performance

Measured on an RTX 4060 and a Ryzen 5 7600X at 1920×1080 in headless Chromium with the frame limiter off, on
17 December 2026. 60 fps needs every frame under 16.7 ms.

| Part of the film | Time to draw a frame |
|---|---:|
| Cliff road (0 to 12 s) | 7.2 to 11.8 ms |
| Out of the tunnel (14 s) | 9.8 ms |
| Down through the town (16 to 29 s) | 7.1 to 9.9 ms |
| Harbour front (30 to 35 s) | 5.7 to 9.4 ms |
| Breakwater and lighthouse (38 to 42 s) | 12.4 to 14.8 ms |
| The slide and the last shot (42 to 45 s) | 5.2 to 8.8 ms |

Each figure is an average over about a second, at 17 moments of the film, so a single slow frame would not show in it.

Driving the whole road took 7.4 ms per frame on average, and 99 of 100 frames took 15.1 ms or less. 15 frames of 8,671 took more
than 20 ms, so there can be a rare hitch.

Phones get a lighter setting with fewer plants and people and smaller shadows. If a machine cannot hold the frame
rate, the page lowers its resolution.

## What is not good enough yet

- **The rock beside the road** is fine at speed, but looks smooth and modelled if you stop next to it.
- **The people** are stiff up close. In the film they are blurred or far away.
- **The car's lamps** are flat shapes with no clear cover over them.
- **Small things:** the door line has a small jog under the mirror, and some edges show fine dots when you drive.
- **No real phone has run it yet.** The phone version was only tried in a phone-sized window on a PC.

## Rendering the film

`pnpm record` renders it: 45 seconds at 60 fps, drawn frame by frame with no screen recording. Every
frame is drawn at 3840×2160, four times across the shutter for real motion blur, and scaled down to
1920×1080. The soundtrack is rendered by the same code that plays it live. An interrupted render carries
on where it stopped.

## Tools

The test tools drive the page in headless Chromium and refuse to run on a software renderer. They were
written for Windows with an NVIDIA GPU. Install their browser once with
`pnpm exec playwright install chromium`.

| Command | What it does |
|---|---|
| `pnpm record` | Renders the film. Needs ffmpeg with NVENC |
| `pnpm drive` | Drives the whole road, and reports frame times and resets |
| `pnpm clear` | Looks for anything standing over the asphalt |
| `pnpm check` | Screenshots from the film's moments, measured and set beside reference photos. The photos are not in the repository |
| `pnpm ui` | Clicks through the page on a desktop and two phone layouts |
| `pnpm audio` | Measures the soundtrack |
| `blender --background --factory-startup --python tools/blender/car.py -- raw.glb` | Rebuilds the car, then `node tools/blender/pack.mjs raw.glb src/car/car.glb` packs it |

## How it was built

Claude built it in Claude Code from the brief in [PROMPT.md](PROMPT.md), using the
[world-taste](https://github.com/StarKnightt/world-taste) skill for art direction. A separate critic compared every planned
shot with real photographs, three rounds in all. The last round still called it a very good racing game rather than a filmed
commercial, and found 11 major problems. All 11 were worked on afterwards, but no critic has judged those fixes.

## Credits

Built with [three.js](https://threejs.org) (MIT), Vite, glTF Transform, meshoptimizer, Playwright and
[Blender](https://www.blender.org).

The 30 reference photos were used only as local visual targets. They are not part of the page, and `refs/`
is not committed or shipped. All are from Wikimedia Commons (licence texts:
https://creativecommons.org/licenses/):

| Photo | By | Licence |
|---|---|---|
| [North Greece Aerial Photo by www.artware.gr 7](https://commons.wikimedia.org/wiki/File:North_Greece_Aerial_Photo_by_www.artware.gr_7.jpg) | Savopoulos Nikolaos | CC BY-SA 4.0 |
| [Crepuscular rays color](https://commons.wikimedia.org/wiki/File:Crepuscular_rays_color.jpg) | PiccoloNamek | CC BY-SA 3.0 |
| [2020-07-01 20 17 15 Cumulus clouds and crepuscular rays just before sunset vi...](https://commons.wikimedia.org/wiki/File:2020-07-01_20_17_15_Cumulus_clouds_and_crepuscular_rays_just_before_sunset_viewed_from_Hidden_Meadow_Drive_in_the_Franklin_Glen_section_of_Chantilly,_Fairfax_County,_Virginia.jpg) | Famartin | CC BY-SA 4.0 |
| [Cumulus Congestus The Gold of Vertical Ascent](https://commons.wikimedia.org/wiki/File:Cumulus_Congestus_The_Gold_of_Vertical_Ascent.jpg) | Hibiscus Rosa Sinensis | CC BY 4.0 |
| [Cumulus clouds at sunset over the fields in Brastad 7](https://commons.wikimedia.org/wiki/File:Cumulus_clouds_at_sunset_over_the_fields_in_Brastad_7.jpg) | W.carter | CC BY-SA 4.0 |
| [Cumulus clouds at sunset over the fields in Brastad 5](https://commons.wikimedia.org/wiki/File:Cumulus_clouds_at_sunset_over_the_fields_in_Brastad_5.jpg) | W.carter | CC BY-SA 4.0 |
| [Diga Camogli 02](https://commons.wikimedia.org/wiki/File:Diga_Camogli_02.jpg) | Alessio Sbarbaro | CC BY-SA 2.5 |
| [Crete, Chania, the lighthouse BW 2026-10-19 13-44-16](https://commons.wikimedia.org/wiki/File:Crete,_Chania,_the_lighthouse_BW_2026-10-19_13-44-16.jpg) | Berthold Werner | CC BY-SA 4.0 |
| [Vernazza panorama](https://commons.wikimedia.org/wiki/File:Vernazza_panorama.jpg) | СССР | CC BY-SA 2.5 ca |
| [Manarola shortly before Sunset (32282683206)](https://commons.wikimedia.org/wiki/File:Manarola_shortly_before_Sunset_%2832282683206%29.jpg) | kuhnmi | CC BY 2.0 |
| [DSC 7638 Golden sun sinks over a tranquil sea silhouetting boats and a distan...](https://commons.wikimedia.org/wiki/File:DSC_7638_Golden_sun_sinks_over_a_tranquil_sea_silhouetting_boats_and_a_distant_shoreline_as_the_water_glitters_with_evening_light.jpg) | PattayaPatrol | CC BY-SA 4.0 |
| [Camogli porto barche](https://commons.wikimedia.org/wiki/File:Camogli_porto_barche.jpg) | Paolo da Reggio | Public domain |
| [Vernazza, Via Roma - panoramio](https://commons.wikimedia.org/wiki/File:Vernazza,_Via_Roma_-_panoramio.jpg) | jim walton | CC BY 3.0 |
| [Menton-toitures](https://commons.wikimedia.org/wiki/File:Menton-toitures.jpg) | Rundvald | Public domain |
| [Dubrovnik Old Town 1](https://commons.wikimedia.org/wiki/File:Dubrovnik_Old_Town_1.jpg) | kallerna | CC BY-SA 4.0 |
| [View old city of Dubrovnik-7](https://commons.wikimedia.org/wiki/File:View_old_city_of_Dubrovnik-7.jpg) | László Szalai (Beyond silence) | Public domain |
| [Ferrari F8 Tributo DSC 7013](https://commons.wikimedia.org/wiki/File:Ferrari_F8_Tributo_DSC_7013.jpg) | Alexander Migl | CC BY-SA 4.0 |
| [Ferrari F8 Tributo DSC 7014](https://commons.wikimedia.org/wiki/File:Ferrari_F8_Tributo_DSC_7014.jpg) | Alexander Migl | CC BY-SA 4.0 |
| [2022 Ferrari F8 Tributo 1](https://commons.wikimedia.org/wiki/File:2022_Ferrari_F8_Tributo_1.jpg) | Calreyn88 | CC BY-SA 4.0 |
| [Ferrari-Monaco-4071021](https://commons.wikimedia.org/wiki/File:Ferrari-Monaco-4071021.jpg) | Ermell | CC BY-SA 4.0 |
| [McLaren Artura IMG 0527](https://commons.wikimedia.org/wiki/File:McLaren_Artura_IMG_0527.jpg) | Alexander-93 | CC BY-SA 4.0 |
| [McLaren Artura IMG 0534](https://commons.wikimedia.org/wiki/File:McLaren_Artura_IMG_0534.jpg) | Alexander-93 | CC BY-SA 4.0 |
| [McLaren Artura 3](https://commons.wikimedia.org/wiki/File:McLaren_Artura_3.jpg) | Calreyn88 | CC BY-SA 4.0 |
| [Piana-Les Calanche RD81](https://commons.wikimedia.org/wiki/File:Piana-Les_Calanche_RD81.jpg) | Pierre Bona | CC BY-SA 3.0 |
| [02 Calanche Piana](https://commons.wikimedia.org/wiki/File:02_Calanche_Piana.jpg) | Myrabella | CC BY-SA 3.0 |
| [Atrani (Costiera Amalfitana, 23-8-2011)](https://commons.wikimedia.org/wiki/File:Atrani_%28Costiera_Amalfitana,_23-8-2011%29.jpg) | Paolo Costa Baldi | CC BY 3.0 |
| [Mallorca, Llubí, Spain (Unsplash SmZSuZwkHg)](https://commons.wikimedia.org/wiki/File:Mallorca,_Llub%C3%AD,_Spain_%28Unsplash_SmZSuZwkHg%29.jpg) | Stefan Kunze stefankunze | CC0 |
| [Vespa a Todi](https://commons.wikimedia.org/wiki/File:Vespa_a_Todi.JPG) | Livioandronico2013 | CC BY-SA 4.0 |
| [Florence - Vespa Vanishing Point](https://commons.wikimedia.org/wiki/File:Florence_-_Vespa_Vanishing_Point.jpg) | Whythealgarve | CC0 |
| [Red Vespa (Unsplash)](https://commons.wikimedia.org/wiki/File:Red_Vespa_%28Unsplash%29.jpg) | Vincent Versluis studiovers | CC0 |

## Licence

MIT. See [LICENSE](LICENSE).

Built by [Prasenjit Nayak](https://prasen.dev) ([@prasenx](https://x.com/prasenx)).
