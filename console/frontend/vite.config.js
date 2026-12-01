import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Kotlin backend (console/backend). Use the As One access point address
// (http://192.168.12.1:12345) when running on the installation's local
// network, otherwise localhost.
const BACKEND = 'http://localhost:12345'

export default defineConfig({
  // React 16.8 predates the automatic JSX runtime (added in 16.14)
  plugins: [react({ jsxRuntime: 'classic' })],
  server: {
    port: 3000,
    // Every backend REST route lives under one of these prefixes
    proxy: {
      '/sensors': BACKEND,
      '/game': BACKEND
    }
  },
  build: {
    // `make-static` copies this into ../backend/src/main/resources/web-static
    outDir: 'build'
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // konva's package.json `main` is its Node build, which requires the native
    // `canvas` package; the app build uses its `browser` build. Point tests at
    // the browser build too, via react-konva's ES build so the import of
    // 'konva' goes through vite's resolver rather than Node's require()
    alias: [
      { find: /^react-konva$/, replacement: 'react-konva/es/ReactKonva.js' },
      { find: /^konva$/, replacement: 'konva/lib/index.js' }
    ]
  }
})
