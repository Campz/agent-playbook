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
        // The app accepts only requests addressed to its own port, known once Vite is listening.
        let listener: ReturnType<typeof getRequestListener> | undefined
        server.middlewares.use((request, response, next) => {
          if (request.url?.startsWith('/api/')) {
            const address = server.httpServer?.address()
            const port = typeof address === 'object' && address ? address.port : server.config.server.port
            listener ??= getRequestListener(createApp(getLocalDependencies(port ?? 5173)).fetch)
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
