# Coast run: done (17 December 2026)

The film is rendered and the page is finished. Everything is committed locally. Nothing is pushed and there is no GitHub repo yet.

## The film (45 s, 1920x1080, 60 fps, with the page's own sound)

| File | Use it for | Size |
|---|---|---|
| `F:\coast-run\media\coast-run-film-x.mp4` | **posting on X** (H.264 High yuv420p, 40.7 Mbps, AAC 48 kHz 256k, faststart) | 220 MB |
| `F:\coast-run\media\coast-run-film.mp4` | the copy in the repo, also shown to browsers without WebGPU (13 Mbps) | 71 MB |

The X file stays on this PC, because GitHub refuses files over 100 MB.

- **Stills:** five in `media\stills\`
- **Social preview:** `media\og.png` (1280x640). Upload it in the repo settings under "Social preview".

## Run it

Open `F:\coast-run\index.html` in Chrome or Edge. Or:

```powershell
cd F:\coast-run
pnpm dev      # live development server
pnpm build    # rebuilds index.html after a change
pnpm record   # renders the film again (about 37 minutes of full GPU)
```

Add `?hud=0` to the address for a clean picture with no buttons and no star message.

**Driving:** WASD or arrows, Shift boost, Space handbrake, C camera, R back onto the road, M sound.

## To publish

1. Create an empty repo called `StarKnightt/coast-run`.
2. In its Settings, under Pages, set the source to **GitHub Actions**. Do this before the push, or the first deploy fails.
3. Push `main`. The page then goes live at https://starknightt.github.io/coast-run/

## Fixed after you said go

I rendered the film twice, because checking the first one frame by frame showed faults the stills had not:

- At each of the three cuts, one frame showed both shots on top of each other.
- At nine moments the car swung to the wrong angle for a split second. The live page had this too.
- Parked scooters on the harbour flashed past the lens for a single frame. They are now kept out of the camera's way.

I also found that the start screen's title had lost its style in the built page. It is fixed, and it does not appear in the film.

## Checked

- **The film file:** 2,700 frames, 45.0 s, no black or frozen frames, no silent gaps, no visible jump where the rendered pieces join, and all the faults above are gone.
- **Sound level:** -10.8 LUFS, peak -0.9 dB.
- **60 fps on the RTX 4060:** at 17 moments of the film the page needs 14.8 ms per frame or less at 1920x1080; 60 fps allows 16.7.
- **Driving the whole road:** 7.4 ms per frame on average, 99% under 15.1 ms, no resets. 15 frames of 8,671 took over 20 ms, so there can be a rare hitch.
- **The page:** film, driving, cameras, reset, buttons and two phone layouts pass. It also works from a `/coast-run/` sub-folder like GitHub Pages, straight from disk, and shows the film when there is no WebGPU.

## Not checked

- **The critic's last round was not clean.** Round 3, the limit you set, still found 11 major problems and called it a very good racing game rather than a filmed commercial. I worked on all 11, but no critic has judged those fixes, only me.
- **Nobody has listened to the sound.** I only measured its level and looked for gaps. Please listen to the engine before you post.
- **No real phone has run it.** I used phone-sized windows with touch on this PC.
- **A gamepad** should work but is untested.
- **The GitHub Pages setup** has not run, because that needs the repo.

## What I would improve next, biggest first

1. **The rock beside the road.** Fine at speed, but smooth and modelled if you stop next to it.
2. **The people** are stiff up close. In the film they are blurred or far away.
3. **The car's lamps** are flat shapes with no clear cover over them.
4. **Very close things in the film,** like a plant pot at 22 s, are drawn as a few overlapping copies instead of one smooth smear. You only see it if you pause.
5. **Small things:** a small jog in the door line under the mirror, and fine dots on some edges when you drive.

## Sky whale on Android

Sky whale uses the same shadow code that failed on Android here until I fixed it, so it probably does not draw properly on Android phones.
I did not touch it. The fix is `SHADOW_SAMPLER` in `src/sky/lib.js`.
