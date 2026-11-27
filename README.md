# SUNSET CITY — Pixel Crime Simulator

A complete 2D open-world crime game built with HTML5 Canvas, CSS and vanilla
JavaScript. Every sprite, sound and map tile is generated procedurally — there
are no external assets, libraries, API keys or network calls.

## Run it

Open `index.html` directly in a modern browser. That's it.

If your browser restricts local files, serve the folder instead:

```bash
python -m http.server 8123
# then open http://127.0.0.1:8123
```

## Controls

| On foot | |
| --- | --- |
| `WASD` / arrows | Move |
| `Shift` | Sprint |
| `E` | Enter a vehicle / interact |

| Driving | |
| --- | --- |
| `W` | Accelerate |
| `S` | Brake / reverse |
| `A` / `D` | Steer |
| `Space` | Handbrake |
| `Shift` | Nitro (personal car, once upgraded) |
| `H` | Horn |
| `E` | Exit vehicle |

| General | |
| --- | --- |
| `M` | City map (click to set a waypoint) |
| `Esc` | Pause |

## Features

- 3,584 × 3,584 px procedural city with roads, parks, shops, a hospital,
  police precinct and garage
- Smooth camera, on-foot movement, arcade driving physics and collisions
- Traffic AI, wandering pedestrians, police chases and a five-star wanted system
- Four job types: delivery, taxi, street race and emergency rescue
- Cash, vehicle upgrades (engine, handling, armor, nitro) and a personal car
- Day/night cycle, dynamic rain, fog and thunderstorms with lightning
- Live minimap, full city map and click-to-set waypoints
- Procedural WebAudio engine, siren, rain, music and sound effects
- Autosave, continue-run support and a persistent high-score leaderboard
  (`localStorage`)
- Pause, settings, restart, help, garage and wasted/busted screens

## Project layout

```
index.html          page shell, HUD and menu screens
css/style.css       retro neon UI styling
js/utils.js         math, RNG, geometry, storage helpers
js/save.js          localStorage save data and leaderboard
js/audio.js         procedural WebAudio engine
js/input.js         keyboard input
js/city.js          city generation, minimap and collision
js/effects.js       particles, skid marks and floating text
js/vehicle.js       vehicle specs, physics and rendering
js/actors.js        player and pedestrian state machines
js/missions.js      mission markers, routes and rewards
js/ui.js            HUD, minimap, menus, garage and map
js/game.js          simulation loop, AI, wanted system, rendering
js/main.js          boot and error handling
```
