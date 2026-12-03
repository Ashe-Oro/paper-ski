import { describe, it, expect } from 'vitest';
import { HERO, CHIP, SHEET_TINT, contrast, onSheet, calloutFor, createHeroQueue, streakText, sideName } from './callouts.js';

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
    for (const k of ['near', 'smash', 'air', 'combo', 'turbo', 'crash', 'spin', 'miss', 'grab', 'broken']) expect(HERO[k]).toBeTruthy();
  });
});

describe('what each event says', () => {
  const gate = { color: 'blue' };
  it('shows banked totals separately from a crash cause and a blocked flip', () => {
    expect(calloutFor({ type: 'bank', points: 2400 }).chips[0].text).toBe('BANKED +2,400');
    expect(calloutFor({ type: 'toolow' }).hero.text).toBe('TOO LOW');
    expect(calloutFor({ type: 'crash', cause: 'TREE HIT', bailed: 100 }).hero).toMatchObject({text: 'TREE HIT', sub: 'COMBO LOST'});
  });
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
    expect(calloutFor({ type: 'crash', wipeout: true, bailed: 300 })).toMatchObject({ hero: { kind: 'crash', text: 'BAD LANDING' }, chips: [{ kind: 'bad', text: '-300 BAILED' }] });
    expect(calloutFor({ type: 'gate', passed: false, penalty: 2, gate }).hero).toMatchObject({ kind: 'miss', sub: '+2.0s' });
  });
  it('a missed gate that takes a multiplier with it is a loss with the time penalty on a single card', () => {
    const broken = calloutFor({ type: 'gate', passed: false, penalty: 2, gate, broke: 3, bailed: 300, streak: 5 });
    expect(broken.hero).toEqual({ kind: 'broken', text: 'MISSED GATE', sub: '+2.0s · COMBO LOST' });
    expect(broken.chips).toEqual([{ kind: 'bad', text: '300 LOST' }, { kind: 'bad', text: 'GATE x5 STREAK OVER' }]);
    expect(calloutFor({ type: 'gate', passed: false, penalty: 2, gate, broke: 0, streak: 0 })).toEqual({ hero: { kind: 'miss', text: 'MISSED GATE', sub: '+2.0s' }, chips: [] });
    expect(calloutFor({ type: 'gate', passed: false, penalty: 2, gate, broke: 0, streak: 1 }).hero.kind).toBe('miss');
    // it is a red card with pale lettering, and it outranks the points cards (only a crash and nothing else jumps it)
    expect(HERO.broken.pri).toBeGreaterThan(HERO.turbo.pri); expect(HERO.broken.pri).toBeLessThan(HERO.crash.pri);
    const q = createHeroQueue(); q.push({ kind: 'smash', text: 'GATE SMASH!' }, 0); q.push({ kind: 'combo', text: 'COMBO x3' }, 0.02); q.push(broken.hero, 0.04);
    expect(q.tick(0.45).text).toBe('MISSED GATE');
  });
  it('a missed gate says which side the skier went by on: MISSED GATE LEFT +2.0s', () => {
    const miss = (side, extra = {}) => ({ type: 'gate', passed: false, penalty: 2, gate, broke: 0, streak: 0, side, ...extra });
    expect(calloutFor(miss(-1)).hero).toEqual({ kind: 'miss', text: 'MISSED GATE LEFT', sub: '+2.0s' });
    expect(calloutFor(miss(1)).hero).toEqual({ kind: 'miss', text: 'MISSED GATE RIGHT', sub: '+2.0s' });
    expect(calloutFor(miss(1, { broke: 2, bailed: 440 })).hero).toEqual({ kind: 'broken', text: 'MISSED GATE RIGHT', sub: '+2.0s · COMBO LOST' });
    expect(sideName(0)).toBe(''); expect(sideName(undefined)).toBe('');
  });
  it('a stance switch on a rail goes to the strip, with its points while they last', () => {
    expect(calloutFor({ type: 'railswitch', name: 'BOARDSLIDE', points: 75, n: 1 })).toEqual({ hero: null, chips: [{ kind: 'boost', text: '+75 SWITCH · BOARDSLIDE' }] });
    expect(calloutFor({ type: 'railswitch', name: '50-50', points: 0, n: 4 }).chips).toEqual([{ kind: 'boost', text: 'SWITCH · 50-50' }]);
  });
  it('the gate streak rides on the gate chips and on the combo tag', () => {
    expect(calloutFor({ type: 'gate', passed: true, points: 100, streak: 1, gate }).chips).toEqual([{ kind: 'blue', text: '+100 GATE' }]);
    expect(calloutFor({ type: 'gate', passed: true, points: 420, streak: 5, gate }).chips).toEqual([{ kind: 'blue', text: '+420 GATE x5' }]);
    expect(calloutFor({ type: 'gate', passed: true, smash: true, points: 600, streak: 3, gate })).toEqual({ hero: { kind: 'smash', text: 'GATE SMASH!', sub: '+600 · GATE x3' }, chips: [{ kind: 'blue', text: '+600 SMASH x3' }] });
    expect(streakText(0)).toBe(''); expect(streakText(1)).toBe(''); expect(streakText(2)).toBe('GATE x2 · STREAK'); expect(streakText(5)).toBe('GATE x5 · STREAK');
  });
  it('grabs and threaded shaves shout too', () => {
    expect(calloutFor({ type: 'grab', kind: 'mute', points: 400 }).hero).toMatchObject({ kind: 'grab', text: 'MUTE GRAB!', sub: '+400' });
    expect(calloutFor({ type: 'grab', kind: 'tail', points: 200 }).hero).toMatchObject({ kind: 'grab', text: 'TAIL GRAB!' });
    expect(calloutFor({ type: 'nearmiss', points: 100, thread: true })).toMatchObject({ hero: { kind: 'near', text: 'THREADED!', sub: '+100' }, chips: [{ kind: 'gold', text: '+100 THREADED' }] });
    expect(calloutFor({ type: 'land', big: true, points: 900, spins: 1, grabs: 2, mult: 1 }).hero.sub).toBe('+900 · 360 · 2 GRABS');
    expect(calloutFor({ type: 'turbofull' })).toEqual({ hero: null, chips: [] });
  });
  it('prints the name of the rail trick and keeps its boosted exit on the points strip', () => {
    for (const name of ['50-50', 'BOARDSLIDE', 'LOG RIDE']) {
      expect(calloutFor({ type: 'grind', name, points: 200 })).toEqual({ hero: { kind: 'grind', text: name, sub: 'GRIND · +200' }, chips: [] });
    }
    expect(calloutFor({ type: 'railpop', points: 450, timed: true })).toEqual({ hero: null, chips: [{ kind: 'boost', text: '+450 TIMED POP' }] });
  });
  it('calls completed front flips and signals earned boosts on landings and close calls', () => {
    expect(calloutFor({ type: 'flip', n: 1 }).hero.text).toBe('FRONT FLIP!');
    expect(calloutFor({ type: 'flip', n: 2 }).hero.text).toBe('FRONT FLIP x2');
    expect(calloutFor({ type: 'land', points: 1800, big: true, boosted: true }).chips).toEqual([{ kind: 'boost', text: '+1,800 CLEAN LANDING · BOOST' }]);
    expect(calloutFor({ type: 'nearmiss', points: 200, boosted: true }).hero.sub).toBe('+200 · BOOST');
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
