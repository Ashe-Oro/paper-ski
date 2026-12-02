import { describe, it, expect } from 'vitest';
import { HERO, CHIP, SHEET_TINT, contrast, onSheet, calloutFor, createHeroQueue } from './callouts.js';

describe('callout cards are readable', () => {
  it('contrast maths: black on white is 21, a colour on itself is 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5); expect(contrast('#2f5fb5', '#2f5fb5')).toBeCloseTo(1, 5);
    expect(contrast('#2f5fb5', '#2f5fb5')).toBeLessThan(4.5);   // round 2's COMBO card: blue on blue
  });
  it('every hero card and every feed chip passes WCAG 4.5:1, plain and printed on the sheet', () => {
    for (const [name, c] of [...Object.entries(HERO), ...Object.entries(CHIP)]) {
      expect(contrast(c.face, c.ink), `${name} plain`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(onSheet(c.face, SHEET_TINT), c.ink), `${name} on the sheet`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('covers every shout in the direction: near miss, gate smash, big air, combo, turbo, crash', () => {
    for (const k of ['near', 'smash', 'air', 'combo', 'turbo', 'crash', 'spin', 'miss', 'grab']) expect(HERO[k]).toBeTruthy();
  });
});

describe('what each event says', () => {
  const gate = { color: 'blue' };
  it('a clean gate goes to the strip, not the middle of the screen', () => {
    const c = calloutFor({ type: 'gate', passed: true, points: 120, gate });
    expect(c.hero).toBeNull(); expect(c.chips).toEqual([{ kind: 'blue', text: '+120 GATE' }]);
  });
  it('the big moments get the hero card', () => {
    expect(calloutFor({ type: 'gate', passed: true, smash: true, points: 300, gate }).hero).toMatchObject({ kind: 'smash', text: 'GATE SMASH!', sub: '+300' });
    expect(calloutFor({ type: 'nearmiss', points: 50 }).hero).toMatchObject({ kind: 'near', text: 'NEAR MISS!' });
    expect(calloutFor({ type: 'turbo' }).hero).toMatchObject({ kind: 'turbo', text: 'TURBO!' });
    expect(calloutFor({ type: 'spin', n: 2 }).hero).toMatchObject({ kind: 'spin', text: '720!' });
    expect(calloutFor({ type: 'land', big: true, points: 1260, spins: 2, mult: 2 }).hero).toMatchObject({ kind: 'air', text: 'BIG AIR!', sub: '+1,260 · 720' });
    expect(calloutFor({ type: 'crash', wipeout: true, bailed: 300 })).toMatchObject({ hero: { kind: 'crash', text: 'WIPEOUT!' }, chips: [{ kind: 'bad', text: '-300 BAILED' }] });
    expect(calloutFor({ type: 'gate', passed: false, penalty: 2, gate }).hero).toMatchObject({ kind: 'miss', sub: '+2s' });
  });
  it('grabs and threaded shaves shout too', () => {
    expect(calloutFor({ type: 'grab', kind: 'mute', points: 400 }).hero).toMatchObject({ kind: 'grab', text: 'MUTE GRAB!', sub: '+400' });
    expect(calloutFor({ type: 'grab', kind: 'tail', points: 200 }).hero).toMatchObject({ kind: 'grab', text: 'TAIL GRAB!' });
    expect(calloutFor({ type: 'nearmiss', points: 100, thread: true })).toMatchObject({ hero: { kind: 'near', text: 'THREADED!', sub: '+100' }, chips: [{ kind: 'gold', text: '+100 THREADED' }] });
    expect(calloutFor({ type: 'land', big: true, points: 900, spins: 1, grabs: 2, mult: 1 }).hero.sub).toBe('+900 · 360 · 2 GRABS');
    expect(calloutFor({ type: 'turbofull' })).toEqual({ hero: null, chips: [] });
  });
  it('points go to the strip; the combo is said once: the strip for x2, the big card (not the strip) from x3 up', () => {
    expect(calloutFor({ type: 'combo', mult: 2 })).toEqual({ hero: null, chips: [{ kind: 'combo', text: 'COMBO x2' }] });
    expect(calloutFor({ type: 'combo', mult: 3 })).toEqual({ hero: { kind: 'combo', text: 'COMBO x3', sub: '' }, chips: [] });
    expect(calloutFor({ type: 'combo', mult: 5 }).chips).toEqual([]);
    expect(calloutFor({ type: 'land', big: false, points: 200, mult: 1 })).toEqual({ hero: null, chips: [{ kind: 'air', text: '+200 AIR' }] });
    expect(calloutFor({ type: 'jump' })).toEqual({ hero: null, chips: [] });
  });
});

describe('one hero card at a time', () => {
  it('shows a card for about 0.7 s, then nothing', () => {
    const q = createHeroQueue();
    q.push({ kind: 'near', text: 'NEAR MISS!' }, 0);
    expect(q.tick(0.1).text).toBe('NEAR MISS!'); expect(q.tick(0.6).text).toBe('NEAR MISS!');
    expect(q.hold).toBeGreaterThanOrEqual(0.6); expect(q.hold).toBeLessThanOrEqual(0.9);
    expect(q.tick(q.hold + 0.01)).toBeNull();
  });
  it('never two at once: a second card waits its turn and hurries the first', () => {
    const q = createHeroQueue();
    q.push({ kind: 'smash', text: 'GATE SMASH!' }, 0); q.push({ kind: 'combo', text: 'COMBO x3' }, 0.05);
    expect(q.tick(0.2).text).toBe('GATE SMASH!'); expect(q.waiting).toBe(1);
    expect(q.tick(q.quick + 0.01).text).toBe('COMBO x3'); expect(q.waiting).toBe(0);
    expect(q.tick(q.quick + q.hold + 0.02)).toBeNull();
  });
  it('keeps only the two most important waiting, most important first', () => {
    const q = createHeroQueue();
    q.push({ kind: 'near', text: 'a' }, 0);
    expect(q.push({ kind: 'miss', text: 'low' }, 0.01)).toBe(true);
    q.push({ kind: 'air', text: 'air' }, 0.02); q.push({ kind: 'turbo', text: 'turbo' }, 0.03);
    expect(q.waiting).toBe(2);
    expect(q.tick(1).text).toBe('turbo'); expect(q.tick(2).text).toBe('air'); expect(q.tick(4)).toBeNull();
  });
  it('a crash takes the slot at once and clears what was waiting', () => {
    const q = createHeroQueue();
    q.push({ kind: 'air', text: 'BIG AIR!' }, 0); q.push({ kind: 'spin', text: '360!' }, 0.01); q.push({ kind: 'crash', text: 'CRASH!' }, 0.02);
    expect(q.tick(0.03).text).toBe('CRASH!'); expect(q.waiting).toBe(0);
  });
});
