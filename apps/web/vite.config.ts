import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // The browser talks to ONE origin (localhost:5173). Vite forwards /api to the real API,
    // so session cookies and the Origin check just work, with no CORS in development.
    proxy: { '/api': { target: 'http://localhost:4000' } },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], css: false },
});
