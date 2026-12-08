import { defineConfig } from 'vite'

// base './' makes the build work from any folder or repo name (GitHub Pages, Netlify, itch.io...)
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
})
