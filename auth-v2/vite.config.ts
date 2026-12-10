import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => ({
  // The embedded bundle may be hosted below different mirror or production paths.
  // Keep every emitted CSS/font/image URL relative to the bundle itself.
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    // Chrome 92 is the oldest confirmed target device.
    target: 'chrome92',
    cssTarget: 'chrome92',
    rollupOptions: {
      // Keep the standalone preview and host-consumed embedded entry explicit.
      input: {
        preview: path.resolve(__dirname, 'index.html'),
        'auth-v2': path.resolve(__dirname, 'src/main.tsx'),
      },
      output: {
        entryFileNames: (chunk) => chunk.name === 'auth-v2'
          ? 'assets/auth-v2.js'
          : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
}));