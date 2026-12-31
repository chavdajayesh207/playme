import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-motion': ['motion', 'framer-motion'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/storage'],
            'vendor-icons': ['lucide-react'],
            'vendor-socket': ['socket.io-client'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâ€”file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {
        // CRITICAL: Ignore server_data directory to prevent Vite from triggering
        // full page reloads when the Express server writes cache files (api_cache.json,
        // tracks.json, search_limits.json) during YouTube API searches.
        ignored: [
          '**/server_data/**',
          '**/node_modules/**',
          '**/release/**',
          '**/dist/**',
          '**/build/**',
          '**/electron/**',
        ],
      },
    },
  };
});
