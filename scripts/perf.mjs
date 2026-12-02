#!/usr/bin/env node
// Dev tool: frame rate, draw calls and triangles of the built game (dist/ of the current directory) at a few spots on
// the course, under the same software GL the verification uses. Usage: node scripts/perf.mjs [query]
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const PORT = 5100 + Math.floor(Math.random() * 90);
const query = new URLSearchParams(process.argv[2]);
query.set('test', '1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
let browser;
try {
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) break; } catch {} await sleep(300); }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
  console.log('ready in', ((Date.now() - t0) / 1000).toFixed(1), 's');
  await page.evaluate(() => { window.__game.debug.setInvincible(true); window.__game.debug.skipCountdown(); });
  for (const d of [60, 300, 640, 1000]) {
    await page.evaluate((x) => window.__game.debug.teleport(x), d); await sleep(4200);
    console.log('d', d, JSON.stringify(await page.evaluate(() => window.__game.perf())));
  }
} finally { try { await browser?.close(); } catch {} try { process.kill(-server.pid, 'SIGTERM'); } catch {} }
