// Paper Ski: wiring. Renderer, lights, the fixed-step run, the chase camera, input, sound, the test hook.
// NO post chain at all: no tilt-shift, no depth of field, no vignette, no bloom. The whole frame is crisp.
import * as THREE from 'three';
import { paperLights, fitShadow } from './papercraft/lib/paperkit-3d.js';
import { PaperSound } from './papercraft/lib/paper-sound.js';
import { generateCourse, baseY, centreX, rng } from './game/course.js';
import { createGame } from './game/game.js';
import { createChaseCam, stepChaseCam, nudgeChaseCam, CAM } from './game/chasecam.js';
import { buildWorld, COL } from './world.js';
import { buildSkier } from './skier.js';
import { createHUD } from './hud.js';
import { createMobile, isMobile } from './mobile.js';
import { createArcadeSfx, EVENT_SOUNDS } from './arcade-sfx.js';

const params = new URLSearchParams(location.search);
const TEST = params.get('test') === '1';
const seed = Number(params.get('seed')) || 1;
const BEST_KEY = `paper-ski-best-v1-${seed}`;
const LENS = Object.freeze({ maxBlur: 0, vignette: 0, blurPasses: 0 });   // the brief's no-blur contract: there is no lens pass to blur with

// ---- renderer, scene, light ----------------------------------------------------------------------------------------
const canvas = document.getElementById('game');
const LOW = params.get('q') === 'low';   // ?q=low: no MSAA, a smaller shadow map, 1x pixels (slow or software GPUs)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(LOW ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(COL.sky);
const camera = new THREE.PerspectiveCamera(CAM.fov, 16 / 9, 0.5, 3200);
const lights = paperLights(scene, { key: '#fff3e0', keyIntensity: 2.7, keyDir: [-0.78, 0.92, 0.5], fill: '#eef0ff', fillIntensity: 0.5, fillDir: [0.45, 0.5, 1.0],
  sky: '#f1f3ff', ground: '#cfd6f0', skyIntensity: 0.52, shadowExtent: 46, mapSize: LOW ? 1024 : 2048, distance: 130 });
lights.key.shadow.bias = -0.0006; lights.key.shadow.normalBias = 0.06;

const course = generateCourse(seed);
const sfx = new PaperSound({ spacing: 0.28, spacingJitter: 0.1, falloff: 60 });
let muted = false;
const flap = (o) => { try { sfx.flap(o); } catch { /* audio is optional */ } };
const arcade = createArcadeSfx(() => sfx.ctx, () => sfx.chain?.bus || null);   // through the kit's chain: one master, one mute
const world = buildWorld({ renderer, scene, course, test: TEST, onFlap: (it) => flap({ size: it.size, up: true, pan: Math.max(-1, Math.min(1, (it.x - game.skier.x) / 20)), distance: Math.max(0, it.d - game.skier.d) * 0.4 }) });
const skier = buildSkier({ scene, paper: world.paper });

function loadBest() { try { const b = JSON.parse(localStorage.getItem(BEST_KEY)); return b && Number.isFinite(b.score) && Number.isFinite(b.time) ? b : null; } catch { return null; } }
function saveBest(b) { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* private mode */ } }
const game = createGame(course, { best: loadBest() });
const cam = createChaseCam();
const mobileOn = isMobile(params);
if (mobileOn) document.body.classList.add('touch');
let sheetUrl = ''; try { sheetUrl = world.paper.sheet.toDataURL('image/png'); } catch { /* plain cards */ }
const hud = createHUD({ sheetUrl, mobile: mobileOn });

// ---- input ---------------------------------------------------------------------------------------------------------
const keys = new Set(), held = new Set();
let jumpQueued = false;
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter']);
let simTime = 0;
function startRun() {
  game.start(); skier.reset(); world.resetPops(0, simTime, false); Object.assign(cam, createChaseCam());
  onEvent({ type: 'count', n: 3 });
}
function primary() {   // Enter / Space / tap
  if (game.phase === 'title' || game.phase === 'finished') { startRun(); return true; }
  return false;
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  try { sfx.unlock(); } catch { /* audio is optional */ }
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter') primary();
  else if (e.code === 'Space') { if (!primary() && (game.phase === 'run')) jumpQueued = true; }
  else if (e.code === 'KeyR') startRun();
  else if (e.code === 'KeyM') { muted = !muted; sfx.setMuted(muted); arcade.setMuted(muted); hud.muted(muted); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); held.clear(); });
