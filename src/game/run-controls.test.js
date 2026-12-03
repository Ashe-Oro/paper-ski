import { describe, it, expect, vi } from 'vitest';
import { captureGameKey, createJumpInput, createRunControls, createSkiInput, createSimClock, holdHint, HOLD_HINTS } from './run-controls.js';
import { createSkier, stepSkier } from './physics.js';

describe('run navigation', () => {
  it('lets Enter activate a focused finish button and captures the replay shortcut elsewhere', () => {
    const controls = createRunControls();
    controls.finish(0);
    const enter = { key: 'Enter', code: 'Enter', preventDefault: vi.fn() };
    for (const id of ['f-back', 'f-replay']) {
      expect(captureGameKey({ ...enter, target: { tagName: 'BUTTON', id } }, 'finished')).toBe(false);
    }
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(captureGameKey({ ...enter, target: { tagName: 'BODY' } }, 'finished')).toBe(true);
    expect(enter.preventDefault).toHaveBeenCalledOnce();
    expect(controls.press(enter.code, 'finished', 850)).toBe('start');
  });
  it('locks every finish action for 850 ms and only replays on Enter or the button', () => {
    const c = createRunControls();
    c.finish(1000);
    for (const key of ['Space', 'KeyR', 'Escape', 'Backspace', 'Enter', 'Replay']) {
      expect(c.press(key, 'finished', 1849)).toBeNull();
    }
    for (let i = 0; i < 20; i++) expect(c.press('Space', 'finished', 1850 + i)).toBeNull();
    expect(c.press('Tap', 'finished', 2000)).toBeNull();
    expect(c.press('KeyR', 'finished', 2000)).toBeNull();
    expect(c.press('Enter', 'finished', 1850)).toBe('start');
    expect(c.press('Replay', 'finished', 1850)).toBe('start');
  });
  it.each([['KeyR', 'restart'], ['Escape', 'menu'], ['Backspace', 'menu']])(
    'guards %s across the countdown, run and recovery: a short tap only hints, a hold acts', (key, action) => {
      const c = createRunControls();
      for (const phase of ['countdown', 'run', 'crashed']) {
        expect(c.press(key, phase, 0)).toBeNull();
        expect(c.progress(300)).toBe(0.5);
        // let go early: no restart, no menu, just the hint to hold it
        const tap = c.release(key, phase, 599);
        expect(tap).toBe(`hint-${action}`);
        expect(holdHint(tap)).toBe(action === 'restart' ? 'Hold R to restart' : 'Hold Esc for menu');
        expect(c.guard).toBeNull();
        expect(c.poll(phase, 900)).toBeNull();
        expect(c.release(key, phase, 950)).toBeNull();   // nothing left to release
        // hold it: the action fires once, and the key coming up afterwards neither repeats it nor hints
        c.press(key, phase, 1000);
        expect(c.poll(phase, 1599)).toBeNull();
        expect(c.poll(phase, 1600)).toBe(action);
        expect(c.release(key, phase, 1601)).toBeNull();
        // released on the very frame the hold completes: it counts as the hold
        c.press(key, phase, 2000);
        expect(c.release(key, phase, 2600)).toBe(action);
      }
    });
  it('hints are toasts, never actions; other keys and other phases do not hint', () => {
    expect(HOLD_HINTS).toEqual({ 'hint-restart': 'Hold R to restart', 'hint-menu': 'Hold Esc for menu' });
    for (const action of ['restart', 'menu', 'start', null, undefined, '']) expect(holdHint(action)).toBe('');
    const c = createRunControls();
    c.press('KeyR', 'run', 0);
    expect(c.release('Escape', 'run', 100)).toBeNull();        // a different key came up
    expect(c.release('KeyR', 'title', 100)).toBeNull();         // the run is over: nothing to hint
    expect(c.press('KeyR', 'title', 200)).toBe('start');        // on the title R starts at once (no hold, no hint)
    expect(c.release('KeyR', 'countdown', 260)).toBeNull();
    c.press('Escape', 'run', 300); c.cancel();
    expect(c.release('Escape', 'run', 350)).toBeNull();         // a pause cleared the guard
  });
  it('R uses the same title selection action as Enter and a pending restart cannot carry across the line', () => {
    const c = createRunControls();
    expect(c.press('KeyR', 'title', 0)).toBe(c.press('Enter', 'title', 0));
    c.press('KeyR', 'run', 0);
    c.finish(599);
    expect(c.release('KeyR', 'finished', 700)).toBeNull();
  });
});

describe('queued jump edges', () => {
  it('clears an entire tap between ticks and requires a fresh press after cancellation', () => {
    const jump = createJumpInput(), s = createSkier();
    jump.press('keyboard'); jump.release('keyboard'); jump.cancel(s);
    jump.release('keyboard');
    expect(jump.take()).toEqual({ jump: false, jumpReleased: false, jumpHeld: false });
    jump.press('keyboard'); jump.release('keyboard');
    expect(jump.take()).toEqual({ jump: true, jumpReleased: true, jumpHeld: false });
    expect(jump.take()).toEqual({ jump: false, jumpReleased: false, jumpHeld: false });
  });
  it('a cancelled second device cannot spend or discard the owning device’s charge', () => {
    const jump = createJumpInput(), s = createSkier();
    jump.press('keyboard'); jump.take(); s.charging = true; s.jumpCharge = 1;
    jump.press('touch'); jump.cancel(s, 'touch'); jump.release('touch');
    expect(jump.take()).toEqual({ jump: false, jumpReleased: false, jumpHeld: true });
    expect(s.jumpCharge).toBe(1);
    jump.release('keyboard');
    expect(jump.take()).toEqual({ jump: false, jumpReleased: true, jumpHeld: false });
  });
});

