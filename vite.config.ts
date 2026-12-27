import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Default base './' keeps local builds and the release ZIP relocatable.
// Set VITE_BASE_PATH (or pass --base=/CyberRange/) for GitHub Pages builds.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react()],
  server: { port: 4317, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4318, strictPort: true, host: '127.0.0.1' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
