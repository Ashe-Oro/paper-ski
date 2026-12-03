# Changelog

All notable changes to Paper Ski are recorded here.

## [1.7.0] - 2026-12-02

- Jumps are half as high. Every launch (tap, charge, kicker pop, rail pop, lip roll-off) leaves with about 71% of its old vertical speed, so it also stays up about 71% as long. A tapped hop peaks near 0.65 m and a full charge near 1 m. Spin and flip rates, the grab hold, the big-air mark (now 1.06 seconds) and air-time points are scaled to match, so a jump fits the same tricks and pays the same points as before. Rail decks are half as high and every one is still below a tapped hop. A 1 m rock can no longer be cleared from flat snow.
- Landings follow the skis. Straight and switch landings absorb any drop at any speed. Within 69 degrees of straight or switch is landable, and a spin let go inside that angle is trimmed square in the last fifth of a second. The trim no longer rescues anything else: skis let go broadside, or a spin held into the snow that arrives sideways, is a BAD LANDING. In 1.6.0 the last 0.3 seconds squared up every spin, so that wipeout could not happen. A flip more than 60 degrees from upright still bails.
- Only an action worth 50 points or more links a combo. A flat Space hop, and tricks at its 4% rate, add a few points and never raise the multiplier. The chain window is 5.5 seconds, up from 3.5, which covers the longest gate gap (190 m) in a tuck. Rolling off a lip without a pop neither links nor banks, so a clean tuck through every gate is a single chain. A landed deliberate jump, 5.5 seconds without a link, or the finish banks it. Crashes and missed gates still lose it.
- Rails catch a jumped, descending skier within 1.5 m of the deck, up from 0.78 m. Skiing past on the snow still never grinds. The sector card flags a rail that is close ahead and lined up, and the first two also get a hint. On the rail each fresh Left or Right press switches between riding along it and sliding across it. The first three switches on a rail pay 75 points and link.
- A crash is a bail of about a second and a half. The skier keeps 40% of their speed, cartwheels to a stop, lies on the snow and gets back up, then skis on from a crawl. Cause captions are unchanged. A missed gate now says which side you passed it on, for example MISSED GATE LEFT with +2.0s under it.
- The race clock is simulated time. It advances by the physics steps the game ran and by nothing else, so a slow or software-rendered frame plays slower without adding seconds to a run. Frames longer than a quarter of a second are capped and the remainder is dropped.
- A short tap of R, Esc or Backspace during a race shows "Hold R to restart" or "Hold Esc for menu" beside the clock. Holding for 0.6 seconds still acts. The title card lists Shift, hold R and hold Esc as keys, with a row for the rail controls.
- Regraded for the longer chains. S needs 150,000 points, A 90,000 and B 20,000, with the same gate shares. Each stamp has a crash cap of 2, 3 and 4. A needs 500 trick or grind points banked in one chain and S needs 2,500. S still needs 190 seconds or faster. A clean no-trick tuck scores about 75,000 and is a B. The nine-crash tuck-only run that earned a B in 1.6.0 scores about 8,400 and is a C. The freestyle test route earns S on all three mountains.
- The title card and the finish card own the screen. No clock, speed, score, callout or hint is drawn under them, and the gameplay HUD waits for a card to finish folding into the countdown. Entering play directly removes the card on that frame.
- Kicker approach chevrons are printed onto the folded snow and bend with it, including on the banked side lines where the old cards floated at an angle. The orange PARK flag is a quarter shorter and 4 m further out, so the lift cable passes above it. The key light's shadow box is 56 m across instead of 92 m, which makes a shadow texel 2.7 cm instead of 4.5 cm and sharpens the shadows of the legs and poles. Pines beyond the box keep their printed shadows.
- Normal play uses a fresh v1.7 record key for each seed. Added `scripts/shots-v170.mjs`, which captures twelve stills across all three runs and `?low=1`.

## [1.6.0] - 2026-12-02

- Space crouch-charges a jump. Release at the kicker lip or tap on the last panel for big air. Coasting produces a small hop. To grind, jump and descend onto a nearby rail. Pop off near the end for bonus points and speed.
- Aligned forward and switch landings absorb any drop on clear snow. Early snow or rail contact cancels an unfinished flip without trick credit. Landing a spin too far sideways on snow still causes a wipeout.
- Gates, grinds and deliberate tricks build a visible unbanked tally with a multiplier up to ×5. A clean landing, 3.5 seconds between actions, or the finish banks the chain. Crashes and missed gates lose it. Landed tricks and grinds charge the manual Shift turbo.
- Flat-hop tricks earn 4% of their usual value toward score and turbo. Kicker pops, rail tricks and flights of at least 1.5 seconds earn full value and a speed kick for a clean trick landing.
- Recalibrated the five-sector grades and set par to four minutes. The time bonus pays 200 points per second under par. The S stamp also requires a fast finish, a large trick or grind bank and at most two crashes. The finish card shows the bonus.
- The results lock for 0.85 seconds, then Enter activates the focused button or replays by default. Hold R to restart, or Esc or Backspace to return to the menu. R starts the highlighted title card. Leaving the window pauses play.
- Added distance to the course strip, a jump-charge cue, specific crash causes and feedback for low flip attempts. Spin credit requires a full turn in one direction. The finish stripe and trigger share a 32 m span.
- Pulled speed shards toward the frame edges and lowered grind sparks behind the bindings. The original printed art and crisp full-frame renderer carry through all five sectors.
- QA runs have isolated records. Normal play uses a fresh v1.6 record key for each seed. Added the `?low=1` quality alias and keyboard-driven verification and release captures.

