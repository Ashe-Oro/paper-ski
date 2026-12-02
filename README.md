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

Title card, a 3-2-1 countdown, then about 60-90 seconds downhill (1.7 km, 21 gates). Every gate is two striped poles
with a pennant arch and a chevron on the snow, red and blue in turn; small paper chevrons on the snow mark the racing
line to the next one. Go through for points (a streak pays more); a missed gate adds 2 s to the clock. Trees and rocks
make you tumble. Ramps throw you into the air: press Space on the ramp to pop it for double air points, hold Left or
Right to spin. The speedometer is arcade km/h: about 80 cruising, 115 in a tuck, 145 in turbo.

Arcade scoring: clean gates, near misses (shave past a tree or rock) and scoring landings chain a combo that
multiplies points up to x5; a missed gate or a crash breaks it. They also fill the TURBO meter: when it is full, tuck
(Up / W) or press Shift for a burst of speed. Brushing a pole on the way through a gate is a GATE SMASH bonus. One big
callout card at a time shouts the moment; points and combo steps tick into a strip under the score. The finish card
lists Time, Gates, Biggest Air, Best Spin, Best Combo, Near Misses and the score, and stamps a grade: S, A, B or C
(the top grades need the gates as well as the points). Your best run is kept in localStorage.

The view stays clear: anything standing between the camera and the skier folds flat on its hinge, and gates fold away
as you pass them.

## Run it

```bash
npm install
npm run dev        # play at the printed URL
npm test           # Vitest unit tests for the pure logic (course, physics, rules, chase camera, callouts)
npm run build      # production build in dist/
npm run preview    # serve dist/ on :4179
node scripts/verify-play.mjs <outdir>   # headless play-through check of dist/ (controls, camera, no-blur, screenshots)
node scripts/shots.mjs <outdir> [WxH] [query]   # review stills of dist/ (title, carve, turbo, air, crash, finish...)
node scripts/run-check.mjs <outdir>     # one full bot run of dist/: view never blocked, one callout at a time, speed, turbo
node scripts/perf.mjs                   # frame rate, draw calls and triangles of dist/ under software GL
```

URL options: `?test=1` (no pop-up intro delay), `?seed=N` (another course), `?mobile=1` (touch buttons),
`?q=low` (no MSAA, smaller shadow map).

## Layout

- `src/game/` pure logic with tests: `course.js` (course generation, terrain), `physics.js` (the skier),
  `game.js` (phases, gates, the gate magnet, scoring, the finish grade), `chasecam.js` (the camera rig);
  `src/callouts.js` (the callout cards: their inks, what each event says, the one-at-a-time queue).
- `src/world.js` the paper world, `src/skier.js` the hero, spray fan and confetti, `src/hud.js` paper-card HUD,
  `src/mobile.js` touch buttons, `src/main.js` wiring and the `window.__game` test hook.
- `src/papercraft/lib/` and `src/harness.js`: the papercraft kit (paper material, printed cards, sound).
