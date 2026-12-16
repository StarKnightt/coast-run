build "coast run": drive a supercar flat out along a cliffside mediterranean coast road and down through a colourful seaside town at golden hour, in the browser with three.js. it should look like a real car commercial shot from a chase car and a drone.

the idea in one line: the dream drive. a low red supercar screaming along a cliff road above a glittering gold sea, then diving into the narrow streets of the town at sunset.

START FROM WHAT ALREADY EXISTS (this saves a lot of time and usage, do not rebuild it):
- this folder is a copy of F:\sky-whale, a finished build with a photoreal hillside harbour town, coast, cliffs, beach, harbour, lighthouse, sea, golden-hour sky and clouds that passed 5 critic rounds and a check against 27 real photos. read F:\sky-whale\PROGRESS.md and F:\sky-whale\DONE.md first (read only, never change F:\sky-whale).
- keep that world, its lighting, sea, sky and town. remove the whale, its film, ride mode and whale sound completely. rename everything from sky-whale to coast-run (package.json, titles, repo name).
- your new work is: a drivable road, the car, the drive, the film and the sound.

the road:
- one continuous road: starts high on the headland above the sea, a fast cliff road with a low stone wall and a sheer drop to the gold sea, sweeping bends, a short tunnel through the rock, then down into the town through 2-3 tight streets between the pastel houses (laundry lines, café tables, scooters parked, lemon trees), and out along the harbour front to the lighthouse. about 2-3 km. real asphalt with worn lines and patches, kerbs, painted road edges.
- a few other cars and scooters going slowly (a small old hatchback, a vespa, a delivery van) to overtake. not many, keep it cheap.

the car:
- an original low mid-engine supercar (not a copy of any real brand, no logos): red paint with real clearcoat reflections of the sky and town, black glass, big wheels with turning, steering front wheels, brake glow, exhaust heat shimmer.
- make the car in blender from the start: drive blender headless with your own python script (E:\blender\blender-5.1.2-windows-x64\blender.exe --background --python ...), model a clean sculpted body with proper panel lines, wheels separate so they spin and steer, export glb into the page. nothing downloaded. this is the same way the sky-whale whale was made after three.js alone looked fake, so skip the three.js attempt for the car.
- driving feels heavy and fast: real acceleration, braking, grip and slight slide in bends, body roll and pitch, suspension over bumps.

speed must be felt: motion blur, camera shake that grows with speed, fov push on acceleration, wind and engine roar, dust and leaves kicked up, the wall and lamp posts flicking past close.

the film (one continuous take or 2-3 hard cuts max, about 40-50 s, sound on):
- 0-3 s: the first frame stops the scroll: low chase-camera shot of the red car flat out on the cliff road, the gold sea and the sun right behind it, the town tiny on the next headland. moving already.
- 3-15 s: sweeping bends along the cliff: drone shot pulling alongside, then low by the wheel past the stone wall, sea far below. into the tunnel, dark for a beat, burst out into gold light.
- 15-30 s: down into the town: through the narrow streets, laundry and café tables flicking past, overtake the vespa, people turning to look (far away only).
- 30-45 s: out along the harbour front fast, past boats and the lighthouse, the car slides to a stop facing the sunset. hold 2 s. end.
- something new every 3 seconds, never a held empty shot, no slow opening.

the look: photoreal and warm like a real car commercial at golden hour. never dark, never night, never rain. the car must look real up close: if it reads as a toy or game model, it fails.

the play (the page):
- press play to watch the film, or drive it yourself: w a s d or arrows, shift boost, space handbrake, c switches chase cam / bumper cam / drone cam, r resets to the road. phone: on-screen steer and pedals.
- soft limits so you can't drive off the cliff or through houses (walls and kerbs hold you, reset if stuck).
- sound made in code: engine that revs with rpm and gear changes, tyre squeal, wind, sea, gulls, the town. the engine is the star.

github repo name: StarKnightt/coast-run

rules (keep usage low, this is my last build on this plan for now):
- reuse code from this folder wherever you can. don't rewrite systems that already work.
- use my world-taste skill (F:\world-taste\skills\world-taste): read SKILL.md, plan the camera shots, then pull 12-15 real reference photos with refs.mjs only for what's new (supercars on cliff coast roads at golden hour, car commercials, narrow mediterranean town streets at street level, tunnel exits into sunlight). the town photos are already in refs. run world-check after big changes.
- critic loop: a separate critic agent (not you) compares screenshots from the planned shots with the reference photos and lists what looks fake, worst first. fix and repeat. MAX 3 rounds. log each round in PROGRESS.md.
- 60 fps on an rtx 4060 at 1920x1080 while driving. the film recording can use heavier settings since it's rendered frame by frame.
- keep the star-toast script block and the ?hud=0 recording mode, with the repo name changed.
- use pnpm.
- git: run git init here. commit only as the identity in my global git config. never pass --author or -c user.*, never set GIT_AUTHOR_* or GIT_COMMITTER_*, never copy an author from another repo. do not push and do not create the github repo.
- i'm away and can't answer questions. make your own calls and keep going. keep PROGRESS.md up to date with the exact next step in case the power goes out.
- render gate: i play games on this pc. do NOT render the final film until i say so. write F:\coast-run\RENDER-READY.md (what it is, length, expected render time, 6 honest stills from the planned shots, the critic table, fps numbers) and wait, checking every 60 s, until F:\coast-run\GO.txt exists.
- after GO: render with your own frame-by-frame recorder (?hud=0, 1920x1080 60 fps, the page's own sound) to media/coast-run-film-x.mp4, h264 high yuv420p about 40 mbps, aac 48k 256k, faststart. keep it out of git (gitignore it). also 4-5 stills and an OG image. README in the same style as F:\sky-whale\README.md with the play link https://starknightt.github.io/coast-run/, controls, and my support buttons. .github pages workflow that serves the repo root (like sky-whale). commit locally. DONE.md with run instructions, what's checked, what's weak. then stop.