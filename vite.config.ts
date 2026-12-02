import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const apiProxyTarget =
  process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8788'
const devHost = process.env.VITE_DEV_HOST || ''
const apiProxy = {
  target: apiProxyTarget,
  changeOrigin: false,
  ...(devHost ? { headers: { Host: devHost } } : {}),
}

export default defineConfig({
  base: '/',
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules/@react-three')) return 'scene';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react';
          if (id.includes('node_modules/marked') || id.includes('node_modules/dompurify')) return 'markdown';
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': apiProxy,
      '/uploads': apiProxy,
    },
  },
  plugins: [
    react()
  ],
})
