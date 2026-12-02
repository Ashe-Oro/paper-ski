import { describe, it, expect, vi } from 'vitest';
import { captureGameKey, createJumpInput, createRunControls, createSkiInput } from './run-controls.js';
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
    'guards %s across the countdown, run and recovery', (key, action) => {
      const c = createRunControls();
      for (const phase of ['countdown', 'run', 'crashed']) {
        expect(c.press(key, phase, 0)).toBeNull();
        expect(c.progress(300)).toBe(0.5);
        expect(c.release(key, phase, 599)).toBeNull();
        expect(c.poll(phase, 900)).toBeNull();
        c.press(key, phase, 1000);
        expect(c.poll(phase, 1600)).toBe(action);
        expect(c.release(key, phase, 1601)).toBeNull();
      }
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