if (mobileOn) createMobile({ held, onJump: () => { try { sfx.unlock(); } catch { /* optional */ } if (game.phase === 'run') jumpQueued = true; }, onTap: () => { try { sfx.unlock(); } catch { /* optional */ } primary(); } });
else addEventListener('pointerdown', () => { try { sfx.unlock(); } catch { /* optional */ } if (game.phase === 'title') primary(); });
const readInput = () => ({
  steer: ((keys.has('ArrowRight') || keys.has('KeyD') || held.has('right')) ? 1 : 0) - ((keys.has('ArrowLeft') || keys.has('KeyA') || held.has('left')) ? 1 : 0),
  tuck: keys.has('ArrowUp') || keys.has('KeyW') || held.has('tuck'),
  brake: keys.has('ArrowDown') || keys.has('KeyS') || held.has('brake'),
  turbo: keys.has('ShiftLeft') || keys.has('ShiftRight'),
});

// ---- events from the run ------------------------------------------------------------------------------------------
const fx = rng(99);
const CONFETTI = [COL.red, COL.blue, COL.yellow, '#f3ead6', '#4b8a43', '#e9853a'];
const effectVelocity = new THREE.Vector3(), effectOrigin = new THREE.Vector3();
let shake = 0;
// crisp cut-paper rush lines: thin white strips streaming past the lens at speed and in turbo (never a blur)
scene.add(camera);
const rush = [];
{
  const a = new THREE.PlaneGeometry(0.03, 2.4); a.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(a, mat), ang = (i / 22) * Math.PI * 2 + fx() * 0.3, rad = 1.9 + fx() * 1.7;
    m.position.set(Math.cos(ang) * rad * 1.5, Math.sin(ang) * rad, -3 - fx() * 14); m.rotation.z = ang + Math.PI / 2; m.visible = false; m.frustumCulled = false;
    camera.add(m); rush.push({ m, k: i / 22 });
  }
}
function updateRush(dt, s) {
  const turbo = s.turboT > 0, k = game.phase === 'run' ? Math.max(turbo ? 1 : 0, Math.min(1, (s.speed - 19.5) / 7)) : 0;
  for (const r of rush) {
    r.m.visible = r.k < k;
    if (!r.m.visible) continue;
    r.m.position.z += (26 + s.speed * 1.6) * dt; r.m.scale.z = turbo ? 1.6 : 1;
    if (r.m.position.z > -1.5) r.m.position.z -= 16;
  }
}
let crashSide = 1, airHints = 0;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
/** Scale a sound to its event (how hard the landing was, which turn of the spin). */
const soundScale = (name, args, e) => (name === 'thump' ? [Math.min(1.4, 0.5 + e.airTime * 0.45)] : name === 'swish' ? [e.n] : name === 'scrape' ? [Math.min(1.2, game.skier.speed / 18)] : null);
function onEvent(e) {
  const s = game.skier;
  if (!(e.type === 'land' && e.airTime <= 0.5) && !(e.type === 'jump' && e.late)) arcade.event(e, soundScale);
  // Events arrive during physics, before the rendered skier has moved to this position.
  effectOrigin.set(s.x, world.groundY(s.x, s.d) + s.ground + s.air, -s.d);
  if (e.type === 'count') { hud.count(e.n); flap({ size: 0.5, up: true }); }
  else if (e.type === 'go') { hud.count('GO'); flap({ size: 0.7, up: true }); }
  else if (e.type === 'gate') {
    if (e.passed) {
      const ink = e.gate.color === 'blue' ? COL.blue : COL.red;
      if (e.smash) {
        hud.toast(`GATE SMASH! +${fmt(e.points)}`, 'call'); world.smashGate(e.gate, e.side, simTime); shake = Math.max(shake, 0.12);
        skier.emit(effectOrigin, { count: 12, colors: [ink, '#f3ead6'], speed: [1, 4], up: [2, 5], rnd: fx });
      } else {
        hud.toast(`GATE +${fmt(e.points)}`, e.gate.color === 'blue' ? 'gate blue' : 'gate'); world.smashGate(e.gate, 0, simTime);
        skier.emit(effectOrigin, { count: 5, colors: [ink, '#f3ead6'], speed: [1, 3], up: [2, 4], rnd: fx });
      }
      flap({ size: 0.25, up: true });
    } else { hud.toast(`MISSED +${e.penalty}s`, 'bad'); flap({ size: 0.4, up: false }); }
  } else if (e.type === 'nearmiss') hud.toast(`NEAR MISS! +${fmt(e.points)}`, 'call gold');
  else if (e.type === 'combo') hud.toast(`COMBO x${e.mult}`, 'call blue');
  else if (e.type === 'turbo') { hud.toast('TURBO!', 'call'); shake = Math.max(shake, 0.16); }
  else if (e.type === 'jump') {
    flap({ size: 0.3, up: true });
    if (e.ramp && !e.late && airHints < 1) { airHints++; hud.toast('HOLD ◀ ▶ TO SPIN', 'hint'); }
  } else if (e.type === 'spin') {
    hud.toast(`${e.n * 360}!`, 'call gold');
    skier.emit(effectOrigin, { count: 8, colors: CONFETTI, speed: [2, 5], up: [0, 3], rnd: fx });
  } else if (e.type === 'edge') { nudgeChaseCam(cam, e.dir); skier.edgeKick(); }
  else if (e.type === 'land') {
    flap({ size: 0.45, up: false });
    effectVelocity.set(0, 0, -s.speed * 0.5);
    const clean = e.points > 0;
    skier.emit(effectOrigin, { count: clean ? 30 + 14 * Math.min(3, e.spins) : 8, colors: clean ? CONFETTI : ['#ffffff', '#e6e9f6'], speed: [1, 4 + e.spins], up: [2, 5.5 + e.spins], vel: effectVelocity, size: clean ? [1, 2.1] : [0.8, 1.6], rnd: fx });
    if (e.big) hud.toast(e.spins ? `BIG AIR! ${e.spins * 360}` : 'BIG AIR!', 'call');
    if (clean) hud.toast(`+${fmt(e.points)} AIR${e.mult > 1 ? ` ×${e.mult}` : ''}`, 'air');
    if (e.airTime > 0.5) {   // slam-down: a thump, a small shake, a shockwave ring of paper shards and a snow burst
      const power = Math.min(1.6, 0.4 + e.airTime * 0.55);
      shake = Math.max(shake, Math.min(0.34, 0.08 + e.airTime * 0.12));
      skier.shock(effectOrigin, power);
      skier.emit(effectOrigin, { count: 24, colors: ['#ffffff', '#eef0fa', '#cfd5f4'], speed: [5, 8], up: [0.6, 1.8], vel: effectVelocity, size: [1.2, 2.4], rnd: fx });
    }
  } else if (e.type === 'crash') {
    hud.toast(e.wipeout ? 'WIPEOUT!' : 'CRASH!', 'call bad'); if (e.bailed > 0) hud.toast(`BAILED −${fmt(e.bailed)}`, 'bad'); flap({ size: 0.8, up: false }); shake = Math.max(shake, 0.35);
    // The camera swings toward the middle of the piste while the foreground obstacles drop on their hinges.
    crashSide = s.x > centreX(s.d) ? -1 : 1;
    world.clearCrashView(s.x, s.d, crashSide * CAM.crashSide, simTime, e.obstacle);
    effectVelocity.set(0, 0, -s.speed * 0.4);
    skier.shock(effectOrigin, 1);
    skier.emit(effectOrigin, { count: 40, colors: ['#ffffff', '#f3f1ea', '#dfe4f6', COL.red, '#2f6b45'], speed: [1, 5], up: [2, 6], vel: effectVelocity, size: [1, 2.2], rnd: fx });
  } else if (e.type === 'finish') {
    saveBest(game.best); hud.finish(e.result, game.best); flap({ size: 0.9, up: true });
    effectVelocity.set(0, 0, -s.speed * 0.5);
    skier.emit(effectOrigin, { count: 70, colors: CONFETTI, speed: [2, 6], up: [3, 8], vel: effectVelocity, size: [1, 2.2], rnd: fx });
  }
}

