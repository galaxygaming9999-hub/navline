import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { faucetMiddleware } from './server/faucet';

export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({ include: ['buffer'], globals: { Buffer: true } }),
    {
      name: 'navline-faucet',
      configureServer(server) {
        server.middlewares.use(faucetMiddleware());
      },
    },
  ],
  server: { port: 5173, fs: { allow: ['..'] } },
});
