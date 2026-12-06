import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 开发：vite 根路径；后端跑在 127.0.0.1:8930。
// 产物进 dist/，由 serve.py 托管。
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 8912,
    // 开发时把 /api 转给本机 distill 后端，避免 CORS
    proxy: {
      '/api': { target: 'http://127.0.0.1:8930', changeOrigin: false },
    },
  },
});
