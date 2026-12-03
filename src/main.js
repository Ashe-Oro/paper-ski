// Paper Ski: wiring. Renderer, lights, the fixed-step run, the chase camera, input, sound, the test hook.
// NO post chain at all: no tilt-shift, no depth of field, no vignette, no bloom. The whole frame is crisp.
import * as THREE from 'three';
import { paperLights, fitShadow } from './papercraft/lib/paperkit-3d.js';
import { PaperSound } from './papercraft/lib/paper-sound.js';
import { generateCourse, setCourseShape, baseY, centreX, rng } from './game/course.js';
import { createGame } from './game/game.js';
import { VERSION } from './version.js';
import { createChaseCam, stepChaseCam, nudgeChaseCam, landChaseCam, CAM } from './game/chasecam.js';
import { RUNS, pickRun, nextRun, bestKey, parseBest, lowQuality } from './game/runs.js';
import { captureGameKey, createJumpInput, createRunControls, createSkiInput, createSimClock, holdHint } from './game/run-controls.js';
import { themeFor } from './themes.js';
import { buildSnowfall } from './snowfall.js';
import { buildWorld, COL } from './world.js';
import { buildSkier } from './skier.js';
import { createHUD } from './hud.js';
import { createMobile, isMobile } from './mobile.js';
import { createArcadeSfx, EVENT_SOUNDS } from './arcade-sfx.js';
import { calloutFor } from './callouts.js';
import { kmh, AIR_SCALE } from './game/physics.js';
import { loadArt, ART_FILES, POSTER } from './art.js';

const params = new URLSearchParams(location.search);
// Ashe's printed art (art.js): fetched while the renderer starts, waited for just before the world is folded (the
// world prints it into its cards). A file that fails or is slow is left out; the game runs the same without it.
// ?art=0 leaves it all out, ?art=range,poster uses only those (A/B review stills).
const ART_PICK = params.get('art'), artOn = (k) => ART_PICK == null || (ART_PICK !== '0' && ART_PICK.split(',').includes(k));
const artLoading = loadArt({ files: Object.fromEntries(Object.entries(ART_FILES).filter(([k]) => artOn(k))) });
const TEST = params.get('test') === '1';
// the run: one of three (its own course, meander and light), picked on the title card and remembered; ?run= / ?seed= / ?light= override
const stored = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const RUN = pickRun(params, Number(stored('paper-ski-run')) || null);
const seed = RUN.seed, theme = themeFor(RUN.light);
const BEST_KEY = bestKey(seed);
setCourseShape(RUN.shape);
const LENS = Object.freeze({ maxBlur: 0, vignette: 0, blurPasses: 0 });   // the brief's no-blur contract: there is no lens pass to blur with
// The key light's shadow box, tight round the skier: 56 m across (92 m in v1.6), so one shadow texel is 2.7 cm on the
// snow (4.5 cm before; 5.5 cm against 9 cm on ?low=1). A 3.5 cm ski pole and the edges of the legs now span whole
// texels: their cast shadows are as sharp as the cut card, with no stair-steps. The box is centred a little down the
// hill (the skier is 16 m inside its back edge); pines further out keep the long shadows printed on the snow.
const SHADOW = Object.freeze({ extent: 28, ahead: 12, normalBias: 0.035 });

