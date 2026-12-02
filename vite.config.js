import { defineConfig } from 'vite';

// GitHub Pages serves the site from /serenity-stream-3d/; local dev stays at /.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/serenity-stream-3d/' : '/',
}));
