import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The demo is a static page. It bundles the real screens and the real API
// handlers, and swaps the Cloudflare runtime for a SQLite that runs in the tab.
export default defineConfig({
  root: here('.'),
  base: process.env.BASE_PATH || '/',
  publicDir: here('./public'),
  plugins: [react()],
  resolve: { alias: { 'cloudflare:workers': here('./workers.ts') } },
  build: { outDir: here('../dist-demo'), emptyOutDir: true },
});
