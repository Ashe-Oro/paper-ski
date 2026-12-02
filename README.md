# Paper Ski

A handmade papercraft downhill skiing game in three.js: a folded cardstock slope, cut-paper pines, slalom gates,
jump ramps, moguls, chalets and a ski lift, all standing on hinges and popping up as you ski toward them. A Mario
Kart-style chase camera follows the origami skier with a small spring-damped sway when carving. The whole frame is
crisp: there is no blur, tilt-shift, depth of field or vignette anywhere (no post-processing chain at all).

## Controls

| Key | Action |
|---|---|
| Left / Right, A / D | steer / carve |
| Up, W | tuck: go faster (fires TURBO when the meter is full; Shift also fires it) |
| Down, S | snowplough: brake |
| Space | jump (bigger air and bonus points off ramps and moguls) |
| Enter or Space on the title | start the run |
| R | restart |
| M | mute |

Touch devices (or `?mobile=1`) get on-screen buttons: left / right, tuck / brake, jump. Tap to start.

## The run

Title card, a 3-2-1 countdown, then about 70-90 seconds downhill. Pass between the two flags of each gate for points
(a streak pays more); a missed gate adds 2 s to the clock. Trees and rocks make you tumble. Ramps throw you into the
air: press Space on the ramp to pop it for double air points. The finish sheet shows time, gates, score and your best
(kept in localStorage).

Arcade scoring: clean gates, near misses (shave past a tree or rock) and scoring landings chain a combo that
multiplies points up to x5; a missed gate or a crash breaks it. They also fill the TURBO meter: when it is full, tuck
(Up / W) or press Shift for a burst of speed. Brushing a flag on the way through a gate is a GATE SMASH bonus.

## Run it

```bash
npm install
npm run dev        # play at the printed URL
npm test           # Vitest unit tests for the pure logic (course, physics, rules, chase camera)
npm run build      # production build in dist/
npm run preview    # serve dist/ on :4179
node scripts/verify-play.mjs <outdir>   # headless play-through check of dist/ (controls, camera, no-blur, screenshots)
node scripts/shots.mjs <outdir> [WxH] [query]   # review stills of dist/ (title, carve, air, crash, finish...)
```

URL options: `?test=1` (no pop-up intro delay), `?seed=N` (another course), `?mobile=1` (touch buttons),
`?q=low` (no MSAA, smaller shadow map).

## Layout

- `src/game/` pure logic with tests: `course.js` (course generation, terrain), `physics.js` (the skier),
  `game.js` (phases, gates, scoring), `chasecam.js` (the camera rig).
- `src/world.js` the paper world, `src/skier.js` the hero, spray fan and confetti, `src/hud.js` paper-card HUD,
  `src/mobile.js` touch buttons, `src/main.js` wiring and the `window.__game` test hook.
- `src/papercraft/lib/` and `src/harness.js`: the papercraft kit (paper material, printed cards, sound).
