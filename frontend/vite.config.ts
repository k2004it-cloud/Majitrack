import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { realpathSync } from 'node:fs';

export default defineConfig({
  // Resolve the workspace junction to one canonical root for Vite and Rollup.
  root: realpathSync(process.cwd()),
  plugins: [react()],
  server: { port: 5173, strictPort: false },
});
