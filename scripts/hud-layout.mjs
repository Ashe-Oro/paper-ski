// Dev helper shared by shots.mjs and run-check.mjs: judge the HUD rectangles the game reports (debug.layout()).
// Every piece must be fully on screen and no two may overlap (a couple of pixels of slack: the tags are tilted a
// degree or so, and a bounding box is a little bigger than the card).
export function layoutProblems(rects, W, H, slack = 3) {
  const out = [];
  for (const r of rects) if (r.x < -slack || r.y < -slack || r.x + r.w > W + slack || r.y + r.h > H + slack) out.push(`off screen: ${r.name} [${r.x},${r.y} ${r.w}x${r.h}]`);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if ((a.name === 'turbo' && b.name === 'prompt') || (a.name === 'prompt' && b.name === 'turbo')) continue;   // the prompt card is slapped ON the gauge: one piece
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > slack && oy > slack) out.push(`overlap: ${a.name} / ${b.name} by ${ox.toFixed(0)}x${oy.toFixed(0)}`);
  }
  return out;
}
/** The same test as a string of source to run inside the page (run-check samples the layout every frame there). */
export const layoutProblemsSource = `(${layoutProblems.toString()})`;
