import { expect, it } from 'vitest';
import { Scene, Vector3 } from 'three';
import { buildBunting, buildLiftCables, updateStretchVisibility } from './world.js';

it('culls lift cables, flags, strings and poles by stretch, including spans that cross a boundary', () => {
  const scene = new Scene(), stretches = [];
  const lines = [-2, 2].map(x => Array.from({ length: 16 }, (_, i) => new Vector3(x, 11, -100 * i)));
  buildLiftCables(scene, stretches, lines);
  buildBunting(scene, stretches, [
    { d: 10, x: 0, w: 17 },
    { d: 220, d1: 270, x: 25, x1: 25, side: 1 },
    { d: 1460, x: 0, w: 17 },
  ], () => 0, { map: null, normalMap: null });

  const names = ['lift-cables', 'bunting', 'bunting-strings', 'bunting-sticks'];
  const batches = names.map(name => scene.getObjectsByProperty('name', name));
  expect(batches.map(group => group.length)).toEqual([5, 2, 2, 2]);
  expect(batches[3].map(poles => poles.count)).toEqual([4, 2]);

  // At 325 m the rear cut is 255 m. Both opening batches still extend past it.
  for (const d of [0, 325, 1500, 0]) {
    updateStretchVisibility(stretches, d);
    const visible = new Set();
    scene.traverseVisible(object => visible.add(object));
    for (const group of batches) {
      expect(visible.has(group[0])).toBe(d !== 1500);
      expect(visible.has(group.at(-1))).toBe(d === 1500);
    }
  }
});
