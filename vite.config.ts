import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O dev server serve o SPA e faz proxy de /api e /actuator para o backend
// Spring Boot (porta 8086), evitando CORS. Ajuste VITE_BACKEND_URL se necessario.
const backend = process.env.VITE_BACKEND_URL || 'http://localhost:8086';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    watch: {
      ignored: ['**/.tmp-check/**', '**/tmp/**', '**/.vite-temp/**', '**/.preview-dist/**', '**/.preview-build-*/**'],
    },
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/actuator': { target: backend, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/actuator': { target: backend, changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@mui/x-data-grid')) return 'grid';
          if (id.includes('node_modules/@mui/x-date-pickers')) return 'pickers';
          if (id.includes('node_modules/@mui/icons-material')) return 'mui-icons';
          if (
            id.includes('node_modules/@emotion/')
            || id.includes('node_modules/@mui/system/')
            || id.includes('node_modules/@mui/utils/')
            || id.includes('node_modules/@mui/private-theming/')
            || id.includes('node_modules/@mui/styled-engine/')
          ) return 'mui-system';
          if (id.includes('node_modules/@mui/')) return 'mui';
          if (id.includes('node_modules/@tanstack/')) return 'query';
          if (
            id.includes('node_modules/react-dom/')
            || id.includes('node_modules/react/')
            || id.includes('node_modules/scheduler/')
            || id.includes('node_modules/react-router')
          ) return 'react-vendor';
        },
      },
    },
  },
});
