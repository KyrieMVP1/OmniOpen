import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  cacheDir: 'node_modules/.vite-cache',
  server: { port: 5173, strictPort: true },
  build: { outDir: 'web-dist', emptyOutDir: true },
})
