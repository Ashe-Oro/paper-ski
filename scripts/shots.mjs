#!/usr/bin/env node
// Dev tool: review stills of the built game (dist/). Usage: node scripts/shots.mjs <outdir> [WxH] [query]
// Captures title, carve, tuck, brake, air, gate, moguls, crash, finish (+ fps from the test hook).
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
  const shot = async (n) => { await page.screenshot({ path: `${OUT}/${n}.png` }); console.log('shot', n, JSON.stringify(await page.evaluate(() => ({ ...window.__game.perf(), d: window.__game.state().distance, phase: window.__game.state().phase })))); };
  const G = (fn, arg) => page.evaluate(fn, arg);
  await sleep(1500); await shot('01-title');
  await page.keyboard.press('Enter'); await sleep(1300); await shot('02-countdown');
  await G(() => { window.__game.debug.setInvincible(true); window.__game.debug.skipCountdown(); });
  await G(() => window.__game.debug.teleport(45)); await sleep(1800); await shot('03-straight');
  await page.keyboard.down('ArrowRight'); await sleep(900); await shot('04-carve-right'); await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft'); await sleep(1100); await shot('05-carve-left'); await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('ArrowUp'); await sleep(1500); await shot('06-tuck'); await page.keyboard.up('ArrowUp');
  await page.keyboard.down('ArrowDown'); await sleep(450); await shot('07-brake'); await page.keyboard.up('ArrowDown');
  const gate = await G(() => window.__game.debug.nearestGate());
  await G((d) => window.__game.debug.teleport(d - 22), gate); await sleep(900); await shot('08-gate');
  const ramp = await G(() => window.__game.debug.nearestRamp());
  await G((d) => window.__game.debug.teleport(d - 30), ramp); await page.keyboard.down('ArrowUp'); await sleep(900); await shot('09-ramp-approach');
  await page.waitForFunction((d) => window.__game.state().distance > d + 8.5, ramp, { timeout: 8000 }).catch(() => {});
  await page.keyboard.press('Space'); await sleep(420); await shot('10-air'); await page.keyboard.up('ArrowUp'); await sleep(1300); await shot('11-landed');
  const mog = await G(() => window.__game.debug.course.mogulFields[0][0]);
  await G((d) => window.__game.debug.teleport(d - 16), mog); await sleep(700); await shot('12-moguls');
  // crash into the next on-piste obstacle
  await G(() => { const g = window.__game.debug.game, c = window.__game.debug.course; window.__game.debug.setInvincible(false);
    const o = c.obstacles.find((q) => q.d > g.skier.d + 60 && Math.abs(q.x - c.lineX(q.d)) < 12); window.__game.debug.teleport(o.d - 9); g.skier.x = o.x; });
  await page.waitForFunction(() => window.__game.state().phase === 'crashed', null, { timeout: 5000 }).catch(() => {});
  await sleep(350); await shot('13-crash');
  await G(() => { window.__game.debug.setInvincible(true); window.__game.debug.teleport(window.__game.state().courseLength - 60); }); await sleep(1500); await shot('14-finish-approach');
  await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 20000 }).catch(() => {});
  await sleep(2000); await shot('15-finish-sheet');
} finally {
  try { await browser?.close(); } catch {}
  try { process.kill(-server.pid, 'SIGTERM'); } catch {}
}
