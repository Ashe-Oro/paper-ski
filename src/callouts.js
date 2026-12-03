// Paper Ski: the callout cards. Pure data + pure logic (callouts.test.js): the inks of every card (each pair is held to
// WCAG 4.5:1 by the test), what each run event says, and the queue that shows ONE hero card at a time.

/** The cardstock every HUD card is printed on (its mean colour: the print multiplies over it). */
export const SHEET_TINT = '#f6efe2';

/** Hero cards: face = the card, ink = its lettering, under = the offset layer behind it, edge = the hard letter shadow. */
export const HERO = {
  smash: { face: '#c8362c', ink: '#fff8e6', under: '#ffd23f', edge: '#6e150e', pri: 4 },   // GATE SMASH!
  near: { face: '#ffc93c', ink: '#3b2414', under: '#c8362c', edge: '#fff3c4', pri: 3 },    // NEAR MISS!
  air: { face: '#fff8e6', ink: '#b3201a', under: '#c8362c', edge: '#ffd9a8', pri: 5 },     // BIG AIR!
  spin: { face: '#274f9e', ink: '#fff8e6', under: '#ffd23f', edge: '#10224f', pri: 4 },    // 360! 720!
  grab: { face: '#7a3a9e', ink: '#fff8e6', under: '#ffd23f', edge: '#34124a', pri: 4 },    // MUTE GRAB! TAIL GRAB!
  grind: { face: '#176456', ink: '#fff8e6', under: '#ffd23f', edge: '#153e36', pri: 5 },
  turbo: { face: '#ee7a2b', ink: '#33160a', under: '#ffd23f', edge: '#ffc48a', pri: 6 },   // TURBO!
  combo: { face: '#274f9e', ink: '#ffe14a', under: '#fff8e6', edge: '#10224f', pri: 2 },   // COMBO x3
  crash: { face: '#ffd23f', ink: '#8f1710', under: '#c8362c', edge: '#fff3c4', pri: 9 },   // CRASH! WIPEOUT!
  miss: { face: '#4a2f1f', ink: '#ffd9cf', under: '#c8362c', edge: '#1f120a', pri: 2 },    // MISSED
  broken: { face: '#a81f18', ink: '#fff3c4', under: '#2a1410', edge: '#5a0e0a', pri: 7 },  // COMBO BROKEN (a missed gate took the multiplier)
};
/** Feed chips (the strip under the score card): tab = the coloured end, on a cream or coloured chip. */
export const CHIP = {
  red: { face: '#fff8e6', ink: '#4a2f1f', tab: '#c8362c' },
  blue: { face: '#fff8e6', ink: '#4a2f1f', tab: '#274f9e' },
  gold: { face: '#fff8e6', ink: '#4a2f1f', tab: '#e9a920' },
  air: { face: '#ffe9a8', ink: '#7a1a12', tab: '#c8362c' },
  boost: { face: '#ffe4aa', ink: '#71321d', tab: '#c74621' },
  combo: { face: '#274f9e', ink: '#fff8e6', tab: '#ffd23f' },
  bad: { face: '#4a2f1f', ink: '#ffd9cf', tab: '#c8362c' },
};

