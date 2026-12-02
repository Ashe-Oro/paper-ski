#!/usr/bin/env node
// Historical v1.4 verifier. Use verify-play.mjs for the current game.
// Dev tool: the built game (dist/) played start to finish by a small bot through the real keys, then three short
// set pieces. Usage: node scripts/run-check.mjs <outdir> [query]
//  1. THE RUN. The bot follows the racing line with a slight weave (it leans in on the pines planted beside the line
//     and threads every other pair), pops every ramp, spins and grabs, and leaves the first two full turbo meters
//     alone (the prompt card shows, the fuse burns, the turbo fires by itself). Every frame it records: nothing between
//     the lens and the skier (debug.occluders() === 0), one hero callout at a time, the HUD fully on screen with
//     nothing overlapping (debug.layout()), the camera contract, the speed and the turbo lens kick.
//  2. THE STARBURST. The clock is stopped, the turbo starburst is held on screen, and the same frame is taken with and
//     without it: the middle 60 % must be the same picture (and not a flat colour), the border must not.
//  3. BIG AIR. A ramp, popped at the lip, stopped at the lip and at the top of the flight: the helmet must be at least
//     15 % of the frame higher at the top, the skier at least 12 % of the frame tall.
//  4. TEN PINES. The skier is sent 0.9 m past ten on-piste pines; the view is tested at nine spots on the way past each.
//  5. THREE GATES. A second run that takes the first three gates and goes round all the others: the first miss must
//     show the red COMBO BROKEN card (and play the clack-thud), the finish card must stamp a C, say what the gates cost,
//     and must NOT fly a NEW BEST / NEW RECORDS ribbon (the score is lower than the first run's).
// Round 5 also samples, on every frame of the run: the gates (debug.gateView(): no gate card within 3 m of the lens in
// the bottom quarter of the frame, none covering the bottom quarter after a pass), the turbo prompt (docked above the
// gauge with 8 px of air: hud-layout.mjs), the paper bits (none closer than 2.6 m, none bigger than 0.09 rad, a gate splinter 0.15) and the
// rush streaks (never inside the clear ellipse round the vanishing point, saturated only in a tuck or in turbo).
// Writes run-check.json and stills. Exit 1 if any check fails.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { layoutProblemsSource } from './hud-layout.mjs';

