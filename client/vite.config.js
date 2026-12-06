import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const REACT_PACKAGES = new Set(['react', 'react-dom', 'scheduler']);
const ROUTER_PACKAGES = new Set(['react-router', 'react-router-dom']);
const STATE_PACKAGES = new Set([
  '@reduxjs/toolkit',
  'react-redux',
  'redux',
  'redux-thunk',
  'reselect',
  'immer',
  'use-sync-external-store',
  '@standard-schema/spec',
  '@standard-schema/utils',
]);
const REALTIME_PACKAGES = new Set([
  'socket.io-client',
  'engine.io-client',
  'socket.io-parser',
  '@socket.io/component-emitter',
  'debug',
  'ms',
]);
const CHART_PACKAGES = new Set([
  'recharts',
  'recharts-scale',
  'victory-vendor',
  'react-smooth',
  'react-transition-group',
  'decimal.js-light',
  'fast-equals',
  'tiny-invariant',
  'eventemitter3',
  'clsx',
  'lodash',
  'react-is',
  'prop-types',
  'dom-helpers',
  'object-assign',
]);

function getPackageName(id) {
  const normalized = id.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/node_modules/');
  if (idx === -1) return null;
  const subPath = normalized.slice(idx + '/node_modules/'.length);
  const parts = subPath.split('/');
  return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
}

export default defineConfig({
  envDir: path.resolve(__dirname),
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const pkg = getPackageName(id);
          if (!pkg) return undefined;

          if (REACT_PACKAGES.has(pkg)) return 'vendor-react';
          if (ROUTER_PACKAGES.has(pkg)) return 'vendor-router';
          if (STATE_PACKAGES.has(pkg)) return 'vendor-redux';
          if (pkg === 'lucide-react') return 'vendor-icons';
          if (pkg === 'firebase' || pkg.startsWith('@firebase/')) return 'vendor-firebase';
          if (pkg === 'axios') return 'vendor-axios';
          if (REALTIME_PACKAGES.has(pkg)) return 'vendor-socket';
          if (CHART_PACKAGES.has(pkg) || pkg.startsWith('d3-') || pkg.startsWith('internmap')) {
            return 'vendor-charts';
          }

          return 'vendor-misc';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:5000',
        ws: true,
      },
    },
  },
});