const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const luminance = (hex) => { const [r, g, b] = rgb(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
/** WCAG contrast ratio of two #rrggbb colours (1..21). */
export function contrast(a, b) { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
/** A colour printed on the sheet (multiply). */
export function onSheet(hex, sheet = SHEET_TINT) { const s = rgb(sheet); return '#' + rgb(hex).map((v, i) => Math.round((v * s[i]) / 255).toString(16).padStart(2, '0')).join(''); }

const fmt = (n) => Math.round(n).toLocaleString('en-US');
/** Which side of a gate the skier went by on, from a gate event's `side` (-1 | 1): 'LEFT' | 'RIGHT' | ''. */
export const sideName = (side) => (side < 0 ? 'LEFT' : side > 0 ? 'RIGHT' : '');
/**
 * What a run event puts on screen: { hero: { kind, text, sub } | null, chips: [{ kind, text }] }.
 * The hero card is the one big shout in the middle; points and the combo go to the small strip under the score.
 */
export function calloutFor(e) {
  const out = { hero: null, chips: [] };
  if (e.type === 'gate') {
    if (!e.passed) {
      const lost = e.bailed > 0 || e.broke > 0;
      const penalty = `+${e.penalty.toFixed(1)}s`;
      // the card says which side the skier went by on: MISSED GATE LEFT / +2.0s
      out.hero = { kind: lost ? 'broken' : 'miss', text: ['MISSED GATE', sideName(e.side)].filter(Boolean).join(' '), sub: lost ? `${penalty} · COMBO LOST` : penalty };
      if (lost) out.chips.push({ kind: 'bad', text: e.bailed ? `${fmt(e.bailed)} LOST` : 'COMBO LOST' });
      if (e.streak >= 2) out.chips.push({ kind: 'bad', text: `GATE x${e.streak} STREAK OVER` });
    } else {
      // the gate streak rides on every clean gate from the second in a row: +420 GATE x5
      const streak = e.streak >= 2 ? ` x${e.streak}` : '';
      if (e.smash) { out.hero = { kind: 'smash', text: 'GATE SMASH!', sub: `+${fmt(e.points)}${e.streak >= 2 ? ` · GATE x${e.streak}` : ''}` }; out.chips.push({ kind: e.gate.color, text: `+${fmt(e.points)} SMASH${streak}` }); }
      else out.chips.push({ kind: e.gate.color, text: `+${fmt(e.points)} GATE${streak}` });
    }
  } else if (e.type === 'bank') {
    out.chips.push({ kind: 'combo', text: `BANKED +${fmt(e.points)}` });
  } else if (e.type === 'toolow') {
    out.hero = { kind: 'miss', text: 'TOO LOW', sub: 'FLIP EARLIER' };
  } else if (e.type === 'nearmiss') {
    // two shaves in a row (the gap between a pair of pines): THREADED!
    out.hero = { kind: 'near', text: e.thread ? 'THREADED!' : 'NEAR MISS!', sub: `+${fmt(e.points)}${e.boosted ? ' · BOOST' : ''}` }; out.chips.push({ kind: 'gold', text: `+${fmt(e.points)} ${e.thread ? 'THREADED' : 'NEAR MISS'}` });
  } else if (e.type === 'grind') {
    out.hero = { kind: 'grind', text: e.name, sub: e.points ? `GRIND · +${fmt(e.points)}` : 'GRIND' };
  } else if (e.type === 'railswitch') {
    out.chips.push({ kind: 'boost', text: e.points ? `+${fmt(e.points)} SWITCH · ${e.name}` : `SWITCH · ${e.name}` });
  } else if (e.type === 'railpop') {
    if (e.timed && e.points) out.chips.push({ kind: 'boost', text: `+${fmt(e.points)} TIMED POP` });
  } else if (e.type === 'flip') {
    out.hero = { kind: 'spin', text: e.n > 1 ? `FRONT FLIP x${e.n}` : 'FRONT FLIP!', sub: '' };
  } else if (e.type === 'combo') {
    // said once: the big card from x3 up (the combo tag under the score keeps the count), the strip only for x2
    if (e.mult >= 3) out.hero = { kind: 'combo', text: `COMBO x${e.mult}`, sub: '' }; else out.chips.push({ kind: 'combo', text: `COMBO x${e.mult}` });
  } else if (e.type === 'turbo') out.hero = { kind: 'turbo', text: 'TURBO!', sub: '' };
  else if (e.type === 'spin') out.hero = { kind: 'spin', text: `${e.n * 360}!`, sub: '' };
  else if (e.type === 'grab') out.hero = { kind: 'grab', text: e.kind === 'tail' ? 'TAIL GRAB!' : 'MUTE GRAB!', sub: e.points ? `+${fmt(e.points)}` : '' };
  else if (e.type === 'land') {
    if (e.big) out.hero = { kind: 'air', text: 'BIG AIR!', sub: e.points > 0 ? `+${fmt(e.points)}${e.spins ? ` · ${e.spins * 360}` : ''}${e.grabs ? ` · ${e.grabs > 1 ? `${e.grabs} GRABS` : 'GRAB'}` : ''}` : '' };
    if (e.points > 0) out.chips.push(e.boosted
      ? { kind: 'boost', text: `+${fmt(e.points)} CLEAN LANDING · BOOST` }
      : { kind: 'air', text: `+${fmt(e.points)} AIR${e.mult > 1 ? ` x${e.mult}` : ''}` });
  } else if (e.type === 'crash') {
    out.hero = { kind: 'crash', text: e.cause || (e.wipeout ? 'BAD LANDING' : 'CRASH'), sub: e.bailed ? 'COMBO LOST' : '' };
    if (e.bailed > 0) out.chips.push({ kind: 'bad', text: `-${fmt(e.bailed)} BAILED` });
  }
  return out;
}

/**
 * One hero card at a time. push(card, now) shows it at once when the slot is free; otherwise it waits (the two most
 * important wait, the rest are dropped) and the card on show is hurried along. A crash takes the slot at once.
 * tick(now) returns the card that should be on show (null = none); `card.t0` is when it went up.
 */
export function createHeroQueue({ hold = 0.75, quick = 0.4, limit = 2 } = {}) {
  let cur = null, until = 0;
  const q = [];
  const show = (card, now) => { cur = card; card.t0 = now; until = now + (q.length ? quick : hold); };
  return {
    hold, quick,
    push(card, now) {
      card = { pri: HERO[card.kind]?.pri ?? 1, ...card };
      if (!cur || card.pri >= 9) { if (card.pri >= 9) q.length = 0; show(card, now); return true; }
      q.push(card); q.sort((a, b) => b.pri - a.pri); if (q.length > limit) q.length = limit;
      until = Math.min(until, Math.max(now, cur.t0 + quick));
      return q.includes(card);
    },
    tick(now) {
      if (cur && now >= until) { cur = null; if (q.length) show(q.shift(), now); }
      return cur;
    },
    clear() { cur = null; q.length = 0; },
    get current() { return cur; },
    get waiting() { return q.length; },
  };
}

/** The gate-streak line on the combo tag: '' under two clean gates in a row, then "GATE x5 · STREAK". */
export function streakText(streak = 0) { return streak >= 2 ? `GATE x${streak} · STREAK` : ''; }
