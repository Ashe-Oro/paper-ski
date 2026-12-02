#!/usr/bin/env node
// Verify the production build with real keyboard events. The harness lines up features and
// stops on precise physics steps so the same checks work on a software-rendered frame.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withGamePage, freezeWhen, approachRail, mountRail } from './review-game.mjs';
import { layoutProblems } from './hud-layout.mjs';

const out = resolve(process.argv[2] || 'agent-logs/verify');
mkdirSync(out, { recursive: true });
const results = { checks: [], errors: [], screenshots: [], startedAt: new Date().toISOString() };
function check(name, ok, detail) {
  results.checks.push({ name, ok: !!ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', name, detail ?? '');
}

try {
  await withGamePage(async page => {
    const state = () => page.evaluate(() => window.__game.state());
    const camera = () => page.evaluate(() => window.__game.camera());
    const shot = async name => {
      const path = resolve(out, name + '.png');
      await page.screenshot({ path });
      results.screenshots.push(path);
    };
    const advance = async seconds => {
      const until = await page.evaluate(t => window.__game.debug.game.runTime + t, seconds);
      await freezeWhen(page, 'g.runTime >= ' + until);
    };
    const hold = async (key, seconds) => {
      await page.keyboard.down(key);
      await advance(seconds);
      await page.keyboard.up(key);
      return state();
    };
    const records = () => page.evaluate(() => Object.fromEntries(
      Object.entries(localStorage).filter(([key]) => key.startsWith('paper-ski-best-'))
    ));
    const recordsBefore = await records();

    check('game ready on title', (await state()).phase === 'title');
    await shot('title');
    const lens = await page.evaluate(() => window.__game.lens());
    check('full-frame crisp lens', lens.maxBlur === 0 && lens.vignette === 0 && lens.blurPasses === 0, lens);
    await page.keyboard.press('Enter');
    check('Enter starts countdown', (await state()).phase === 'countdown');
    await page.evaluate(() => {
      const d = window.__game.debug;
      d.freeze(true); d.skipCountdown(); d.teleport(8);
    });
    check('run phase after start', (await state()).phase === 'run');

    const before = await state();
    const right = await hold('ArrowRight', 0.9);
    const camRight = await camera();
    await shot('carving');
    const left = await hold('ArrowLeft', 1.45);
    const camLeft = await camera();
    check('Right and Left carve in opposite directions', right.steer > 0 && right.x > before.x + 0.3 && left.steer < 0 && left.x < right.x - 0.3);
    check('D steers right', (await hold('d', 0.55)).steer > 0);
    check('A steers left', (await hold('a', 0.55)).steer < 0);
    await advance(1.6);
    const settled = await camera();
    results.camera = [camRight, camLeft, settled];
    check('chase camera stays behind and above', results.camera.every(c => c.behind >= 3 && c.behind <= 25 && c.height >= 0.8 && c.height <= 12));
    check('camera sways on each carve, then settles', camRight.lateral < -0.05 && camLeft.lateral > 0.05 && Math.max(Math.abs(camRight.lateral), Math.abs(camLeft.lateral)) < 5 && Math.abs(settled.lateral) < 1.5);

    await page.evaluate(() => window.__game.debug.teleport(0));
    const cruise = await state();
    const up = await hold('ArrowUp', 2.5);
    check('Up accelerates hard in a tuck', up.tuck && up.speed > cruise.speed + 5 && up.speed > 28, [cruise.speed, up.speed]);
    const down = await hold('ArrowDown', 1.45);
    check('Down brakes', down.brake && down.speed < up.speed - 5);
    check('W tucks', (await hold('w', 0.4)).tuck);
    check('S brakes', (await hold('s', 0.4)).brake);

    const beforeTrick = await state();
    const lip = await page.evaluate(() => {
      const d = window.__game.debug, p = d.course.ramps.find(r => r.line === 'main');
      d.teleportTo(p.d - 4, p.x);
      return p.d + p.len;
    });
    await page.keyboard.down('Space');
    await freezeWhen(page, 's.d >= ' + (lip - 0.7));
    await page.keyboard.up('Space');
    await freezeWhen(page, 's.airborne && s.airTime > 0.04');
    await page.keyboard.press('q');
    await page.keyboard.down('e');
    await page.keyboard.down('d');
    await freezeWhen(page, 's.airborne && s.airTime > 0.52');
    await page.keyboard.up('e'); await page.keyboard.up('d');
    const air = await state();
    check('Space pops the ramp, Q flips and E grabs', air.airborne && air.air > 1 && Math.abs(air.flip) > 1 && air.airGrabs > 0, air.grab);
    await shot('jump');
    await freezeWhen(page, '!s.airborne');
    const land = await state();
    check('clean flip and grab bank points and earn turbo', land.phase === 'run' && land.flips > beforeTrick.flips &&
      land.grabs > beforeTrick.grabs && land.score > beforeTrick.score && land.turbo > beforeTrick.turbo && land.chainPoints === 0, land);

    const rail = await page.evaluate(() => window.__game.debug.course.rails.find(r =>
      r.kind === 'origami' && r.line === 'main' && r.d > 350 && r.x === r.endX));
    await approachRail(page, rail);
    await freezeWhen(page, `s.d >= ${rail.d + rail.len + 1}`);
    const pass = await state();
    check('ground pass by a box awards no grind', pass.phase === 'run' && pass.grinds === land.grinds && pass.rail === null);

    await mountRail(page, rail);
    const grind = await state();
    check('Space mounts the box and opens a grind chain', grind.rail === rail.id && grind.chainPoints > 0 && grind.grind.length > 0, grind.grind);
    await freezeWhen(page, `s.d >= ${rail.d + rail.len - 3}`);
    const approachEnd = await state();
    await page.keyboard.press('Space');
    await freezeWhen(page, 's.airborne');
    const pop = await state();
    check('timed Space pops off the rail with a burst', pop.rail === null && pop.boost > 0 && pop.speed > approachEnd.speed);

    const cp = await page.evaluate(() => {
      const d = window.__game.debug, cp = d.course.checkpoints[0];
      d.teleportTo(cp.d - 10, d.course.lineX(cp.d));
      return cp.d;
    });
    await page.keyboard.down('w');
    await freezeWhen(page, 's.d >= ' + (cp + 1));
    await page.keyboard.up('w');
    const split = await state();
    check('crossing the first checkpoint records a sector split', split.sector === 2 && split.splits.some(q => q.split > 0), split.splits);
    const gate = await page.evaluate(() => {
      const d = window.__game.debug, q = d.nextGate();
      d.teleportTo(q.d - 20, q.x);
      return q;
    });
    await freezeWhen(page, 's.d >= ' + (gate.d - 12));
    await shot('slalom');
    check('course has slalom gates', Number.isFinite(gate.d));
    check('course length is four times the original', split.courseLength === 1680 * 4, split.courseLength);
    const distance = await page.locator('#sector .distance').textContent();
    const layout = await page.evaluate(() => window.__game.debug.layout());
    check('distance and course length fit in the HUD', /[\d.]+\s*\/\s*6\.7\s*km/i.test(distance) &&
      layoutProblems(layout, 1280, 720).length === 0, distance);

    await page.keyboard.down('ArrowUp');
    // Probe the very first finished step inside the page so that the GPU/readback
    // latency of a software-rendered frame cannot consume the 850 ms window.
    await page.evaluate(() => {
      const d = window.__game.debug;
      d.teleport(d.course.length - 15);
      d.freezeWhen((s, game) => {
        if (game.phase !== 'finished') return false;
        const phases = [];
        for (const [code, key] of [['Space', ' '], ['Enter', 'Enter'], ['KeyR', 'r'], ['Escape', 'Escape']]) {
          for (const event of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(event, { code, key, bubbles: true }));
          phases.push(game.phase);
        }
        document.getElementById('f-replay').click();
        phases.push(game.phase);
        window.finishLockPhases = phases;
        return true;
      });
    });
    await page.waitForFunction(() => window.finishLockPhases, null, { timeout: 30000 });
    const immediate = await page.evaluate(() => window.finishLockPhases);
    await page.keyboard.up('ArrowUp');
    check('finish lock protects the card from Space, Enter, R, Esc and Replay', immediate.every(phase => phase === 'finished'), immediate);
    check('reaches finish', (await state()).phase === 'finished');
    await page.evaluate(() => window.__game.debug.freeze(false));
    await page.waitForFunction(() => document.querySelector('#f-grade.in') && !document.querySelector('#f-replay').disabled);
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    check('Space mashing after the lock keeps the results open', (await state()).phase === 'finished');
    await shot('finish');
    const recordState = await state();
    check('debug finish preserves every real record', recordState.debugRun && JSON.stringify(await records()) === JSON.stringify(recordsBefore));
    await page.keyboard.press('Enter');
    check('Enter after the lock starts replay', (await state()).phase === 'countdown');

    await page.evaluate(() => {
      const d = window.__game.debug;
      d.skipCountdown(); d.teleportFinish();
    });
    await page.waitForFunction(() => window.__game.state().phase === 'finished' && !document.querySelector('#f-back').disabled);
    await page.getByRole('button', { name: /^choose a run$/i }).press('Enter');
    check('Enter on Choose a Run returns to run selection', (await state()).phase === 'title');

    const pauseLip = await page.evaluate(() => {
      const d = window.__game.debug, ramp = d.course.ramps.find(r => r.line === 'main');
      d.skipCountdown(); d.freeze(true); d.teleport(ramp.d + ramp.len - 3, ramp.x);
      d.game.skier.speed = 16; d.game.turbo = 1;
      return ramp.d + ramp.len;
    });
    await page.keyboard.down('Space');
    await freezeWhen(page, 's.lipRamp');
    await page.keyboard.down('Shift');
    // Deliver blur after the game's R keydown handler, before a slow render
    // frame can poll the hold guard or spend the queued Shift.
    await page.evaluate(() => {
      window.addEventListener('keydown', () => {
        window.dispatchEvent(new FocusEvent('blur'));
        window.__game.debug.freeze(false);
      }, { once: true });
    });
    await page.keyboard.down('r');
    const blurred = await state();
    await page.waitForTimeout(700); // longer than the restart guard
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const waiting = await state();
    const cleared = await page.evaluate(() => {
      const d = window.__game.debug, s = d.game.skier;
      return !d.frozen() && !s.lipRamp && !s.charging && s.jumpCharge === 0 && document.querySelector('#guard').hidden;
    });
    check('blur with Space, Shift and restart held freezes the clock and cancels the pop and guard',
      blurred.paused && waiting.paused && waiting.phase === 'run' && blurred.time === waiting.time &&
      blurred.distance === waiting.distance && waiting.turboFull && cleared);

    await page.evaluate(lip => window.__game.debug.freezeWhen((s, g) =>
      g.phase !== 'run' || s.popped || g.turbos > 0 || s.d > lip + 15), pauseLip);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__game.debug.frozen(), null, { timeout: 30000 });
    const resumed = await state();
    for (const key of ['Space', 'Shift', 'r']) await page.keyboard.up(key);
    check('resume crosses the lip with the original meter and run, even while the old keys are held',
      !resumed.paused && resumed.phase === 'run' && resumed.time > waiting.time && resumed.distance > pauseLip + 15 &&
      resumed.turboFull && resumed.turbos === 0 && (await state()).phase === 'run');

    await page.evaluate(() => window.__game.debug.teleport(8));
    await page.keyboard.press('Space'); await page.keyboard.press('Shift');
    await advance(0.05);
    const fresh = await state();
    check('fresh Space and Shift after resume jump and spend turbo', fresh.airborne && fresh.turboActive && fresh.turbos === 1);
    for (const key of ['r', 'Escape', 'Backspace']) await page.keyboard.press(key);
    check('short R, Escape and Backspace presses leave the race running', (await state()).phase === 'run');
    await page.keyboard.down('r');
    await page.waitForFunction(() => window.__game.state().phase === 'countdown', null, { timeout: 10000 });
    await page.keyboard.up('r');
    check('holding R resets the race', (await state()).distance < 1);
    await page.evaluate(() => window.__game.debug.skipCountdown());
    await page.keyboard.down('Escape');
    await page.waitForFunction(() => window.__game.state().phase === 'title', null, { timeout: 10000 });
    await page.keyboard.up('Escape');
    check('holding Escape returns to run selection', (await state()).phase === 'title');
    await page.keyboard.press('ArrowRight');
    const picked = await page.evaluate(() => window.__game.debug.runs().picked);
    await page.keyboard.press('r');
    await page.waitForFunction(id => window.__game?.ready && window.__game.state().run === id &&
      ['run', 'countdown'].includes(window.__game.state().phase), picked, { timeout: 90000 });
    check('title R starts the highlighted mountain', (await state()).run === picked, picked);

    const stats = execFileSync('python3', ['-c', `
import json, sys, numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('L'), dtype=np.float32)
l = np.abs(4*a[1:-1,1:-1]-a[:-2,1:-1]-a[2:,1:-1]-a[1:-1,:-2]-a[1:-1,2:])
b = int(l.shape[0] * 0.18)
print(json.dumps(dict(top=float(l[:b].mean()), middle=float(l[b:-b].mean()), bottom=float(l[-b:].mean()), std=float(a.std()))))`, resolve(out, 'carving.png')]);
    results.sharpness = JSON.parse(stats);
    check('frame is not blank', results.sharpness.std > 8, results.sharpness);
    check('bottom band remains crisp', results.sharpness.bottom >= 0.4 * results.sharpness.middle);
  }, results.errors);
} catch (e) {
  results.errors.push(e.message);
  console.error(e.message);
} finally {
  check('zero browser and verification errors', results.errors.length === 0);
  results.passed = results.checks.every(c => c.ok);
  results.finishedAt = new Date().toISOString();
  writeFileSync(resolve(out, 'verify-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = results.passed ? 0 : 1;
}
