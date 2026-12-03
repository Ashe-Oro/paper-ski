#!/usr/bin/env node
// Paper Ski v1.7.0 release stills from the built game (dist/), 1280x720, into agent-logs/shots-v1.7.0/.
// The run is played with real key presses on the fixed physics step, so every still shows earned state: the turbo
// from landed tricks, the grind from a jumped mount and a stance switch, the finish card from the run before it.
// Fails on any console error, page error, failed request or Canvas2D willReadFrequently warning (review-game.mjs),
// on any HUD layout problem, and on every assertion below (the v1.7.0 Artist and QA items each have one).
//
//   01-title              the PAPER SKI card owns the screen: no gameplay HUD under it; Shift / hold R / hold Esc listed
//   02-burnout-tuck-speed  an earned turbo tuck
//   03-rail-grind-combo    jumped onto a rail, switched to a boardslide on it, combo open
//   04-midmountain-park    the park: kicker chevrons flush on the snow, the PARK flag under the lift cable
//   05-finish              the finish card of the same run
//   06-golden-gulch        run 2 in play: golden hour, long shadows      (06a: its title card)
//   07-flake-falls         run 3 in play: paper snowfall                 (07a: its title card)
//   08-straight-landing    a straight landing off a kicker: gameplay HUD only, no title card (08a: a broadside bail)
//   09-low-run             ?low=1 in play, with the run clock checked against the wall clock
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { withGamePage, freezeWhen, mountRail, openGame } from './review-game.mjs';
import { layoutProblems } from './hud-layout.mjs';

const out = resolve(process.argv[2] || 'agent-logs/shots-v1.7.0');
mkdirSync(out, { recursive: true });
const errors = [], shots = [], notes = {};

