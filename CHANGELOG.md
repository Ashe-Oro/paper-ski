# Changelog

All notable changes to Paper Ski are recorded here.

## [1.1.0] - 2026-12-02
- The chase camera rises with jumps and swings clear of the skier during a tumble.
- White cardstock snow shows broad lilac folds, continuous ski tracks and bigger paper spray on fast carves. Quick edge changes bite into the snow and briefly scrub speed.
- Folded kraft ramps send you higher. Hold Left or Right in the air to cross your skis and spin for bonus points, then land in a burst of paper confetti.
- Clean gate passes flash `GATE +100` and flex the flags. Brush a flag for a gate smash, and chain passes to build your combo and charge turbo.
- Arcade audio adds a speed-sensitive carve hiss, gate clacks, turbo roar, landing thumps, callout stings and countdown beeps. Press M to mute.

## [1.0.0] - 2026-12-01
First playable version.
- A ~1.3 km seeded downhill course: 18 slalom gates (red / blue, +100 with a streak bonus, a miss adds 2 s), four jump
  ramps, three mogul fields, on-piste pines and rocks to avoid, a forest edge, chalets, a ski lift with travelling
  chairs, bunting, crowds, START and FINISH banners, layered paper mountain ridges, clouds and a paper sun.
- Folded-cardstock skier with carve lean, tuck, snowplough, air and tumble poses, a scarf, a cut-paper spray fan,
  carved lines on the snow and paper confetti on landings.
- Every prop lies flat and pops up on a hinge with a springy overshoot as the skier approaches.
- Mario Kart-style chase camera: behind and above the skier, spring-damped sideways lag, a few degrees of yaw and
  roll while carving, rises a little in the air, holds on a crash. No blur, tilt-shift or vignette (no post chain).
- Controls: arrows / WASD, Space to jump, Enter / Space to start, R restart, M mute; touch buttons on mobile.
- Paper-card HUD (time, speed, gates, score), title card, countdown cards, toasts, finish sheet with best run
  (localStorage).
- Arcade layer (Ashe's pinned direction, first slice): combo multiplier (up to x5, broken by a miss or a crash), a turbo
  meter filled by gates, near misses and air that fires on a tuck (or Shift) for a burst of speed with an FOV kick and
  crisp cut-paper rush lines, chunky callouts (NEAR MISS!, GATE SMASH!, BIG AIR!, COMBO xN, TURBO!), a flag that is
  knocked flat and springs back on a gate smash, bigger ramp air with a 360 on popped jumps, landing shockwave shards,
  a small screen shake, and synthesized arcade SFX (thump, clack, sting, roar, whoosh) on top of the paper flaps.
- `window.__game` test hook, Vitest tests for course, physics, rules and camera, `scripts/shots.mjs` review stills.

## [0.1.0]
- Project scaffold: Vite + three.js + Vitest + Playwright; papercraft kit (paperkit-3d, harness) reused from Tabletop Racer papercraft v3.6.0 with the lens blur and vignette off.
