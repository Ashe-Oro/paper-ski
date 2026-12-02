#!/usr/bin/env node
// Headless verification of the built game (dist/). Usage: node scripts/verify-play.mjs <outdir>
// Serves dist/ with vite preview, drives the controls through window.__game, checks zero console/page errors,
// checks the no-blur lens contract, measures top/middle/bottom sharpness, captures 5 screenshots. Exit 1 on any failure.
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(process.argv[2] || 'agent-logs/verify');
mkdirSync(OUT, { recursive: true });
const PORT = 4300 + Math.floor(Math.random() * 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = { checks: [], errors: [], screenshots: [], sharpness: {}, startedAt: new Date().toISOString() };
const check = (name, ok, detail = '') => { results.checks.push({ name, ok: !!ok, detail: String(detail) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

if (!existsSync('dist/index.html')) { console.error('dist/index.html missing: run npm run build first'); process.exit(1); }
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
let browser;
const finish = async (code) => {
  results.finishedAt = new Date().toISOString();
  results.passed = code === 0;
  writeFileSync(`${OUT}/verify-results.json`, JSON.stringify(results, null, 2));
  try { await browser?.close(); } catch {}
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
  process.exit(code);
};
const hardTimer = setTimeout(() => { check('verification finished within 6 min', false); finish(1); }, 360000);

try {
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) break; } catch {} await sleep(500); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') results.errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => results.errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => { if (!r.url().includes('favicon')) results.errors.push(`requestfailed: ${r.url()}`); });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${PORT}/?test=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.ready === true, null, { timeout: 90000 }).catch(() => {});
  const ready = await page.evaluate(() => !!(window.__game && window.__game.ready));
  check('game ready (window.__game.ready)', ready, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (!ready) { await page.screenshot({ path: `${OUT}/title.png` }); await finish(1); }
  const S = () => page.evaluate(() => window.__game.state());
  const shot = async (name) => { await sleep(120); await page.screenshot({ path: `${OUT}/${name}` }); results.screenshots.push(`${OUT}/${name}`); };

  check('title phase', (await S()).phase === 'title', (await S()).phase);
  await shot('title.png');

  const lens = await page.evaluate(() => window.__game.lens());
  check('no blur: lens contract maxBlur=0 vignette=0 blurPasses=0', lens && lens.maxBlur === 0 && lens.vignette === 0 && lens.blurPasses === 0, JSON.stringify(lens));

  await page.keyboard.press('Enter');
  await sleep(300);
  await page.evaluate(() => { window.__game.debug.setInvincible(true); window.__game.debug.skipCountdown(); });
  await sleep(400);
  check('run phase after start', (await S()).phase === 'run', (await S()).phase);
  await page.evaluate(() => window.__game.debug.teleport(40));
  await sleep(1200);

  const hold = async (key, ms, mid) => { await page.keyboard.down(key); const t = Date.now(); let m; while (Date.now() - t < ms) { await sleep(150); if (mid && !m) m = await mid(); } const s = await S(); await page.keyboard.up(key); return { s, m }; };

  // steering
  let a = await S();
  const right = await hold('ArrowRight', 1400, async () => { await shot('carving.png'); return S(); });
  const dxR = right.s.x - a.x;
  check('Right steers (steer>0, x moves)', right.m.steer > 0 && Math.abs(dxR) > 0.3, `steer=${right.m.steer} dx=${dxR.toFixed(2)}`);
  await sleep(300); a = await S();
  const left = await hold('ArrowLeft', 1400);
  const dxL = left.s.x - a.x;
  check('Left steers opposite to Right', left.s.steer < 0 && Math.sign(dxL) === -Math.sign(dxR) && Math.abs(dxL) > 0.3, `steer=${left.s.steer} dx=${dxL.toFixed(2)}`);
  const ad = await hold('d', 500); check('D also steers right', ad.s.steer > 0, `steer=${ad.s.steer}`);
  const aa = await hold('a', 500); check('A also steers left', aa.s.steer < 0, `steer=${aa.s.steer}`);
  await sleep(400);

  // chase camera: behind + above the skier, sways a little while carving, settles back when straight
  const camS = [];
  const camSample = async () => { const c = await page.evaluate(() => window.__game.camera()); camS.push(c); return c; };
  await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 8; i++) { await sleep(150); await camSample(); }
  await page.keyboard.up('ArrowRight'); await page.keyboard.down('ArrowLeft');
  for (let i = 0; i < 8; i++) { await sleep(150); await camSample(); }
  await page.keyboard.up('ArrowLeft');
  const swayMax = Math.max(...camS.map((c) => Math.abs(c.lateral)));
  await sleep(1600);
  const settled = await camSample();
  results.camera = { samples: camS, swayMax };
  check('camera behind skier (Mario Kart chase)', camS.every((c) => c.behind >= 3 && c.behind <= 25), camS.map((c) => c.behind.toFixed(1)).join(','));
  check('camera above skier', camS.every((c) => c.height >= 0.8 && c.height <= 12), camS.map((c) => c.height.toFixed(1)).join(','));
  check('camera sways a little when carving', swayMax > 0.05 && swayMax < 5, `max |lateral|=${swayMax.toFixed(2)}`);
  check('camera settles back behind when straight', Math.abs(settled.lateral) < 1.5, `lateral=${settled.lateral.toFixed(2)}`);

  // speed: up then down
  await page.evaluate(() => window.__game.debug.teleport(60));
  await sleep(500);
  a = await S();
  const up = await hold('ArrowUp', 2000);
  check('Up = tuck, speeds up', up.s.tuck && up.s.speed > a.speed + 0.5, `speed ${a.speed.toFixed(2)} -> ${up.s.speed.toFixed(2)} tuck=${up.s.tuck}`);
  const peak = up.s.speed;
  const down = await hold('ArrowDown', 2000);
  check('Down = brake, slows down', down.s.brake && down.s.speed < peak - 0.5, `speed ${peak.toFixed(2)} -> ${down.s.speed.toFixed(2)} brake=${down.s.brake}`);
  const w = await hold('w', 400); check('W also tucks', w.s.tuck, '');
  const s2 = await hold('s', 400); check('S also brakes', s2.s.brake, '');

  // jump (off the next ramp if there is one)
  const rampD = await page.evaluate(() => window.__game.debug.nearestRamp?.());
  if (typeof rampD === 'number' && isFinite(rampD)) { await page.evaluate((d) => window.__game.debug.teleport(Math.max(0, d - 6)), rampD); await sleep(250); }
  await page.keyboard.press('Space');
  let air = false, airShot = false;
  for (let i = 0; i < 16; i++) { await sleep(80); const s = await S(); if (s.airborne) { air = true; if (!airShot && i >= 2) { await page.screenshot({ path: `${OUT}/jump.png` }); results.screenshots.push(`${OUT}/jump.png`); airShot = true; } } }
  if (!airShot) await shot('jump.png');
  check('Space jumps (airborne)', air, `ramp at ${rampD}`);
  await sleep(1500);

  // slalom view
  const gateD = await page.evaluate(() => window.__game.debug.nearestGate());
  check('course has gates', typeof gateD === 'number' && isFinite(gateD), gateD);
  await page.evaluate((d) => window.__game.debug.teleport(Math.max(0, d - 14)), gateD);
  await sleep(700);
  await shot('slalom.png');

  // finish
  const st = await S();
  check('course length sane', st.courseLength > 200, st.courseLength);
  await page.evaluate((L) => window.__game.debug.teleport(L - 25), st.courseLength);
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 30000 }).catch(() => {});
  await page.keyboard.up('ArrowUp');
  const fin = await S();
  check('reaches finished phase', fin.phase === 'finished', `phase=${fin.phase} score=${fin.score} time=${fin.time}`);
  await sleep(1800);
  await shot('finish.png');

  // sharpness: mean |laplacian| per band on the carving shot (informational; flat sky can read low)
  try {
    const out = execFileSync('python3', ['-c', `
import sys,json,numpy as np
from PIL import Image
a=np.asarray(Image.open(sys.argv[1]).convert('L'),dtype=np.float32)
l=np.abs(4*a[1:-1,1:-1]-a[:-2,1:-1]-a[2:,1:-1]-a[1:-1,:-2]-a[1:-1,2:])
h=l.shape[0]; b=int(h*0.18)
print(json.dumps({'top':float(l[:b].mean()),'middle':float(l[b:-b].mean()),'bottom':float(l[-b:].mean()),'std':float(a.std())}))`, `${OUT}/carving.png`]).toString();
    results.sharpness = JSON.parse(out);
    check('frame not blank', results.sharpness.std > 8, `std=${results.sharpness.std.toFixed(1)}`);
    check('bottom band as crisp as middle (no bottom blur)', results.sharpness.bottom >= 0.4 * results.sharpness.middle, JSON.stringify(results.sharpness));
  } catch (e) { results.errors.push(`sharpness: ${e.message}`); }

  check('zero console/page errors', results.errors.length === 0, results.errors.slice(0, 5).join(' | '));
  clearTimeout(hardTimer);
  await finish(results.checks.every((c) => c.ok) ? 0 : 1);
} catch (e) {
  results.errors.push(`verify crashed: ${e.stack || e}`); check('verification ran', false, e.message);
  await finish(1);
}
