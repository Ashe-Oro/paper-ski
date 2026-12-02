#!/usr/bin/env node
// Dev tool: review stills of the built game (dist/). Usage: node scripts/shots.mjs <outdir> [WxH] [query] [groups]
// Captures title, carve, tuck, brake, a real gate pass, ramp air with a spin, moguls, a crash, the finish; logs the
// state with each (gates passed, where the skier is in the frame, the camera contract). groups: e.g. "air,crash".
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'agent-logs/shots'); mkdirSync(OUT, { recursive: true });
const [W, H] = (process.argv[3] || '1280x720').split('x').map(Number);
const QUERY = process.argv[4] || 'test=1';
const PORT = 4900 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
let browser;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(300); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, hasTouch: QUERY.includes('mobile') });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?${QUERY}`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
  const shot = async (n) => {
    await page.screenshot({ path: `${OUT}/${n}.png` });
    console.log('shot', n, JSON.stringify(await page.evaluate(() => { const g = window.__game, s = g.state(), c = g.camera(); return { fps: g.perf().fps, d: s.distance, phase: s.phase, kmh: s.kmh, gatesPassed: s.gatesPassed, gatesMissed: s.gatesMissed, score: s.score, air: s.air, spin: s.spin, screen: g.debug.screen(), cam: { behind: c.behind, height: c.height, lateral: c.lateral, fov: c.fov }, occluders: g.debug.occluders(true), hud: g.debug.hud(), rush: g.perf().rush }; })));
  };
  const G = (fn, arg) => page.evaluate(fn, arg);
  const only = process.argv[5] ? new Set(process.argv[5].split(',')) : null;   // e.g. "air,crash": just those groups
  const want = (k) => !only || only.has(k);
  if (want('title')) { await sleep(1500); await shot('01-title'); }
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
    // turbo: tuck at mid-course, fill the meter, catch the flash card, then the kick (FOV wide, orange rush strips)
    await G(() => window.__game.debug.teleport(505)); await page.keyboard.down('ArrowUp'); await sleep(2600); await shot('06c-tuck-fast');
    await G(() => { window.__game.debug.game.turbo = 1; }); await sleep(450); await shot('06d-turbo'); await sleep(900); await shot('06e-turbo-late');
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
  if (want('air')) {
    const ramp = await G(() => window.__game.debug.nearestRamp());
    const rx = await G(() => window.__game.debug.course.ramps.find((p) => p.d > window.__game.state().distance).x);
    await G(([d, x]) => window.__game.debug.teleportTo(d - 34, x), [ramp, rx]); await page.keyboard.down('ArrowUp'); await sleep(900); await shot('09-ramp-approach');
    await page.waitForFunction((d) => window.__game.state().distance > d + 8.6, ramp, { timeout: 8000 }).catch(() => {});
    await page.keyboard.press('Space'); await page.keyboard.up('ArrowUp'); await page.keyboard.down('ArrowRight');
    await sleep(330); await shot('10-air-launch'); await sleep(330); await shot('10-air'); await sleep(420); await shot('10-air-peak'); await sleep(420); await shot('10-air-fall');
    await page.keyboard.up('ArrowRight');
    await page.waitForFunction(() => !window.__game.state().airborne, null, { timeout: 5000 }).catch(() => {});
    await sleep(110); await shot('11-landed'); await sleep(900); await shot('11b-after-landing');
  }
  if (want('moguls')) {
    const mog = await G(() => window.__game.debug.course.mogulFields[0][0]);
    await G((d) => window.__game.debug.teleport(d - 16), mog); await sleep(700); await shot('12-moguls');
  }
  if (want('crash')) {
    // crash into the next on-piste pine
    await G(() => { const g = window.__game.debug.game, c = window.__game.debug.course; window.__game.debug.setInvincible(false);
      const o = c.obstacles.find((q) => q.kind === 'tree' && q.d > g.skier.d + 60 && Math.abs(q.x - c.lineX(q.d)) < 12); window.__game.debug.teleportTo(o.d - 16, o.x); });
    await sleep(500); await shot('13-crash-before');
    await page.waitForFunction(() => window.__game.state().phase === 'crashed', null, { timeout: 5000 }).catch(() => {});
    await sleep(350); await shot('13-crash'); await sleep(500); await shot('13b-crash-late');
    await G(() => window.__game.debug.setInvincible(true));
  }
  if (want('finish')) {
    await G(() => { window.__game.debug.setInvincible(true); window.__game.debug.teleport(window.__game.state().courseLength - 60); }); await sleep(1500); await shot('14-finish-approach');
    await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 20000 }).catch(() => {});
    await sleep(700); await shot('15a-finish-rows'); await sleep(1900); await shot('15-finish-sheet');
  }
  console.log('sfx', JSON.stringify(await G(() => { const x = window.__game.debug.sfx(); return { calls: x.calls, events: Object.keys(x.map).length }; })));
} finally {
  try { await browser?.close(); } catch {}
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}