// ---- renderer, scene, light ----------------------------------------------------------------------------------------
const canvas = document.getElementById('game');
let LOW = lowQuality(params);   // ?q=low: no MSAA, a smaller shadow map, 1x pixels (slow or software GPUs)
const lowContext = { antialias: false };
const preferredContext = LOW ? lowContext : { antialias: true, powerPreference: 'high-performance' };
let gl = canvas.getContext('webgl2', preferredContext);
if (!gl && !LOW) {
  LOW = true;
  gl = canvas.getContext('webgl2', lowContext);
}
if (!gl) {
  // Give the browser a chance to restart its GPU process after a failed context request.
  await new Promise((resolve) => setTimeout(resolve, 250));
  gl = canvas.getContext('webgl2', lowContext);
}
if (!gl) {
  const loading = document.getElementById('loading');
  loading.textContent = 'Paper Ski needs WebGL 2. Try reloading with graphics acceleration enabled.';
  throw new Error('Paper Ski could not create a WebGL 2 context.');
}
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
renderer.setPixelRatio(LOW ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(theme.sky);
const camera = new THREE.PerspectiveCamera(CAM.fov, 16 / 9, 0.5, 3200);
const lights = paperLights(scene, { key: theme.key, keyIntensity: theme.keyIntensity, keyDir: theme.keyDir, fill: theme.fill, fillIntensity: theme.fillIntensity, fillDir: [0.45, 0.5, 1.0],
  sky: theme.bounceSky, ground: theme.bounceGround, skyIntensity: theme.bounce, shadowExtent: SHADOW.extent, mapSize: LOW ? 1024 : 2048, distance: 130 });
lights.key.shadow.bias = -0.0005; lights.key.shadow.normalBias = SHADOW.normalBias;

const course = generateCourse(seed);
const sfx = new PaperSound({ spacing: 0.28, spacingJitter: 0.1, falloff: 60 });
let muted = false;
const flap = (o) => { try { sfx.flap(o); } catch { /* audio is optional */ } };
const arcade = createArcadeSfx(() => sfx.ctx, () => sfx.chain?.bus || null);   // through the kit's chain: one master, one mute
const art = await artLoading;
const world = buildWorld({ renderer, scene, course, test: TEST, theme, art, onFlap: (it) => flap({ size: it.size, up: true, pan: Math.max(-1, Math.min(1, (it.x - game.skier.x) / 20)), distance: Math.max(0, it.d - game.skier.d) * 0.4 }) });
const skier = buildSkier({ scene, paper: world.paper, bib: RUN.id });
const snowfall = theme.flakes ? buildSnowfall({ scene, count: theme.flakes, rnd: rng(seed * 31 + 7) }) : null;

const game = createGame(course, { best: parseBest(stored(BEST_KEY)), testMode: TEST });
const cam = createChaseCam();
const mobileOn = isMobile(params);
if (mobileOn) document.body.classList.add('touch');
let sheetUrl = ''; try { sheetUrl = world.paper.sheet.toDataURL('image/png'); } catch { /* plain cards */ }
const hud = createHUD({ sheetUrl, poster: artOn('poster') ? POSTER : '', mobile: mobileOn, onPickRun: (id) => pickCard(id), onBack: () => navigate('Escape'), onReplay: () => navigate('Replay'), onResume: () => resume(), onTurbo: () => queueTurbo(), onStamp: (grade) => { arcade.thump(grade === 'S' ? 1.4 : 1.1); if (grade === 'S' || grade === 'A') arcade.sting(grade === 'S' ? 4 : 3); flap({ size: 0.6, up: false }); shake = Math.max(shake, 0.1); } });

// ---- input ---------------------------------------------------------------------------------------------------------
const held = new Set(), skiInput = createSkiInput(held);
const controls = createRunControls(), jumpInput = createJumpInput();
let paused = false, flipQueued = false, turboQueued = false;
function clearJump() {
  jumpInput.cancel(game.skier); mobile?.clear('jump');
}
function clearInput() {
  skiInput.clear(); controls.cancel(); mobile?.clear();
  jumpInput.cancel(game.skier); flipQueued = turboQueued = false;
}
function queueTurbo() { if (!paused && game.phase === 'run') turboQueued = true; }
let simTime = 0, lastGateT = -9;
function startRun() {
  lastGateT = -9;
  clearInput();
  game.start(); skier.reset(); world.resetPops(0, simTime, false); Object.assign(cam, createChaseCam()); slowT = 0;
  onEvent({ type: 'count', n: 3 });
}
// ---- the run-select row on the title card: Left / Right (or 1-3, or a tap) picks, Enter / Space skis it. A different
// run is a different mountain: the page reloads with it and goes straight to the countdown.
let picked = RUN.id;
const showRuns = () => hud.runs(RUNS.map((r) => ({ id: r.id, name: r.name, blurb: r.blurb, light: r.light, best: r.id === RUN.id && game.best ? game.best : parseBest(stored(bestKey(r.seed))) })), picked);
function pickCard(id) { if (game.phase !== 'title' || !RUNS.some((r) => r.id === id)) return; if (id !== picked) { picked = id; showRuns(); flap({ size: 0.4, up: true }); arcade.clack(0.5); } }
function loadRun(id) {
  if (!TEST) store('paper-ski-run', String(id));
  const q = new URLSearchParams(location.search); q.set('run', String(id)); q.set('go', '1'); q.delete('seed'); q.delete('light');
  document.body.insertAdjacentHTML('beforeend', '<div id="loading">FOLDING THE MOUNTAIN…</div>');
  location.search = q.toString();
}
function toTitle() {
  if (game.phase === 'title') return;
  clearInput(); game.toTitle(); skier.reset(); world.resetPops(0, simTime, false); Object.assign(cam, createChaseCam()); slowT = 0; picked = RUN.id; showRuns();
}
function applyNavigation(action) {
  const hint = holdHint(action);   // a short tap of R / Esc in the race: say that it has to be held
  if (hint) { hud.toast(hint); arcade.clack(0.4); return; }
  if (action === 'menu') toTitle();
  else if (action === 'restart') startRun();
  else if (action === 'start') {
    if (game.phase === 'title' && picked !== RUN.id) loadRun(picked);
    else { if (!TEST) store('paper-ski-run', String(RUN.id)); startRun(); }
  }
}
function navigate(key) {
  applyNavigation(controls.press(key, game.phase, performance.now()));
}
function pause() {
  clearInput();
  if (!['countdown', 'run', 'crashed'].includes(game.phase)) return;
  paused = true; simClock.reset(); hud.paused(true);
  arcade.update({ active: false });
}
function resume() {
  if (!paused || document.hidden) return;
  clearInput(); paused = false; last = performance.now(); hud.paused(false);
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  try { sfx.unlock(); } catch { /* audio is optional */ }
  if (!captureGameKey(e, game.phase)) return;
  if (paused) { if (e.code === 'Enter') resume(); return; }
  if (game.phase === 'finished') { navigate(e.code); return; }
  if (game.phase === 'title' && ['Enter', 'Space', 'KeyR'].includes(e.code)) { navigate(e.code); return; }
  skiInput.press(e.code, game.phase === 'run' && game.skier.airborne);
  if (e.code === 'Space' && game.phase === 'run') jumpInput.press('keyboard');
  else if (e.code === 'KeyQ' && game.phase === 'run') flipQueued = true;
  else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') queueTurbo();
  else if (['KeyR', 'Escape', 'Backspace'].includes(e.code)) navigate(e.code);
  else if (game.phase === 'title' && (e.code === 'ArrowLeft' || e.code === 'KeyA')) pickCard(nextRun(picked, -1));
  else if (game.phase === 'title' && (e.code === 'ArrowRight' || e.code === 'KeyD')) pickCard(nextRun(picked, 1));
  else if (game.phase === 'title' && /^(Digit|Numpad)[1-3]$/.test(e.code)) pickCard(Number(e.code.slice(-1)));
  else if (e.code === 'KeyM') { muted = !muted; sfx.setMuted(muted); arcade.setMuted(muted); hud.muted(muted); }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') jumpInput.release('keyboard');
  skiInput.release(e.code);
  applyNavigation(controls.release(e.code, game.phase, performance.now()));
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
const mobile = mobileOn ? createMobile({
  held, airborne: () => game.skier.airborne,
  onFlip: () => { if (!paused && game.phase === 'run') flipQueued = true; },
  onJump: () => { if (!paused && game.phase === 'run') jumpInput.press('touch'); },
  onRelease: () => jumpInput.release('touch'),
  onCancel: () => jumpInput.cancel(game.skier, 'touch'),
}) : null;
addEventListener('pointerdown', (e) => {
  try { sfx.unlock(); } catch { /* audio is optional */ }
  if (game.phase === 'title' && !e.target.closest('button')) navigate('Tap');
});

// ---- events from the run ------------------------------------------------------------------------------------------
const fx = rng(99);
const CONFETTI = [COL.red, COL.blue, COL.yellow, '#f3ead6', '#4b8a43', '#e9853a'];
const effectVelocity = new THREE.Vector3(), effectOrigin = new THREE.Vector3();
let shake = 0, asideK = 1;
// Rush lines: PAPER STREAKS, never scratches. Each is a tapered sliver of cut card (a cream fill inside a thin ink
// edge, one end cut on the slant) lying on the lens, radiating from the vanishing point of the run and streaming
// outward. They live in the outer band of the frame only: an ellipse round the vanishing point, half the frame wide
// and half its height, is never entered (the skier and the course ahead stay clear). Cruising there are a few short
// stubby ones (off-white card inside a slate-ink edge, so even against a plain sky they read as a cut piece of paper and
// never as a scratch on the screen); only a tuck or the turbo saturates them: cream with a dark ink edge in a tuck,
// orange and yellow, longer and fatter in turbo. One instanced mesh on the camera; no blur of any kind.
scene.add(camera);
const RUSH = { n: 38, from: 15.5, full: 24, fast: 18.5, clear: 0.74, vy: 0.08, foot: 0.52 };   // m/s: first strips, all of them, the 80 km/h mark; the clear ellipse (share of the half frame); the vanishing point (half-heights above centre)
const rush = [];
let rushEdge = null;
const rushMesh = (() => {
  const a = new THREE.BufferGeometry();
  // x runs out from the point (0) to the fat cut end (1), y across. First the ink sliver, then the fill laid on it.
  const INK = [[0, 0], [1.022, -0.69], [0.962, 0.69]], FILL = [[0.07, 0], [1, -0.5], [0.945, 0.5]];
  a.setAttribute('position', new THREE.Float32BufferAttribute([...INK, ...FILL].flatMap(([x, y]) => [x, y, 0]), 3));
  rushEdge = new THREE.Float32BufferAttribute([0.3, 0.24, 0.22, 0.3, 0.24, 0.22, 0.3, 0.24, 0.22, 1, 1, 1, 1, 1, 1, 1, 1, 1], 3);
  a.setAttribute('color', rushEdge);
  const im = new THREE.InstancedMesh(a, new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false }), RUSH.n);
  im.frustumCulled = false; im.count = 0; im.userData.noOcclude = true; im.renderOrder = 900; im.position.z = -1; im.name = 'rush';
  const inks = { white: new THREE.Color('#f7f3ea'), lilac: new THREE.Color('#e3e6f6'), cream: new THREE.Color('#fff0c4'), paper: new THREE.Color('#fff8e6'), orange: new THREE.Color('#ff8a1f'), yellow: new THREE.Color('#ffd23f') };
  for (let i = 0; i < RUSH.n; i++) {
    // golden-ratio spacing: any first few are spread round the frame. None point at the foot of the frame: the wedge
    // straight down from the vanishing point (the skier's tracks, the turbo gauge) is left out
    const ang = -Math.PI / 2 + RUSH.foot + ((i * 0.618034) % 1) * (Math.PI * 2 - 2 * RUSH.foot) + (fx() - 0.5) * 0.08;
    rush.push({ ang, cos: Math.cos(ang), sin: Math.sin(ang), u: fx(), rate: 0.75 + fx() * 0.7, k: i / RUSH.n, w: 0.02 + fx() * 0.018, len: 0.16 + fx() * 0.14,
      plain: i % 3 === 0 ? inks.lilac : inks.white, tuck: i % 3 === 0 ? inks.paper : inks.cream, hot: i % 3 === 0 ? inks.yellow : inks.orange });
    im.setColorAt(i, inks.white);
  }
  camera.add(im);
  return im;
})();
let rushShown = 0, rushHot = false, rushSat = 0, rushInner = 9;
const rushM = new THREE.Matrix4(), rushP = new THREE.Vector3(), rushS = new THREE.Vector3(), rushQ = new THREE.Quaternion(), ZAXIS = new THREE.Vector3(0, 0, 1);
const EDGE_PALE = [0.33, 0.37, 0.6], EDGE_INK = [0.3, 0.23, 0.2], EDGE_HOT = [0.5, 0.1, 0.06];
function updateRush(dt, s) {
  const turbo = s.turboT > 0, boost = s.boostT > 0;
  const run = game.phase === 'run', tucked = boost || turbo || (s.tuck && !s.airborne && s.speed > RUSH.fast);
  const fast = Math.min(1, Math.max(0, (s.speed - RUSH.fast) / 16));
  const density = turbo ? 1 : boost ? 0.8 : 0.22 + 0.6 * fast;
  const k = run ? Math.min(1, Math.max(0, (s.speed - RUSH.from) / (RUSH.full - RUSH.from))) * density : 0;
  rushSat += ((tucked ? 1 : 0) - rushSat) * (1 - Math.exp(-dt * 9));
  const sat = rushSat > 0.5, th = Math.tan((camera.fov * Math.PI) / 360), asp = camera.aspect;
  rushMesh.scale.set(th, th, 1);   // the mesh's own units are half-heights of the frame, whatever the lens is doing
  // the ink edge of every sliver: slate while cruising, dark ink in a tuck, deep red in turbo (one shared attribute)
  const edge = turbo ? EDGE_HOT : sat ? EDGE_INK : EDGE_PALE;
  if (rushEdge.array[0] !== Math.fround(edge[0])) { for (let i = 0; i < 3; i++) rushEdge.setXYZ(i, edge[0], edge[1], edge[2]); rushEdge.needsUpdate = true; }
  const flow = (0.5 + s.speed / 22) * dt, ex = RUSH.clear * asp, ey = RUSH.clear;
  let n = 0; rushInner = 9;
  for (const r of rush) {
    r.u = (r.u + r.rate * flow) % 1;   // wraps cleanly however long the frame was
    if (r.k >= k) continue;
    // from the rim of the clear ellipse out past the edge of the frame, faster and longer the further out it is
    const r1 = Math.min(asp / Math.max(1e-3, Math.abs(r.cos)), (1 - Math.sign(r.sin) * RUSH.vy) / Math.max(1e-3, Math.abs(r.sin))) * 1.02;
    // Leave only short tips in the upper corners and beside the horizon.
    const rim = r.sin > 0.2 || Math.abs(r.sin) < 0.28 ? 0.88 : 0.70;
    const r0 = Math.max(1 / Math.hypot(r.cos / ex, r.sin / ey), r1 * rim);
    const grow = Math.pow(r1 / r0, r.u), rad = r0 * grow;
    const L = r.len * (0.75 + 0.8 * grow) * (turbo ? 1.35 : sat ? 1.1 : 0.58) * (1 + 0.4 * fast), Wd = r.w * (0.7 + 0.5 * grow) * (turbo ? 1.3 : sat ? 1.05 : 0.8);
    rushM.compose(rushP.set(r.cos * rad, RUSH.vy + r.sin * rad, 0), rushQ.setFromAxisAngle(ZAXIS, r.ang), rushS.set(L, Wd, 1));
    rushMesh.setMatrixAt(n, rushM); rushMesh.setColorAt(n, turbo || (boost && n % 3 === 0) ? r.hot : sat ? r.tuck : r.plain); n++;
    rushInner = Math.min(rushInner, Math.hypot((r.cos * rad) / ex, (r.sin * rad) / ey));
  }
  rushMesh.count = rushShown = n; rushHot = turbo && n > 0;
  if (n) { rushMesh.instanceMatrix.needsUpdate = true; rushMesh.instanceColor.needsUpdate = true; }
}
let crashSide = 1, airHints = 0, grindHints = 0, slowT = 0, lastLanding = null, frozen = false, freezeIf = null, stepHook = null;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
/** Scale a sound to its event (how hard the landing was, which turn of the spin). */
const v16Air = (e) => e.airTime / AIR_SCALE;   // seconds of air on the v1.6 scale: the half-height jumps keep the same thumps, shakes and rings
const soundScale = (name, args, e) => (name === 'thump' ? [Math.min(1.4, 0.5 + v16Air(e) * 0.45)] : name === 'swish' ? [e.n] : name === 'scrape' ? [Math.min(1.2, game.skier.speed / 18)] : null);
function onEvent(e) {
  const s = game.skier;
  skiInput.onEvent(e);
  if (!(e.type === 'land' && v16Air(e) <= 0.5) && !(e.type === 'jump' && e.late)) arcade.event(e, soundScale);
  // Events arrive during physics, before the rendered skier has moved to this position.
  effectOrigin.set(s.x, world.groundY(s.x, s.d) + s.ground + s.air, -s.d);
  // the shout: one hero card in the middle (they queue), points and the combo in the strip under the score
  if ((e.type === 'gate' || e.type === 'crash') && e.bailed > 0) hud.comboLost();
  const call = calloutFor(e);
  if (call.hero) hud.hero(call.hero);
  for (const c of call.chips) hud.chip(c);
  if (e.type === 'count') { hud.count(e.n); flap({ size: 0.5, up: true }); }
  else if (e.type === 'go') { hud.count('GO'); flap({ size: 0.7, up: true }); }
  else if (e.type === 'gate') {
    lastGateT = game.runTime;
    world.passGate(e.gate, simTime, s.x);   // through it or past it: the two halves swing open and fold away
    hud.gate(e.passed);
    const ink = e.gate.color === 'blue' ? COL.blue : COL.red;
    if (e.passed) {
      effectVelocity.set(0, 0, -s.speed * 0.6);
      if (e.smash) {
        // the pole clip: the pole on that side snaps flat in a burst of paper splinters (long slivers of the pole's own
        // striped card, thrown on ahead and outward), the lens is jolted away from it
        shake = Math.max(shake, 0.2); cam.lateralV -= e.side * 1.2; cam.rollV -= e.side * 0.25;
        effectOrigin.x = e.gate.x + e.side * (e.gate.half + 0.3); effectOrigin.y += 1.4; effectVelocity.set(e.side * 3.5, 0, -s.speed * 0.95);
        skier.emit(effectOrigin, { count: 18, colors: [ink, ink, '#f6ecd2', '#f6ecd2', COL.kraft], speed: [1.5, 5.5], up: [1.5, 7], vel: effectVelocity, size: [1.1, 1.7], long: [2.5, 4.5], rnd: fx });
        skier.emit(effectOrigin, { count: 12, colors: [ink, '#f6ecd2', COL.yellow], speed: [1.5, 5], up: [2, 6], vel: effectVelocity, size: [1.2, 2.2], rnd: fx });
      } else skier.emit(effectOrigin, { count: 10, colors: [ink, '#f6ecd2'], speed: [1, 3.5], up: [2, 4.5], vel: effectVelocity, size: [1, 1.8], rnd: fx });
      flap({ size: 0.3, up: false });
    } else {
      // a miss: a harder knock when it broke a combo (the chain's links scatter: dark and red bits)
      flap({ size: e.broke ? 0.7 : 0.4, up: false }); shake = Math.max(shake, e.broke ? 0.22 : 0.06);
      if (e.broke) { effectOrigin.y += 1; effectVelocity.set(0, 0, -s.speed * 0.8); skier.emit(effectOrigin, { count: 16, colors: ['#4a2f1f', '#a81f18', '#a81f18', '#fff3c4'], speed: [1.5, 4.5], up: [1, 4], vel: effectVelocity, size: [1.2, 2.2], rnd: fx }); }
    }
  } else if (e.type === 'turbofull') { flap({ size: 0.5, up: true }); shake = Math.max(shake, 0.05); }
  else if (e.type === 'nearmiss') {
    // a close shave: the pine rocks in the wake, the camera is jolted away from it, a spray of its needles and snow
    world.wake(e.obstacle, simTime); shake = Math.max(shake, e.thread ? 0.2 : 0.13); cam.lateralV -= e.side * 1.5; cam.rollV -= e.side * 0.3;
    effectOrigin.x = s.x + e.side * 0.9; effectOrigin.y += 0.8; effectVelocity.set(-e.side * 2.5, 0, -s.speed * 0.75);
    skier.emit(effectOrigin, { count: e.thread ? 26 : 16, colors: e.obstacle.kind === 'tree' ? ['#2f6b45', '#9cbd3c', '#ffffff', COL.yellow] : ['#9aa0b4', '#ffffff', '#dfe4f6', COL.yellow], speed: [1, 4], up: [1.5, 4.5], vel: effectVelocity, size: [1.2, 2.3], rnd: fx });
  } else if (e.type === 'railswitch') {
    // a stance switch on the rail: a hop of sparks thrown the way the skis swung, a small knock of the lens
    skier.railKick(e.dir); shake = Math.max(shake, 0.07); cam.rollV += e.dir * 0.12;
    effectOrigin.y -= 0.05; effectVelocity.set(e.dir * 2.6, 0, -s.speed * 0.5);
    skier.emit(effectOrigin, { count: 12, colors: ['#ffd23f', '#e56536', '#fff1b8', '#fffaf2'], speed: [1.2, 3.2], up: [0.6, 2.2], vel: effectVelocity, size: [1, 1.6], long: [1.6, 3], rnd: fx });
  } else if (e.type === 'grind' || e.type === 'railpop') {
    if (e.type === 'grind' && grindHints < 2) { grindHints++; hud.hint(mobileOn ? '◀ ▶ SWITCH STANCE · JUMP POPS OFF' : 'A / D SWITCH STANCE · SPACE POPS OFF'); }
    effectOrigin.z += 0.8; effectOrigin.y -= 0.08;
    effectVelocity.set(0, 0, -s.speed * 0.38);
    skier.emit(effectOrigin, { count: e.type === 'grind' ? 10 : 14, colors: ['#ffd23f', '#e56536', '#fff1b8', '#fffaf2'], speed: [1.5, 3.4], up: [0.1, 1.2], vel: effectVelocity, size: [1, 1.6], long: [1.6, 3.2], rnd: fx });
  } else if (e.type === 'grab') {
    flap({ size: 0.35, up: true });
    effectVelocity.set(0, -1.5, -s.speed * 0.9);   // the bits fly on with the skier and drop away under them (never back into the lens)
    skier.emit(effectOrigin, { count: 12, colors: ['#7a3a9e', COL.yellow, '#ffffff', '#f6ecd2'], speed: [2, 5], up: [-1, 2], vel: effectVelocity, size: [1.1, 2], rnd: fx });
  } else if (e.type === 'turbo') {
    hud.flash(); shake = Math.max(shake, 0.2);   // a starburst of paper shards round the edge of the frame, a kick, a burst of hot paper
    effectVelocity.set(0, 0, -s.speed * 0.2);
    skier.emit(effectOrigin, { count: 26, colors: ['#ff8a1f', '#ffd23f', '#ffffff'], speed: [2, 6], up: [1, 4], vel: effectVelocity, size: [1.2, 2.2], rnd: fx });
  } else if (e.type === 'jump') {
    flap({ size: 0.3, up: true });
    if (e.ramp && !e.late && airHints < 2) { airHints++; hud.hint(mobileOn ? '◀ ▶ SPIN · FLIP · GRAB' : 'A / D SPIN · Q FLIP · E GRAB'); }
  } else if (e.type === 'spin' || e.type === 'flip') {
    effectVelocity.set(0, -1.5, -s.speed * 0.9);
    skier.emit(effectOrigin, { count: 8, colors: CONFETTI, speed: [2, 5], up: [-1, 2], vel: effectVelocity, rnd: fx });
  } else if (e.type === 'edge') { nudgeChaseCam(cam, e.dir); skier.edgeKick(); }
  else if (e.type === 'land') {
    flap({ size: 0.45, up: false });
    effectVelocity.set(0, 0, -s.speed * 0.5);
    const clean = e.points > 0;
    skier.emit(effectOrigin, { count: clean ? 30 + 14 * Math.min(3, e.spins) : 8, colors: clean ? CONFETTI : ['#ffffff', '#e6e9f6'], speed: [1, 4 + e.spins], up: [2, 5.5 + e.spins], vel: effectVelocity, size: clean ? [1, 2.1] : [0.8, 1.6], rnd: fx });
    const air = v16Air(e);
    if (air > 0.5) {   // slam-down: a thump, a small shake, shockwave rings of paper shards sized by the air time, a snow burst
      const power = Math.min(2.5, 0.35 + air * 0.85);
      lastLanding = { airTime: e.airTime, power, reach: skier.ringReach(power), d: e.d };
      landChaseCam(cam, Math.min(1.5, 0.3 + air * 0.6));   // the lens drops with the slam and springs back
      shake = Math.max(shake, Math.min(0.36, 0.08 + air * 0.13));
      skier.shock(effectOrigin, power);
      if (air > 1.1) skier.shock(effectOrigin, power * 0.62, 0.09);   // big air: a second ring chases the first
      skier.emit(effectOrigin, { count: Math.round(16 + 12 * power), colors: ['#ffffff', '#eef0fa', '#cfd5f4'], speed: [5, 7 + power * 1.5], up: [0.6, 1.8 + power * 0.5], vel: effectVelocity, size: [1.2, 2.4], rnd: fx });
    }
  } else if (e.type === 'crash') {
    clearJump();
    flap({ size: 0.8, up: false }); shake = Math.max(shake, 0.4); slowT = 0.3;   // a beat of slow motion on the hit
    // The camera swings toward the middle of the piste while the foreground obstacles drop on their hinges.
    crashSide = s.x > centreX(s.d) ? -1 : 1;
    world.clearCrashView(s.x, s.d, crashSide * CAM.crashSide, simTime, e.obstacle);
    effectVelocity.set(0, 0, -s.speed * 0.4);
    skier.shock(effectOrigin, 1.3);
    skier.emit(effectOrigin, { count: 40, colors: ['#ffffff', '#f3f1ea', '#dfe4f6', COL.red, '#2f6b45'], speed: [1, 5], up: [2, 6], vel: effectVelocity, size: [1, 2.2], rnd: fx });
    effectVelocity.set(0, 0, -s.speed * 0.9);
    skier.emit(effectOrigin, { count: 7, colors: [COL.red, COL.red, '#b98d54', COL.yellow], speed: [2, 6], up: [5, 9], vel: effectVelocity, size: [3.2, 5], rnd: fx });   // big shards: skis and poles go flying
  } else if (e.type === 'recover') {
    clearJump();
  } else if (e.type === 'finish') {
    controls.finish(performance.now()); clearInput();
    if (!TEST && !e.result.debugRun) store(BEST_KEY, JSON.stringify(game.best));
    showRuns(); hud.finish(e.result, game.best); flap({ size: 0.9, up: true });
    effectVelocity.set(0, 0, -s.speed * 0.5);
    skier.emit(effectOrigin, { count: 70, colors: CONFETTI, speed: [2, 6], up: [3, 8], vel: effectVelocity, size: [1, 2.2], rnd: fx });
  }
}

