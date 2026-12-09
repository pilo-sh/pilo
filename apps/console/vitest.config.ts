import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The console's tests run in a browser-like environment (jsdom), apart from the server's: pages
// are rendered and driven as a person would, against stubs of the APIs they call.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: {
    name: 'console',
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
