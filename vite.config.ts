import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { fs: { strict: true } },
  build: {
    target: 'es2022',
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 1400,
  },
  worker: { format: 'iife' },
})
