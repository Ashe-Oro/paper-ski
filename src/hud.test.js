import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { burstShards, posterLayout, POSTER_CROP, hudLayers, cardExit, actionCue, CARD_FOLD_MS } from './hud.js';
import { THEMES, themeFor } from './themes.js';
import { RUNS } from './game/runs.js';
import { contrast } from './callouts.js';
import { layoutProblems } from '../scripts/hud-layout.mjs';

describe('the turbo starburst (it replaced a full-screen white flash)', () => {
  const shards = burstShards();
  const inCentre = (x, y) => x > 20 && x < 80 && y > 20 && y < 80;
  it('is a ring of shards on all four sides and in all four corners', () => {
    expect(shards.length).toBeGreaterThanOrEqual(20);
    const touches = (test) => shards.some((q) => q.pts.some(test));
    expect(touches(([, y]) => y === 0)).toBe(true); expect(touches(([, y]) => y === 100)).toBe(true);
    expect(touches(([x]) => x === 0)).toBe(true); expect(touches(([x]) => x === 100)).toBe(true);
    for (const [cx, cy] of [[0, 0], [100, 0], [0, 100], [100, 100]]) expect(shards.some((q) => q.pts.some(([x, y]) => x === cx && y === cy))).toBe(true);
  });
  it('never covers the middle 60 % of the frame: every point of every shard is in the outer fifth', () => {
    for (const q of shards) {
      const [a, b, c] = q.pts;
      for (let u = 0; u <= 1; u += 0.05) for (let v = 0; u + v <= 1 + 1e-9; v += 0.05) {
        const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
        expect(inCentre(x, y), `${JSON.stringify(q.pts)} at ${x.toFixed(1)},${y.toFixed(1)}`).toBe(false);
      }
    }
  });
  it('every shard flies outward, far enough to leave the frame', () => {
    for (const q of shards) {
      const cx = (q.pts[0][0] + q.pts[1][0] + q.pts[2][0]) / 3 - 50, cy = (q.pts[0][1] + q.pts[1][1] + q.pts[2][1]) / 3 - 50;
      expect(q.dx * cx + q.dy * cy).toBeGreaterThan(0);
      const out = q.pts.every(([x, y]) => x + q.dx <= 0 || x + q.dx >= 100 || y + q.dy <= 0 || y + q.dy >= 100);
      expect(out, JSON.stringify(q)).toBe(true);
    }
  });
  it('is card, not light: white and yellow inks only, hard edges (no alpha)', () => {
    for (const q of shards) expect(q.ink).toMatch(/^#(ff|fe)[0-9a-f]{4}$/);
  });
});

describe('the light of each run', () => {
  it('every run has its theme, and the three skies are clearly different papers', () => {
    for (const r of RUNS) { const t = themeFor(r.light); expect(t).toBe(THEMES[r.light]); expect(t.ridges.length).toBe(4); expect(t.keyDir.length).toBe(3); expect(t.keyIntensity).toBeGreaterThan(1.5); }
    expect(contrast(THEMES.morning.sky, THEMES.golden.sky)).toBeGreaterThan(1.3);
    expect(contrast(THEMES.morning.sky, THEMES.snowfall.sky)).toBeGreaterThan(1.25);
    expect(themeFor('nope')).toBe(THEMES.morning);
  });
  it('only the snowfall run has paper flakes; golden hour has a low sun (long shadows)', () => {
    expect(THEMES.snowfall.flakes).toBeGreaterThan(100); expect(THEMES.morning.flakes).toBe(0); expect(THEMES.golden.flakes).toBe(0);
    const elev = (d) => Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180 / Math.PI;
    expect(elev(THEMES.golden.keyDir)).toBeLessThan(35); expect(elev(THEMES.morning.keyDir)).toBeGreaterThan(40);
    expect(THEMES.golden.sun.y).toBeLessThan(THEMES.morning.sun.y); expect(THEMES.golden.sun.scale).toBeGreaterThan(1.3);
  });
});

describe('the HUD layout check (scripts/hud-layout.mjs): the turbo prompt is docked above the gauge', () => {
  const W = 1280, H = 720, turbo = { name: 'turbo', x: 350, y: 618, w: 580, h: 80 };
  it('passes a prompt card sitting clear above the gauge', () => {
    expect(layoutProblems([turbo, { name: 'prompt', x: 460, y: 560, w: 360, h: 46 }], W, H)).toEqual([]);
  });
  it('fails a prompt card slapped on the gauge (round 4), and one closer than 8 px to it', () => {
    const on = layoutProblems([turbo, { name: 'prompt', x: 400, y: 600, w: 480, h: 86 }], W, H);
    expect(on.some((p) => p.startsWith('overlap: turbo / prompt'))).toBe(true); expect(on.some((p) => p.includes('too close to the gauge'))).toBe(true);
    const close = layoutProblems([turbo, { name: 'prompt', x: 460, y: 568, w: 360, h: 46 }], W, H);
    expect(close).toHaveLength(1); expect(close[0]).toMatch(/4\.0px of air \(want >= 8\)/);
  });
  it('still catches pieces off screen and ordinary overlaps', () => {
    expect(layoutProblems([{ name: 'a', x: -20, y: 10, w: 50, h: 20 }], W, H)[0]).toMatch(/^off screen: a/);
    expect(layoutProblems([{ name: 'a', x: 10, y: 10, w: 50, h: 20 }, { name: 'b', x: 30, y: 15, w: 50, h: 20 }], W, H)[0]).toMatch(/^overlap: a \/ b/);
    expect(layoutProblems([{ name: 'a', x: 10, y: 10, w: 50, h: 20 }, { name: 'b', x: 70, y: 10, w: 50, h: 20 }], W, H)).toEqual([]);
  });
});

describe('the key-art poster on the title screen (posterLayout)', () => {
  const sheetRect = (W, H, sheet) => ({ x: (W - sheet.w) / 2, y: (H - sheet.h) / 2, w: sheet.w, h: sheet.h });
  const tilt = (p, deg = 2.4) => { const a = deg * Math.PI / 180, w = p.w * Math.cos(a) + p.h * Math.sin(a), h = p.h * Math.cos(a) + p.w * Math.sin(a); return { name: 'poster', x: p.x + p.w / 2 - w / 2, y: p.y + p.h / 2 - h / 2, w, h }; };
  const cases = [
    ['desktop 1280x720', 1280, 720, { w: 580, h: 442 }, 0, 'side'],
    ['desktop 1920x1080', 1920, 1080, { w: 748, h: 570 }, 0, 'side'],
    ['laptop 1366x768', 1366, 768, { w: 600, h: 455 }, 0, 'side'],
    ['phone landscape 844x390 (touch buttons)', 844, 390, { w: 374, h: 380 }, 96, 'side'],
    ['phone portrait 390x844 (no logo on the card)', 390, 844, { w: 359, h: 228 }, 0, 'top'],
    ['tall phone 360x780', 360, 780, { w: 331, h: 232 }, 0, 'top'],
  ];
  for (const [name, W, H, sheet, bottom, mode] of cases) {
    it(`${name}: ${mode}, on screen, clear of the card${bottom ? ' and the touch buttons' : ''} (tilt included)`, () => {
      const p = posterLayout({ W, H, sheet, bottom });
      expect(p.mode).toBe(mode);
      const r = tilt(p);
      expect(layoutProblems([{ name: 'title', ...sheetRect(W, H, sheet) }, r], W, H, 0)).toEqual([]);
      if (bottom) expect(r.y + r.h).toBeLessThanOrEqual(H - bottom);
      expect(p.w / p.h).toBeCloseTo(POSTER_CROP[mode], 5);
      expect(p.w).toBeGreaterThanOrEqual(mode === 'side' ? 130 : 160);
    });
  }
  it('stays off when there is no room for a readable print', () => {
    expect(posterLayout({ W: 700, H: 400, sheet: { w: 600, h: 380 } }).mode).toBe('');   // a narrow gutter
    expect(posterLayout({ W: 390, H: 600, sheet: { w: 359, h: 420 } }).mode).toBe('');   // a short portrait screen
  });
});

describe('a card owns the screen (v1.7.0): the title card is never stacked on the gameplay HUD', () => {
  it('the title and finish cards hide the gameplay HUD; the countdown, the run and a crash show it and no card', () => {
    expect(hudLayers('title')).toEqual({ card: 'title', gameplay: false });
    expect(hudLayers('finished')).toEqual({ card: 'finish', gameplay: false });
    for (const phase of ['countdown', 'run', 'crashed']) expect(hudLayers(phase)).toEqual({ card: '', gameplay: true });
    expect(hudLayers(undefined)).toEqual({ card: '', gameplay: false });
  });
  it('a card folds away into the countdown, and is cut at once when play is entered directly (a landing, a crash, a finish)', () => {
    expect(cardExit('title', 'countdown')).toBe('fold'); expect(cardExit('finished', 'countdown')).toBe('fold');
    for (const live of ['run', 'crashed']) { expect(cardExit('title', live)).toBe('cut'); expect(cardExit('finished', live)).toBe('cut'); }
    expect(cardExit('title', 'finished')).toBe(''); expect(cardExit('finished', 'title')).toBe('');   // one card takes the other's place
    for (const from of [undefined, 'countdown', 'run', 'crashed']) for (const to of ['title', 'countdown', 'run', 'crashed', 'finished']) expect(cardExit(from, to)).toBe('');
    expect(CARD_FOLD_MS).toBeGreaterThanOrEqual(300);   // not shorter than the sheet's own fold (0.3 s in index.html)
  });
  it('the stylesheet hides every gameplay piece under an open card, and a cut card has no fold-out transition', () => {
    const css = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const pieces = ':is(.race-left, .stack, #turbo, #lowstack, #hero, #gate-arrow, #count, #flash)';
    for (const card of ['title', 'finish']) {
      expect(css).toContain(`#hud[data-card="${card}"] ${pieces},`);
      expect(css).toContain(`#hud[data-card="${card}"] ${pieces} *`);
    }
    expect(css).toMatch(/#hud\[data-card="finish"\][^{]*\* \{ visibility: hidden !important; \}/);
    expect(css).toContain('.sheet.cut { transition: none !important; }');
    expect(css).toMatch(/\.sheet \{[^}]*transition: transform 0\.3s ease-in, visibility 0s 0\.3s;/);
    // no blur anywhere in the page's styles
    expect(css).not.toMatch(/blur\(|backdrop-filter/);
  });
  it('the sector card says what can be done now: the rail ahead, the stance switch, the charge, the finish flags', () => {
    expect(actionCue()).toBe('');
    expect(actionCue({ railAhead: true })).toBe('RAIL AHEAD · SPACE JUMPS ON');
    expect(actionCue({ railAhead: true, mobile: true })).toBe('RAIL AHEAD · JUMP ON');
    expect(actionCue({ onRail: true })).toBe('A / D SWITCH · POP NEAR END');
    expect(actionCue({ onRail: true, mobile: true })).toBe('◀ ▶ SWITCH · POP NEAR END');
    expect(actionCue({ charging: true, charge: 0.5, railAhead: true })).toBe('POP CHARGE  50%');
    expect(actionCue({ wideFinish: true, onRail: true })).toBe('STEER BETWEEN FINISH FLAGS');
  });
  it('the title card lists Shift, hold R and hold Esc as keys', () => {
    const hud = readFileSync(new URL('./hud.js', import.meta.url), 'utf8');
    expect(hud).toMatch(/<kbd class="wide">SHIFT<\/kbd><span>turbo<\/span> <b>HOLD<\/b> <kbd>R<\/kbd><span>restart<\/span> <b>HOLD<\/b> <kbd class="esc">ESC<\/kbd><span>menu<\/span>/);
    expect(hud).toMatch(/ON A RAIL/);
  });
});
