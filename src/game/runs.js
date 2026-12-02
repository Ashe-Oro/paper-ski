// Paper Ski: the three runs on the run-select card. Pure data (runs.test.js). Each run is its own course (seed), its
// own meander (shape, see course.js SHAPES) and its own light (themes.js paints it). Bests are kept per run.
import { normalizeSeed } from './course.js';

export const RUNS = [
  { id: 1, name: 'MORNING GLORY', seed: 1, shape: 1, light: 'morning', blurb: 'crisp morning' },
  { id: 2, name: 'GOLDEN GULCH', seed: 2, shape: 2, light: 'golden', blurb: 'golden hour' },
  { id: 3, name: 'FLAKE FALLS', seed: 3, shape: 3, light: 'snowfall', blurb: 'paper snowfall' },
];
export const LIGHTS = ['morning', 'golden', 'snowfall'];

/** The run for an id (1..3); anything else is run 1. */
export function runById(id) { return RUNS.find((r) => r.id === Number(id)) || RUNS[0]; }

/** Low quality uses one pixel per CSS pixel and a smaller shadow map. */
export const lowQuality = (params) => params.get('q') === 'low' || params.get('low') === '1';

/** Keep scores from different scoring rules in separate record books. */
export const bestKey = (seed) => `paper-ski-best-v1.6-${seed}`;

/**
 * What the page should load: ?run=2 picks a run; ?seed= and ?light= override its course and its light (review shots).
 * params: URLSearchParams-like (get). lastRun: the run remembered from last time (ignored in test mode, which is
 * always run 1 unless the URL says otherwise).
 */
export function pickRun(params, lastRun = null) {
  const test = params.get('test') === '1';
  const run = runById(params.get('run') || (test ? 1 : lastRun) || 1);
  const seed = normalizeSeed(params.get('seed'), run.seed);
  const light = LIGHTS.includes(params.get('light')) ? params.get('light') : run.light;
  return { ...run, seed, light, shape: RUNS.find((r) => r.seed === seed)?.shape ?? 1 };
}

/** Step the selection left or right, wrapping. */
export function nextRun(id, dir) { const i = RUNS.findIndex((r) => r.id === id); return RUNS[(i + dir + RUNS.length) % RUNS.length].id; }

/** Read the saved score and fastest time. Older saves only tracked the time of the high score. */
export function parseBest(json) {
  try {
    const b = JSON.parse(json);
    if (!Number.isFinite(b?.score) || !Number.isFinite(b.time)) return null;
    return { score: b.score, time: b.time, fastest: Number.isFinite(b.fastest) ? Math.min(b.fastest, b.time) : b.time };
  } catch { return null; }
}