const OUT = resolve(process.argv[2] || 'agent-logs/run-check'); mkdirSync(OUT, { recursive: true });
const QUERY = process.argv[3] || 'test=1';
const PORT = 5200 + Math.floor(Math.random() * 90);
const W = 1280, H = 720;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
/** Mean and spread of two stills over a box (fractions of the frame), and how much they differ there. */
const compare = (a, b, box) => JSON.parse(execFileSync('python3', ['-c', `
import sys,json,numpy as np
from PIL import Image
a=np.asarray(Image.open(sys.argv[1]).convert('RGB'),dtype=np.float32); b=np.asarray(Image.open(sys.argv[2]).convert('RGB'),dtype=np.float32)
x0,y0,x1,y1=[float(v) for v in sys.argv[3:7]]; h,w=a.shape[:2]
inside=np.zeros((h,w),bool); inside[int(h*y0):int(h*y1),int(w*x0):int(w*x1)]=True
d=np.abs(a-b).mean(axis=2)
print(json.dumps({'centreStd':float(a.mean(axis=2)[inside].std()),'centreDiff':float(d[inside].mean()),'centreChanged':float((d[inside]>24).mean()),'borderDiff':float(d[~inside].mean()),'borderChanged':float((d[~inside]>24).mean())}))`, a, b, ...box.map(String)]).toString());
let browser, code = 1;
try {
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(300); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?${QUERY}`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
  const G = (fn, arg) => page.evaluate(fn, arg);

  // ---- 1. the run -------------------------------------------------------------------------------------------------
  await page.evaluate(([problemsSrc, W, H]) => {
    const G = window.__game, D = G.debug, c = D.course, g = D.game, problems = eval(problemsSrc);
    D.skipCountdown();
    const log = window.__run = { frames: 0, occMax: 0, occFrames: 0, occNames: {}, heroMax: 0, heroes: {}, kmhMax: 0, kmhSum: 0, fovMax: 0, turboFov: 0, tuckMax: 0, arrowFrames: 0, rushHot: 0, rushMax: 0, behind: [9, 0], height: [99, 0],
      layoutBad: {}, layoutFrames: 0, promptFrames: 0, flashFrames: 0, airHeadMin: 1, airSizeMin: 1, airSizeMax: 0, airFrames: 0, want: null,
      gateNear: 0, gateCoverMax: 0, gateCoverAt: null, gateNearest: 99, afterPass: [], promptGapMin: 999, bitBiggest: 0, bitNearest: 99, rushInnerMin: 9, rushSatTuck: 0, rushSatCruise: 0, cruiseFrames: 0, streakMax: 0, streakText: '', brokenSeen: 0 };
    let passes = 0;
    const set = (code, on) => D.key(code, on);
    const near = c.obstacles.filter((o) => o.shave === 'near'), far = c.obstacles.filter((o) => o.shave === 'far');
    let fills = 0, wasFull = false;
    // the bot, on every physics step: the racing line with a slight weave toward the pines beside it
    D.onStep((s) => {
      if (g.phase === 'finished') { for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) set(k, false); return; }
      let tx = c.lineX(s.d + 9);
      const k = near.findIndex((o) => o.d > s.d - 1.5 && o.d < s.d + 30);
      if (k >= 0) {
        const o = near[k], side = Math.sign(o.x - c.lineX(o.d)), mate = far.find((f) => Math.abs(f.d - o.d) < 6);
        // every other pair: through the gap between the two; the rest: 0.9 m past the near one, on the line's side
        const aim = mate && k % 2 === 0 ? (o.x + mate.x) / 2 + side * (o.r - mate.r) / 2 : o.x - side * (o.r + 0.9);
        const blend = Math.min(1, Math.max(0, (30 - (o.d - s.d)) / 14));
        tx += (aim - tx) * blend;
        if (mate && k % 2 === 0 && s.d > o.d && s.d < mate.d + 1) tx = (o.x + mate.x) / 2 + side * (o.r - mate.r) / 2;
      }
      const steer = (tx - s.x) * 0.5 - s.heading * 1.5, trick = s.airborne && s.offRamp;
      const full = g.turbo >= 1 && s.turboT <= 0; if (full && !wasFull) fills++; wasFull = full;
      set('ArrowRight', trick ? s.airTime < 1.15 : steer > 0.2); set('ArrowLeft', !trick && steer < -0.2);
      // Up: tuck on the snow (but hands off the first two full meters: they must fire by themselves), a mute grab in the air
      set('ArrowUp', trick ? s.airTime > 0.1 && s.airTime < 0.6 : !s.airborne && !(full && fills <= 2));
      set('ArrowDown', trick && s.airTime > 0.75 && s.airTime < 1.25);
      if (c.ramps.some((p) => s.d > p.d + p.len - 1.2 && s.d < p.d + p.len) && !s.airborne) D.jump();
    });
    const tick = () => {
      const s = g.skier, st = G.state();
      if (st.phase === 'finished') { log.done = true; log.result = g.result; D.onStep(null); for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) set(k, false); return; }
      requestAnimationFrame(tick);
      log.frames++;
      const occ = D.occluders(true); if (occ.length) { log.occFrames++; for (const n of occ) { const key = `${n} skier@${Math.round(st.distance)} x${st.x.toFixed(1)} air${st.air.toFixed(1)}`; log.occNames[key] = (log.occNames[key] || 0) + 1; } } log.occMax = Math.max(log.occMax, occ.length);
      const h = D.hud(); log.heroMax = Math.max(log.heroMax, h.heroes); if (h.hero) log.heroes[h.hero.text] = (log.heroes[h.hero.text] || 0) + 1; if (h.arrow[0] !== '0') log.arrowFrames++;
      if (h.prompt) log.promptFrames++; if (h.flash) log.flashFrames++;
      const bad = problems(D.layout(), W, H); if (bad.length) { log.layoutFrames++; for (const b of bad) { const key = b.replace(/[0-9.,+]+/g, '#'); log.layoutBad[key] = (log.layoutBad[key] || 0) + 1; } }
      const cam = G.camera(), p = G.perf();
      log.kmhMax = Math.max(log.kmhMax, st.kmh); log.kmhSum += st.kmh; if (st.tuck && !st.turboActive) log.tuckMax = Math.max(log.tuckMax, st.speed);
      log.fovMax = Math.max(log.fovMax, cam.fov); if (st.turboActive) { log.turboFov = Math.max(log.turboFov, cam.fov); if (p.rushHot) log.rushHot++; }
      log.rushMax = Math.max(log.rushMax, p.rush);
      log.behind = [Math.min(log.behind[0], cam.behind), Math.max(log.behind[1], cam.behind)]; log.height = [Math.min(log.height[0], cam.height), Math.max(log.height[1], cam.height)];
      if (st.air > 4) { const f = D.figure(); log.airFrames++; log.airHeadMin = Math.min(log.airHeadMin, f.head); log.airSizeMin = Math.min(log.airSizeMin, f.size); log.airSizeMax = Math.max(log.airSizeMax, f.size); }
      // the gates in the frame: on every frame, and the first frame after each gate goes by
      const gv = D.gateView(); log.gateNear = Math.max(log.gateNear, gv.near); log.gateNearest = Math.min(log.gateNearest, gv.nearest);
      if (gv.cover > log.gateCoverMax) { log.gateCoverMax = gv.cover; log.gateCoverAt = { d: st.distance, since: gv.sincePass, band: gv.band }; }
      if (st.gatesPassed + st.gatesMissed !== passes) { passes = st.gatesPassed + st.gatesMissed; log.afterPass.push({ d: Math.round(st.distance), since: gv.sincePass, cover: gv.cover, near: gv.near, band: gv.band, halves: gv.halves }); }
      const lay = D.layout(), pr = lay.find((q) => q.name === 'prompt'), tb = lay.find((q) => q.name === 'turbo'); if (pr && tb) log.promptGapMin = Math.min(log.promptGapMin, tb.y - (pr.y + pr.h));
      const bits = D.bits(); if (bits.live) { log.bitBiggest = Math.max(log.bitBiggest, bits.biggest); log.bitNearest = Math.min(log.bitNearest, bits.nearest); }
      if (p.rush) log.rushInnerMin = Math.min(log.rushInnerMin, p.rushInner);
      if (st.tuck && !st.airborne && st.speed > 22 && p.rushSat > 0.9) log.rushSatTuck++;
      if (!st.tuck && !st.turboActive && st.phase === 'run') { log.cruiseFrames++; if (p.rushSat > 0.5) log.rushSatCruise++; }
      log.streakMax = Math.max(log.streakMax, st.streak); if (h.streak) log.streakText = h.streak; if (h.comboBroken) log.brokenSeen++;
      log.want = st.grab ? `grab-${st.grab}` : h.prompt ? 'turbo-prompt' : st.turboActive ? 'turbo' : h.hero ? `hero-${h.hero.kind}` : st.air > 5 ? 'big-air' : null; log.d = st.distance;
    };
    requestAnimationFrame(tick);
  }, [layoutProblemsSource, W, H]);
  // stills at natural moments of the run: each kind of hero card once, the prompt, turbo, a grab, a gate coming up
  const seen = new Set(), shots = [];
  const t0 = Date.now();
  let gateShots = 0;
  while (Date.now() - t0 < 240000) {
    const { done, want } = await page.evaluate(() => ({ done: !!window.__run.done, want: window.__run.want }));
    if (done) break;
    const gate = await page.evaluate(() => { const g = window.__game.debug.nextGate(); return g ? g.d - window.__game.state().distance : 1e9; });
    const name = want && want !== 'hero-air' && !seen.has(want) ? want : (gate > 16 && gate < 30 && gateShots < 2 ? `gate-ahead-${++gateShots}` : null);
    if (name) { seen.add(name); await page.screenshot({ path: `${OUT}/run-${name}.png` }); shots.push(`run-${name}.png`); if (name.startsWith('gate')) await sleep(2500); }
    else await sleep(60);
  }
  await sleep(2800);
  await page.screenshot({ path: `${OUT}/run-finish.png` }); shots.push('run-finish.png');
  const log = await page.evaluate(() => { const l = window.__run; return { ...l, kmhAvg: Math.round(l.kmhSum / Math.max(1, l.frames)), state: window.__game.state(), hud: window.__game.debug.hud(), perf: window.__game.perf() }; });
  const r = log.result || {};

  // ---- set pieces: a fresh run, the clock stopped for every still ------------------------------------------------------
  await page.keyboard.press('Enter'); await sleep(300);
  await G(() => { const D = window.__game.debug; D.setInvincible(true); D.skipCountdown(); });
  const freezeWhen = async (cond) => { await G((src) => window.__game.debug.freezeWhen(src), cond); await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 20000 }); await sleep(420); };
  const go = () => G(() => window.__game.debug.freeze(false));

  // ---- 2. the starburst: the same frozen frame with and without it ----------------------------------------------------
  await G(() => window.__game.debug.teleport(505)); await page.keyboard.down('ArrowUp');
  await freezeWhen('g.runTime > 1.6');
  await sleep(1200);   // let the callouts of the moment fold away: the two stills must differ by the starburst only
  await page.screenshot({ path: `${OUT}/flash-off.png` });
  await G(() => window.__game.debug.flash(2500)); await sleep(350);
  const flashOn = await G(() => window.__game.debug.hud().flash);
  await page.screenshot({ path: `${OUT}/flash-on.png` }); shots.push('flash-on.png');
  const flash = compare(`${OUT}/flash-on.png`, `${OUT}/flash-off.png`, [0.2, 0.2, 0.8, 0.8]);
  await sleep(2600); const flashGone = !(await G(() => window.__game.debug.hud().flash));
  // Freeze at the actual turbo event, then hold its edge shards long enough for a screenshot on software GL.
  await G(() => { window.__game.debug.game.turbo = 1; });
  await freezeWhen('s.turboT > 0');
  await G(() => window.__game.debug.flash(2500));
  await page.screenshot({ path: `${OUT}/turbo-fire.png` }); shots.push('turbo-fire.png');
  const fired = await G(() => window.__game.state().turbos);
  const turboShot = compare(`${OUT}/turbo-fire.png`, `${OUT}/turbo-fire.png`, [0.2, 0.2, 0.8, 0.8]);
  await page.waitForFunction(() => !window.__game.debug.hud().flash);
  await page.keyboard.up('ArrowUp');

  // ---- 3. big air: the lip against the top of the flight --------------------------------------------------------------
  const ramp = await G(() => { const g = window.__game.debug, p = g.course.ramps[1]; g.game.turbo = 0; g.game.skier.turboT = 0; g.teleportTo(p.d - 40, p.x); return { d: p.d, len: p.len }; });
  await page.keyboard.down('ArrowUp');
  await freezeWhen(`s.d > ${ramp.d + ramp.len - 1.3}`);
  const lip = await G(() => ({ f: window.__game.debug.figure(), cam: window.__game.camera(), air: window.__game.state().airborne }));
  await page.screenshot({ path: `${OUT}/air-lip.png` }); shots.push('air-lip.png');
  await G(() => { window.__game.debug.game.turbo = 0; window.__game.debug.jump(); }); await page.keyboard.down('ArrowRight'); 
  await freezeWhen('s.airborne && s.vy <= 0');
  const apex = await G(() => ({ f: window.__game.debug.figure(), cam: window.__game.camera(), st: window.__game.state(), occ: window.__game.debug.occluders(true), gate: window.__game.debug.nextGateScreen(), bits: window.__game.debug.bits() }));
  await page.screenshot({ path: `${OUT}/air-apex.png` }); shots.push('air-apex.png');
  await page.keyboard.up('ArrowUp'); await page.keyboard.down('ArrowDown'); 
  await freezeWhen('!s.airborne || (s.grab === "tail" && s.grabT > 0.36)');
  await page.screenshot({ path: `${OUT}/air-tail-grab.png` }); shots.push('air-tail-grab.png');
  // (freezeWhen() starts the clock itself with the test already in place: a go() first would let a frame or two of
  // the run slip by before the test is installed, a third of a second each on software GL)
  await page.keyboard.up('ArrowDown'); await page.keyboard.up('ArrowRight');
  await freezeWhen('!s.airborne'); const tL = await G(() => window.__game.debug.game.runTime);
   await freezeWhen(`g.runTime > ${tL + 0.085}`); const dip = await G(() => window.__game.camera().dip);
   await freezeWhen(`g.runTime > ${tL + 0.22}`);
  const landed = await G(() => ({ landing: window.__game.debug.landing(), cam: window.__game.camera(), st: window.__game.state(), sfx: window.__game.debug.sfx().calls, occ: window.__game.debug.occluders(true) }));
  await page.screenshot({ path: `${OUT}/air-landing-ring.png` }); shots.push('air-landing-ring.png');
  await freezeWhen('document.querySelector("#hero .k-air:not(.out)")');
  await page.screenshot({ path: `${OUT}/run-hero-air.png` }); shots.push('run-hero-air.png');
  const airShot = compare(`${OUT}/run-hero-air.png`, `${OUT}/run-hero-air.png`, [0.2, 0.2, 0.8, 0.8]);
  await go();

  // ---- 4. ten pines, each passed 0.9 m away -------------------------------------------------------------------------------
  const trees = await G(() => {
    const c = window.__game.debug.course;
    const candidates = c.obstacles.filter((o) => o.kind === 'tree' && o.d > 150 && o.d < c.length - 80 && Math.abs(o.x - c.lineX(o.d)) < 13);
    const approaches = candidates.map((o) => {
      const x = o.x + (Math.sign(c.lineX(o.d) - o.x) || 1) * (o.r + 0.9);
      let start = o.d - 24;
      let clear = true;
      for (const other of c.obstacles) {
        if (Math.abs(x - other.x) > other.r + 0.45 || other.d + other.r < start || other.d - other.r > o.d + 8.5) continue;
        if (other.d >= o.d - 8) { clear = false; break; }
        start = other.d + other.r + 0.7;
      }
      return { d: o.d, x: o.x, r: o.r, aim: x, start, clear: clear && start < o.d - 6.5 };
    }).filter((o) => o.clear);
    const count = Math.min(10, approaches.length);
    return Array.from({ length: count }, (_, i) => approaches[Math.floor((i + 0.5) * approaches.length / count)]);
  });
  const skim = { trees: trees.length, samples: 0, blocked: [], gaps: [] };
  await G(() => window.__game.debug.setInvincible(false));
  const skimBefore = await G(() => window.__game.state());
  for (let i = 0; i < trees.length; i++) {
    const o = trees[i];
    await G(([start, x]) => { const D = window.__game.debug; D.freeze(false); D.teleportTo(start, x); D.game.skier.speed = 19; D.onStep((s) => { D.key('ArrowRight', x - s.x > 0.08); D.key('ArrowLeft', x - s.x < -0.08); }); }, [o.start, o.aim]);
    for (const off of [-6, -3, -1.5, -0.4, 0.5, 1.5, 3, 5, 8]) {
      await freezeWhen(`s.d > ${o.d + off}`);
      const v = await G(() => ({ occ: window.__game.debug.occluders(true), st: window.__game.state() }));
      skim.samples++; if (v.occ.length) skim.blocked.push(`tree@${Math.round(o.d)} +${off}: ${v.occ.join(', ')}`);
      if (off === 0.5) { skim.gaps.push(+(Math.abs(v.st.x - o.x) - o.r).toFixed(2)); if (i === 2 || i === 6) { await page.screenshot({ path: `${OUT}/skim-${i}.png` }); shots.push(`skim-${i}.png`); } }
      if (v.st.phase === 'crashed') skim.blocked.push(`tree@${Math.round(o.d)}: the skier hit it (gap ${Math.abs(v.st.x - o.x) - o.r})`);
    }
  }
  await G(() => { const D = window.__game.debug; D.onStep(null); D.key('ArrowRight', false); D.key('ArrowLeft', false); D.freeze(false); });
  const skimAfter = await G(() => window.__game.state());
  skim.nearMisses = skimAfter.nearMisses - skimBefore.nearMisses;
  skim.crashes = skimAfter.crashes - skimBefore.crashes;

  // ---- 5. three gates: take the first three gates, go round the rest -----------------------------------------------------
  await page.keyboard.press('KeyR'); await sleep(300);
  await G(() => {
    const D = window.__game.debug, c = D.course, g = D.game; D.setInvincible(true); D.skipCountdown();
    const sides = {}; window.__three = { broken: null, done: false };
    D.onStep((s) => {
      if (g.phase === 'finished') { for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp']) D.key(k, false); window.__three.done = true; D.onStep(null); return; }
      const next = c.gates[g.gateIndex];
      let tx = c.lineX(s.d + 9);
      if (next && g.gateIndex >= 3 && next.d - s.d < 50) { sides[g.gateIndex] ||= Math.sign(s.x - next.x) || 1; tx = next.x + sides[g.gateIndex] * (next.half + 3.6); }
      const steer = (tx - s.x) * 0.5 - s.heading * 1.5;
      D.key('ArrowRight', steer > 0.2); D.key('ArrowLeft', steer < -0.2); D.key('ArrowUp', !s.airborne);
    });
  });
  let brokenShot = false;
  for (const t5 = Date.now(); Date.now() - t5 < 200000;) {
    const v = await G(() => ({ done: window.__three.done, hero: window.__game.debug.hud().hero, broken: window.__game.debug.hud().comboBroken }));
    if (v.done) break;
    // (the clock is stopped for the still and the card's slam is let finish: the CSS runs on in real time)
    if (!brokenShot && v.hero && v.hero.text === 'COMBO BROKEN') { brokenShot = true; await G(() => window.__game.debug.freeze(true)); await sleep(450); await page.screenshot({ path: `${OUT}/run-combo-broken.png` }); shots.push('run-combo-broken.png'); await G(() => window.__game.debug.freeze(false)); }
    else await sleep(60);
  }
  await sleep(3400);
  await page.screenshot({ path: `${OUT}/finish-three-gates.png` }); shots.push('finish-three-gates.png');
  const three = await G(() => ({ result: window.__game.debug.game.result, hud: window.__game.debug.hud(), best: window.__game.state().best, sfx: window.__game.debug.sfx().calls, fig: window.__game.debug.figure() }));
  const r3 = three.result || {};

  const rise = +(lip.f.head - apex.f.head).toFixed(3);
  const checks = {
    'run finished': !!log.done,
    'occluders() stayed 0 for the whole run': log.occMax === 0,
    'never more than one hero callout': log.heroMax <= 1,
    'HUD: every piece on screen, nothing overlapping, on every frame of the run': log.layoutFrames === 0,
    'gates: at least 16 in 18': r.gatesPassed >= Math.ceil((r.gates * 16) / 18),
    'near misses: at least 5 in the run': r.nearMisses >= 5,
    'turbo: fired at least 3 times (g.turbos)': r.turbos >= 3,
    'turbo: a full meter left alone showed the prompt card and fired by itself': log.promptFrames > 0 && log.state.autoTurbos >= 1,
    'tricks: a spin and a grab were landed in the run': r.bestSpin >= 1 && r.grabs >= 1,
    'tuck passes 25 m/s': log.tuckMax > 25,
    'turbo kicks the lens more than 10 degrees over the base 56': log.turboFov > 56 + 10,
    'turbo strips are orange': log.rushHot > 0,
    'camera contract held (behind 3-25, height 0.8-12)': log.behind[0] >= 3 && log.behind[1] <= 25 && log.height[0] >= 0.8 && log.height[1] <= 12,
    'starburst: it is up when fired and gone again after': flashOn && flashGone,
    'starburst: the middle 60 % of the frame is not a flat colour': flash.centreStd > 12,
    'starburst: the middle 60 % is the same picture with and without it': flash.centreChanged < 0.002,
    'starburst: the border does change (the shards are there)': flash.borderChanged > 0.12,
    'turbo fired in the set piece and the centre of the frame is visible': fired >= 1 && turboShot.centreStd > 12,
    'big air: the lip still was on the ramp, the apex still in the air': !lip.air && apex.st.airborne && apex.st.air > 5,
    'big air: the helmet is at least 15 % of the frame higher at the top than on the lip': rise >= 0.15,
    'big air: the skier is at least 12 % of the frame tall at the top, and never a quarter of it (set piece and run)': apex.f.size >= 0.12 && apex.f.size < 0.25 && log.airSizeMax < 0.25,
    'big air: the lens is 6.1 to 7.8 m behind at the top (round 4 flew 4.6 m behind)': apex.cam.behind >= 6.1 && apex.cam.behind <= 7.8,
    'big air: the next gate is on screen at the top, clear of the skier': !!apex.gate && apex.gate.on && (apex.gate.top.y >= apex.f.feet - 0.02 || Math.abs(apex.gate.top.x - apex.f.x) > 0.08),
    'paper bits: none drawn within 2.6 m of the lens, none bigger than 0.09 rad as seen (0.15 for a gate splinter; the whole run)': log.bitNearest >= 2.6 && log.bitBiggest <= 0.15 && apex.bits.biggest <= 0.09,
    'gates: no gate card within 3 m of the lens in the bottom quarter of the frame, on any frame of the run': log.gateNear === 0,
    'gates: a frame after every gate pass (and on every other frame) gate cards cover under 4 % of the bottom quarter of the frame': log.afterPass.length >= r.gates && log.afterPass.every((q) => q.cover < 0.04 && q.near === 0) && log.gateCoverMax < 0.04,
    'turbo prompt: docked above the gauge with at least 8 px of air, on every frame it showed': log.promptFrames > 0 && log.promptGapMin >= 8 && log.promptGapMin < 999,
    'rush streaks: never inside the clear ellipse round the vanishing point': log.rushInnerMin >= 1,
    'rush streaks: saturated in a tuck, pale while cruising': log.rushSatTuck > 0 && log.rushSatCruise <= Math.max(2, log.cruiseFrames * 0.1),
    'gate streak: the counter ran on the combo tag ("GATE xN · STREAK") and reached the whole course': /^GATE x\d+ · STREAK$/.test(log.streakText) && log.streakMax === r.gates,
    'finish card: the best trick is named, and a first clean run flies no NEW RECORDS ribbon': /\d|GRAB/.test(log.hud.tricks) && !/NEW/.test(log.hud.ribbon),
    'three gates: a C, the card says what the gates cost, no NEW BEST / NEW RECORDS ribbon (the score is lower)': r3.gatesPassed === 3 && r3.grade === 'C' && three.hud.grade === 'C' && three.hud.ribbon === '' && three.hud.tip.includes(`NEEDS ${Math.ceil(0.7 * r3.gates)} OF ${r3.gates}`) && r3.score < r.score && three.best.score === r.score,
    'three gates: the first miss showed the red COMBO BROKEN card and played the clack-thud': brokenShot && (three.sfx.thud || 0) >= 1,
    'finish card: the skier is parked wholly in the frame, right of the card (helmet between 76 % and 95 % of the width)': three.fig.x > 0.76 && three.fig.x < 0.95,
    'big air: the callout screenshot has a visible scene in the centre': airShot.centreStd > 12,
    'big air: the lens tips up 4 to 6.5 degrees': apex.cam.pitch - lip.cam.pitch >= 4 && apex.cam.pitch - lip.cam.pitch <= 6.5,
    'big air: camera still behind and above at the top (the contract)': apex.cam.behind >= 3 && apex.cam.height >= 0.8,
    'big air: nothing blocks the view at the top or on the landing': apex.occ.length === 0 && landed.occ.length === 0,
    'landing: a ground ring sized by the air time, and a thump': !!landed.landing && landed.landing.reach > 4 && landed.landing.airTime > 1.2 && (landed.sfx.thump || 0) >= 1,
    'landing: the lens is knocked down (10 cm or more, a tenth of a second after touchdown)': dip <= -0.1,
    'ten pines skimmed inside 1.5 m, the view clear at every sample': skim.trees === 10 && skim.crashes === 0 && skim.blocked.length === 0 && skim.gaps.length === 10 && skim.gaps.every((g) => g > 0 && g < 1.5),
    'the skims were scored as near misses': skim.nearMisses >= 8,
    'zero console errors': errors.length === 0,
  };
  writeFileSync(`${OUT}/run-check.json`, JSON.stringify({ checks, log, flash, air: { lip, apex, rise, landed }, skim, three, errors, shots }, null, 2));
  for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k);
  console.log(JSON.stringify({ frames: log.frames, occFrames: log.occFrames, occNames: log.occNames, heroMax: log.heroMax, heroes: log.heroes, layoutBad: log.layoutBad, kmhMax: log.kmhMax, kmhAvg: log.kmhAvg, tuckMax: log.tuckMax, turboFov: log.turboFov, rushMax: log.rushMax, promptFrames: log.promptFrames, flashFrames: log.flashFrames, airHeadMin: log.airHeadMin, airSizeMin: log.airSizeMin, behind: log.behind, height: log.height, gates: { near: log.gateNear, coverMax: log.gateCoverMax, coverAt: log.gateCoverAt, nearest: log.gateNearest, afterPass: log.afterPass.length, afterMax: Math.max(0, ...log.afterPass.map((q) => q.cover)) }, promptGapMin: log.promptGapMin, bits: [log.bitNearest, log.bitBiggest], rush: { innerMin: log.rushInnerMin, satTuck: log.rushSatTuck, satCruise: log.rushSatCruise, cruise: log.cruiseFrames }, streak: [log.streakMax, log.streakText], finishHud: log.hud,
    three: { gates: `${r3.gatesPassed}/${r3.gates}`, grade: r3.grade, score: r3.score, capped: r3.capped, ribbon: three.hud.ribbon, tip: three.hud.tip, figX: three.fig.x, brokenShot },
    result: { time: r.time, score: r.score, grade: r.grade, gates: `${r.gatesPassed}/${r.gates}`, crashes: r.crashes, bestAir: r.bestAir, bestSpin: r.bestSpin, grabs: r.grabs, bestMult: r.bestMult, near: r.nearMisses, turbos: r.turbos, autoTurbos: log.state.autoTurbos, threads: log.state.threads },
    flash, air: { lipHead: lip.f.head, apexHead: apex.f.head, rise, size: apex.f.size, pitchUp: +(apex.cam.pitch - lip.cam.pitch).toFixed(2), apexCam: apex.cam.height, landing: landed.landing, dip }, skim, errors, shots }));
  code = Object.values(checks).every(Boolean) ? 0 : 1;
} finally { try { await browser?.close(); } catch {} try { process.kill(-server.pid, 'SIGTERM'); } catch {} }
process.exit(code);
