import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { VERSION } from './version.js';
import { bestKey } from './game/runs.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

describe('version', () => {
  it('reports 1.7.0, the same as package.json and the newest changelog entry', () => {
    expect(VERSION).toBe('1.7.0');
    expect(JSON.parse(read('package.json')).version).toBe(VERSION);
    expect(read('CHANGELOG.md').match(/^## \[(\d+\.\d+\.\d+)\]/m)[1]).toBe(VERSION);
  });
  it('main.js reports it through the test hook, and the record book is the v1.7 one', () => {
    const main = read('src/main.js');
    expect(main).toMatch(/import \{ VERSION \} from '\.\/version\.js'/);
    expect(main).toMatch(/version: VERSION/);
    expect(main).not.toMatch(/version: '\d/);
    expect(bestKey(1)).toBe('paper-ski-best-v1.7-1');
  });
});