// ---- the frame ---------------------------------------------------------------------------------------------------
const STEP = 1 / 120;
const simClock = createSimClock({ step: STEP, maxFrame: 0.25, maxSteps: 40 });
let last = performance.now(), frames = 0, fpsT = 0, fps = 0, shadowAt = new THREE.Vector3(1e9, 0, 0);
const look = new THREE.Vector3(), shadowC = new THREE.Vector3();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/** The chase rig advances on every physics step, right after the events of that step (a landing kicks the dip on the
 *  exact step it lands, whatever the frame rate: at a few frames a second a whole frame's time used to be spent on the
 *  spring at once, and a landing near the end of a long frame had its knock half over before it was ever drawn). */
function stepCam(dt) {
  const s = game.skier;
  stepChaseCam(cam, { speed: s.speed, heading: s.heading, air: s.air, ground: s.ground, crashed: game.phase === 'crashed', crashSide, turbo: s.turboT > 0, boost: s.boostT > 0, tuck: s.tuck && !s.airborne }, dt);
}
function placeCamera(dt) {
  const s = game.skier;
  const footY = world.groundY(s.x, s.d) + s.ground + s.air;
  // the title and the finish card sit in the middle of the frame: the camera steps aside so the skier stands clear
  // of the card, to its right (wide frames only), and slides back behind them for the countdown
  // (the skier is parked in the middle of the clear gutter to the right of the card: wholly in view, never half under
  // its edge; at the finish the camera gets there before the card has finished folding up)
  const aside = game.phase === 'title' || game.phase === 'finished' ? 1 : 0;
  asideK += (aside - asideK) * (1 - Math.exp(-dt * (game.phase === 'finished' ? 4.5 : aside ? 2.2 : 3.6)));
  const depth = Math.hypot(cam.behind, cam.height) * 0.97;   // how far down the lens the skier stands
  const side = -asideK * hud.aside() * depth * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
  const idle = game.phase === 'title' ? Math.sin(simTime * 0.35) * 0.5 : 0;
  const camY = Math.max(footY + 1.0, baseY(s.d, s.x) + CAM.height + cam.rise + cam.dip);
  shake *= Math.exp(-dt * 7);   // small and short: readable, never seasick
  camera.position.set(s.x + cam.lateral + idle + side + Math.sin(simTime * 83) * shake, camY + Math.sin(simTime * 97 + 1) * shake * 0.8, -(s.d - cam.behind));
  // look down the slope past the skier; the target moves with the lens, and in big air lifts a little more (the lens
  // tips up about 5 degrees: the skier flies in the upper middle of the frame); on a crash it pulls in to the tumble
  const ahead = cam.ahead;
  look.set(s.x + side + cam.lateral * 0.3 * (1 - cam.crashK) + Math.sin(cam.yaw) * ahead, baseY(s.d + ahead, s.x) + 1.45 + cam.look, -(s.d + ahead));
  camera.up.set(0, 1, 0); camera.lookAt(look); camera.rotateZ(cam.roll);
  const fov = cam.fov + (camera.aspect < 1 ? 14 : 0);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  return footY;
}

