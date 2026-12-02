# Changelog

All notable changes to Paper Ski are recorded here.

## [1.2.0] - 2026-12-02
- **Callouts you can read.** One big cut-paper card at a time slams in near the top of the screen (GATE SMASH!, NEAR MISS!, BIG AIR!, 720!, TURBO!, COMBO x3, CRASH!) and folds away in under a second. Points and combo steps go to a small strip under the score, so the course ahead stays clear. Every card's lettering is high contrast (the old blue-on-blue COMBO card is gone).
- **Nothing blocks the view.** Any tree, pennant or marker the camera would fly through slaps flat on its hinge as you pass. Gates fold flat, away down the hill, the moment you go through (or past) them.
- **One gate design, and it is fair.** Every gate is two tall striped poles with a pennant arch and a fat chevron on the snow, red and blue in turn. The gap is a third wider, a trail of small paper chevrons in the next gate's colour marks the racing line, a light magnet eases you into the gap if you are about to clip a pole (it never fights your steering), and an arrow card points the way when the next gate is off screen.
- **Much faster.** Cruising reads about 80 km/h, a tuck about 115, turbo about 145, and you are up to speed in a couple of seconds. Turbo fires with a white paper flash, a kick of the lens and a shake; the rush strips double in number and length at speed and turn orange and yellow in turbo. Big landings throw shockwave rings of paper shards sized by your air time. Trick air now flies straight, so spinning no longer drags you off the next gate.
- **A longer run** (1.7 km, 21 gates, four ramps, four mogul fields) to match the speed: about a minute flat out.
- **More craft in the snow.** Scored fold lines on every fold of the sheet (deep lilac in the valleys, scuffed white on the ridges), cut-paper snow drifts, sparkle flecks, orange accordion-fold safety net and striped marker poles along the piste, moguls shaded as folded card.
- **Crashes hit harder.** A beat of slow motion, a red-and-yellow CRASH! card, skis and poles flying as big paper shards.
- **A finish card that reads like an arcade results screen.** Time, Gates, Biggest Air, Best Spin, Best Combo and Near Misses flip in one row at a time, the score counts up, and a grade (S, A, B or C) is stamped on with a thump.
- In the air the camera now moves in on the skier instead of pulling back.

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
