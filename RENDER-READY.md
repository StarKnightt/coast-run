# Ready to render: coast run

> **Update, 17 December 2026:** you gave the go at 12:25 and the film is rendered. See [DONE.md](DONE.md). The text below is from before the render.

**To start it:** create `F:\coast-run\GO.txt`.

```powershell
New-Item F:\coast-run\GO.txt
```

The final film has not been rendered. Nothing has been pushed and no GitHub repo has been created.

**What it is:** a low red supercar flat out along a cliff road at golden hour, through a short tunnel, down the narrow streets of a pastel seaside town, along the harbour and out to the lighthouse, where it slides to a stop facing the sunset. Three hard cuts. You can also drive the whole 2.4 km road yourself.

**Length:** 45 seconds, 1920x1080 at 60 fps (2,700 frames), with the page's own sound.

**Render time:** about 40 minutes on the RTX 4060. A 3 second test with the final render settings took 0.76 to 0.88 seconds per frame.
It uses the graphics card the whole time, so don't start it while you're gaming. If it gets cut off, running it again carries on from the last finished 10 seconds.

## Six stills

These come from the film's own camera, through the same renderer the film will use. Nothing is retouched.

**0.4 s, the opening.** Low behind the car, sun and sea ahead. The town on the far headland is hard to make out in this frame; you see it clearly at 14 s.

![0.4 s](media/render-ready/00-opening.jpg)

**5.6 s, the drone.** It pulls alongside on the cliff road.

![5.6 s](media/render-ready/05-drone.jpg)

**19.9 s, the first street.** The drone has just flown over the roof and dropped in front.

![19.9 s](media/render-ready/19-street.jpg)

**22 s, the square.** The café umbrellas tear past.

![22 s](media/render-ready/22-square.jpg)

**42 s, the slide.** At the foot of the lighthouse.

![42 s](media/render-ready/42-slide.jpg)

**44.8 s, the end.** Stopped, facing the sun, with the tyre marks behind it.

![44.8 s](media/render-ready/44-ending.jpg)

## What is still weak

- **The rock beside the road.** Fine at speed, but if you stop next to it, it still looks smooth and modelled.
- **The people** are stiff up close. In the film they are blurred or far away.
- **The lamps on the car** are flat shapes with no clear cover over them.
- **The car's tail in the opening** is in shade, because the sun is in front of it. It is a deep red there, not a bright one.
- **Small things:** the door line has a small jog under the mirror, and some edges show fine dots when you drive. The film averages four pictures per frame at double size, which hides most of them.

## The critic

Three rounds, each with a new separate agent that had built none of it. That was the limit you set.

| Round | Major | Minor | Its verdict | What I did |
|---|---|---|---|---|
| 1 | not split | 14 faults in all | a very good racing game, not a real commercial | worked through all 14 |
| 2 | 12 | 3 | light, sky and town could pass for a second | worked through all 15 |
| 3 | 11 | 4 | still a racing game: paint like foil, 9 seconds from behind | worked on 14, left the lamps |

**The last round was not clean.** It found 11 major problems. I worked on all of them afterwards, but **no critic has looked at those fixes**, only me. The rock and the people are only partly better.

The biggest fix came from that round: a fault in the car's reflections had made the paint look crumpled all along. The stills above are from after it.
The full list is in [PROGRESS.md](PROGRESS.md).

**How the car was made:** in Blender, with my own script (`tools/blender/car.py`). Nothing was downloaded. The other vehicles were made the same way.

## Checked on this build

- **60 fps on the RTX 4060 while driving:** a full run of the road at 1920x1080 took 7.0 ms per frame on average, and 99% of frames were under 15 ms. 60 fps needs under 16.7. Of 9,170 frames, 10 took over 20 ms, so you may notice a rare hitch.
- **60 fps for the film on the page:** measured at 17 moments. The slowest, at 40 s, takes 13.8 ms per frame.
- **Driving the whole road** never got stuck and never needed a reset.
- **The page:** film, pause, pedals, steering, three cameras and reset all pass on a desktop window and two phone-sized windows.
- **Sound:** -10.7 LUFS with peaks at -1 dB. I measured it but can't hear it, so please listen to the engine yourself.
- **World-check:** nothing it calls a must-fix. It noted the tunnel as more colourful than the photos (I toned the lamps down afterwards) and the tunnel exit as brighter.
- **Not tested on a real phone,** so phone speed is unknown.

## One thing about sky whale

Three.js can't do one kind of shadow lookup on Android, and that broke every shadow here until I fixed it. Sky whale uses the same code, so it probably doesn't draw properly on Android phones. I didn't touch `F:\sky-whale`. The fix is `SHADOW_SAMPLER` in `src/sky/lib.js`.

## After GO

I render the film to `media/coast-run-film-x.mp4` for X, then make the stills, the social preview image, the README, the Pages workflow and DONE.md, and commit everything locally.
At about 40 Mbps the file will be around 225 MB, so it stays on this PC and out of git.
