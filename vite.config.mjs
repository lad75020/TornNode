/* eslint-disable no-unused-vars */
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  return {
    root: resolve(process.cwd(), 'client'),
    resolve: { alias: { '@': resolve(process.cwd(), 'client/src') } },
    plugins: [
      // Runtime automatique: plus besoin d'avoir `import React` partout
      react({ jsxRuntime: 'automatic' }),
      tailwindcss()
    ],
    build: {
      rollupOptions: {
        input: {
          main: resolve(process.cwd(), 'client/index.html'),
          login: resolve(process.cwd(), 'client/login.html')
        },
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/')) {
              return 'vendor-react';
            }
          }
        }
      },
      chunkSizeWarningLimit: 900,
      preview: {port: 4173, host: 'localhost', allowedHosts:'rpi5.dubertrand.corp'}
    }
  };
});
