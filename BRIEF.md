# Paper Ski — product brief (the builder reads this every round)

A handmade **papercraft** downhill skiing game in three.js (Vite, ES modules, `three@0.187.0` from npm; no CDN, must run offline).

## Look
- Pop-up papercraft diorama: folded white/cream cardstock alpine slope with fold creases and paper fibre, cut-paper pine
  trees (crossed-plane cards, 3 greens), folded paper slalom gates (blue/red flags), folded-cardstock ski-jump ramps,
  moguls, alpine chalets, a ski lift with string cable, bunting flags, layered paper mountain ridges in the distance.
- Hero: a folded origami/cardstock skier (faceted paper body, scarf strip, paper skis and poles) with a cut-paper snow-spray
  fan when carving, paper confetti on landing. Props pop up on hinges (springy overshoot) as the skier approaches.
- Dead-matte paper, soft coloured shadows (lilac-blue on snow), warm key light from the side.
- **NO BLUR. Absolutely no tilt-shift / depth-of-field / vignette / bokeh / top-or-bottom blur bands.** Whole frame crisp.
  If you use `PaperPost`/harness lens from `src/papercraft/lib/paperkit-3d.js`, pass `maxBlur: 0, vignette: 0, chroma: 0`
  (exactly like Tabletop Racer papercraft v3.6.0, see `reference/racer-main.js.txt` line ~67). Never add any other blur pass.
- Draft concept art lives in `concept/`: `01-carving-hero.png`, `02-ski-jump-air.png`, `03-hud-finish.png` (ChatGPT image drafts) and `crayon-design.png` (Crayon visual concept plan, "Paper Peak Rally"; readable transcription in `concept/crayon-plan.md` — use its palette, pieces, HUD and feel ideas). Match the mood and craft, don't copy pixels.

## Ashe's creative direction (pinned — overrides any "realistic" instinct)
**Pure handmade papercraft only: no ThreeJS Assets packs, no GLB/GLTF models, no downloaded textures; build every asset in code.** Read `agent-logs/ashe-direction.md` every round (persistent copy below). **Burnout Revenge meets NFL Blitz — more Blitz
than Madden.** Heavily gamified arcade: explosive big air off ramps, turbo/boost meter charged by chaining gates and close
shaves, chunky pop-up callouts ("NEAR MISS!", "GATE SMASH!", "BIG AIR!", "COMBO x3"), combo multipliers, snappy speed FOV
kick + crisp cut-paper rush lines (still ZERO blur of any kind), juicy landing shockwaves and cut-paper snow bursts, small
screen shake, chunky bold stylised papercraft, punchy synthesized arcade SFX. Keep the five core controls simple.

## Reuse
- `src/papercraft/lib/` (paperkit-3d.js, paper-motion.js, paper-sound.js, paper-life.js...) and `src/harness.js` are the proven
  papercraft kit from Tabletop Racer. The papercraft skill is in `.claude/skills/papercraft` — use it. Import pieces you need;
  you may adapt the harness for a long downhill course (the racer used it for a flat table).
- Keep load time small on software GL (headless Chrome + SwiftShader): verification waits at most ~60 s for `ready`.

## Controls (must all work)
| Key | Action |
|---|---|
| Left / Right, A / D | steer / carve |
| Up, W | tuck: go faster |
| Down, S | snowplow: brake / slow down |
| Space | jump (bigger air + bonus points off ramps/moguls) |
| Enter or Space on title | start run; R restart; M mute |
Mobile: clean on-screen touch buttons (left/right/tuck/brake/jump) when touch is detected or `?mobile=1`.

## Gameplay v1
Title card → countdown → a downhill run (~60–90 s) with slalom gates (pass between the flags: +points; miss: time penalty),
trees/rocks to avoid (crash = tumble + short recovery), jump ramps, moguls, a FINISH banner. Paper-card HUD: time, speed,
gates passed/missed, score. Finish sheet with time, score, best (localStorage).

## Camera (Ashe's explicit requirement)
- **Mario Kart-style chase camera directly behind the skier**, a little above, looking down the slope past the skier
  (skier in the lower-middle third of the frame, course ahead visible).
- It mostly follows the skier, with a **small natural left/right wiggle/sway when carving** (spring-damped lag/lean on
  steering, a few degrees of roll/yaw swing, settling back behind when you go straight). Not rigidly locked, never seasick.
- In the air it stays behind and rises slightly; on crash it holds then eases back. Still strictly NO blur anywhere.

## Test hook contract (scripts/verify-play.mjs depends on this — keep it stable)
`window.__game` must exist and expose:
- `ready` (bool, true once the first frame is rendered and the title is shown)
- `state()` → `{ phase: 'title'|'countdown'|'run'|'crashed'|'finished', x, z, speed, airborne, score, gatesPassed, gatesMissed,
  time, distance, courseLength, steer, tuck, brake }` (numbers; `distance` = metres travelled down the course)
- `lens()` → `{ maxBlur, vignette, blurPasses }` — must be `{ maxBlur: 0, vignette: 0, blurPasses: 0 }`
- `camera()` → `{ behind, height, lateral }`: metres the camera is UPHILL of the skier along the course (> 0),
  metres above the skier, and camera x minus skier x (sideways sway). Verification requires behind 3–25 and height 0.8–12
  at every sample, |lateral| > 0.05 at some point while carving (visible sway) but always < 5, and lateral back near 0
  (< 1.5) after ~1.5 s going straight.
- `debug.skipCountdown()` → immediately enter `run`
- `debug.teleport(distance)` → move the skier to that distance down the course (centred on the run, not crashed)
- `debug.nearestGate()` → distance of the next gate ahead; `debug.nearestRamp()` → distance of the next ramp ahead
- `debug.setInvincible(bool)` → ignore obstacle crashes (verification uses this so controls can be tested in isolation)
URL `?test=1` may disable random seeds (deterministic course) and the pop-up intro delay.

## Engineering rules
- Pure game logic (physics, course generation, gates, scoring) in plain modules with Vitest tests (`src/**/*.test.js`).
- `npm test`, `npm run build`, `node scripts/verify-play.mjs <outdir>` must all pass. Don't edit `scripts/verify-play.mjs`
  or `scripts/overnight-loop.sh` (you may suggest changes in your summary).
- Never touch `agent-logs/` contents except writing your round notes where asked. Don't commit; the loop commits.
- Shared machine: run at most one build/test/browser at a time; stop any dev servers you start.
