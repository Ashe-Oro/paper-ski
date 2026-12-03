// Open the production build for a review, using a fresh, disposable browser profile.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { preview } from 'vite';

export async function withGamePage(review, errors = [], query = 'test=1') {
  if (!existsSync('dist/index.html')) throw new Error('Run npm run build before capturing the game.');
  const logs = resolve('agent-logs');
  mkdirSync(logs, { recursive: true });
  const scratch = mkdtempSync(resolve(logs, 'browser-'));
  const previousTmp = process.env.TMPDIR;
  process.env.TMPDIR = scratch;
  let server, browser;
  try {
    const { chromium } = await import('playwright');
    const systemChrome = '/usr/bin/google-chrome';
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || (existsSync(systemChrome) ? systemChrome : undefined),
      headless: true,
      env: { ...process.env, XDG_CONFIG_HOME: scratch, XDG_CACHE_HOME: scratch },
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', message => {
      const type = message.type(), text = message.text();
      if (type === 'error' || (type === 'warning' && /willReadFrequently/i.test(text))) {
        errors.push(`Console ${type}: ${text}`);
      }
    });
    page.on('pageerror', e => errors.push(e.stack || e.message));
    page.on('requestfailed', r => errors.push(`Request failed: ${r.url()}`));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
    await review(page);
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    try { await browser?.close(); } finally {
      try { await server?.close(); } finally {
        if (previousTmp === undefined) delete process.env.TMPDIR;
        else process.env.TMPDIR = previousTmp;
        rmSync(scratch, { recursive: true, force: true });
      }
    }
  }
}

// The render loop draws the exact physics step that meets the predicate, even on software GL.
export async function freezeWhen(page, predicate) {
  await page.evaluate(test => window.__game.debug.freezeWhen(test), predicate);
  await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 30000 });
}

// Position on snow, jump, then hold the trick keys during the flight.
// The ground-pass check uses the identical approach.
export async function approachRail(page, rail) {
  await page.evaluate(r => {
    const debug = window.__game.debug;
    debug.freeze(true);
    debug.teleportTo(r.d - 6, r.x);
    debug.game.skier.speed = 20;
  }, rail);
}

/** Load the same build again with another query (another run, ?low=1) and wait until it is ready. */
export async function openGame(page, query) {
  await page.goto(new URL('/?' + query, page.url()).href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
}

// v1.7.0: jump onto the rail riding along it (a 50-50, with a grab held through the hop), then switch the stance on
// the rail with a fresh Right press (the active mid-grind input): the skis swing across it into a boardslide.
export async function mountRail(page, rail, { stance = true } = {}) {
  await approachRail(page, rail);
  await page.keyboard.press('Space');
  await freezeWhen(page, `s.airborne || s.d > ${rail.d}`);
  if (!(await page.evaluate(() => window.__game.state().airborne))) {
    throw new Error('Space did not launch from the rail approach');
  }
  await page.keyboard.down('e');
  await freezeWhen(page, `s.rail || !s.airborne || s.d > ${rail.d + rail.len}`);
  await page.keyboard.up('e');
  const mounted = await page.evaluate(() => window.__game.state());
  if (mounted.rail !== rail.id) throw new Error(`Jump missed rail ${rail.id} at ${mounted.distance} m`);
  if (stance) {
    await freezeWhen(page, 's.grindDistance >= 3 || !s.rail');
    await page.keyboard.down('ArrowRight');
    await freezeWhen(page, 's.railStance === 1 || !s.rail');
    await page.keyboard.up('ArrowRight');
  }
  await freezeWhen(page, 's.grindDistance >= 10 || !s.rail');
  return mounted;
}
