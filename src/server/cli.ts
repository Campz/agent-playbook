#!/usr/bin/env node
import { serve } from '@hono/node-server'
import open from 'open'
import { createApp } from './app.js'
import { getLocalDependencies } from './environment.js'

// The app checks that requests are addressed to its own port, known only once listening.
let app: ReturnType<typeof createApp> | undefined
serve({
  fetch: (request) => app ? app.fetch(request) : new Response('Servidor iniciando.', { status: 503 }),
  hostname: '127.0.0.1',
  port: 0,
}, ({ port }) => {
  app = createApp(getLocalDependencies(port))
  const url = `http://127.0.0.1:${port}`
  console.log(`Playbook Generator · ${url}`)
  void open(url).catch(() => {
    console.error(`Não foi possível abrir o navegador. Acesse ${url}.`)
  })
})
