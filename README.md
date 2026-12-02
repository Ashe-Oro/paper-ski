# Paper Ski

A handmade papercraft downhill skiing game in three.js: a folded cardstock slope, cut-paper pines, slalom gates,
jump ramps, moguls, chalets and a ski lift, all standing on hinges and popping up as you ski toward them. A Mario
Kart-style chase camera follows the origami skier with a small spring-damped sway when carving. The whole frame is
crisp: there is no blur, tilt-shift, depth of field or vignette anywhere (no post-processing chain at all).

## Controls

| Key | Action |
|---|---|
| Left / Right, A / D | steer / carve |
| Up / W | tuck and accelerate. A full turbo meter fires on a ground tuck or Shift |
| Down, S | snowplough: brake |
| Space | jump, pop a ramp lip, or pop off a rail early |
| Left / Right or A / D in the air | spin. Release to square up for landing |
| Q in the air | front flip. Tap early enough to get the skis around |
| E in the air | mute grab. Hold for a third of a second |
| Up / Down in ramp air | mute grab / tail grab |
| Left / Right or 1-3 on the title | choose a run |
| Enter or Space on the title | start the run |
| R | restart |
| Esc | back to the title (choose another run) |
| M | mute |

Touch devices (or `?mobile=1`) have steer, tuck, brake and jump buttons. In the air the controls offer Flip, Grab and Tail. On a rail, tap Pop for an early exit.

## The run

Each run descends **6.72 km**. Four checkpoints divide the mountain into five sectors.
The timer shows the current sector and the last split. All five sector times appear on the finish sheet.

| Sector | Starts at | What to look for |
|---|---:|---|
| Summit Ridge | 0 m | Exposed rock folds, an opening fence rail and a kicker just below the first gate |
| Timberline Forest | 1,120 m | Dense pine stands, fallen-log grinds and gaps for close calls |
| Midmountain Park | 2,460 m | Parallel jump lines, quarter-hips and long landing rails |
| Switchback Village | 3,920 m | Chalets in a steep-sided gorge and wooden bridge railings |
| Final Schuss | 5,540 m | Open snow and race pennants leading to the printed finish arch |

**Morning Glory**, **Golden Gulch** and **Flake Falls** keep their own layouts, light, and course records. Golden Gulch has a low orange sun and long shadows. Flake Falls has a tighter meander and falling cut-paper snow. Choose a run on the title card and press Enter. The new distance has a fresh leaderboard on each seed. Earlier short-course records stay in local storage.

Follow the blue dashes through the slalom gates or carve out to a side feature. Ride onto a rail or land within a few metres of it to snap into a grind. Approach straight for a 50-50, steer onto it for a boardslide, or catch a fallen trunk for a log ride. Ride to the end or press Space to launch off with a speed kick. Pop a kicker at the lip for more airtime. Spins, flips and grabs can share one flight. A clean trick landing carries speed into the next feature. Sideways skis or an unfinished flip can cost the landing.

Gates, grinds, scoring landings and close shaves chain points up to **×5**. A missed gate adds two seconds and breaks the chain. A crash also breaks it. Brushing a pole inside the gap scores a GATE SMASH and snaps the pole flat. Passing within 1.8 m of a tree or rock gives a speed kick. Threading a pair earns double near-miss points.

The dial reads about **82 km/h cruising**, **166 km/h tucked** and **205 km/h in a turbo tuck** on open snow. A tuck opens the chase lens as speed builds. Paper strips stream around the edges of the frame and the wind rises. Scoring charges the turbo meter. Tuck or press Shift to spend it. A full meter also fires automatically after two seconds on the snow.

The chase camera follows the ramp, hangs back at launch and dips on touchdown as paper confetti spreads across the snow. The finish card lists the split times, score, best trick, combo and grade. A grade of B requires at least 70% of gates, A requires 80% and S requires 90%, alongside their score targets.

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
node scripts/shots-v150.mjs              # five 1280×720 release stills in agent-logs/shots-v1.5.0/
node scripts/shots.mjs <outdir> [WxH] [query] [groups]   # review stills of dist/ (title, carve, turbo, near miss, air, crash, finish...); checks the view and the HUD layout on each
node scripts/perf.mjs                   # frame rate, draw calls and triangles of dist/ under software GL
```

The earlier `scripts/run-check.mjs` targets the 21-gate v1.4 course. The v1.5 keyboard verifier and release captures above use the current layouts.

URL options: `?test=1` (no pop-up intro delay, always run 1 unless `run` is given), `?run=1|2|3` (which run),
`?light=morning|golden|snowfall` and `?seed=N` (override a run's light or course), `?mobile=1` (touch buttons),
`?q=low` (no MSAA, smaller shadow map), `?art=0` (none of the printed art) or `?art=range,poster` (only those pieces: range, banner,
kraft, linen, pine, poster; for A/B stills).

## Layout

- `src/game/` pure logic with tests: `course.js` (course generation, terrain, the meander of each run), `runs.js`
  (the three runs), `physics.js` (skier motion, grinds, flips, spins and grabs), `game.js` (phases, gates, the gate magnet, scoring,
  turbo, the finish grade), `chasecam.js` (the camera rig); `src/callouts.js` (the callout cards: their inks, what
  each event says, the one-at-a-time queue).
- `src/world.js` the paper world, `src/park-features.js` the merged park geometry, `src/themes.js` the light of each run, `src/snowfall.js` the cut-paper snow,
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
