#!/usr/bin/env node
// Verify the production build with real keyboard events. The harness lines up features and
// stops on precise physics steps so the same checks work on a software-rendered frame.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withGamePage, freezeWhen } from './review-game.mjs';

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

    const lip = await page.evaluate(() => {
      const d = window.__game.debug, p = d.course.ramps.find(r => r.line === 'main');
      d.teleportTo(p.d + p.len - 2.5, p.x);
      return p.d + p.len;
    });
    await freezeWhen(page, 's.d >= ' + (lip - 0.7));
    await page.keyboard.press('Space');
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
    check('tricks bank on landing and kick the speed', land.phase === 'run' && land.flips > 0 && land.grabs > 0 && land.combo > 1 && land.boost > 0);

    const rail = await page.evaluate(() => {
      const d = window.__game.debug, r = d.course.rails.find(r => r.d > d.game.skier.d + 12) ?? d.course.rails[0];
      d.teleportTo(r.d - 4, r.x + 1.25);
      return r;
    });
    await page.keyboard.down('ArrowUp');
    await freezeWhen(page, 's.rail && s.d > ' + (rail.d + 5));
    const grind = await state();
    check('skiing near a rail catches it and scores a grind', grind.rail === rail.id && grind.grinds > 0 && grind.grind.length > 0);
    await page.keyboard.press('Space');
    await freezeWhen(page, 's.airborne');
    const pop = await state();
    check('Space pops the rail with a speed burst', pop.rail === null && pop.boost > 0 && pop.speed > grind.speed);
    await page.keyboard.up('ArrowUp');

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

    await page.evaluate(() => window.__game.debug.teleport(window.__game.state().courseLength - 15));
    await page.keyboard.down('ArrowUp');
    await freezeWhen(page, 'g.phase === "finished"');
    await page.keyboard.up('ArrowUp');
    check('reaches finish', (await state()).phase === 'finished');
    await page.evaluate(() => window.__game.debug.freeze(false));
    await page.waitForTimeout(2300);
    await shot('finish');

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
