import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Models } from '../src/models.js'
import { createApp } from '../src/server/app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('catálogo pela API', () => {
  let home: string
  let app: ReturnType<typeof createApp>
  let installed: Set<string>
  let openCodeModels: string

  const runCommand: CommandRunner = async (command, args) => {
    if (installed.has(command) && args[0] === '--version') {
      return { exitCode: 0, stdout: '1.2.3\n', stderr: '' }
    }
    if (installed.has(command) && command === 'opencode' && args[0] === 'models') {
      return { exitCode: 0, stdout: openCodeModels, stderr: '' }
    }
    return { exitCode: 1, stdout: '', stderr: '' }
  }

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'playbook-generator-models-'))
    installed = new Set(['claude', 'codex', 'opencode'])
    openCodeModels = 'opencode/flint-40b-free\nprovider/modelo-novo\nprovider/modelo-novo\n'
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: [
        { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'low' }] },
        { slug: 'codex-live', supported_reasoning_levels: [{ effort: 'medium' }, { effort: 'xhigh' }] },
        { slug: 'codex-hidden', visibility: 'hide' },
      ],
    }))
    app = createApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  async function inventory(instance = app): Promise<Models['agents']> {
    const response = await instance.request('/api/models')
    expect(response.status).toBe(200)
    return (await response.json()).agents
  }

  function classify(agentId: string, modelId: string, costTier = 'free', capabilityTier: unknown = 5) {
    return app.request('/api/classifications', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId, modelId, costTier, capabilityTier }),
    })
  }

  it('mescla catálogo e listagem ao vivo, com esforços e sem duplicatas', async () => {
    const [claude, codex, openCode] = await inventory()
    expect(claude.models).toContainEqual(expect.objectContaining({
      id: 'claude-haiku-5-5', classification: 'curated', efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    }))
    expect(codex.models).toEqual(expect.arrayContaining([
      { id: 'gpt-6.2-sol', costTier: 'medium', capabilityTier: 4, efforts: ['low'], classification: 'curated' },
      expect.objectContaining({ id: 'gpt-6-luna', classification: 'curated' }),
      { id: 'codex-live', costTier: null, capabilityTier: null, efforts: ['medium', 'xhigh'], classification: 'unclassified' },
    ]))
    expect(codex.models.map(({ id }) => id)).not.toContain('codex-hidden')
    expect(openCode.models.filter(({ classification }) => classification === 'unclassified')).toEqual([
      { id: 'provider/modelo-novo', costTier: null, capabilityTier: null, efforts: [], classification: 'unclassified' },
    ])
    expect(openCode.models.filter(({ id }) => id === 'opencode/flint-40b-free')).toHaveLength(1)
  })

  it('preserva a classificação em outra instância com o mesmo home e outro cwd', async () => {
    const response = await classify('opencode', 'provider/modelo-novo')
    expect(response.status).toBe(200)
    const expected = {
      id: 'provider/modelo-novo', costTier: 'free', capabilityTier: 5, efforts: [], classification: 'developer',
    }
    expect(await response.json()).toEqual(expected)

    const cwd = join(home, 'outro-projeto')
    await mkdir(cwd)
    const nextApp = createApp({ home, cwd, runCommand })
    const openCode = (await inventory(nextApp)).find(({ id }) => id === 'opencode')
    expect(openCode?.models.find(({ id }) => id === expected.id)).toEqual(expected)
    expect(openCode?.models.some(({ classification }) => classification === 'unclassified')).toBe(false)
  })

  it.each([['low', 2], ['medium', 3], ['high', 4]])(
    'converte a capacidade legada %s para %i ao ler uma classificação salva',
    async (legacyTier, capabilityTier) => {
      const agentId = 'opencode'
      const modelId = 'provider/modelo-novo'
      const directory = join(home, '.config', 'playbook-generator', 'model-classifications')
      const key = createHash('sha256').update(JSON.stringify([agentId, modelId])).digest('hex')
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, `${key}.json`), JSON.stringify({
        agentId, modelId, costTier: 'low', capabilityTier: legacyTier,
      }))

      const openCode = (await inventory()).find(({ id }) => id === agentId)
      expect(openCode?.models).toContainEqual({
        id: modelId, costTier: 'low', capabilityTier, efforts: [], classification: 'developer',
      })
    },
  )

  it.each([0, 6, 2.5, '5', 'high', null])('recusa capacidade inválida %j na API', async (capability) => {
    expect((await classify('opencode', 'provider/modelo-novo', 'free', capability)).status).toBe(400)
  })

  it('recusa alterações em modelos curados e faixas inválidas', async () => {
    const before = await inventory()
    expect((await classify('opencode', 'opencode/flint-40b-free')).status).toBe(409)
    expect((await classify('opencode', 'provider/modelo-novo', 'invalid')).status).toBe(400)
    expect(await inventory()).toEqual(before)
  })

  it('omite modelos de agentes ausentes mesmo quando existe um cache', async () => {
    installed.delete('codex')
    installed.delete('opencode')
    expect((await inventory()).map(({ id }) => id)).toEqual(['claude'])
    expect((await classify('codex', 'codex-live')).status).toBe(404)
  })

  it('atualiza a listagem ao vivo ao refazer a detecção', async () => {
    await inventory()
    openCodeModels = 'provider/modelo-diferente\n'
    expect((await app.request('/api/detection', { method: 'POST' })).status).toBe(200)
    const openCode = (await inventory()).find(({ id }) => id === 'opencode')
    expect(openCode?.models.filter(({ classification }) => classification === 'unclassified'))
      .toEqual([expect.objectContaining({ id: 'provider/modelo-diferente' })])
  })
})
