import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The admin console: a single-page app built to static files that the API serves from the same
// image under /console/ (apps/api, CONSOLE_FILES_DIRECTORY reads .output/public). Nothing is
// rendered on a server and nothing is baked in at build time: the console calls the API on its
// own origin. In development it runs on its own port and reaches the local API through the proxy,
// so its calls stay same-origin as in the image.
export default defineConfig({
  base: '/console/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  build: { outDir: '.output/public', emptyOutDir: true },
  server: {
    port: 3001,
    proxy: {
      '/v1': { target: 'http://localhost:3000', changeOrigin: true },
      '/health': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
});
