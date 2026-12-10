import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Đọc file .env ở thư mục gốc repo (chỉ biến VITE_* được đưa vào bundle)
  envDir: '../..',
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/.test(id)) return 'react';
          if (/node_modules[\\/]@tanstack[\\/]/.test(id)) return 'query';
          if (/node_modules[\\/](@radix-ui|lucide-react|sonner)[\\/]/.test(id)) return 'ui';
        },
      },
    },
  },
});