## [1.5.0] - 2026-12-02

- Extended all three descents from 1,680 m to 6,720 m. Four timed checkpoints connect Summit Ridge, Timberline Forest, Midmountain Park, Switchback Village and Final Schuss. The finish card prints all five splits. Each full-length run starts its own record book.
- Added folded kickers, quarter-hips, cliff drops, box rails, fallen logs, fence rails and bridge railings on the racing line and side lines. Approach a rail to snap into a grind. Ride it out or pop early with Space for a burst of speed and paper sparks.
- Link spins, Q flips, E grabs, grinds and near misses for up to ×5 points. Clean trick landings and close calls give immediate speed boosts. Touch controls change in the air and on rails.
- Up/W now surges to about 166 arcade km/h, with a turbo tuck around 205. The chase lens opens with speed, crisp edge strips stream faster, and the wind and rail scrape follow the skier. The original printed art remains in use throughout.
- Batched park geometry, lift cables and bunting by course stretch and limited the snow draw range around the skier. Added keyboard play checks and five deterministic 1280×720 release captures.
- Normalized custom course seeds. Air tricks must land by the finish line to count. Popping off a rail and wiping out now counts as a single grind.

## [1.4.0] - 2026-12-02
- **Gates are the spine of the run.** Clean gates in a row are counted on the combo tag ("GATE x5 · STREAK") and on every gate's points chip. Miss one while a multiplier is running and a red COMBO BROKEN card slams in, the combo tag goes red and reads BROKEN, and you hear a clack and a thud. The finish stamp uses the course’s gate count, with 90%, 80% and 70% cutoffs for S, A and B. The finish card shows the next gate target.
- **Records are only records when they beat one.** The NEW BEST SCORE / NEW FASTEST TIME / NEW RECORDS ribbon flies only when a run beats an earlier record on that course. A first run that earns a B or better on merit gets a FIRST RUN ON THE BOARD! ribbon instead; a first run stamped C, or one the missed gates held down, gets none.
- **GATE SMASH is a real pole clip.** Brush a pole on the inside of the gap and it snaps flat in a burst of long paper splinters, with a crack, a jolt of the camera and 100 bonus points times your combo. The gate magnet now eases you only as far as the pole, so a gate it saves for you is a smash.
- **Nothing lies across the bottom of the screen after a gate.** Each gate is now two halves on their own poles. As you come through they swing open like doors and fold away under the snow; the big red and cream arch no longer sweeps under the camera.
- **The TURBO! prompt sits above the gauge**, with clear air between them, so the gauge and its label stay readable. It is a low strip just under the skis, and the in-air hint stacks above it.
- **Big air shows where you will land.** The camera no longer pulls in on a flying skier: it holds about 7 m behind and a little above the skis. You fly in the upper middle of the screen at about a fifth of its height, with the racing line and the next gate in plain view below you. Up the face of a ramp the camera now rides close behind you, so the launch throws you up the screen.
- **The same camera on a slow machine.** The chase camera now moves in step with the skier instead of with the frame rate, so the landing knock always hits on the moment you touch down and the camera feels the same on a slow laptop as on a fast one.
- **No giant paper across the lens.** Confetti and shards are never drawn within 2.6 m of the camera and never look bigger than a thumbnail. The shards of the landing ring that the camera rushes past stay lying flat on the snow, so they no longer stand up as spikes across the bottom of the screen.
- **Rush lines are paper streaks.** Tapered slivers of cut card with an ink edge and one end cut on the slant fly out from the vanishing point round the outside of the screen; the middle (and the strip under your skis) stays clear. Cruising there are a few short off-white ones with a slate edge, so even against the sky they read as cut paper, not scratches; in a tuck they turn cream with a dark edge; in turbo they are orange and yellow, longer and fatter.
- **More print on the snow.** Groomer corduroy runs down the fall line, a stencilled blue dash joins the racing-line chevrons, long lilac pine shadows fall across the piste edges (further than the live shadows reach), and the folds of the sheet step more clearly in value. All of it bends over every crease of the slope.
- **Layered paper skies.** Every run has three more sheets of sky paper cut along long wavy edges up from the horizon; Golden Gulch goes from deep orange overhead to pale gold behind the mountains.
- **Printed art.** A key-art poster is taped beside the title card (above it on a phone held upright, where it carries the title), the far mountains are a range of folded origami peaks (rose at golden hour, hazy in the snow), the FINISH arch carries a printed race banner, and the pines, ramps and snow show real watercolour, kraft and linen paper grain. The art is about 0.3 MB and the game runs without it if it cannot load.
- **Finish card.** The skier parks in the clear space right of the card (the card waits a third of a second for the camera to get there); the Tricks row names your best trick ("720 MUTE + TAIL GRAB"); the Gates row shows your best streak.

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
- **A longer run** (1.7 km, four ramps and four mogul fields) to match the speed: about a minute flat out.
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
