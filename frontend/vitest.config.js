import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    setupFiles: ['./test/setup.js'],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.{js,jsx}'],
      reporter: ['text', 'html'],
    },
  },
});
