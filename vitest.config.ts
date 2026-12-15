import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['node_modules/**', '.next/**', 'e2e/**', 'dist/**', '.mimocode/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      // Sprint 07 ratchet: just below the Dec 2026 baseline (lines 40.1%).
      // Raise whenever coverage improves; never lower to make CI pass.
      thresholds: {
        lines: 38,
        statements: 38,
        branches: 35,
        functions: 43,
        'lib/ai/**': { lines: 75 },
        'lib/import/**': { lines: 85 },
        'lib/household/**': { lines: 90 },
      },
      include: ['app/actions/**/*.ts', 'lib/**/*.ts'],
      exclude: ['node_modules/**', '.next/**', 'e2e/**', '.mimocode/**'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
})
