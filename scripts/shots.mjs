#!/usr/bin/env node
// Dev tool: review stills of the built game (dist/). Usage: node scripts/shots.mjs <outdir> [WxH] [query] [groups]
// Captures title, carve, tuck, brake, turbo (the starburst and the kick), a real gate pass, a close shave, ramp air
// with a spin and both grabs, the landing, moguls, a crash, the finish; logs the state with each. Every still taken
// during the run is also CHECKED: nothing may stand between the lens and the skier (debug.occluders() === 0) and the
// HUD must be fully on screen with nothing overlapping. Exit 1 if any check fails. groups: e.g. "air,crash".
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { layoutProblems } from './hud-layout.mjs';

const OUT = resolve(process.argv[2] || 'agent-logs/shots'); mkdirSync(OUT, { recursive: true });
const [W, H] = (process.argv[3] || '1280x720').split('x').map(Number);
const QUERY = process.argv[4] || 'test=1';
const PORT = 4900 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
let browser, fails = [];
const record = [];
try {
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(300); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, hasTouch: QUERY.includes('mobile') });
  page.on('console', (m) => { if (m.type() === 'error') { console.log('console error:', m.text()); fails.push(`console error: ${m.text()}`); } });
  page.on('pageerror', (e) => { console.log('pageerror:', e.message); fails.push(`pageerror: ${e.message}`); });
  await page.goto(`http://127.0.0.1:${PORT}/?${QUERY}`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
  /** check: 'view' = occluders must be 0, 'hud' = layout must be clean (both by default during the run). */
  const shot = async (n, { view = true, hud = true } = {}) => {
    const info = await page.evaluate(() => { const g = window.__game, s = g.state(), c = g.camera(); return { fps: g.perf().fps, d: s.distance, phase: s.phase, kmh: s.kmh, gatesPassed: s.gatesPassed, gatesMissed: s.gatesMissed, score: s.score, air: s.air, spin: s.spin, grab: s.grab, near: s.nearMisses, turbos: s.turbos, screen: g.debug.screen(), figure: g.debug.figure(), cam: { behind: c.behind, height: c.height, lateral: c.lateral, fov: c.fov, pitch: c.pitch, rise: c.rise }, occluders: g.debug.occluders(true), hud: g.debug.hud(), layout: g.debug.layout(), rush: g.perf().rush }; });
    await page.screenshot({ path: `${OUT}/${n}.png` });
    const bad = [];
    if (view && info.phase !== 'title' && info.occluders.length) bad.push(`view blocked by ${info.occluders.join(', ')}`);
    if (hud) bad.push(...layoutProblems(info.layout, W, H));
    for (const b of bad) { console.log('FAIL', n, b); fails.push(`${n}: ${b}`); }
    const { layout, ...rest } = info; record.push({ shot: n, ...rest, problems: bad });
    console.log('shot', n, JSON.stringify(rest));
    return info;
  };
  const G = (fn, arg) => page.evaluate(fn, arg);
  const only = process.argv[5] ? new Set(process.argv[5].split(',')) : null;   // e.g. "air,crash": just those groups
  const want = (k) => !only || only.has(k);
  if (want('title')) { await sleep(1500); await shot('01-title'); await page.keyboard.press('ArrowRight'); await sleep(350); await shot('01b-title-pick'); await page.keyboard.press('ArrowLeft'); await sleep(200); }
  await page.keyboard.press('Enter');
  if (want('title')) { await sleep(1300); await shot('02-countdown'); }
  await G(() => { window.__game.debug.setInvincible(true); window.__game.debug.skipCountdown(); });
  if (want('carve')) {
    await G(() => window.__game.debug.teleport(45)); await sleep(1800); await shot('03-straight');
    await page.keyboard.down('ArrowRight'); await sleep(900); await shot('04-carve-right'); await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft'); await sleep(1100); await shot('05-carve-left'); await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowUp'); await sleep(1500); await shot('06-tuck');
    // the same carve at tuck speed: the spray fan should be clearly bigger than in 04
    await sleep(1200); await page.keyboard.down('ArrowRight'); await sleep(800); await shot('06b-carve-fast'); await page.keyboard.up('ArrowRight'); await page.keyboard.up('ArrowUp');
    await page.keyboard.down('ArrowDown'); await sleep(450); await shot('07-brake'); await page.keyboard.up('ArrowDown');
  }
  if (want('turbo')) {
    // turbo: fill the meter hands-off (the prompt card and its fuse), then fire it: the starburst held for the still,
    // then the kick (FOV wide, orange rush strips)
    await G(() => window.__game.debug.teleport(505)); await sleep(1500);
    // (the still is taken with the clock stopped: on software GL a screenshot can take longer than the two-second fuse)
    await G(() => { window.__game.debug.game.turbo = 1; window.__game.debug.freezeWhen('g.turboFullT > 0.6'); }); await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 15000 }).catch(() => {}); await sleep(600);
    const st = await G(() => window.__game.state()), ready = await shot('06c-turbo-ready'); if (!st.turboFull) fails.push('06c: the meter is not full'); if (!ready.hud.prompt) fails.push('06c: no TURBO prompt card on a full meter');
    if (!ready.layout.some((r) => r.name === 'prompt')) fails.push('06c: the prompt card is not in the layout');
    await G(() => window.__game.debug.freeze(false));
    await page.keyboard.down('ArrowUp'); await page.waitForFunction(() => window.__game.state().turboActive, null, { timeout: 5000 }).catch(() => {});
    await G(() => window.__game.debug.flash(1500)); await sleep(250); await shot('06d-turbo-burst');
    await sleep(1500); await shot('06e-turbo-late');
    await page.keyboard.up('ArrowUp');
  }
  if (want('gate')) {
    // a real gate pass: line up 25 m before the next gate at the gate's own x, hold still, catch the pass
    const gate = await G(() => { const g = window.__game.debug.nextGate(); window.__game.debug.teleportTo(g.d - 45, g.x + 1.5); return g; });
    await page.waitForFunction((d) => window.__game.state().distance > d - 24, gate.d, { timeout: 8000 }).catch(() => {});
    await shot('08-gate-approach');
    await page.waitForFunction((d) => window.__game.state().distance > d + 2.5, gate.d, { timeout: 8000 }).catch(() => {});
    await sleep(140); await shot('08-gate');
    console.log('gate pass', JSON.stringify(await G(() => ({ gatesPassed: window.__game.state().gatesPassed, gatesMissed: window.__game.state().gatesMissed }))));
  }
  if (want('near')) {
    // a close shave: line up a metre off a pine planted beside the racing line (no invincibility: a real near miss),
    // then thread the gap between a pair
    await G(() => window.__game.debug.setInvincible(false));
    const near = await G(() => { const g = window.__game.debug, c = g.course, o = c.obstacles.find((q) => q.shave === 'near' && q.kind === 'tree' && q.d > g.game.skier.d + 40 && c.obstacles.some((f) => f.shave === 'far' && Math.abs(f.d - q.d) < 6)); const side = Math.sign(c.lineX(o.d) - o.x); g.teleportTo(o.d - 26, o.x + side * (o.r + 0.9)); return { d: o.d, n: g.game.nearMisses }; });
    await page.waitForFunction((d) => window.__game.state().distance > d - 9, near.d, { timeout: 8000 }).catch(() => {});
    await shot('09a-shave-approach');
    await page.waitForFunction((d) => window.__game.state().distance > d + 0.5, near.d, { timeout: 8000 }).catch(() => {});
    await sleep(120); const a = await shot('09b-near-miss'); if (!(a.near > near.n)) fails.push('09b: no near miss was scored');
    await sleep(700); await shot('09c-after-shave');
    const pair = await G(() => { const g = window.__game.debug, c = g.course, far = c.obstacles.find((q) => q.shave === 'far' && q.d > g.game.skier.d + 60), mate = c.obstacles.find((q) => q.shave === 'near' && Math.abs(q.d - far.d) < 6); g.teleportTo(mate.d - 24, (mate.x + far.x) / 2 + (c.lineX(mate.d - 24) - c.lineX(mate.d)) * 0); return { d: far.d, n: g.game.nearMisses }; });
    await page.waitForFunction((d) => window.__game.state().distance > d + 0.5, pair.d, { timeout: 8000 }).catch(() => {});
    await sleep(160); const b = await shot('09d-threaded'); if (!(b.near >= pair.n + 2)) fails.push(`09d: threading the pair scored ${b.near - pair.n} shaves, not 2`);
    await G(() => window.__game.debug.setInvincible(true));
  }
  if (want('smash')) {
    // the pole clip: line up just inside a gate's right pole, hold still, stop the clock a metre past the line
    const gate = await G(() => { const D = window.__game.debug, g = D.course.gates.find((q) => q.d > D.game.skier.d + 60) || D.course.gates[5]; D.teleportTo(g.d - 32, g.x + g.half - 0.4); return g; });
    const n0 = await G(() => window.__game.state().smashes);
    await G((d) => window.__game.debug.freezeWhen(`s.d > ${d + 1.4}`), gate.d); await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 15000 }).catch(() => {}); await sleep(500);
    const sm = await shot('08b-gate-smash'); const n1 = await G(() => window.__game.state().smashes);
    if (!(n1 > n0)) fails.push('08b: brushing the pole inside the gap was not a GATE SMASH');
    const bits = await G(() => window.__game.debug.bits()); if (!(bits.live >= 10)) fails.push(`08b: only ${bits.live} splinters in the air`);
    void sm; await G(() => window.__game.debug.freeze(false));
  }
  if (want('air')) {
    // big air, each still at an exact moment (the clock is stopped for the shot): the lip, the launch (the lens hangs
    // back), the top of the flight with a mute grab, a tail grab on the way down, the touchdown and its ring
    const ramp = await G(() => { const g = window.__game.debug, p = g.course.ramps.find((q) => q.d > g.game.skier.d + 40) || g.course.ramps[0]; g.game.turbo = 0; g.game.skier.turboT = 0; g.teleportTo(p.d - 40, p.x); return { d: p.d, len: p.len }; });
    const freezeWhen = async (cond) => { await G((src) => window.__game.debug.freezeWhen(src), cond); await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 15000 }).catch(() => {}); await sleep(450); };
    const go = () => G(() => window.__game.debug.freeze(false));
    // (the approach still is taken with the clock stopped too: at 120 km/h on software GL a screenshot can take longer
    // than the last 20 m to the lip, and the lip still would then be taken in the air past it)
    await page.keyboard.down('ArrowUp'); await freezeWhen(`s.d > ${ramp.d - 18}`); await shot('09-ramp-approach');
    await freezeWhen(`s.d > ${ramp.d + ramp.len - 1.3}`); const lip = await shot('10a-air-lip');
    if (lip.air > 0.05) fails.push(`air: the lip still was taken ${lip.air} m in the air, not on the ramp`); await G(() => { window.__game.debug.game.turbo = 0; });
    await page.keyboard.press('Space'); await page.keyboard.down('ArrowRight'); 
    await freezeWhen('s.airborne && s.airTime > 0.3'); await shot('10b-air-launch'); 
    await freezeWhen('s.airborne && s.vy <= 0'); const apex = await shot('10c-air-apex-mute-grab'); await page.keyboard.up('ArrowUp'); await page.keyboard.down('ArrowDown'); 
    await freezeWhen('!s.airborne || s.grabT > 0.38 && s.grab === "tail"'); const tail = await shot('10d-air-tail-grab'); await page.keyboard.up('ArrowDown'); 
    await freezeWhen('!s.airborne || (s.vy < -6 && s.air < 3.2)'); await shot('10e-air-fall'); await page.keyboard.up('ArrowRight'); await go();
    await freezeWhen('!s.airborne && s.airTime > 1'); const t0 = await G(() => window.__game.debug.game.runTime);
     await freezeWhen(`g.runTime > ${t0 + 0.1}`); await shot('11-landed'); 
    await freezeWhen(`g.runTime > ${t0 + 0.3}`); await shot('11a-landed-ring'); 
    await freezeWhen(`g.runTime > ${t0 + 1.0}`); await shot('11b-after-landing'); await go();
    const rise = +(lip.figure.head - apex.figure.head).toFixed(3), size = Math.min(apex.figure.size, tail.figure.size);
    const land = await G(() => ({ landing: window.__game.debug.landing(), grabs: window.__game.state().grabs, bestSpin: window.__game.state().bestSpin }));
    console.log('air figure', JSON.stringify({ lipHead: lip.figure.head, apexHead: apex.figure.head, rise, size, pitchUp: +(apex.cam.pitch - lip.cam.pitch).toFixed(2), apexHeight: apex.cam.height, ...land }));
    // (a frame held upright is 1.3x the lens and far taller than it is wide: the same skier is a smaller share of its height)
    const wantRise = H > W ? 0.1 : 0.15, wantSize = H > W ? 0.09 : 0.12;
    if (!(rise >= wantRise)) fails.push(`air: the helmet rose only ${rise} of the frame from the lip to the top of the flight (want >= ${wantRise})`);
    if (!(size >= wantSize)) fails.push(`air: the skier is ${size} of the frame tall (want >= ${wantSize})`);
    if (!(size < 0.25)) fails.push(`air: the skier is ${size} of the frame tall (want under a quarter: the landing must show)`);
    if (!(apex.cam.height >= 0.8 && apex.cam.behind >= 3)) fails.push('air: the camera contract broke at the top of the flight');
    if (!(land.grabs >= 2)) fails.push(`air: ${land.grabs} grabs landed, wanted the mute and the tail`);
    if (!(land.landing && land.landing.reach > 4)) fails.push('air: no big landing ring');
  }
  if (want('moguls')) {
    const mog = await G(() => window.__game.debug.course.mogulFields[0][0]);
    await G((d) => window.__game.debug.teleport(d - 16), mog); await sleep(700); await shot('12-moguls'); await sleep(900); await shot('12b-moguls-in');
  }
  if (want('crash')) {
    // crash into the next on-piste pine
    await G(() => { const g = window.__game.debug.game, c = window.__game.debug.course; window.__game.debug.setInvincible(false);
      const o = c.obstacles.find((q) => q.kind === 'tree' && q.d > g.skier.d + 60 && Math.abs(q.x - c.lineX(q.d)) < 12); window.__game.debug.teleportTo(o.d - 16, o.x); });
    await sleep(500); await shot('13-crash-before', { view: false });
    await page.waitForFunction(() => window.__game.state().phase === 'crashed', null, { timeout: 5000 }).catch(() => {});
    await sleep(350); await shot('13-crash', { view: false }); await sleep(500); await shot('13b-crash-late', { view: false });
    await G(() => window.__game.debug.setInvincible(true));
  }
  if (want('finish')) {
    await G(() => { window.__game.debug.setInvincible(true); window.__game.debug.teleport(window.__game.state().courseLength - 60); }); await sleep(1500); await shot('14-finish-approach');
    await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 20000 }).catch(() => {});
    await sleep(700); await shot('15a-finish-rows', { view: false }); await sleep(1900); await shot('15-finish-sheet', { view: false });
  }
  console.log('sfx', JSON.stringify(await G(() => { const x = window.__game.debug.sfx(); return { calls: x.calls, events: Object.keys(x.map).length }; })));
  writeFileSync(`${OUT}/shots.json`, JSON.stringify({ query: QUERY, size: [W, H], fails, record }, null, 2));
  console.log(fails.length ? `FAILED ${fails.length} check(s):\n  ${fails.join('\n  ')}` : 'ALL SHOT CHECKS PASS');
} finally {
  try { await browser?.close(); } catch {}
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}
process.exit(fails.length ? 1 : 0);
