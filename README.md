# Ski World

An open-world alpine ski resort game that runs in the browser: one seamless mountain, real-time chairlifts, gondolas and cable cars, marked pistes from green to black, terrain parks, backcountry, a living village, weather, day-night lighting, and hundreds of AI skiers — with physics-driven carving, edge control and an honest crash when you get it wrong.

## Current state

The project is in pre-production: the design and milestone plan are complete, and the playable build starts with the MVP milestone below.

## Tech

- **Three.js** rendered WebGL, no build step — the game is plain HTML/JS served as static files.
- All art is procedural or generated in-engine; audio is synthesised in the Web Audio API.
- No backend required for the single-player resort. A shared online resort (friends, live leaderboards) will need a service added later.

## Roadmap

1. Ski the mountain (playable MVP) — carving physics, cameras, crashes, restart
2. Ride chairlifts up the mountain
3. Gondolas and a mountain-wide lift network
4. Piste network with trail ratings and signs
5. Dynamic snow: powder, groomers, ice and slush
6. Persistent ski tracks in the snow
7. Weather: storms, fog, sunshine and clouds
8. Day-night cycle with sunrise and sunset
9. Forests, frozen lakes and hidden shortcuts
10. Ski village with AI tourists and shops
11. AI skiers with collision avoidance
12. Terrain park: jumps, rails and halfpipe
13. Freestyle tricks and trick scoring
14. Races, trick comps and leaderboards
15. Gear shop, money and skill progression
16. Character creator and photo mode
17. Avalanche risk and ski patrol rescue events
18. Mountain audio and dynamic soundtrack

## License

MIT — see [LICENSE](LICENSE).
