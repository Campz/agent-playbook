#!/usr/bin/env node
import { serve } from '@hono/node-server'
import open from 'open'
import { createApp } from './app.js'
import { getLocalDependencies } from './environment.js'

const app = createApp(getLocalDependencies())
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 }, ({ port }) => {
  const url = `http://127.0.0.1:${port}`
  console.log(`Playbook Generator · ${url}`)
  void open(url).catch(() => {
    console.error(`Não foi possível abrir o navegador. Acesse ${url}.`)
  })
})
