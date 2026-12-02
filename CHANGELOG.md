# Changelog

All notable changes to Paper Ski are recorded here.

## [1.3.0] - 2026-12-02
- **Three runs to choose from.** Pick Morning Glory for crisp morning light, Golden Gulch for five ramps under a low sun, or Flake Falls for a tighter piste in paper snowfall. Each course tracks your highest score and fastest finish separately. Choose with Left / Right, 1–3, or a tap. Press Esc to return to the title.
- **Big air looks big.** Off a ramp the camera hangs back for a moment, then flies just behind your skis and tips up: you are in the upper middle of the screen against the mountains and the sky, with the course far below. The landing knocks the camera down for a beat and throws a bold ring of paper across the snow, bigger the longer you flew.
- **Grabs.** In the air, hold Up for a MUTE GRAB or Down for a TAIL GRAB (the same keys as tuck and brake). Each pays 200 points times your combo, links the combo and adds turbo, and they stack with spins.
- **Close shaves are part of the course now.** Between the gates a pine or rock stands just beside the racing line, with a partner further out. Stay on the line and you are safe; lean in for a NEAR MISS (a wider 1.8 m window, a bigger card, a whip-past sound, the pine rocking in your wake); go through the gap for two in a row and it is THREADED! for double points.
- **Turbo you will actually use.** When the meter fills, a red "TURBO!" card is slapped on the gauge with a burning fuse: press Up to fire it, or leave it and it fires by itself after two seconds. (The old prompt was never visible.)
- **No more white-out when turbo fires.** The full-screen flash is gone. Turbo now fires with a starburst of white and yellow paper shards round the edge of the screen that fly outward in a blink; the middle of the screen is never covered.
- **A clear view of the skier.** The game checks the edges of nearby props as you approach. Both cards of a crossed pine fold flat, rocks press down, and safety nets and lift towers fold away from the piste.
- **A crafted skier.** A knitted sweater with a snowflake band, a race bib with your run's number on the back, striped trousers with score lines at the knees, goggles with a strap, a red crest on the helmet and printed skis.
- **Livelier snow.** Cooler, deeper blue-lilac valley folds, higher-contrast flecks and four-point sparkles; rocks are capped with paper snow.
- **A tidier HUD.** Callout cards fold into place above the course. The combo tag reserves space for its multiplier, and the points strip stays inside the right gutter. Combo callouts use the big card when the multiplier reaches x3 or higher.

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