/** Which way to the next gate when it is off the side of the frame: -1 left, 1 right, 0 in view (or none left). */
const gateV = new THREE.Vector3();
let nextGateColor = 'red';
function gateArrow() {
  const q = course.gates[game.gateIndex];
  if (!q || q.d - game.skier.d > 90) return 0;
  nextGateColor = q.color;
  gateV.set(q.x, baseY(q.d, q.x) + 2.5, -q.d).applyMatrix4(camera.matrixWorldInverse);
  if (gateV.z > -0.5) return gateV.x >= 0 ? 1 : -1;                    // beside or behind the lens
  const nx = (gateV.x / -gateV.z) / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
  return Math.abs(nx) > 0.9 ? Math.sign(nx) : 0;
}

/** How many standing pieces block the line of sight from the lens to the skier (head, hips, skis). The run keeps this at 0. */
const occRay = new THREE.Raycaster(), occTo = new THREE.Vector3(), occDir = new THREE.Vector3(), occRight = new THREE.Vector3();
let occList = null;
function occluders(detail = false) {
  if (!occList) {
    occList = [];
    const walk = (o) => { if (o.userData.noOcclude || o === camera || o === world.backdrop) return; if (o.isMesh) occList.push(o); for (const c of o.children) walk(c); };
    walk(scene);
  }
  camera.updateMatrixWorld(); scene.updateMatrixWorld();
  const hits = new Map();
  // nine rays: skis, hips and helmet, down the middle and half a metre to each side (a card that covers an arm counts)
  occRight.setFromMatrixColumn(camera.matrixWorld, 0);
  for (const [h, side] of [[0.35, 0], [1.15, 0], [2.0, 0], [0.4, -0.5], [1.2, -0.5], [1.9, -0.4], [0.4, 0.5], [1.2, 0.5], [1.9, 0.4]]) {
    occTo.copy(skier.worldPos).addScaledVector(occRight, side); occTo.y += h;
    const len = occDir.subVectors(occTo, camera.position).length();
    occRay.set(camera.position, occDir.divideScalar(len)); occRay.near = 0.05; occRay.far = len - 0.45;
    for (const hit of occRay.intersectObjects(occList, false)) {
      let o = hit.object, name = ''; while (o && !name) { name = o.name; o = o.parent; }
      if (!hit.object.visible) continue;
      hits.set(`${hit.object.uuid}:${hit.instanceId ?? ''}`, `${name || hit.object.type}@${Math.round(-hit.point.z)}`);
    }
  }
  return detail ? [...hits.values()] : hits.size;
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, (now - last) / 1000);
  last = now;
  if (!paused) applyNavigation(controls.poll(game.phase, now));
  hud.guard(controls.guard, controls.progress(now));
  hud.finishReady(game.phase === 'finished' && controls.finishReady(now));
  // The run clock is simulated time (game.js): it advances by the physics steps taken below and by nothing else. A
  // frame slower than a quarter second (software WebGL, a stalled tab) simply steps less: the race plays slower, the
  // clock with it, and no wall-clock lag is ever added to a time. The crash beat of slow motion scales it the same way.
  const frameTime = frozen || paused ? 0 : Math.min(0.25, elapsed);
  const steps = simClock.advance(frameTime, slowT > 0 ? 0.3 : 1); slowT = Math.max(0, slowT - frameTime);
  let n = 0;
  while (n < steps) {
    if (stepHook) stepHook(game.skier, game);   // a check script's bot presses its keys on the exact step
    const input = skiInput.read(game.skier.airborne);
    Object.assign(input, jumpInput.take());
    input.flip = flipQueued; flipQueued = false;
    input.turbo = turboQueued; turboQueued = false;
    for (const e of game.step(STEP, input)) onEvent(e);
    stepCam(STEP);
    simTime += STEP; n++;
    if (freezeIf && freezeIf(game.skier, game)) { frozen = true; freezeIf = null; simClock.reset(); break; }   // review stills: stop on the exact step
  }
  const dt = n * STEP;
  const s = game.skier;
  const footY = placeCamera(dt);
  skier.update(dt, simTime, s, footY - s.air, game.phase, world.groundY, fx, camera.position);
  if (game.phase === 'run' || game.phase === 'crashed' || game.phase === 'finished') world.clearView(camera.position.x, -camera.position.z, s.x, s.d, simTime, s.speed);
  world.update(simTime, dt, s.d, camera, game.phase === 'title' || game.phase === 'countdown' ? 0 : s.speed, s.x);
  updateRush(dt, s);
  if (snowfall) snowfall.update(dt, simTime, camera.position);
  hud.gateArrow(game.phase === 'run' ? gateArrow() : 0, nextGateColor);
  arcade.update({ edge: Math.max(skier.pose.carve, skier.pose.brake * 0.6), speed: s.speed, turbo: s.turboT > 0, grind: !!s.rail, airborne: s.airborne, active: !paused && game.phase === 'run' });
  shadowC.set(s.x, baseY(s.d + SHADOW.ahead, s.x), -(s.d + SHADOW.ahead));
  if (shadowC.distanceTo(shadowAt) > 1.0) { shadowAt.copy(shadowC); fitShadow(lights, shadowC); }
  hud.update(game, dt);
  renderer.render(scene, camera);
  frames++; fpsT += elapsed; if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  if (!hook.ready && !gl.isContextLost()) { hook.ready = true; document.getElementById('loading')?.remove(); }
}