describe('airborne grab presses', () => {
  const course = { ramps: [], rails: [], mogulCells: new Map(), obstacleCells: new Map() };
  it('requires a fresh grab after a short rail catch and automatic exit in one tick', () => {
    const rail = { d: 9, len: 1, x: 0, endX: 0, h: 1 };
    const touch = new Set(['tail']), input = createSkiInput(touch);
    const skier = Object.assign(createSkier(9.8, 0), { airborne: true, popped: true, air: 1.007, airTime: 0.02, speed: 48, vy: -10 });
    input.press('KeyE', true); input.press('ArrowUp', true);
    const held = input.read(skier.airborne);
    expect(held).toMatchObject({ tuck: true, grab: 'tail' });
    const events = stepSkier(skier, held, { ...course, rails: [rail] }, 1 / 120);
    expect(events.map(e => e.type)).toEqual(['grind', 'railpop', 'jump']);
    expect(skier.airborne).toBe(true);
    for (const event of events) input.onEvent(event);
    expect(input.read(skier.airborne)).toMatchObject({ tuck: true, grab: false });
    input.release('KeyE'); input.press('KeyE', skier.airborne);
    expect(input.read(skier.airborne).grab).toBe(true);
  });
  it.each([
    ['KeyE', 'mute'], ['KeyW', 'mute'], ['ArrowUp', 'mute'], ['KeyS', 'tail'], ['ArrowDown', 'tail'],
  ])('%s earns a grab only on the flight where it was pressed', (code, kind) => {
    const input = createSkiInput(new Set()), skier = createSkier(), dt = 1 / 120;
    const step = jump => stepSkier(skier, { ...input.read(skier.airborne), jump }, course, dt);
    for (let flight = 1; flight <= 3; flight++) {
      step(true);
      expect(skier.airborne).toBe(true);
      if (flight === 3) input.release(code);
      if (flight !== 2) input.press(code, skier.airborne);
      const events = [];
      for (let i = 0; skier.airborne && i < 180; i++) events.push(...step(false));
      const grabs = flight === 2 ? [] : [kind];
      expect(events.filter(e => e.type === 'grab').map(e => e.kind)).toEqual(grabs);
      expect(events.find(e => e.type === 'land')).toMatchObject({ grabs: grabs.length });
      expect(input.read(skier.airborne)).toMatchObject({
        tuck: code !== 'KeyE' && kind === 'mute', brake: kind === 'tail', grab: false,
      });
    }
  });
});

describe('the simulation clock (v1.7.0): the frame loop steps physics, and only stepped time is race time', () => {
  const STEP = 1 / 120;
  it('a 60 fps frame is two steps, and the remainder carries to the next frame', () => {
    const clock = createSimClock();
    let steps = 0;
    for (let frame = 0; frame < 60; frame++) steps += clock.advance(1 / 60);
    expect(steps).toBe(120);
    const odd = createSimClock();
    expect(odd.advance(0.0125)).toBe(1); expect(odd.pending).toBeCloseTo(0.0125 - STEP, 12);
    expect(odd.advance(0.0125)).toBe(2);
  });
  it('a lagged frame is capped at a quarter second of physics: the rest is dropped, never owed to the clock', () => {
    const clock = createSimClock();
    for (const wall of [0.5, 1, 3, 30]) {
      expect(clock.advance(wall)).toBe(30);       // 0.25 s of steps, whatever the wall says
      expect(clock.pending).toBeLessThan(STEP);    // and nothing saved up for later
    }
    // ten seconds on the wall at 4 frames a second is ten seconds of skiing; at 2 frames a second it is five
    const at = (fps) => { const c = createSimClock(); let n = 0; for (let i = 0; i < 10 * fps; i++) n += c.advance(1 / fps); return n * STEP; };
    expect(at(60)).toBeCloseTo(10, 6); expect(at(5)).toBeCloseTo(10, 6); expect(at(4)).toBeCloseTo(10, 6);
    expect(at(2)).toBeCloseTo(5, 6);
  });
  it('never runs more than maxSteps in a frame, scales for slow motion, ignores a frozen or backwards frame, and resets', () => {
    const tight = createSimClock({ maxSteps: 10 });
    expect(tight.advance(0.25)).toBe(10); expect(tight.pending).toBe(0);
    const slow = createSimClock();
    expect(slow.advance(0.1, 0.3)).toBe(3);        // the beat of slow motion on a crash: 30 % speed
    const c = createSimClock();
    expect(c.advance(0)).toBe(0); expect(c.advance(-1)).toBe(0); expect(c.advance(NaN)).toBe(0);
    c.advance(0.004); expect(c.pending).toBeGreaterThan(0); c.reset(); expect(c.pending).toBe(0);
    expect(c.step).toBe(STEP);
  });
});
