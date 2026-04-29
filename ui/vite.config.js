import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true, // Fixes CORS and Origin drops
      },
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
        changeOrigin: true, // Ensures the backend accepts the connection
        configure: (proxy) => {
          proxy.on('error', (err, _req, _res) => {
            // Suppress the noisy aborted connection terminal spam
            if (err.code === 'ECONNABORTED') {
              return;
            }
          });
        }
      }
    }
  }
})