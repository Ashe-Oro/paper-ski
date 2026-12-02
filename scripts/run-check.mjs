#!/usr/bin/env node
// Dev tool: one full scripted run of the built game (dist/), start to finish, driven through the real keys by a small
// bot in the page (steer at the racing line, tuck, pop the ramps, spin). Every frame it records what the reviewer asked
// to be true: nothing standing between the lens and the skier (debug.occluders() === 0), never more than one hero
// callout, the speed and the turbo lens kick. Writes run-check.json and a few stills. Usage: node scripts/run-check.mjs <outdir>
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'agent-logs/run-check'); mkdirSync(OUT, { recursive: true });
const PORT = 5200 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
let browser, code = 1;
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(300); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?test=1`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
  await page.evaluate(() => {
    const G = window.__game, D = G.debug, c = D.course, g = D.game;
    D.skipCountdown();
    const log = window.__run = { frames: 0, occMax: 0, occFrames: 0, occNames: {}, heroMax: 0, heroes: {}, kmhMax: 0, kmhSum: 0, fovMax: 0, fovBase: 0, turboFov: 0, turbos: 0, tuckMax: 0, arrowFrames: 0, rushHot: 0, rushMax: 0, behind: [9, 0], height: [99, 0], want: null };
    const set = (code, on) => D.key(code, on);
    const tick = () => {
      const s = g.skier, st = G.state();
      if (st.phase === 'finished') { log.done = true; log.result = g.result; for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp']) set(k, false); return; }
      requestAnimationFrame(tick);
      // the bot: aim a little ahead along the racing line, tuck all the way, pop each ramp at the lip, spin in the air
      const tx = c.lineX(s.d + 9), steer = (tx - s.x) * 0.5 - s.heading * 1.5, trick = s.airborne && s.offRamp;
      set('ArrowRight', trick ? s.airTime < 1.1 : steer > 0.25); set('ArrowLeft', !trick && steer < -0.25); set('ArrowUp', !s.airborne);
      if (!s.airborne && c.ramps.some((p) => s.d > p.d + p.len - 1.2 && s.d < p.d + p.len)) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      // the record
      log.frames++;
      const occ = D.occluders(true); if (occ.length) { log.occFrames++; for (const n of occ) { const key = `${n} skier@${Math.round(st.distance)} x${st.x.toFixed(1)} air${st.air.toFixed(1)}`; log.occNames[key] = (log.occNames[key] || 0) + 1; } } log.occMax = Math.max(log.occMax, occ.length);
      const h = D.hud(); log.heroMax = Math.max(log.heroMax, h.heroes); if (h.hero) log.heroes[h.hero.text] = (log.heroes[h.hero.text] || 0) + 1; if (h.arrow[0] !== '0') log.arrowFrames++;
      const cam = G.camera(), p = G.perf();
      log.kmhMax = Math.max(log.kmhMax, st.kmh); log.kmhSum += st.kmh; if (st.tuck && !st.turboActive) log.tuckMax = Math.max(log.tuckMax, st.speed);
      log.fovMax = Math.max(log.fovMax, cam.fov); if (st.turboActive) { log.turboFov = Math.max(log.turboFov, cam.fov); if (p.rushHot) log.rushHot++; }
      log.rushMax = Math.max(log.rushMax, p.rush);
      log.behind = [Math.min(log.behind[0], cam.behind), Math.max(log.behind[1], cam.behind)]; log.height = [Math.min(log.height[0], cam.height), Math.max(log.height[1], cam.height)];
      log.want = st.turboActive ? 'turbo' : h.hero ? `hero-${h.hero.kind}` : null; log.d = st.distance;
    };
    requestAnimationFrame(tick);
  });
  // stills at natural moments of the run: each kind of hero card once, turbo once, a gate coming up
  const seen = new Set(), shots = [];
  const t0 = Date.now();
  let gateShots = 0;
  while (Date.now() - t0 < 200000) {
    const { done, want, d } = await page.evaluate(() => ({ done: !!window.__run.done, want: window.__run.want, d: window.__run.d }));
    if (done) break;
    const gate = await page.evaluate(() => { const g = window.__game.debug.nextGate(); return g ? g.d - window.__game.state().distance : 1e9; });
    const name = want && !seen.has(want) ? want : (gate > 16 && gate < 30 && gateShots < 2 ? `gate-ahead-${++gateShots}` : null);
    if (name) { seen.add(name); await page.screenshot({ path: `${OUT}/run-${name}.png` }); shots.push(`run-${name}.png`); if (name.startsWith('gate')) await sleep(2500); }
    else await sleep(60);
  }
  await sleep(2800);
  await page.screenshot({ path: `${OUT}/run-finish.png` }); shots.push('run-finish.png');
  const log = await page.evaluate(() => { const l = window.__run; return { ...l, kmhAvg: Math.round(l.kmhSum / Math.max(1, l.frames)), state: window.__game.state(), hud: window.__game.debug.hud(), perf: window.__game.perf() }; });
  const r = log.result || {};
  const checks = {
    'run finished': !!log.done,
    'occluders() stayed 0 for the whole run': log.occMax === 0,
    'never more than one hero callout': log.heroMax <= 1,
    'gates: at least 16 in 18': r.gatesPassed >= Math.ceil((r.gates * 16) / 18),
    'tuck passes 25 m/s': log.tuckMax > 25,
    'turbo kicks the lens more than 10 degrees over the base 56': log.turboFov > 56 + 10,
    'turbo strips are orange': log.rushHot > 0,
    'camera contract held (behind 3-25, height 0.8-12)': log.behind[0] >= 3 && log.behind[1] <= 25 && log.height[0] >= 0.8 && log.height[1] <= 12,
    'zero console errors': errors.length === 0,
  };
  writeFileSync(`${OUT}/run-check.json`, JSON.stringify({ checks, log, errors, shots }, null, 2));
  for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k);
  console.log(JSON.stringify({ frames: log.frames, occFrames: log.occFrames, occNames: log.occNames, heroMax: log.heroMax, heroes: log.heroes, kmhMax: log.kmhMax, kmhAvg: log.kmhAvg, tuckMax: log.tuckMax, turboFov: log.turboFov, rushMax: log.rushMax, arrowFrames: log.arrowFrames, behind: log.behind, height: log.height,
    result: { time: r.time, score: r.score, grade: r.grade, gates: `${r.gatesPassed}/${r.gates}`, crashes: r.crashes, bestAir: r.bestAir, bestSpin: r.bestSpin, bestMult: r.bestMult, near: r.nearMisses }, shots }));
  code = Object.values(checks).every(Boolean) ? 0 : 1;
} finally { try { await browser?.close(); } catch {} try { process.kill(-server.pid, 'SIGTERM'); } catch {} }
process.exit(code);
