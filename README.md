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
| In the air: Left / Right | spin (360, 720, 1080) |
| In the air: Up / Down | mute grab / tail grab (hold for a third of a second) |
| Left / Right or 1-3 on the title | choose a run |
| Enter or Space on the title | start the run |
| R | restart |
| Esc | back to the title (choose another run) |
| M | mute |

Touch devices (or `?mobile=1`) get on-screen buttons: left / right, tuck / brake, jump. Tap to start.

## The run

Three runs on the title card, each its own mountain and its own light, each with its own best: **Morning Glory**
(crisp morning), **Golden Gulch** (a low orange sun and long violet shadows, five ramps) and **Flake Falls** (a tighter
piste under falling cut-paper snow). Picking another run reloads the page with that mountain and goes straight to the
countdown.

Title card, a 3-2-1 countdown, then about 60-90 seconds downhill (1.7 km, about 21 gates). Every gate is two striped poles
with a pennant arch and a chevron on the snow, red and blue in turn; small paper chevrons and a stencilled blue dash on
the snow mark the racing line to the next one. Go through for points (a streak pays more, and the combo tag counts it:
"GATE x5 · STREAK"); a missed gate adds 2 s to the clock. A gate is two halves, each on its own pole: as you come through
they swing open like doors and fold away under the snow, so nothing is left lying under the camera. Trees and rocks
make you tumble. Ramps throw you into the air: press Space on the ramp to pop it for double air points, hold Left or
Right to spin, hold Up for a mute grab or Down for a tail grab. Up the face of a ramp the camera rides close behind
you; in big air it hangs back at the launch (you shoot up the frame), then follows from just above the skis, about 7 m behind, and tips up: the skier is in the upper middle of the frame, about a
fifth of its height tall, with the racing line and the next gate in view underneath. A landing
knocks the camera down for a moment and throws a ring of paper across the snow, sized by the air time (the pieces the
camera passes beside stay lying on the snow). The camera moves in step with the skier, not the frame rate, so it
feels the same on a slow machine. The speedometer is arcade km/h: about 80 cruising, 115 in a tuck, 145 in turbo.

Arcade scoring: clean gates, near misses (shave within 1.8 m of a tree or rock) and scoring landings chain a combo
that multiplies points up to x5; a missed gate or a crash breaks it (a miss that takes a multiplier with it is the red
COMBO BROKEN card and a clack-thud). Between the gates a pine or rock stands just
beside the racing line with a partner further out: stay on the line and it is safe, lean in for a NEAR MISS, or go
through the gap for two in a row (THREADED!, double points). All of it fills the TURBO meter: when it is full a
"TURBO!" card is docked just above the gauge; tuck (Up / W) or press Shift for a burst of speed, or leave it and it fires by
itself after two seconds. Turbo fires with a starburst of paper shards round the edge of the frame (the middle of the
frame is never covered). Brushing a pole on the way through a gate is a GATE SMASH: the pole snaps flat in a burst of paper splinters for a
bonus (the gate magnet eases a skier who was about to miss only as far as the pole, so a saved gate is a smash). One big
callout card at a time shouts the moment; points and combo steps tick into a strip under the score. The finish card
lists Time, Gates (and the best streak), Biggest Air, Tricks (the best one by name), Best Combo, Near Misses and the
score, and stamps a grade: S, A, B or C. The gates are the spine of the grade: S needs 19 of 21, A 17, B 15, and under
15 it is a C whatever the score (the card says what the next stamp asks for). A record ribbon flies only for a record
that beat an earlier one (a first run that earned a B or better, with no grade held down by missed gates, gets FIRST RUN ON THE BOARD! instead). The best of each run is kept in localStorage.

The view stays clear: anything standing between the camera and the skier folds flat on its hinge (a pine closes both
of its crossed cards, a rock is pressed flat), and gates fold away as you pass them.

## Run it

```bash
npm install
npm run dev        # play at the printed URL
npm test           # Vitest unit tests for the pure logic (course, runs, physics, rules, chase camera, callouts, starburst)
npm run build      # production build in dist/
npm run preview    # serve dist/ on :4179
node scripts/verify-play.mjs <outdir>   # headless play-through check of dist/ (controls, camera, no-blur, screenshots)
node scripts/shots.mjs <outdir> [WxH] [query] [groups]   # review stills of dist/ (title, carve, turbo, near miss, air, crash, finish...); checks the view and the HUD layout on each
node scripts/run-check.mjs <outdir> [query]   # a full bot run of dist/ plus set pieces: view never blocked, HUD layout (the turbo prompt 8 px clear of the gauge), gates never covering the foot of the frame, paper bits and rush streaks kept off the lens, near misses, turbo, the starburst, big air, ten pines skimmed, a 3-of-21 run (COMBO BROKEN, a C, no record ribbon)
node scripts/perf.mjs                   # frame rate, draw calls and triangles of dist/ under software GL
```

URL options: `?test=1` (no pop-up intro delay, always run 1 unless `run` is given), `?run=1|2|3` (which run),
`?light=morning|golden|snowfall` and `?seed=N` (override a run's light or course), `?mobile=1` (touch buttons),
`?q=low` (no MSAA, smaller shadow map), `?art=0` (none of the printed art) or `?art=range,poster` (only those pieces: range, banner,
kraft, linen, pine, poster; for A/B stills).

## Layout

- `src/game/` pure logic with tests: `course.js` (course generation, terrain, the meander of each run), `runs.js`
  (the three runs), `physics.js` (the skier, spins and grabs), `game.js` (phases, gates, the gate magnet, scoring,
  turbo, the finish grade), `chasecam.js` (the camera rig); `src/callouts.js` (the callout cards: their inks, what
  each event says, the one-at-a-time queue).
- `src/world.js` the paper world, `src/themes.js` the light of each run, `src/snowfall.js` the cut-paper snow,
  `src/skier.js` the hero (printed sweater and bib, spray fan, landing ring, confetti), `src/hud.js` paper-card HUD
  (run-select row, turbo prompt, starburst), `src/mobile.js` touch buttons, `src/main.js` wiring and the
  `window.__game` test hook.
- `src/papercraft/lib/` and `src/harness.js`: the papercraft kit (paper material, printed cards, sound).
- `src/art.js` the printed art: Ashe's papercraft images, loaded with `THREE.TextureLoader` before the world is folded
  and printed into it. The origami mountain range (cut out of the skybox) is the far ridge of every run, re-dyed per
  light in `themes.js` (`range`); the FINISH cloth is glued across the finish arch; kraft, linen and watercolour go into
  the ramp flaps and poles, the snow sheet and the pine tiers as grain only (the colour taken out, so every card keeps
  its own ink). The poster is an `<img>` on the title card, laid out by `posterLayout()` in `hud.js` (left of the card,
  or above it in portrait, where the card drops its logo). Every file is optional: one that fails or takes over 8 s is
  left out and that piece prints the way it did before.
- `public/art/` the web copies (WebP, ~0.3 MB) that ship; `scripts/optimize-art.py` makes them from the full-size
  originals in `public/assets/art/` (`python3 -I scripts/optimize-art.py`; Pillow + numpy). `public/assets/` is
  git-ignored and dropped from `dist/` by a small plugin in `vite.config.js`: the originals are never committed or
  deployed. The three trail-sign images are not used: they are photographs of weathered wood signs (wood grain, nails,
  a crust of real snow) and do not cut down to flat printed card in this style.
