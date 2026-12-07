import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * In development the React app runs on :5173 and forwards every /api call to the
 * Express API, so the browser sees one origin (no CORS setup needed).
 * In Docker, nginx does the same forwarding (see web/nginx.conf).
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:5200' },
  },
});
