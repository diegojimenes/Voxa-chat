import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
    allowedHosts: [
      'delicious-fleece-flexible-betting.trycloudflare.com',
    ],
    proxy: {
      '/api': {
        target: 'http://localhost:3101',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3101',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});