try {
  await withGamePage(async page => {
    const evalGame = fn => page.evaluate(fn);
    const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => done())));
    async function shot(name, { live = false } = {}) {
      // Let the CSS cards finish unfolding while the skiing pose stays frozen.
      await page.waitForTimeout(350);
      const info = await page.evaluate(() => {
        const g = window.__game;
        return { version: g.version, state: g.state(), perf: g.perf(), camera: g.camera(), lens: g.lens(), hud: g.debug.hud(), bits: g.debug.bits(), layout: g.debug.layout(), mood: g.debug.mood() };
      });
      const problems = layoutProblems(info.layout, 1280, 720);
      await page.screenshot({ path: resolve(out, name + '.png') });
      shots.push({ name, ...info, problems });
      errors.push(...problems.map(problem => name + ' ' + problem));
      assert.equal(info.version, '1.7.0', name + ': the build reports 1.7.0');
      assert.deepEqual(info.lens, { maxBlur: 0, vignette: 0, blurPasses: 0 }, name + ': crisp full frame, no blur, no vignette');
      if (live) {
        // a live run: the gameplay HUD and nothing of the title card
        assert.equal(info.hud.card, '', name + ': no card is open during play');
        assert.ok(!info.hud.titleShown && info.hud.gameplayShown, name + ': gameplay HUD only, no PAPER SKI card');
        assert.ok(!info.layout.some(piece => piece.name === 'title' || piece.name === 'poster'), name + ': no title piece in the layout');
      }
      console.log(name, info.state.distance, 'm,', info.perf.calls, 'draw calls,', info.perf.fps, 'fps');
      return info;
    }
    /** The title card: it owns the screen. */
    async function titleShot(name) {
      await page.waitForFunction(() => window.__game.art().poster);
      await page.locator('#poster').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      const info = await shot(name);
      assert.equal(info.state.phase, 'title');
      assert.equal(info.hud.card, 'title', name + ': the title card owns the screen');
      assert.ok(info.hud.titleShown && !info.hud.gameplayShown, name + ': no gameplay HUD under the title card');
      assert.ok(!info.layout.some(piece => ['time', 'sector', 'speed', 'gates', 'score', 'combo', 'turbo', 'hint', 'prompt', 'arrow', 'hold', 'toast'].includes(piece.name) || piece.name.startsWith('hero') || piece.name.startsWith('chip')),
        name + ': no gameplay piece is laid out under the title card');
      assert.match(info.hud.holds, /SHIFT\s*turbo\s*HOLD\s*R\s*restart\s*HOLD\s*ESC\s*menu/, name + ': Shift, hold R and hold Esc are on the card');
      return info;
    }
    /** Start the loaded run and go straight to live play, frozen. The card must be gone on that very frame. */
    async function startRun() {
      await page.keyboard.press('Enter');
      assert.equal((await evalGame(() => window.__game.state())).phase, 'countdown');
      await evalGame(() => { const d = window.__game.debug; d.skipCountdown(); d.freeze(true); });
      await frame();
      const hud = await evalGame(() => window.__game.debug.hud());
      assert.ok(!hud.titleShown && hud.card === '', 'the title card is cut on the frame play starts (it is never stacked on a live HUD)');
    }
    // Skip drawing intervening frames. Simulate the route and every score, timer, combo and checkpoint.
    async function skiTo(d) {
      await page.evaluate(target => {
        const debug = window.__game.debug, g = debug.game, c = debug.course;
        debug.freeze(true);
        for (let i = 0; g.skier.d < target && i < 120 * 600; i++) {
          const s = g.skier;
          const steer = s.airborne ? 0 : Math.max(-1, Math.min(1, (c.lineX(s.d + 9) - s.x) * 0.5 - s.heading * 1.5));
          g.step(1 / 120, { steer, tuck: true });
        }
        if (g.skier.d < target) throw new Error('Could not reach the review location ' + target);
      }, d);
    }
    const advance = async seconds => {
      const until = await page.evaluate(t => window.__game.debug.game.runTime + t, seconds);
      await freezeWhen(page, 'g.runTime >= ' + until);
    };

    // ---- 01: Morning Glory's title card -----------------------------------------------------------------------------
    const title = await titleShot('01-title');
    assert.equal(title.mood.light, 'morning');

    // ---- 02: an earned turbo tuck ----------------------------------------------------------------------------------
    await startRun();
    await evalGame(() => { const d = window.__game.debug; d.teleportTo(0, d.course.gates[0].x); });
    const rail = await evalGame(() => window.__game.debug.course.rails.find(r => r.kind === 'fence' && r.line === 'main' && r.d > 500 && r.x === r.endX));
    const ramps = await page.evaluate(end => window.__game.debug.course.ramps.filter(r => r.line === 'main' && r.d < end), rail.d);
    // The skier charges, pops, flips, grabs and spins a full turn at the summit's real kickers. The spin key is let
    // go once the turn is in: the skis come down straight (a spin held into the snow would land at whatever angle it had).
    for (const ramp of ramps) {
      await skiTo(ramp.d - 5);
      await page.evaluate(r => window.__game.debug.teleportTo(r.d - 4, r.x), ramp);
      await page.keyboard.down('Space');
      await freezeWhen(page, `s.d >= ${ramp.d + ramp.len - 1}`);
      await page.keyboard.up('Space');
      await freezeWhen(page, 's.airborne && s.airTime >= 0.03');
      await page.keyboard.press('q');
      await page.keyboard.down('e');
      await page.keyboard.down('ArrowRight');
      await freezeWhen(page, 's.spins >= 1 || !s.airborne');
      await page.keyboard.up('ArrowRight');
      await page.keyboard.up('e');
      await freezeWhen(page, '!s.airborne');
      const landed = await evalGame(() => window.__game.state());
      assert.equal(landed.crashes, 0, 'a full turn let go on time lands straight');
      if (landed.turboFull) break;
    }
    assert.ok(await evalGame(() => window.__game.state().turboFull), 'Summit trick landings filled the boost meter');
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('Shift');
    await freezeWhen(page, 's.turboT > 0 && s.speed >= 46 && s.turboT < 1.9');
    await page.keyboard.up('Shift');
    const tuck = await shot('02-burnout-tuck-speed', { live: true });
    assert.ok(tuck.state.tuck && tuck.state.turboActive && tuck.state.kmh >= 198 && tuck.camera.fov > 68 &&
      tuck.perf.rush >= 15 && tuck.perf.rushInner >= 1, 'Earned turbo tuck, wide lens and clear centre at speed');
    await page.keyboard.up('ArrowUp');

    // ---- 03: a jumped rail mount, switched to a boardslide on the rail ----------------------------------------------
    await skiTo(rail.d - 18);
    // the approach cue: on the snow, lined up, a hop away
    await page.evaluate(r => { const d = window.__game.debug; d.teleportTo(r.d - 25, r.x); d.game.skier.speed = 20; }, rail);
    await advance(0.1);
    const cue = await evalGame(() => window.__game.debug.hud().cue);
    assert.match(cue, /RAIL AHEAD/, 'the sector card cues the rail ahead');
    const mounted = await mountRail(page, rail);
    assert.equal(mounted.grind, '50-50', 'the jumped mount starts riding along the rail');
    const grind = await shot('03-rail-grind-combo', { live: true });
    assert.ok(grind.state.rail === rail.id && grind.state.grind === 'BOARDSLIDE' && grind.state.railStance === 1 && grind.state.railSwitches === 1,
      'a fresh Right press on the rail switched the stance to a boardslide');
    assert.ok(grind.state.chainPoints > 0 && grind.state.mult > 1 && grind.bits.live >= 5, 'the mount and the switch are two links: an open combo, with paper sparks');
    assert.match(grind.hud.cue, /SWITCH/, 'the sector card says the stance can be switched');
    await freezeWhen(page, `s.d >= ${rail.d + rail.len - 3}`);
    await page.keyboard.press('Space');
    await freezeWhen(page, 's.d >= ' + (rail.d + rail.len + 65));

    // ---- 04: Midmountain Park --------------------------------------------------------------------------------------
    const pair = await evalGame(() => {
      const c = window.__game.debug.course, zone = c.zones.find(z => z.id === 'park');
      const beside = (r, p) => r.line === 'main' && Math.abs(p.d - r.d) <= 12;
      const p = c.ramps.find(p => p.kind === 'kicker' && p.line === 'side' && p.d > zone.d && p.d < zone.end && c.rails.some(r => beside(r, p)));
      const r = c.rails.find(r => beside(r, p));
      return { d: p.d, x: (p.x + r.x) / 2, kickerX: p.x };
    });
    await skiTo(pair.d - 15);
    await page.evaluate(p => window.__game.debug.teleportTo(p.d - 15, p.x), pair);
    await freezeWhen(page, 's.d >= ' + (pair.d - 5));
    const park = await shot('04-midmountain-park', { live: true });
    assert.equal(park.state.sector, 3);
    // the kicker's way-in chevrons: printed on the folded snow itself. Every red vertex in view sits a few centimetres
    // above the facet it lies on (no floating card, no card at the base slope's angle).
    const chevrons = await page.evaluate(p => {
      const d = window.__game.debug, mesh = d.three.scene.getObjectByName('snow-prints'), s = d.game.skier;
      const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
      let n = 0, lo = Infinity, hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), dd = -pos.getZ(i);
        if (dd < s.d - 12 || dd > s.d + 40 || Math.abs(x - p.kickerX) > 3.2) continue;
        if (!(col.getX(i) > 0.6 && col.getY(i) < 0.35)) continue;   // the red arms
        const gap = pos.getY(i) - d.groundY(x, dd); n++; lo = Math.min(lo, gap); hi = Math.max(hi, gap);
      }
      return { vertices: n, lo, hi, cards: d.three.scene.getObjectsByProperty('name', 'ramp-arrow').length };
    }, pair);
    notes.chevrons = chevrons;
    assert.ok(chevrons.vertices >= 12, 'the side kicker has its red chevrons in view');
    assert.ok(chevrons.lo > 0.03 && chevrons.hi < 0.06, `chevrons lie flush on the snow facets (${chevrons.lo.toFixed(3)}..${chevrons.hi.toFixed(3)} m above them)`);
    const flag = await evalGame(() => window.__game.debug.parkFlagView());
    notes.parkFlag = flag;
    assert.ok(flag.flags >= 1, 'a PARK sail flag stands in view');
    assert.ok(flag.minGap === null || flag.minGap > 3, `the lift cable passes above the PARK flag (${flag.minGap} px), not through it`);

    // ---- 05: the finish card ---------------------------------------------------------------------------------------
    const len = await evalGame(() => window.__game.state().courseLength);
    await skiTo(len - 65);
    await evalGame(() => { const d = window.__game.debug, s = d.game.skier; d.teleportTo(s.d, d.course.lineX(s.d)); d.freeze(false); });
    await page.waitForFunction(() => window.__game.state().phase === 'finished', null, { timeout: 30000 });
    await page.waitForTimeout(2600);
    const finish = await shot('05-finish');
    assert.equal(finish.state.splits.length, 4);
    assert.ok(finish.state.gatesPassed > 0 && finish.state.grinds > 0 && finish.state.time > 120);
    assert.equal(finish.hud.card, 'finish');
    assert.ok(!finish.hud.gameplayShown && !finish.hud.titleShown, 'the finish card owns the screen: no gameplay HUD, no title card');
    assert.ok(Math.abs(finish.state.clock + finish.state.penalty - finish.state.time) < 1e-6, 'the official time is the simulated clock plus penalties');
    for (const viewport of [page.viewportSize(), { width: 375, height: 667 }]) {
      await page.setViewportSize(viewport);
      const rect = async id => {
        const box = await page.locator('#' + id).boundingBox();
        assert.ok(box?.width > 0 && box.height > 0, id + ' must be visible on the finish screen');
        return { name: id, x: box.x, y: box.y, w: box.width, h: box.height };
      };
      const card = await rect('finish');
      const actions = [await rect('f-replay'), await rect('f-back')];
      const hud = await evalGame(() => window.__game.debug.layout());
      const problems = [
        ...layoutProblems(actions.map(b => ({ ...b, x: b.x - card.x, y: b.y - card.y })), card.w, card.h),
        ...layoutProblems([...hud, card], viewport.width, viewport.height),
      ];
      errors.push(...problems.map(p => `05-finish ${viewport.width}x${viewport.height} ${p}`));
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // ---- 06 / 07: the other two runs, on their title cards and in play ----------------------------------------------
    async function runMood(id, name, check) {
      await openGame(page, 'test=1&run=' + id);
      const card = await titleShot(`${name.slice(0, 2)}a-${name.slice(3)}-title`);
      assert.equal(card.state.run, id); check(card.mood);
      await startRun();
      // a few gates down the hill at speed, carving through the light of this run
      const spot = await evalGame(() => { const d = window.__game.debug, q = d.course.gates[3]; d.teleportTo(q.d - 62, d.course.lineX(q.d - 62)); d.game.skier.speed = 24; return q; });
      await page.keyboard.down('ArrowUp');
      await advance(0.5);
      await page.keyboard.down(spot.x >= 0 ? 'ArrowRight' : 'ArrowLeft');
      await advance(0.55);
      await page.keyboard.up('ArrowRight'); await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowUp');
      const still = await shot(name, { live: true });
      assert.equal(still.state.phase, 'run'); assert.equal(still.state.run, id); check(still.mood);
      assert.equal(still.state.crashes, 0);
      return still;
    }
    await runMood(2, '06-golden-gulch', mood => {
      assert.equal(mood.light, 'golden'); assert.equal(mood.name, 'GOLDEN GULCH');
      assert.ok(mood.sunElevation < 32, `golden hour: a low sun (${mood.sunElevation} degrees) throws long shadows`);
      assert.ok(!mood.snowfall);
    });
    await runMood(3, '07-flake-falls', mood => {
      assert.equal(mood.light, 'snowfall'); assert.equal(mood.name, 'FLAKE FALLS');
      assert.ok(mood.snowfall && mood.flakes >= 300, `paper snowfall: ${mood.flakes} cut-paper flakes`);
    });

    // ---- 08: a straight landing: gameplay HUD only ------------------------------------------------------------------
    await openGame(page, 'test=1');
    await startRun();
    const kicker = await evalGame(() => { const d = window.__game.debug, p = d.course.ramps.find(r => r.line === 'main'); d.teleportTo(p.d - 14, p.x); d.game.skier.speed = 30; return p; });
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('Space');
    await freezeWhen(page, `s.d >= ${kicker.d + kicker.len - 1}`);
    await page.keyboard.up('Space');
    await freezeWhen(page, 's.airborne && s.popped');
    const crashesBefore = (await evalGame(() => window.__game.state())).crashes;
    await freezeWhen(page, '!s.airborne');
    await advance(0.07);   // the landing ring is thrown and the points card is up
    await page.keyboard.up('ArrowUp');
    const landing = await shot('08-straight-landing', { live: true });
    const last = await evalGame(() => window.__game.debug.landing());
    notes.straightLanding = { ...last, kmh: landing.state.kmh, crashes: landing.state.crashes };
    assert.equal(landing.state.phase, 'run', 'a straight landing off the kicker skis on');
    assert.equal(landing.state.crashes, crashesBefore, 'no crash on a straight landing');
    assert.ok(last && last.airTime > 0.9, 'it was real kicker air');
    assert.ok(landing.state.kmh > 100, 'at speed');
    // The landing rule, through the same game object the page plays: straight and switch absorb any drop and speed,
    // skis left broadside bail with BAD LANDING.
    notes.landings = await evalGame(() => {
      const d = window.__game.debug, g = d.game, rows = [];
      const drop = (air, vy, speed, spinA) => {
        d.teleportTo(900, d.course.lineX(900)); g.invincible = false;
        Object.assign(g.skier, { airborne: true, popped: true, airTime: 0.4, air, vy, speed, spinA });
        const before = g.crashes; let cause = '';
        for (let i = 0; i < 120 * 30 && g.skier.airborne && g.phase === 'run'; i++) for (const e of g.step(1 / 120, {})) if (e.type === 'crash') cause = e.cause;
        return { air, vy, kmh: Math.round(speed * 4.32), degrees: Math.round(spinA * 180 / Math.PI), crashed: g.crashes > before, cause };
      };
      for (const air of [2, 20, 200]) for (const [vy, speed] of [[-5, 20], [-60, 53]]) for (const spinA of [0, Math.PI, -Math.PI]) rows.push(drop(air, vy, speed, spinA));
      for (const air of [2, 20]) for (const spinA of [Math.PI / 2, -Math.PI / 2]) {
        rows.push(drop(air, -5, 20, spinA));
        for (let i = 0; i < 120 * 4 && g.phase !== 'run'; i++) g.step(1 / 120, {});   // get back up
      }
      return rows;
    });
    for (const row of notes.landings) {
      const aligned = Math.abs(row.degrees) % 180 === 0;
      assert.equal(row.crashed, !aligned, `${row.degrees} degrees from ${row.air} m at ${row.kmh} km/h: ${aligned ? 'no crash' : 'BAD LANDING'}`);
      if (!aligned) assert.equal(row.cause, 'BAD LANDING');
    }
    // 08a: the broadside bail, in the real loop: the card names the cause and the skier is down on the snow, tumbling.
    await evalGame(() => {
      const d = window.__game.debug, g = d.game;
      d.teleportTo(900, d.course.lineX(900)); d.setInvincible(false);   // clear snow: a rail deck would take the sideways skis as a boardslide
      Object.assign(g.skier, { airborne: true, popped: true, airTime: 0.5, air: 1.6, vy: -1, speed: 26, spinA: Math.PI / 2 });
    });
    await freezeWhen(page, 's.crashT > 0 && s.crashT < 1.12');
    const bail = await shot('08a-bad-landing-bail', { live: true });
    assert.equal(bail.state.phase, 'crashed');
    assert.ok(bail.state.bail && bail.state.bail.stage === 'tumble' && Math.abs(bail.state.bail.pitch) > 1.5, 'the skier is visibly tumbling, not skiing on');
    assert.ok(bail.state.kmh < 60, 'the bail sheds the speed');
    await freezeWhen(page, 's.crashT > 0 && s.crashT < 0.5');
    const sprawl = await evalGame(() => window.__game.state());
    assert.ok(sprawl.bail.stage === 'sprawl' && sprawl.kmh <= 8, `sprawled on the snow, nearly stopped (${sprawl.kmh} km/h)`);
    await freezeWhen(page, 'g.phase === "run"');
    notes.bail = { tumble: bail.state.bail, sprawlKmh: sprawl.kmh, hero: bail.hud.hero };

    // ---- 09: ?low=1 stays real time, and its clock is honest ----------------------------------------------------------
    await openGame(page, 'test=1&low=1');
    await startRun();
    await evalGame(() => { const d = window.__game.debug; d.teleportTo(60, d.course.lineX(60)); });
    await page.keyboard.down('ArrowUp');
    const timing = await page.evaluate(() => new Promise(done => {
      const g = window.__game, c0 = g.state().clock, t0 = performance.now();
      g.debug.freeze(false);
      setTimeout(() => { const wall = (performance.now() - t0) / 1000, clock = g.state().clock - c0; g.debug.freeze(true); done({ wall, clock, ratio: clock / wall, fps: g.perf().fps }); }, 3000);
    }));
    await page.keyboard.up('ArrowUp');
    const low = await shot('09-low-run', { live: true });
    notes.lowClock = timing;
    assert.ok(low.perf.low, '?low=1 is the low-quality path');
    assert.ok(timing.ratio <= 1.03, `the run clock never runs ahead of the wall clock (${timing.ratio.toFixed(3)})`);
    assert.ok(timing.ratio >= 0.85, `?low=1 plays in real time (${timing.clock.toFixed(2)} s of race in ${timing.wall.toFixed(2)} s)`);
    // a stalled frame: 1.5 s of wall time with no frames adds at most one capped frame (0.25 s) of race, not 1.5 s
    const stall = await page.evaluate(() => new Promise(done => {
      const g = window.__game; g.debug.freeze(false);
      requestAnimationFrame(() => {
        const c0 = g.state().clock, t0 = performance.now();
        while (performance.now() - t0 < 1500) { /* a hung main thread */ }
        requestAnimationFrame(() => requestAnimationFrame(() => { g.debug.freeze(true); done({ wall: (performance.now() - t0) / 1000, clock: g.state().clock - c0 }); }));
      });
    }));
    notes.stall = stall;
    assert.ok(stall.wall >= 1.5 && stall.clock <= stall.wall - 1.0, `a ${stall.wall.toFixed(2)} s stall added ${stall.clock.toFixed(2)} s to the race clock`);
  }, errors);
} catch (e) {
  errors.push(e.message);
  console.error(e.message);
  process.exitCode = 1;
} finally {
  writeFileSync(resolve(out, 'shots.json'), JSON.stringify({ version: '1.7.0', width: 1280, height: 720, errors, notes, shots }, null, 2));
  console.log(errors.length ? `FAILED: ${errors.length} problem(s)` : `OK: ${shots.length} stills, 0 console / page errors`);
}
