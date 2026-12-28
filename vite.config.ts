import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    fs: {
      deny: ['.env', '.env.*', '.data', '.data/**', '.git', 'server.ts', 'package.json', 'bun.lock'],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
});
