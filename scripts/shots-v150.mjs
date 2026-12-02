#!/usr/bin/env node
// Five release stills from the built game. Advance between locations with the same
// fixed-step physics as play, so the finish card contains scores and splits from the run.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withGamePage, freezeWhen } from './review-game.mjs';
import { layoutProblems } from './hud-layout.mjs';

const out = resolve(process.argv[2] || 'agent-logs/shots-v1.5.0');
mkdirSync(out, { recursive: true });
const errors = [], shots = [];

try {
  await withGamePage(async page => {
    async function shot(name) {
      // Let the CSS card finish unfolding while the skiing pose stays frozen.
      await page.waitForTimeout(350);
      const info = await page.evaluate(() => {
        const g = window.__game;
        return { state: g.state(), perf: g.perf(), camera: g.camera(), hud: g.debug.hud(), bits: g.debug.bits(), layout: g.debug.layout() };
      });
      const problems = layoutProblems(info.layout, 1280, 720);
      await page.screenshot({ path: resolve(out, name + '.png') });
      shots.push({ name, ...info, problems });
      errors.push(...problems.map(problem => name + ' ' + problem));
      console.log(name, info.state.distance, 'm,', info.perf.calls, 'draw calls');
      return info;
    }

    // Skip drawing intervening frames. Simulate the route and every score, timer, combo and checkpoint.
    async function skiTo(d) {
      await page.evaluate(target => {
        const debug = window.__game.debug, g = debug.game, c = debug.course;
        debug.freeze(true);
        for (let i = 0; g.skier.d < target && i < 120 * 600; i++) {
          const s = g.skier, air = s.airborne;
          const steer = air ? (s.offRamp && s.airTime < 0.55 ? 1 : 0)
            : Math.max(-1, Math.min(1, (c.lineX(s.d + 9) - s.x) * 0.5 - s.heading * 1.5));
          g.step(1 / 120, { steer, tuck: true, flip: air && s.offRamp && s.airTime === 0, grab: air && s.offRamp });
        }
        if (g.skier.d < target) throw new Error('Could not reach the review location ' + target);
      }, d);
    }
    await page.waitForFunction(() => window.__game.art().poster);
    await page.locator('#poster').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    assert.equal((await shot('01-title')).state.phase, 'title');

    await page.keyboard.press('Enter');
    await page.evaluate(() => {
      const d = window.__game.debug;
      d.skipCountdown(); d.freeze(true); d.teleportTo(0, d.course.gates[0].x);
    });
    await page.keyboard.down('ArrowUp');
    await freezeWhen(page, 's.d >= 96');
    const tuck = await shot('02-burnout-tuck-speed');
    assert.ok(tuck.state.tuck && tuck.state.speed > 32 && tuck.camera.fov > 68 && tuck.perf.rush >= 15, 'High-speed tuck, wide lens and wind strips');
    await page.keyboard.up('ArrowUp');

    const rail = await page.evaluate(() => window.__game.debug.course.rails.find(r => r.kind === 'origami' && r.line === 'main' && r.d > 350));
    await skiTo(rail.d - 18);
    await page.evaluate(r => window.__game.debug.teleportTo(r.d - 9, r.x - 0.6), rail);
    await page.keyboard.down('ArrowRight');
    await freezeWhen(page, 's.rail && s.grindDistance > 9');
    await page.keyboard.up('ArrowRight');
    const grind = await shot('03-rail-grind-combo');
    assert.ok(grind.state.rail === rail.id && grind.state.mult > 1 && grind.bits.live >= 5, 'Real rail ride, combo and paper sparks');
    await freezeWhen(page, 's.d >= ' + (rail.d + rail.len + 65));

    const pair = await page.evaluate(() => {
      const c = window.__game.debug.course, zone = c.zones.find(z => z.id === 'park');
      const beside = (r, p) => r.line === 'main' && Math.abs(p.d - r.d) <= 12;
      const p = c.ramps.find(p => p.kind === 'kicker' && p.line === 'side' && p.d > zone.d && p.d < zone.end && c.rails.some(r => beside(r, p)));
      const r = c.rails.find(r => beside(r, p));
      return { d: p.d, x: (p.x + r.x) / 2 };
    });
    await skiTo(pair.d - 15);
    await page.evaluate(p => window.__game.debug.teleportTo(p.d - 15, p.x), pair);
    await freezeWhen(page, 's.d >= ' + (pair.d - 5));
    const park = await shot('04-midmountain-park');
    assert.equal(park.state.sector, 3);

    const len = await page.evaluate(() => window.__game.state().courseLength);
    await skiTo(len - 65);
    await page.evaluate(() => {
      const d = window.__game.debug, s = d.game.skier;
      d.teleportTo(s.d, d.course.lineX(s.d)); d.freeze(false);
    });
    await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 30000 });
    await page.waitForTimeout(2600);
    const finish = await shot('05-finish');
    assert.equal(finish.state.splits.length, 4);
    assert.ok(finish.state.gatesPassed > 0 && finish.state.grinds > 0 && finish.state.time > 120);
  }, errors);
} catch (e) {
  errors.push(e.message);
  console.error(e.message);
  process.exitCode = 1;
} finally {
  writeFileSync(resolve(out, 'shots.json'), JSON.stringify({ width: 1280, height: 720, errors, shots }, null, 2));
}
