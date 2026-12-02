import { cancelJump } from './physics.js';

// Navigation uses wall time so a slow render frame never shortens the input guards.
const HOLD_MS = 600;
const FINISH_LOCK_MS = 850;
const menuKey = (key) => key === 'Escape' || key === 'Backspace';
const racing = (phase) => ['countdown', 'run', 'crashed'].includes(phase);

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'Enter', 'Escape', 'Backspace', 'KeyR', 'ShiftLeft', 'ShiftRight']);

export function captureGameKey(event, phase) {
  // A focused results button owns Enter through its native click handler.
  if (phase === 'finished' && event.key === 'Enter' && event.target?.tagName === 'BUTTON' && !event.repeat) return false;
  if (GAME_KEYS.has(event.code)) event.preventDefault();
  return !event.repeat;
}

// A held direction survives touchdown. Its grab belongs only to the flight
// where the press began. Touch buttons choose their action on pointerdown.
export function createSkiInput(touch) {
  const held = new Set(), airbornePresses = new Set();
  const up = keys => keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys => keys.has('ArrowDown') || keys.has('KeyS');
  function clearAirGrabs() {
    airbornePresses.clear(); touch.delete('tail'); touch.delete('grab');
  }
  return {
    press(code, airborne) {
      if (airborne && !held.has(code)) airbornePresses.add(code);
      held.add(code);
    },
    release(code) { held.delete(code); airbornePresses.delete(code); },
    clearAirGrabs,
    onEvent(event) {
      // A landing and a new takeoff can fall between consecutive input reads.
      if (event.type === 'crash' || (event.type === 'jump' && !event.late)) clearAirGrabs();
    },
    clear() { held.clear(); touch.clear(); airbornePresses.clear(); },
    read(airborne) {
      if (!airborne) clearAirGrabs(); // includes rail mounts and hops too short for a land event
      const right = held.has('ArrowRight') || held.has('KeyD') || touch.has('right');
      const left = held.has('ArrowLeft') || held.has('KeyA') || touch.has('left');
      return {
        steer: Number(right) - Number(left),
        tuck: up(held) || touch.has('tuck'),
        brake: down(held) || touch.has('brake'),
        grab: down(airbornePresses) || touch.has('tail') ? 'tail'
          : up(airbornePresses) || airbornePresses.has('KeyE') || touch.has('grab'),
      };
    },
  };
}

export function createRunControls() {
  let guard = null, finishReadyAt = Infinity;
  function progress(now) {
    return guard ? Math.max(0, Math.min(1, (now - guard.start) / HOLD_MS)) : 0;
  }
  function poll(phase, now) {
    if (!racing(phase)) guard = null;
    if (guard && progress(now) >= 1) {
      const action = guard.action;
      guard = null;
      return action;
    }
    return null;
  }
  return {
    finish(now) { guard = null; finishReadyAt = now + FINISH_LOCK_MS; },
    finishReady(now) { return now >= finishReadyAt; },
    press(key, phase, now) {
      if (phase === 'finished') {
        if (now < finishReadyAt) return null;
        if (key === 'Enter' || key === 'Replay') return 'start';
        return menuKey(key) ? 'menu' : null;
      }
      if (phase === 'title' && ['Enter', 'Space', 'KeyR', 'Tap'].includes(key)) return 'start';
      if (racing(phase) && (key === 'KeyR' || menuKey(key))) {
        guard = { key, start: now, action: key === 'KeyR' ? 'restart' : 'menu' };
      }
      return null;
    },
    poll,
    release(key, phase, now) {
      if (guard?.key !== key) return null;
      const action = poll(phase, now);
      guard = null;
      return action;
    },
    cancel() { guard = null; },
    get guard() { return guard; },
    progress,
  };
}

// Keep a tap between physics ticks, but discard both edges and any armed
// physics pop when a contact is interrupted.
export function createJumpInput() {
  let owner = null, held = false, pressed = false, released = false;
  return {
    press(source) {
      if (held) return;
      owner = source; held = pressed = true;
    },
    release(source) {
      if (!held || owner !== source) return;
      held = false; released = true;
    },
    cancel(skier, source) {
      if (source && owner !== source) return;
      owner = null; held = pressed = released = false;
      cancelJump(skier);
    },
    take() {
      const input = { jump: pressed, jumpHeld: held, jumpReleased: released };
      pressed = released = false;
      return input;
    },
  };
}

