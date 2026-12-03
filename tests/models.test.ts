import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Models } from '../src/models.js'
import type { CommandRunner, CommandResult } from '../src/server/app.js'
import { catalog } from '../src/server/catalog.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'

describe('catálogo pela API', () => {
  let home: string
  let app: LocalApp
  let installed: Set<string>
  let openCodeResult: CommandResult | Error

  const runCommand = vi.fn<CommandRunner>(async (command, args) => {
    if (installed.has(command) && args[0] === '--version') {
      return { exitCode: 0, stdout: '1.2.3\n', stderr: '' }
    }
    if (installed.has(command) && command === 'opencode' && args[0] === 'models') {
      if (openCodeResult instanceof Error) throw openCodeResult
      return openCodeResult
    }
    return { exitCode: 1, stdout: '', stderr: '' }
  })

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'agent-playbook-models-'))
    installed = new Set(['claude', 'codex', 'opencode'])
    runCommand.mockClear()
    openCodeResult = {
      exitCode: 0,
      stdout: 'opencode/flint-40b-free\nprovider/modelo-novo\nprovider/modelo-novo\n',
      stderr: '',
    }
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: [
        { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'low' }] },
        { slug: 'codex-live', supported_reasoning_levels: [{ effort: 'medium' }, { effort: 'xhigh' }] },
        { slug: 'codex-hidden', visibility: 'hide' },
      ],
    }))
    app = createLocalApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  async function inventory(instance = app): Promise<Models['agents']> {
    const response = await instance.request('/api/models')
    expect(response.status).toBe(200)
    return (await response.json()).agents
  }

  function savePlaybook(playbook: unknown) {
    return app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
  }

  async function validation() {
    const response = await app.request('/api/playbook/global/validation')
    expect(response.status).toBe(200)
    return response.json()
  }

  it('mescla catálogo e listagem ao vivo, com esforços, sem faixas e sem duplicatas', async () => {
    const [claude, codex, openCode] = await inventory()
    expect(claude.models).toContainEqual({ id: 'claude-haiku-5-5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] })
    expect(codex.models).toEqual(expect.arrayContaining([
      { id: 'gpt-6.2-sol', efforts: ['low'] },
      { id: 'gpt-6-luna', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
      { id: 'codex-live', efforts: ['medium', 'xhigh'] },
    ]))
    expect(codex.models.map(({ id }) => id)).not.toContain('codex-hidden')
    expect(openCode.models).toEqual([
      { id: 'opencode/deepseek-v4.1-flash-free', efforts: [] },
      { id: 'opencode/flint-40b-free', efforts: [] },
      { id: 'opencode/mimo-v2.6-flash-free', efforts: [] },
      { id: 'provider/modelo-novo', efforts: [] },
    ])
    for (const agent of [claude, codex, openCode]) {
      expect(agent).not.toHaveProperty('liveListing')
      for (const model of agent.models) expect(Object.keys(model).sort()).toEqual(['efforts', 'id'])
    }
    expect(runCommand).toHaveBeenCalledWith('opencode', ['--version'], home, 5_000)
    expect(runCommand).toHaveBeenCalledWith('opencode', ['models'], home, 30_000)
  })

  it('lê o cache no diretório configurado por CODEX_HOME', async () => {
    const codexHome = join(home, 'configuração do Codex')
    await mkdir(codexHome)
    await writeFile(join(codexHome, 'models_cache.json'), JSON.stringify({
      models: [{ slug: 'codex-personalizado', supported_reasoning_levels: [{ effort: 'high' }] }],
    }))
    const [, codex] = await inventory(createLocalApp({ home, cwd: home, runCommand, codexHome }))

    expect(codex).not.toHaveProperty('liveListing')
    expect(codex.models).toContainEqual({ id: 'codex-personalizado', efforts: ['high'] })
    expect(codex.models.map(({ id }) => id)).not.toContain('codex-live')
  })

  it('usa o cache padrão com CODEX_HOME vazio', async () => {
    const [, codex] = await inventory(createLocalApp({ home, cwd: home, runCommand, codexHome: '' }))

    expect(codex).not.toHaveProperty('liveListing')
    expect(codex.models).toContainEqual({ id: 'codex-live', efforts: ['medium', 'xhigh'] })
  })

  it.each([
    { scenario: 'tempo esgotado', result: new Error('Command timed out') },
    { scenario: 'saída inválida', result: { exitCode: 0, stdout: 'Atualizando catálogo…\nprovider/\n', stderr: '' } },
    { scenario: 'saída com erro', result: { exitCode: 1, stdout: 'provider/modelo-novo\n', stderr: 'Falha' } },
  ])('avisa apenas no OpenCode em caso de $scenario', async ({ result }) => {
    openCodeResult = result

    const [claude, codex, openCode] = await inventory()
    expect(openCode).toEqual({ id: 'opencode', liveListing: 'failed', models: catalog.opencode })
    expect(claude).not.toHaveProperty('liveListing')
    expect(codex).not.toHaveProperty('liveListing')
  })

  it.each([
    { scenario: 'ausente', contents: null },
    { scenario: 'inválido', contents: '{' },
    { scenario: 'sem modelos válidos', contents: '{"models":[{"slug":""},{"slug":"oculto","visibility":"hide"}]}' },
  ])('avisa apenas no Codex com cache $scenario', async ({ contents }) => {
    const cache = join(home, '.codex', 'models_cache.json')
    if (contents === null) await rm(cache)
    else await writeFile(cache, contents)

    const [claude, codex, openCode] = await inventory()
    expect(codex).toEqual({ id: 'codex', liveListing: 'failed', models: catalog.codex })
    expect(claude).not.toHaveProperty('liveListing')
    expect(openCode).not.toHaveProperty('liveListing')
  })

  it('aceita modelos descobertos ao vivo em atribuições salvas', async () => {
    const playbook = [
      { id: 'codex', name: 'Codex', whenToUse: 'Use.', assignment: { agentId: 'codex', modelId: 'codex-live', effort: 'xhigh' } },
      { id: 'opencode', name: 'OpenCode', whenToUse: 'Use.', assignment: { agentId: 'opencode', modelId: 'provider/modelo-novo' } },
    ]
    expect((await savePlaybook(playbook)).status).toBe(200)
    expect(await validation()).toEqual({ invalidAssignments: [] })

    const unsupported = [{ ...playbook[0], assignment: { ...playbook[0].assignment, effort: 'low' } }]
    expect((await savePlaybook(unsupported)).status).toBe(200)
    expect(await validation()).toEqual({ invalidAssignments: [{ roleId: 'codex', reason: 'unsupported_effort' }] })
  })

  it('ignora um diretório de classificações antigo na home', async () => {
    const directory = join(home, '.config', 'agent-playbook', 'model-classifications')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'antigo.json'), JSON.stringify({
      agentId: 'opencode', modelId: 'provider/modelo-novo', costTier: 'low', capabilityTier: 'high',
    }))
    await writeFile(join(directory, 'corrompido.json'), '{')

    const openCode = (await inventory()).find(({ id }) => id === 'opencode')
    expect(openCode?.models).toContainEqual({ id: 'provider/modelo-novo', efforts: [] })
    const playbook = [{ id: 'novo', name: 'Novo', whenToUse: 'Use.', assignment: { agentId: 'opencode', modelId: 'provider/modelo-novo' } }]
    expect((await savePlaybook(playbook)).status).toBe(200)
    expect(await validation()).toEqual({ invalidAssignments: [] })
  })

  it.each([
    ['GET', '/api/default-roles'],
    ['PUT', '/api/classifications'],
  ])('não expõe mais %s %s', async (method, path) => {
    expect((await app.request(path, { method })).status).toBe(404)
  })

  it('omite modelos de agentes ausentes mesmo quando existe um cache', async () => {
    installed.delete('codex')
    installed.delete('opencode')
    expect((await inventory()).map(({ id }) => id)).toEqual(['claude'])
  })

  it('atualiza a listagem ao vivo ao refazer a detecção', async () => {
    await inventory()
    openCodeResult = new Error('Command timed out')
    expect((await app.request('/api/detection', { method: 'POST' })).status).toBe(200)
    expect((await inventory()).find(({ id }) => id === 'opencode')?.liveListing).toBe('failed')

    openCodeResult = { exitCode: 0, stdout: 'provider/modelo-diferente\n', stderr: '' }
    expect((await app.request('/api/detection', { method: 'POST' })).status).toBe(200)
    const openCode = (await inventory()).find(({ id }) => id === 'opencode')
    expect(openCode).not.toHaveProperty('liveListing')
    expect(openCode?.models.map(({ id }) => id)).toContain('provider/modelo-diferente')
    expect(openCode?.models.map(({ id }) => id)).not.toContain('provider/modelo-novo')
  })
})