// ---- the frame ---------------------------------------------------------------------------------------------------
const STEP = 1 / 120;
let last = performance.now(), acc = 0, frames = 0, fpsT = 0, fps = 0, shadowAt = new THREE.Vector3(1e9, 0, 0);
const look = new THREE.Vector3(), shadowC = new THREE.Vector3();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

function placeCamera(dt) {
  const s = game.skier, crashed = game.phase === 'crashed';
  stepChaseCam(cam, { speed: s.speed, heading: s.heading, air: s.air, ground: s.ground, crashed, crashSide, turbo: s.turboT > 0 }, dt);
  const footY = world.groundY(s.x, s.d) + s.ground + s.air;
  const idle = game.phase === 'title' ? Math.sin(simTime * 0.35) * 1.1 : 0;
  const camY = Math.max(footY + 1.6, baseY(s.d, s.x) + CAM.height + cam.rise);
  shake *= Math.exp(-dt * 7);   // small and short: readable, never seasick
  camera.position.set(s.x + cam.lateral + idle + Math.sin(simTime * 83) * shake, camY + Math.sin(simTime * 97 + 1) * shake * 0.8, -(s.d - cam.behind));
  // look down the slope past the skier; in the air the target climbs with them (they stay in the middle band of the
  // frame); on a crash it pulls in to the tumble
  const ahead = cam.ahead;
  look.set(s.x + cam.lateral * 0.3 * (1 - cam.crashK) + Math.sin(cam.yaw) * ahead, baseY(s.d + ahead, s.x) + 1.45 + cam.look, -(s.d + ahead));
  camera.up.set(0, 1, 0); camera.lookAt(look); camera.rotateZ(cam.roll);
  const fov = Math.min(84, cam.fov * (camera.aspect < 1 ? 1.3 : 1));
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  return footY;
}

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now;
  acc += real;
  const input = readInput();
  let n = 0;
  while (acc >= STEP && n < 40) {
    input.jump = jumpQueued; jumpQueued = false;
    for (const e of game.step(STEP, input)) onEvent(e);
    acc -= STEP; simTime += STEP; n++;
  }
  if (n === 40) acc = 0;
  const dt = n * STEP;
  const s = game.skier;
  const footY = placeCamera(dt);
  skier.update(dt, simTime, s, footY - s.air, game.phase, world.groundY, fx);
  world.update(simTime, dt, s.d, camera);
  updateRush(dt, s);
  arcade.update({ edge: Math.max(skier.pose.carve, skier.pose.brake * 0.6), speed: s.speed, turbo: s.turboT > 0, airborne: s.airborne, active: game.phase === 'run' });
  shadowC.set(s.x, baseY(s.d + 20, s.x), -(s.d + 20));
  if (shadowC.distanceTo(shadowAt) > 1.5) { shadowAt.copy(shadowC); fitShadow(lights, shadowC); }
  hud.update(game, dt);
  renderer.render(scene, camera);
  frames++; fpsT += real; if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  if (!hook.ready) { hook.ready = true; document.getElementById('loading')?.remove(); }
}

