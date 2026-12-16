import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig({
  // Relative asset paths, so the build can be served from any folder (GitHub Pages included).
  base: './',
  plugins: [react(), nodePolyfills({ include: ['buffer'], globals: { Buffer: true } })],
  server: { port: 5173, fs: { allow: ['..'] } },
});
