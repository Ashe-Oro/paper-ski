import { defineConfig } from 'vite';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

// public/assets/ holds the full-size art originals (~16 MB of PNG, not in git). Only the WebP copies in public/art/
// (scripts/optimize-art.py) ship with the game: drop the originals from the build output after Vite copies public/.
function dropArtOriginals() {
  let outDir = 'dist';
  return {
    name: 'drop-art-originals',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    closeBundle() { rmSync(resolve(outDir, 'assets', 'art'), { recursive: true, force: true }); },
  };
}

export default defineConfig({ base: './', plugins: [dropArtOriginals()], build: { chunkSizeWarningLimit: 2000 }, test: { environment: 'node', include: ['src/**/*.test.js'] } });
