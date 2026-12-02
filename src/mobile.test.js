import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMobile } from './mobile.js';
import { createJumpInput } from './game/run-controls.js';
import { generateCourse } from './game/course.js';
import { createSkier, stepSkier } from './game/physics.js';

const course = generateCourse(1), dt = 1 / 120;

function jumpButton(skier) {
  const button = Object.assign(new EventTarget(), {
    dataset: { a: 'jump' }, classList: { add() {}, remove() {} }, setPointerCapture() {},
  });
  vi.stubGlobal('document', { createElement: () => ({ querySelectorAll: () => [button] }) });
  const jump = createJumpInput();
  createMobile({
    root: { appendChild() {} }, held: new Set(), airborne: () => skier.airborne,
    onJump: () => jump.press('touch'), onRelease: () => jump.release('touch'), onCancel: () => jump.cancel(skier, 'touch'),
  });
  return {
    send(type, pointerId = 1) { button.dispatchEvent(Object.assign(new Event(type), { pointerId })); },
    step() { return stepSkier(skier, jump.take(), course, dt); },
  };
}

describe('touch jump contact', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(['pointercancel', 'lostpointercapture'])('%s drops a pending press, a charge and an armed lip pop', cancel => {
    const ramp = course.ramps[0];
    for (const stage of ['queued', 'charged', 'armed']) {
      const s = stage === 'armed' ? createSkier(ramp.d + ramp.len - 3, ramp.x) : createSkier();
      s.speed = 16;
      const b = jumpButton(s);
      b.send('pointerdown');
      if (stage === 'charged') {
        for (let i = 0; i < 70; i++) b.step();
        expect(s.jumpCharge).toBe(1);
      } else if (stage === 'armed') {
        b.step(); expect(s.lipRamp).toBe(ramp);
      }
      b.send(cancel); b.send('pointerup');
      for (let i = 0; i < 120; i++) {
        b.step();
        expect(s.popped).toBe(false);
      }
      expect(s).toMatchObject({ charging: false, jumpCharge: 0, lipRamp: null, lipImpulse: 0 });
    }
  });
  it('only the owning pointer can release, and capture loss after a real tap preserves the jump', () => {
    const s = createSkier(), b = jumpButton(s);
    b.send('pointerdown'); b.send('pointerup', 2); b.step();
    expect(s.charging).toBe(true);
    b.send('pointerup'); b.send('lostpointercapture'); b.step();
    expect(s.popped).toBe(true);
  });
});