// ---- the test hook (scripts/verify-play.mjs depends on this contract) ---------------------------------------------------
const r3 = (v) => +v.toFixed(3);
function reviewTeleport(d, x = null) {
  const back = d < game.skier.d;
  clearJump();
  game.teleport(d, x);
  Object.assign(cam, createChaseCam(), { fov: cam.fov });
  skier.liftTracks(); hud.clearCallouts();
  if (back) world.resetPops(game.skier.d, simTime, false);
}
const camDir = new THREE.Vector3(), headV = new THREE.Vector3(), feetV = new THREE.Vector3(), gateP = new THREE.Vector3();
const hook = window.__game = {
  ready: false,
  version: VERSION,
  state() {
    const s = game.skier;
    return { phase: game.phase, paused, debugRun: game.debugRun, chainPoints: game.chainPoints, x: r3(s.x), z: r3(-s.d), speed: r3(s.speed), airborne: !!s.airborne, score: game.score, gatesPassed: game.gatesPassed, gatesMissed: game.gatesMissed,
      time: r3(game.time), distance: r3(s.d), courseLength: course.length, steer: r3(s.steer), tuck: s.tuck ? 1 : 0, brake: s.brake ? 1 : 0,
      combo: game.combo, mult: game.mult, streak: game.streak, bestStreak: game.bestStreak, smashes: game.smashes, turbo: r3(game.turbo), turboActive: s.turboT > 0, turboFull: game.turbo >= 1 && s.turboT <= 0, turbos: game.turbos, nearMisses: game.nearMisses, threads: game.threads,
      grab: s.grab, airGrabs: s.grabs, grabs: game.grabs, flips: game.flips, flip: r3(s.flipA), grinds: game.grinds, grind: s.grindName, rail: s.rail?.id ?? null, railStance: s.railStance, railSwitches: s.railSwitches, boost: r3(s.boostT),
      clock: r3(game.clock), runTime: r3(game.runTime), penalty: r3(game.penalty), crashT: r3(s.crashT), bail: skier.bail(),
      sector: game.checkpointIndex + 1, splits: game.splits.map(split => ({ ...split })), run: RUN.id, seed, light: RUN.light,
      kmh: kmh(s.speed), grade: game.result ? game.result.grade : '', heading: r3(s.heading), air: r3(s.air), airTime: r3(s.airTime), spin: r3(s.spinA), spins: s.spins, bestSpin: game.bestSpin, crashes: game.crashes, countdown: r3(game.countdown), gates: course.gates.length, best: game.best };
  },
  lens: () => ({ ...LENS }),
  /** Which of the printed art files arrived (art.js); the poster is the title card's <img>. */
  art: () => ({ ...Object.fromEntries(Object.entries(art).map(([k, t]) => [k, !!t])), poster: hud.posterShown() }),
  camera() {
    const s = game.skier;
    return { behind: r3(s.d + camera.position.z), height: r3(camera.position.y - skier.worldPos.y), lateral: r3(camera.position.x - s.x), roll: r3(cam.roll), yaw: r3(cam.yaw), fov: r3(camera.fov),
      rise: r3(cam.rise), dip: r3(cam.dip), airK: r3(cam.airK), pitch: r3(Math.asin(Math.max(-1, Math.min(1, camDir.set(0, 0, -1).transformDirection(camera.matrixWorld).y))) * 180 / Math.PI) };
  },
  perf: () => ({ fps: r3(fps), low: LOW, simTime: r3(simTime), shadow: { extent: SHADOW.extent, mapSize: lights.key.shadow.mapSize.x, texel: r3((2 * SHADOW.extent) / lights.key.shadow.mapSize.x) }, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pops: world.popCount(), rush: rushShown, rushHot, rushSat: r3(rushSat), rushInner: rushShown ? r3(rushInner) : null, rushClear: RUSH.clear }),
  debug: TEST ? {
    skipCountdown() { if (game.phase === 'title' || game.phase === 'finished') startRun(); game.skipCountdown(); asideK = 0; },   // straight into the run: the lens is behind the skier at once (no title-card offset left over)
    teleport: reviewTeleport,
    teleportTo: reviewTeleport,
    teleportSector(n) {
      const zone = course.zones[n - 1];
      if (zone) reviewTeleport(zone.d);
    },
    teleportFinish() { reviewTeleport(course.length - 1, centreX(course.length)); },
    /** Where the skier is in the frame: x, y as fractions of the viewport (0, 0 = top left), from the hips. */
    screen() { const v = skier.worldPos.clone(); v.y += 0.9; v.project(camera); return { x: r3(v.x * 0.5 + 0.5), y: r3(0.5 - v.y * 0.5) }; },
    /** The skier in the frame, as fractions of its height (0 = top): the top of the helmet, the skis, and how tall the skier stands. */
    figure() { camera.updateMatrixWorld(); skier.headTop(headV).project(camera); skier.feet(feetV).project(camera); const head = 0.5 - headV.y * 0.5, feet = 0.5 - feetV.y * 0.5; return { head: r3(head), feet: r3(feet), size: r3(Math.abs(feet - head)), x: r3(headV.x * 0.5 + 0.5) }; },
    /** Stop the clock (the frame is still drawn): review stills are taken at an exact moment of the run. */
    freeze(on = true) { frozen = !!on; if (!on) freezeIf = null; else simClock.reset(); },
    /** Stop the clock on the first physics step where the test holds: a function (skier, game) or its source as a string. */
    freezeWhen(test) { freezeIf = typeof test === 'function' ? test : new Function('s', 'g', `return (${test});`); frozen = false; },
    frozen: () => frozen,
    /** A function (skier, game) called before every physics step (a bot that must press a key on an exact step); null removes it. */
    onStep(fn) { stepHook = typeof fn === 'function' ? fn : null; },
    /** Press Space for one step. */
    jump() { if (!paused && game.phase === 'run') { jumpInput.press('debug'); jumpInput.release('debug'); } },
    /** Fire the turbo starburst by hand; hold (ms) keeps the shards in place first (stills, the centre-pixel check). */
    flash: (hold = 0) => hud.flash(hold),
    /** Every HUD piece on screen as a rectangle (the layout check). */
    layout: () => hud.layout(),
    /** The last big landing: { airTime, power, reach (metres the ground ring runs out to), d }. */
    landing: () => lastLanding,
    runs: () => ({ loaded: RUN.id, picked, list: RUNS.map((r) => ({ id: r.id, name: r.name, seed: r.seed, light: r.light })) }),
    pickRun: (id) => pickCard(id), toTitle: () => toTitle(),
    /** Sound: what each event plays, how often each sound was asked for, the beds' levels, the mute. */
    sfx: () => ({ map: EVENT_SOUNDS, calls: { ...arcade.calls }, levels: arcade.levels, muted }),
    nextGate: () => { const q = course.gates.find((g) => g.d > game.skier.d); return q ? { d: q.d, x: q.x, half: q.half, color: q.color } : null; },
    nearestGate: () => game.nearestGate(),
    /**
     * Gates in the frame: every gate half near the skier is sampled (its outline, its pole, its arch) and projected.
     * band = samples inside the bottom quarter of the frame, near = those of them within 3 m of the lens, span = the
     * share of the frame's width they cover, nearest = the closest any gate sample comes to the lens (m),
     * sincePass = seconds of the run since the last gate went by.
     */
    gateView() {
      camera.updateMatrixWorld(); scene.updateMatrixWorld();
      let band = 0, near = 0, nearest = 99, standing = 0;
      const polys = [];
      for (const it of world.gateItems) {
        if (!it.group.visible || Math.abs(it.d - game.skier.d) > 45) continue;
        standing++;
        for (const [px, py] of it.probe) {
          gateP.set(px, py, 0).applyMatrix4(it.mesh.matrixWorld);
          const dist = gateP.distanceTo(camera.position); nearest = Math.min(nearest, dist);
          gateP.project(camera);
          if (gateP.z > 1 || gateP.z < -1 || Math.abs(gateP.x) > 1 || gateP.y > -0.5 || gateP.y < -1) continue;
          band++; if (dist < 3) near++;
        }
        // the half's outline on the screen (a half with a corner behind the lens is right on top of it: counted as near)
        const poly = []; let behind = false;
        for (const [px, py] of it.outline) { gateP.set(px, py, 0).applyMatrix4(it.mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse); if (gateP.z > -0.3) { behind = true; break; } gateP.applyMatrix4(camera.projectionMatrix); poly.push([gateP.x, gateP.y]); }
        if (behind) near++; else polys.push(poly);
      }
      // cover: the share of the bottom quarter of the frame (a 32 x 8 grid of points) that lies under a gate card
      let hit = 0; const NX = 32, NY = 8;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
        const x = -1 + (2 * (i + 0.5)) / NX, y = -1 + (0.5 * (j + 0.5)) / NY;
        let inside = false;
        for (const poly of polys) { let c = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b]; if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; } if (c) { inside = true; break; } }
        if (inside) hit++;
      }
      return { band, near, cover: r3(hit / (NX * NY)), nearest: r3(nearest), halves: standing, sincePass: r3(game.runTime - lastGateT) };
    },
    /** Where the next gate stands in the frame (fractions of the viewport, 0, 0 = top left): the middle of its arch and of its foot; on = wholly inside the frame. */
    nextGateScreen() {
      const q = course.gates.find((g) => g.d > game.skier.d); if (!q) return null;
      camera.updateMatrixWorld();
      const y0 = world.groundY(q.x, q.d), top = gateP.set(q.x, y0 + 4.9, -q.d).project(camera).clone(), foot = gateP.set(q.x, y0, -q.d).project(camera).clone();
      const f = (v) => ({ x: r3(v.x * 0.5 + 0.5), y: r3(0.5 - v.y * 0.5) }), inFrame = (v) => v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      return { d: q.d, ahead: r3(q.d - game.skier.d), top: f(top), foot: f(foot), on: inFrame(top) && inFrame(foot) };
    },
    /** The run's light as built: the theme's sky and key, the paper snowfall (flakes drawn), the sun's height. */
    mood: () => ({ light: RUN.light, name: RUN.name, sky: theme.sky, shadow: theme.shadow, key: theme.key, keyDir: theme.keyDir.slice(), sunElevation: r3(Math.atan2(theme.keyDir[1], Math.hypot(theme.keyDir[0], theme.keyDir[2])) * 180 / Math.PI), flakes: theme.flakes || 0, snowfall: !!snowfall }),
    /**
     * The PARK sail flags in view against the lift cable behind them, in screen pixels: for every corner of every
     * standing flag's sail top that lies under the cable's span, gap = how far the cable passes above it (> 0 = clear).
     * { flags, checked, minGap } (minGap null when no flag corner is under the cable's span).
     */
    parkFlagView() {
      camera.updateMatrixWorld(); scene.updateMatrixWorld();
      const H = window.innerHeight, W = window.innerWidth, toScreen = (v) => { v.project(camera); return v.z < 1 && v.z > -1 ? [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H] : null; };
      const cables = [];
      for (const line of world.liftLines) for (let i = 0; i + 1 < line.length; i++) {
        if (-line[i + 1].z < game.skier.d - 60 || -line[i].z > game.skier.d + 500) continue;
        for (let k = 0; k < 24; k++) { const a = toScreen(gateP.lerpVectors(line[i], line[i + 1], k / 24)), b = toScreen(gateP.lerpVectors(line[i], line[i + 1], (k + 1) / 24)); if (a && b) cables.push([a, b]); }
      }
      let flags = 0, checked = 0, minGap = null;
      scene.traverse((o) => {
        if (!o.isMesh || o.name !== 'park-flag' || !o.parent?.parent?.visible) return;
        if (Math.abs(o.parent.rotation.x) > 0.2) return;   // lying back on its hinge
        flags++;
        for (const [px, py] of [[0.65, 9.6], [2.38, 8.85], [3.05, 6.8], [-0.2, 9.6]]) {
          const p = toScreen(gateP.set(px, py, 0).applyMatrix4(o.matrixWorld)); if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
          for (const [a, b] of cables) {
            const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]); if (p[0] < lo || p[0] > hi || hi - lo < 1e-6) continue;
            const y = a[1] + (b[1] - a[1]) * ((p[0] - a[0]) / (b[0] - a[0]));
            checked++; minGap = minGap == null ? p[1] - y : Math.min(minGap, p[1] - y);
          }
        }
      });
      return { flags, checked, minGap: minGap == null ? null : r3(minGap) };
    },
    /** The paper bits in the air: how many, the nearest to the lens, the biggest as seen (radians of the view). */
    bits: () => skier.bitStats(),
    /** Standing pieces between the lens and the skier (0 = a clear view); occluders(true) names them. */
    occluders: (detail = false) => occluders(detail),
    /** The HUD's callouts now: the hero card on show, how many hero cards and chips are up, the off-screen gate arrow. */
    hud: () => hud.state,
    gateArrow: () => (game.phase === 'run' ? gateArrow() : 0),
    nearestRamp: () => game.nearestRamp(),
    setInvincible(on) { game.invincible = !!on; },
    key(code, down = true) {
      if (down) skiInput.press(code, game.phase === 'run' && game.skier.airborne);
      else skiInput.release(code);
    },
    /** Height of the folded snow at (x, d): the facets the mesh draws. */
    groundY: (x, d) => world.groundY(x, d),
    game, course, three: { renderer, scene, lights, camera },
  } : undefined,
};
world.resetPops(0, 0, true);
showRuns();
if (params.get('go') === '1') {   // arrived from the run-select card: straight to the countdown (and a reload stays on the title)
  try { const q = new URLSearchParams(location.search); q.delete('go'); history.replaceState(null, '', `${location.pathname}?${q}`); } catch { /* keep the URL */ }
  startRun();
}
requestAnimationFrame((t) => { last = t; frame(t); });
