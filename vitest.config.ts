import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: ['backend/dist/**','node_modules/**','frontend/dist/**'],
  },
});
