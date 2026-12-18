# Ski World

![Ski World](assets/icon.png)

An open-world alpine ski resort that runs in the browser. One seamless mountain: ski seven pistes from the summit to the village, ride five lifts back up, carve through powder, groomed corduroy, ice and slush, leave tracks behind you, pop tricks for XP, spend it at the gear shop, and take the ski school's four classes along the way. Everything is rendered in real time with Three.js — no build step, no install, no account.

## Play it

The game is static files. Serve the project folder with any static server and open the page:

```bash
python3 -m http.server 8177
# then open http://localhost:8177/
```

Opening `index.html` straight from disk will not work, because ES modules need an HTTP origin. A browser with WebGL 2 and ES module support (any current Chrome, Safari, Firefox or Edge) runs it.

## Controls

| Key | Action |
| --- | --- |
| `A` / `D` | Edge and carve |
| `W` | Tuck, push off, or walk when stopped |
| `S` | Brake, or back up on foot |
| `Space` | Ollie / hop |
| `1`–`0` | Freestyle tricks: 180, 360, 540, 720, grabs and backflips |
| `E` | Queue for the lift / board the cabin / get off |
| `V` | Switch to the ride view inside the cabin |
| `X` | Double the lift speed while riding |
| `N` | Lift network panel: lines, stations and speeds |
| `C` | Change camera |
| `M` | Trail map |
| `B` | Gear shop (earn XP from tricks and runs) |
| `T` | Ski school (from the resort menu) |
| `R` | Restart at the last checkpoint |
| `P` / `Esc` | Pause |
| `O` | Sound on / off |

## What's on the mountain

- **Seven pistes, green to black** — Waldweg and the valley run are the easy way down, Panorama, Sonnenhang and Talabfahrt the cruising blues, Nordhang a red, and Gipfelabfahrt and Graben the steep blacks off the summit. Pistes are marked with boundary poles, ropes, trailhead boards, difficulty markers and a trail map.
- **Five lifts** — the 8-seat Dorfbahn and Gipfelbahn gondolas, the 8-seat Panoramabahn, the 30-rider Gletscherbahn aerial tram and the open Panorama Express quad chair. Each line has its own stations with platforms, covered turnarounds, queue lanes, signage, and cabins that fill with riders. You queue on foot, board, ride, and get off at the next station.
- **Carving physics** — edge pressure, lean, speed-dependent carving, tucking, braking, and an honest crash if you hit a tree or land a jump sideways. Cameras include a chase view and a closer follow.
- **Dynamic snow** — the surface is powder, groomed corduroy, wind-packed ice or slush, and it changes as the day warms, the wind blows and the snowcats work. Snowcats drive the groomed runs with blades, tillers and beacons, resetting the surface behind them.
- **Ski tracks** — every grounded ski leaves a mark: thin crisp carve lines when the edges bite, wider darker skid lines when the skis slide, and depth in the fresh snow. Tracks persist in the snow behind you.
- **A living resort** — AI skiers of every standard carve their own lines, ski-school groups follow their instructor, queue for the lifts and ride in the cabins. The village, frozen lake and forest sit at the foot of the mountain.
- **Tricks and progression** — 180s, 360s, 540s, 720s, grabs and backflips pay out XP on landing; only a clean landing pays full value. XP buys suits, goggles, skis, boots, helmets, poles, bindings and wax in the gear shop, and what you own and wear is saved on the device.
- **Ski school** — four classes with a coach, a goal and a progress meter: glide and stop, link gates, hold a steady speed, and ride the Panorama Express to the mid station. Completed classes are remembered.
- **Sound synthesised in the browser** — wind that rises with speed and altitude, skis hissing on snow, the village murmur, the chairlift hum, and a slow alpine score that follows the run. No audio files.

## Other builds in this repo

The project also carries standalone builds that render the more ambitious sky, weather, lighting and track systems at mountain scale:

- **`weather.html`** — the alpine weather system: sunshine, cloud, snowstorm and valley fog, with that weather feeding visibility, the snow surface and a live lift board that holds and closes lifts. Keys `1`–`4` switch fronts, `?weather=blizzard` starts in a named one, `WASD` flies, drag to look, `H` hides the HUD. Left alone it cycles through its own fronts. See [`src/weather/README.md`](src/weather/README.md).
- **`demos/day-night.html`** — the day-night cycle: sky dome, sun, moon, stars, fog, time-of-day grading, floodlit pistes and lit village windows, plus the crowd curve the lift queues read. `←` / `→` nudge an hour, `[` `]` change the time scale, `P` pauses.
- **`demos/ski-tracks.html`** — the ski-track renderer on its own, with a skier on a slope: `A` / `D` lean, `W` / `S` tuck and brake, `C` camera, `R` restart, `Space` ollie.

These are the proof builds for systems that the main game does not yet drive: the playable game runs its own lighter snow and clock model. Wiring the full weather and day-night systems into the main loop is the next integration step.

## Project layout

```
index.html            The game: page, HUD markup and styling, entry script
weather.html          Standalone weather build
src/
  main.js             Bootstrap, state machine, input, frame loop
  terrain.js          Heightfield generation, piste runs and height sampling
  world.js            Sky, lighting, forest, frozen lake, village
  skier.js            Skier rig, carving physics, cameras, crashes
  snow.js             Snowpack grid: depth, ice, wet and surface state
  tracks.js           Ski tracks left in the snow
  checkpoints.js      Gates along a run and crash respawns
  trailmarkers.js     Poles, ropes, trailhead boards, difficulty markers
  markers.js          Summit cross and viewpoints
  lifts.js            Lift alignment data for maps and signs
  lifts/              Gondolas, tram and chairlift: lines, stations, cabins, riders, HUD
  crowd.js            AI skiers and ski-school groups
  groomers.js         Snowcats working the groomed runs
  tricks.js           Trick book and trick run
  progress.js         XP, owned gear and the shop
  tutorial.js         The four ski-school classes
  audio.js            Synthesised mountain audio and soundtrack
  day-night.js        Day-night cycle, floodlights and village lights
  weather/            Alpine weather system with its own README
demos/                Standalone demo builds
vendor/               Pinned Three.js r185 and its MIT licence
assets/               App icon
```

## Tech

- **Three.js r185**, vendored under `vendor/` with its licence, loaded as ES modules. No bundler, no npm install, no build step.
- **No image, model or audio files** — all art is generated in-engine (geometry, shaders, canvas textures); audio is synthesised with the Web Audio API. The icon is the only bitmap.
- **Single-player and offline-first** — the game needs no backend. Gear and ski-school progress are stored locally in the browser.
- **Hosting** — any static host serves it as-is (GitHub Pages, Netlify, a plain web server).

## Roadmap

Not yet in the build:

- Races, trick competitions and leaderboards
- A terrain park with jumps, rails and a halfpipe
- A character creator and photo mode
- Avalanche risk and ski patrol rescue events
- A shared online resort (friends, live leaderboards) — needs a small backend
- Driving the full weather and day-night systems from the main game loop

## License

MIT — see [LICENSE](LICENSE). Three.js is MIT-licensed; its licence sits with the vendored copy in [`vendor/three/THREE-LICENSE.md`](vendor/three/THREE-LICENSE.md).
