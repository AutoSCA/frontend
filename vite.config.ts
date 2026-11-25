import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
    proxy: {
      '/api-auth': {
        target: 'https://api.autosca.cloud',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-auth/, ''),
        cookieDomainRewrite: '',
      },
    },
  },
});
