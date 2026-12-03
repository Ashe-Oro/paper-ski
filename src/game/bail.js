// Paper Ski: the bail. What the skier's body does through a crash, as pure numbers (bail.test.js): a cartwheeling
// tumble that bounces down the hill, a sprawl flat on the snow, then getting back up. skier.js draws it.

/** Shares of the crash time: the tumble ends, the sprawl ends, the rest is getting up. */
export const BAIL = { tumbleEnd: 0.55, sprawlEnd: 0.8, turns: 2.25, lie: 0.2, bounce: 0.6 };

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The pose at u (0 = the impact, 1 = back on the skis). side: +1 / -1, the way the cartwheel leans.
 * Returns { stage: 'tumble' | 'sprawl' | 'getup', pitch (radians about the across-slope axis, negative = head over
 * heels down the hill), roll (radians, the cartwheel lean), lift (metres off the snow), splay (0..1: skis and poles thrown wide) }.
 */
export function bailPose(u, side = 1) {
  u = clamp01(u);
  const flat = -BAIL.turns * Math.PI * 2;   // two and a quarter turns: face down, head down the hill
  if (u < BAIL.tumbleEnd) {
    const k = u / BAIL.tumbleEnd, ease = 1 - (1 - k) * (1 - k);   // fast off the impact, slowing into the snow
    return { stage: 'tumble', pitch: flat * ease, roll: side * Math.sin(k * Math.PI) * 0.9,
      lift: BAIL.lie + Math.abs(Math.sin(k * Math.PI * 3)) * BAIL.bounce * (1 - k), splay: Math.min(1, k * 4) };
  }
  if (u < BAIL.sprawlEnd) return { stage: 'sprawl', pitch: -Math.PI / 2, roll: 0, lift: BAIL.lie, splay: 1 };
  const k = (u - BAIL.sprawlEnd) / (1 - BAIL.sprawlEnd), ease = k * k * (3 - 2 * k);
  return { stage: 'getup', pitch: -Math.PI / 2 * (1 - ease), roll: 0, lift: BAIL.lie * (1 - ease), splay: 1 - ease };
}
