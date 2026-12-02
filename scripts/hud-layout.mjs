// Dev helper shared by shots.mjs and run-check.mjs: judge the HUD rectangles the game reports (debug.layout()).
// Every piece must be fully on screen and no two may overlap (a couple of pixels of slack: the tags are tilted a
// degree or so, and a bounding box is a little bigger than the card). The turbo prompt card is docked ABOVE the turbo
// gauge: it must never touch the gauge, and there must be at least `gap` pixels of clear air between the two.
export function layoutProblems(rects, W, H, slack = 3, gap = 8) {
  const out = [];
  for (const r of rects) if (r.x < -slack || r.y < -slack || r.x + r.w > W + slack || r.y + r.h > H + slack) out.push(`off screen: ${r.name} [${r.x},${r.y} ${r.w}x${r.h}]`);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > slack && oy > slack) out.push(`overlap: ${a.name} / ${b.name} by ${ox.toFixed(0)}x${oy.toFixed(0)}`);
  }
  const prompt = rects.find((r) => r.name === 'prompt'), turbo = rects.find((r) => r.name === 'turbo');
  if (prompt && turbo) {
    const side = Math.min(prompt.x + prompt.w, turbo.x + turbo.w) - Math.max(prompt.x, turbo.x);     // they share a column of the screen
    if (side > 0) {
      const above = turbo.y - (prompt.y + prompt.h), below = prompt.y - (turbo.y + turbo.h), clear = Math.max(above, below);
      if (clear < gap) out.push(`turbo prompt too close to the gauge: ${clear.toFixed(1)}px of air (want >= ${gap})`);
    }
  }
  return out;
}
/** The same test as a string of source to run inside the page (run-check samples the layout every frame there). */
export const layoutProblemsSource = `(${layoutProblems.toString()})`;
