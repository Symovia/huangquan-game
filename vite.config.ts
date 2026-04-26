import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const r = (p: string) => path.resolve(__dirname, p);

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': r('src') } },
  root: r('src/renderer'),
  publicDir: r('src/renderer/public'),
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true
  },
  build: {
    outDir: r('dist'),
    emptyOutDir: true
  }
});
