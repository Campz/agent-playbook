import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Preset } from '../src/presets.js'
import { createApp } from '../src/server/app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('presets pela API', () => {
  let home: string
  let installed: Set<string>
  let app: ReturnType<typeof createApp>

  const runCommand: CommandRunner = async (command, args) => {
    if (installed.has(command) && args[0] === '--version') {
      return { exitCode: 0, stdout: '1.2.3\n', stderr: '' }
    }
    return { exitCode: 1, stdout: '', stderr: '' }
  }

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'playbook-generator-presets-'))
    installed = new Set(['codex', 'claude', 'opencode'])
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: [
        { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'xhigh' }, { effort: 'low' }] },
        { slug: 'modelo-novo', supported_reasoning_levels: [{ effort: 'high' }] },
        { slug: 'sem-esforco', supported_reasoning_levels: [] },
      ],
    }))
    app = createApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  async function getPresets(): Promise<Preset[]> {
    const response = await app.request('/api/presets')
    expect(response.status).toBe(200)
    return response.json()
  }

  async function classify(modelId: string) {
    const response = await app.request('/api/classifications', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'codex', modelId, costTier: 'free', capabilityTier: 'high' }),
    })
    expect(response.status).toBe(200)
  }

  const codex = (modelId: string, effort: string) => ({ agentId: 'codex', modelId, effort })
  const openCode = (modelId: string) => ({ agentId: 'opencode', modelId })
  const mediumFree = openCode('opencode/deepseek-v4.1-flash-free')
  const lowFree = openCode('opencode/flint-40b-free')
  const assignments = (preset: Preset) => Object.fromEntries(
    preset.playbook.map(({ id, assignment }) => [id, assignment]),
  )

  it('seleciona por custo, capacidade suficiente ou capacidade máxima, com desempate estável', async () => {
    const presets = await getPresets()
    expect(presets.map(({ id }) => id)).toEqual(['economic', 'balanced', 'aggressive'])
    const [economic, balanced, aggressive] = presets
    const capable = codex('gpt-6.2-sol', 'low')
    const aggressiveChoice = codex('gpt-6.2-sol', 'xhigh')
    expect(assignments(economic)).toEqual({
      arquiteto: capable, 'operador-principal': mediumFree, 'operador-pesado': capable,
      'operador-economico': mediumFree, auxiliar: mediumFree, 'design-system': capable,
      'ui-ux': capable, 'telas-a-partir-de-design-pronto': mediumFree,
      'testes-unitarios-com-cenarios-descritos': mediumFree,
    })
    expect(assignments(balanced)).toEqual({
      ...assignments(economic), 'operador-economico': lowFree, auxiliar: lowFree,
      'testes-unitarios-com-cenarios-descritos': lowFree,
    })
    expect(aggressive.playbook.map(({ assignment }) => assignment)).toEqual(Array(9).fill(aggressiveChoice))
    expect(presets.map(({ indicator }) => indicator)).toEqual([
      { cost: 8 / 9, capability: 22 / 9 }, { cost: 8 / 9, capability: 19 / 9 }, { cost: 2, capability: 3 },
    ])
  })

  it('produz a mesma resposta em requisições consecutivas', async () => {
    expect(await getPresets()).toEqual(await getPresets())
  })

  it('preenche todos os papéis usando apenas o agente instalado', async () => {
    installed = new Set(['claude'])
    for (const { playbook } of await getPresets()) {
      expect(playbook).toHaveLength(9)
      expect(playbook.map(({ assignment }) => assignment?.agentId)).toEqual(Array(9).fill('claude'))
      expect(playbook[0].assignment?.modelId).toBe('claude-fable-5-2')
    }
  })

  it('ignora modelos sem classificação e inclui o modelo após a classificação', async () => {
    installed = new Set(['codex'])
    for (const { playbook } of await getPresets()) {
      expect(playbook.map(({ assignment }) => assignment?.modelId)).not.toContain('modelo-novo')
    }
    await classify('modelo-novo')
    for (const preset of await getPresets()) {
      expect(assignments(preset).arquiteto).toEqual(codex('modelo-novo', 'high'))
    }
  })

  it('usa modelos que podem formar uma atribuição com esforço válido', async () => {
    installed = new Set(['codex'])
    await classify('sem-esforco')
    const presets = await getPresets()
    expect(assignments(presets[0]).arquiteto).toEqual(codex('gpt-6.2-sol', 'low'))
    const response = await app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(presets[0].playbook),
    })
    expect(response.status).toBe(200)
  })

  it('deixa papéis sem atribuição quando nenhum modelo atinge a capacidade exigida', async () => {
    installed = new Set(['opencode'])
    for (const { playbook } of await getPresets()) {
      expect(playbook.find(({ id }) => id === 'arquiteto')).not.toHaveProperty('assignment')
      expect(playbook.filter(({ assignment }) => assignment)).toHaveLength(5)
    }
  })

  it('mantém o playbook global ausente até o primeiro salvamento', async () => {
    installed.clear()
    for (const { indicator, playbook } of await getPresets()) {
      expect(indicator).toBeNull()
      expect(playbook.every(({ assignment }) => assignment === undefined)).toBe(true)
    }
    const status = async () => (await app.request('/api/playbook/global/status')).json()
    expect(await status()).toEqual({ exists: false })
    const response = await app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '[]',
    })
    expect(response.status).toBe(200)
    expect(await status()).toEqual({ exists: true })
  })
})
