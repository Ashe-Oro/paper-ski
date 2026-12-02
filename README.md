# Paper Ski

A handmade papercraft downhill skiing game in three.js: a folded cardstock slope, cut-paper pines, slalom gates,
jump ramps, moguls, chalets and a ski lift, all standing on hinges and popping up as you ski toward them. A Mario
Kart-style chase camera follows the origami skier with a small spring-damped sway when carving. The whole frame is
crisp: there is no blur, tilt-shift, depth of field or vignette anywhere (no post-processing chain at all).

## Controls

| Key | Action |
|---|---|
| Left / Right, A / D | steer / carve |
| Up / W | tuck and accelerate |
| Down, S | snowplough: brake |
| Space | tap to jump, or hold to crouch and release at the lip. On a rail, tap near the end for a timed pop |
| Left / Right or A / D in the air | spin. Release to square up for landing |
| Q in the air | front flip. Tap early enough to get the skis around |
| E in the air | mute grab. Hold for a third of a second |
| Up / Down in the air | press after takeoff for a mute / tail grab |
| Shift | fire a full turbo meter |
| Left / Right or 1-3 on the title | choose a run |
| Enter, Space or R on the title | start the highlighted run |
| Enter at the finish | activate the focused results button, or replay if neither is focused |
| Hold R | restart after 0.6 seconds |
| Hold Esc or Backspace | return to run selection |
| M | mute |

Touch devices (or `?mobile=1`) have steer, tuck, brake and jump buttons. In the air the controls offer Flip, Grab and Tail. On a rail, tap Pop near the end for a bonus. Tap the Turbo Ready button to spend a full meter. Leaving the window pauses the race. Use Enter or Resume to continue.

## The run

Each run descends **6.72 km**. Four checkpoints divide the mountain into five sectors.
The course card shows distance covered, the current sector and the last split. All five sector times appear on the finish sheet.

| Sector | Starts at | What to look for |
|---|---:|---|
| Summit Ridge | 0 m | Exposed rock folds, an opening fence rail and a kicker just below the first gate |
| Timberline Forest | 1,120 m | Dense pine stands, fallen-log grinds and gaps for close calls |
| Midmountain Park | 2,460 m | Parallel jump lines, quarter-hips and long landing rails |
| Switchback Village | 3,920 m | Chalets in a steep-sided gorge and wooden bridge railings |
| Final Schuss | 5,540 m | Open snow and race pennants leading to the printed finish arch |

**Morning Glory**, **Golden Gulch** and **Flake Falls** keep their own layouts, light, and course records. Golden Gulch has a low orange sun and long shadows. Flake Falls has a tighter meander and falling cut-paper snow. Choose a run on the title card and press Enter. Each seed has a separate record book for the v1.6 scoring rules.

Follow the blue dashes through the slalom gates or carve out to a side feature. Release a charged jump at the lip or tap Space on the final panel for big air. A skier coasting over the lip gets a small hop. To grind, jump and line up the skis with the deck on the descent. A straight mount gives a 50-50, a sideways mount gives a boardslide and a fallen trunk gives a log ride. A timed Space pop near the end adds to the chain.

Land on open snow with your skis lined up forward or switch, and they absorb a drop of any height. If snow or a rail cuts a flip short, the skier squares up and only completed tricks score. Touching down sideways on snow still causes a wipeout.

Gates, deliberate jumps, landed tricks and grinds add to an unbanked chain. Every two links increase its multiplier, up to **×5**. A clean snow landing, a 3.5-second gap between actions or the finish banks the chain. A missed gate adds two seconds and loses the chain. A crash also loses it. Close shaves earn a small flat award. Banked trick and grind points charge turbo. Press Shift to spend a full meter.

The dial reads about **82 km/h cruising**, **166 km/h tucked** and **205 km/h in a turbo tuck** on open snow. The lens opens with speed and paper strips stream around the edges. The finish sheet shows sector times, time bonus, score, best trick, combo and grade. Finishing under the four-minute par earns 200 points per second. S requires 85,000 points, 90% of the gates, 190 seconds or faster, at most two crashes and at least 2,500 trick or grind points banked in a single chain.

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
node scripts/shots-v160.mjs              # five 1280×720 release stills in agent-logs/shots-v1.6.0/
node scripts/shots.mjs <outdir> [WxH] [query] [groups]   # review stills of dist/ (title, carve, turbo, near miss, air, crash, finish...); checks the view and the HUD layout on each
node scripts/perf.mjs                   # frame rate, draw calls and triangles of dist/ under software GL
```

The earlier `scripts/run-check.mjs` is a historical verifier for v1.4. Use `verify-play.mjs` for this release.

URL options: `?test=1` (QA positioning and capture controls, isolated from record saves, starts on run 1 unless overridden), `?run=1|2|3` (which run),
`?light=morning|golden|snowfall` and `?seed=N` (override a run's light or course), `?mobile=1` (touch buttons),
`?q=low` or `?low=1` (no MSAA, smaller shadow map), `?art=0` (none of the printed art) or `?art=range,poster` (only those pieces: range, banner,
kraft, linen, pine, poster; for A/B stills).

## Layout

- `src/game/` pure logic with tests: `course.js` (course generation, terrain, the meander of each run), `runs.js`
  (the three runs), `physics.js` (skier motion, grinds, flips, spins and grabs), `game.js` (phases, gates, combo banking,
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
