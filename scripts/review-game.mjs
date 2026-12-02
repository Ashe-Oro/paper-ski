// Open the production build for a review, using a fresh, disposable browser profile.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { preview } from 'vite';

export async function withGamePage(review, errors = []) {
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
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.stack || e.message));
    page.on('requestfailed', r => errors.push(`Request failed: ${r.url()}`));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?test=1`, { waitUntil: 'load' });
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