// ---- the test hook (scripts/verify-play.mjs depends on this contract) ---------------------------------------------------
const r3 = (v) => +v.toFixed(3);
const hook = window.__game = {
  ready: false,
  version: '1.1.0',
  state() {
    const s = game.skier;
    return { phase: game.phase, x: r3(s.x), z: r3(-s.d), speed: r3(s.speed), airborne: !!s.airborne, score: game.score, gatesPassed: game.gatesPassed, gatesMissed: game.gatesMissed,
      time: r3(game.time), distance: r3(s.d), courseLength: course.length, steer: r3(s.steer), tuck: s.tuck ? 1 : 0, brake: s.brake ? 1 : 0,
      combo: game.combo, mult: game.mult, turbo: r3(game.turbo), turboActive: s.turboT > 0, nearMisses: game.nearMisses,
      heading: r3(s.heading), air: r3(s.air), airTime: r3(s.airTime), spin: r3(s.spinA), spins: s.spins, bestSpin: game.bestSpin, crashes: game.crashes, countdown: r3(game.countdown), gates: course.gates.length, best: game.best };
  },
  lens: () => ({ ...LENS }),
  camera() {
    const s = game.skier;
    return { behind: r3(s.d + camera.position.z), height: r3(camera.position.y - skier.worldPos.y), lateral: r3(camera.position.x - s.x), roll: r3(cam.roll), yaw: r3(cam.yaw), fov: r3(camera.fov) };
  },
  perf: () => ({ fps: r3(fps), low: LOW, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pops: world.popCount() }),
  debug: {
    skipCountdown() { if (game.phase === 'title' || game.phase === 'finished') startRun(); game.skipCountdown(); },
    teleport(d) {
      const back = d < game.skier.d;
      game.teleport(d); Object.assign(cam, createChaseCam(), { fov: cam.fov }); skier.liftTracks();
      if (back) world.resetPops(game.skier.d, simTime, false);
    },
    /** Review shots: move to a distance AND a sideways position (teleport() itself always centres on the run). */
    teleportTo(d, x) { const back = d < game.skier.d; game.teleport(d, x); Object.assign(cam, createChaseCam(), { fov: cam.fov }); skier.liftTracks(); if (back) world.resetPops(game.skier.d, simTime, false); },
    /** Where the skier is in the frame: x, y as fractions of the viewport (0, 0 = top left), from the hips. */
    screen() { const v = skier.worldPos.clone(); v.y += 0.9; v.project(camera); return { x: r3(v.x * 0.5 + 0.5), y: r3(0.5 - v.y * 0.5) }; },
    /** Sound: what each event plays, how often each sound was asked for, the beds' levels, the mute. */
    sfx: () => ({ map: EVENT_SOUNDS, calls: { ...arcade.calls }, levels: arcade.levels, muted }),
    nextGate: () => { const q = course.gates.find((g) => g.d > game.skier.d); return q ? { d: q.d, x: q.x, half: q.half, color: q.color } : null; },
    nearestGate: () => game.nearestGate(),
    nearestRamp: () => game.nearestRamp(),
    setInvincible(on) { game.invincible = !!on; },
    key(code, down = true) { if (down) keys.add(code); else keys.delete(code); },
    game, course, three: { renderer, scene, lights, camera },
  },
};
world.resetPops(0, 0, true);
requestAnimationFrame((t) => { last = t; frame(t); });
