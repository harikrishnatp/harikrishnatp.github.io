import { defineConfig } from 'vite';

// Relative base so the build works from any sub-path (GitHub Pages, Netlify, a plain folder).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    // three.js is lazy-loaded into its own chunk; it is ~500 kB unminified, which is expected.
    chunkSizeWarningLimit: 700,
  },
});
