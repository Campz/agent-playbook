import { getRequestListener } from '@hono/node-server'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createApp } from './src/server/app.js'
import { getLocalDependencies } from './src/server/environment.js'

export default defineConfig({
  root: 'ui',
  plugins: [
    react(),
    {
      name: 'playbook-generator-api',
      configureServer(server) {
        const listener = getRequestListener(createApp(getLocalDependencies()).fetch)
        server.middlewares.use((request, response, next) => {
          if (request.url?.startsWith('/api/')) {
            return listener(request, response)
          }
          next()
        })
      },
    },
  ],
  server: { host: '127.0.0.1', open: true },
  build: { outDir: '../dist/ui', emptyOutDir: true },
})
