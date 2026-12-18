# Alpine weather

The weather system for Ski World: a live simulation of sunshine, cloud,
snowstorms and valley fog, and the coupling from the sky to visibility, the snow
surface and the lifts.

Open `/weather.html` on the game's address to fly through it.
`1`–`4` switch between sunshine, cloud, a snowstorm and valley fog; `?weather=blizzard`
starts in a named front; `WASD` flies, drag to look, `H` hides the HUD. Left
alone, the mountain cycles through its own weather fronts.

## Files

| File | What it owns |
| --- | --- |
| `weather.js` | The regimes, the continuous state, gusts, visibility and the announcements |
| `snowpack.js` | What the weather does to the snow surface — fresh depth, wetness, wind packing, melt |
| `liftops.js` | Wind and visibility limits per cableway, holds, closures and their reasons |
| `palette.js` | Weather to colour: the sky, haze, cloud and snow palette every shader reads |
| `sky.js` | Sky dome: gradient, sun, cloud layer, cirrus |
| `clouds.js` | Cloud sprites drifting over the range |
| `fogbanks.js` | Fog banks rolling through the valleys |
| `snowfall.js` | Falling snow in two layers: crisp far flakes and soft near ones, lit by the sun and streaked by the wind |
| `terrain.js` | Heightfield and its shader: height fog, sastrugi, sparkle, cloud shadows |
| `height.js` | The mountain's height function |
| `hud.js` | Lift board, weather card, storm warning, toasts |
| `controls.js` | The drone camera |
| `icons.js`, `textures.js`, `style.css` | HUD icons, procedural textures, HUD styling |
| `app.js` | Entry point: renderer, camera, frame loop |

## Using it in the game

`WeatherSystem`, `SnowConditions` and `LiftOperations` are plain JavaScript with
no Three.js dependency, so they can be stepped by any scene:

```js
import { WeatherSystem } from './weather/weather.js';
import { SnowConditions } from './weather/snowpack.js';
import { LiftOperations } from './weather/liftops.js';

const weather = new WeatherSystem({ start: 'sunny' });
const snow = new SnowConditions();
const lifts = new LiftOperations(); // ids match the lift lines: dorf, panorama, gipfel, gletscher

weather.update(dt);
snow.update(dt, weather); // fresh depth, surface, softness, wetness
lifts.update(dt, weather); // state: open | hold | closed, speed, reason
```

`weather` publishes `cloudCover`, `precipitation`, `fogBank`, `visibility`,
`extinction`, `windSpeed`, `windGust`, `windX`/`windZ`, `temperature`,
`snowRate` and `severity`; the renderer reads those and `computePalette()`
turns them into colours. `lifts.summary()` is what the HUD warning and any lift
rendering read, and `weather.onChange` / `lifts.onChange` announce changes for
toasts.

The sky, cloud, fog-bank and snowfall renderers each take `update(dt, weather,
palette, camera)`; `Terrain` additionally takes the snow surface so its sparkle
follows the fresh snow.
