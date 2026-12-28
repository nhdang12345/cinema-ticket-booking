import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createMovieDetailHandler } from './server/movie-detail.js';

const origin = process.env.MOVIE_API_ORIGIN ?? 'http://localhost:4000';
const apiProxy = { '/api': origin };

function movieDetailSsr() {
  return {
    name: 'movie-detail-ssr',
    configureServer(server) {
      server.middlewares.use(createMovieDetailHandler({
        apiOrigin: origin,
        loadRenderer: () => server.ssrLoadModule('/src/entry-server.jsx'),
        loadTemplate: async (url) => server.transformIndexHtml(url, await readFile(
          new URL('./index.html', import.meta.url), 'utf8',
        )),
      }));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMovieDetailHandler({
        apiOrigin: origin,
        loadRenderer: () => import(new URL('./server/dist/entry-server.js', import.meta.url).href),
        loadTemplate: () => readFile(new URL('./dist/index.html', import.meta.url), 'utf8'),
      }));
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss(), movieDetailSsr()],
  // Đọc file .env ở thư mục gốc repo (chỉ biến VITE_* được đưa vào bundle)
  envDir: '../..',
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: { proxy: apiProxy },
  ssr: { noExternal: isSsrBuild },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
  },
  build: isSsrBuild ? {} : {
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
}));
