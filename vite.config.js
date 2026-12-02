import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 }, test: { environment: 'node', include: ['src/**/*.test.js'] } });
