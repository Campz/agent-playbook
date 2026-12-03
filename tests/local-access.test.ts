import { execFileSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BindingPreview } from '../src/binding.js'
import { createApp } from '../src/server/app.js'
import { localOrigin, localPort } from './local-app.js'

describe('acesso ao servidor local', () => {
  let root: string
  let home: string
  let app: ReturnType<typeof createApp>
  const instructions = () => join(home, '.claude', 'CLAUDE.md')
  const presetsDir = () => join(home, '.config', 'agent-playbook', 'presets')

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'playbook-local-access-'))
    home = join(root, 'home')
    const cwd = join(root, 'project')
    await Promise.all([mkdir(home), mkdir(cwd)])
    execFileSync('git', ['init', '--quiet', '--template='], { cwd })
    app = createApp({
      platform: 'linux',
      home,
      cwd,
      port: localPort,
      runCommand: async (command) => ({ exitCode: command === 'claude' ? 0 : 1, stdout: '2.4.3', stderr: '' }),
    })
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const exists = (path: string) => access(path).then(() => true, () => false)

  async function installToken() {
    const response = await app.request(`${localOrigin}/api/binding/claude/preview?action=install`)
    expect(response.status).toBe(200)
    return ((await response.json()) as BindingPreview).token
  }

  function install(token: string, headers: Record<string, string>, body = JSON.stringify({ action: 'install', token })) {
    return app.request(`${localOrigin}/api/binding/claude/confirm`, { method: 'POST', headers, body })
  }

  describe('Host desconhecido (DNS rebinding)', () => {
    it.each(['/api/context', '/api/presets', '/'])('recusa GET %s', async (path) => {
      const byUrl = await app.request(`http://evil.example:1234${path}`)
      expect(byUrl.status).toBe(403)
      const byHeader = await app.request(`${localOrigin}${path}`, { headers: { Host: 'evil.example:1234' } })
      expect(byHeader.status).toBe(403)
    })

    it.each([
      `127.0.0.1:${localPort + 1}`,
      '127.0.0.1',
      `evil.example:${localPort}`,
    ])('recusa o Host %s', async (host) => {
      expect((await app.request(`http://${host}/api/context`)).status).toBe(403)
    })

    it('recusa uma escrita endereçada a outro Host sem gravar nada', async () => {
      const response = await app.request('http://evil.example:1234/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Intruso' }),
      })
      expect(response.status).toBe(403)
      expect(await exists(presetsDir())).toBe(false)
    })
  })

  describe('requisições de outro site', () => {
    it.each([
      ['POST', '/api/presets', { name: 'Intruso' }],
      ['PUT', '/api/context', { mode: 'global' }],
    ])('recusa %s %s com Origin de outro site', async (method, path, body) => {
      const response = await app.request(`${localOrigin}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
        body: JSON.stringify(body),
      })
      expect(response.status).toBe(403)
      expect(await exists(presetsDir())).toBe(false)
    })

    it.each(['null', `http://127.0.0.1:${localPort + 1}`, `https://127.0.0.1:${localPort}`])(
      'recusa a origem %s',
      async (origin) => {
        expect((await install(await installToken(), { 'Content-Type': 'application/json', Origin: origin })).status)
          .toBe(403)
        expect(await exists(instructions())).toBe(false)
      },
    )

    it.each(['cross-site', 'same-site'])('recusa Sec-Fetch-Site: %s', async (site) => {
      const token = await installToken()
      const response = await install(token, { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site })
      expect(response.status).toBe(403)
      expect(await exists(instructions())).toBe(false)
    })

    it.each([
      ['text/plain', undefined],
      ['application/x-www-form-urlencoded', 'action=install&token=x'],
      ['multipart/form-data; boundary=x', '--x--'],
    ])('recusa um corpo %s sem gravar nada', async (contentType, body) => {
      const token = await installToken()
      const response = await install(token, { 'Content-Type': contentType }, body)
      expect(response.status).toBe(415)
      expect(await exists(instructions())).toBe(false)
    })

    it('recusa um corpo sem Content-Type', async () => {
      const response = await app.request(`${localOrigin}/api/presets`, {
        method: 'POST',
        body: new Blob([JSON.stringify({ name: 'Intruso' })]),
        headers: { 'Content-Length': '20' },
      })
      expect(response.status).toBe(415)
      expect(await exists(presetsDir())).toBe(false)
    })
  })

  describe('a própria origem', () => {
    it.each([localOrigin, `http://localhost:${localPort}`])('lê e grava a partir de %s', async (origin) => {
      const read = await app.request(`${origin}/api/context`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })
      expect(read.status).toBe(200)
      expect(await read.json()).toEqual({ mode: 'global' })

      const token = await installToken()
      const write = await install(token, {
        'Content-Type': 'application/json; charset=utf-8',
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
      })
      expect(write.status).toBe(200)
      expect(await exists(instructions())).toBe(true)
    })

    it('aceita escritas sem Origin, como as de ferramentas locais', async () => {
      const response = await app.request(`${localOrigin}/api/presets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'none' },
        body: JSON.stringify({ name: 'Local' }),
      })
      expect(response.status).toBe(201)
      expect(await readdir(presetsDir())).not.toHaveLength(0)
    })

    it('aceita escritas sem corpo e sem Content-Type', async () => {
      const response = await app.request(`${localOrigin}/api/detection`, {
        method: 'POST',
        headers: { Origin: localOrigin, 'Sec-Fetch-Site': 'same-origin' },
      })
      expect(response.status).toBe(200)
    })

    it('não libera outras origens via CORS', async () => {
      const responses = await Promise.all([
        app.request(`${localOrigin}/api/context`, { headers: { Origin: 'http://evil.example' } }),
        app.request(`${localOrigin}/api/presets`, {
          method: 'OPTIONS',
          headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' },
        }),
        app.request(`${localOrigin}/api/presets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
          body: JSON.stringify({ name: 'Intruso' }),
        }),
        app.request('http://evil.example:1234/'),
      ])
      for (const response of responses) {
        for (const header of response.headers.keys()) expect(header).not.toMatch(/^access-control-/)
      }
    })
  })
})
