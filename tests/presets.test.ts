import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Preset } from '../src/presets.js'
import { createApp } from '../src/server/app.js'
import type { CommandRunner } from '../src/server/app.js'
import { catalog } from '../src/server/catalog.js'
import { defaultRoles } from '../src/server/default-roles.js'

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
        { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'xhigh' }, { effort: 'high' }, { effort: 'low' }] },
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

  async function classify(modelId: string, capabilityTier = 5, costTier = 'free') {
    const response = await app.request('/api/classifications', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'codex', modelId, costTier, capabilityTier }),
    })
    expect(response.status).toBe(200)
  }

  const codex = (modelId: string, effort: string) => ({ agentId: 'codex', modelId, effort })
  const claude = (modelId: string, effort: string) => ({ agentId: 'claude', modelId, effort })
  const openCode = (modelId: string) => ({ agentId: 'opencode', modelId })
  const deepSeekFree = openCode('opencode/deepseek-v4.1-flash-free')
  const flintFree = openCode('opencode/flint-40b-free')
  const assignments = (preset: Preset) => Object.fromEntries(
    preset.playbook.map(({ id, assignment }) => [id, assignment]),
  )

  it('seleciona por custo, capacidade suficiente ou capacidade máxima, com desempate pela ordem do catálogo', async () => {
    const presets = await getPresets()
    expect(presets.map(({ id }) => id)).toEqual(['economic', 'balanced', 'aggressive'])
    const [economic, balanced, aggressive] = presets
    const solLow = codex('gpt-6.2-sol', 'low')
    // Opus 5.5 e Fable 5.2 empatam em capacidade e custo. O Opus vem antes no catálogo.
    const opusLow = claude('claude-opus-5-5', 'low')
    const lunaLow = codex('gpt-6-luna', 'low')
    expect(assignments(economic)).toEqual({
      arquiteto: opusLow, 'operador-principal': solLow, 'operador-pesado': solLow,
      'operador-economico': lunaLow, auxiliar: deepSeekFree, 'design-system': solLow,
      'ui-ux': opusLow, 'telas-a-partir-de-design-pronto': solLow,
      'testes-unitarios-com-cenarios-descritos': deepSeekFree,
    })
    expect(assignments(balanced)).toEqual({
      arquiteto: claude('claude-opus-5-5', 'medium'),
      // Sem medium, low e high estão à mesma distância. O menor vence.
      'operador-principal': solLow,
      'operador-pesado': codex('gpt-6.2-sol', 'high'),
      'operador-economico': lunaLow, auxiliar: flintFree, 'design-system': solLow,
      'ui-ux': claude('claude-opus-5-5', 'medium'),
      'telas-a-partir-de-design-pronto': solLow,
      'testes-unitarios-com-cenarios-descritos': flintFree,
    })
    expect(aggressive.playbook.map(({ assignment }) => assignment)).toEqual(
      ['high', 'high', 'xhigh', 'medium', 'high', 'high', 'high', 'high', 'high']
        .map((effort) => claude('claude-opus-5-5', effort)),
    )
    expect(presets.map(({ indicator }) => indicator)).toEqual([
      { cost: 15 / 9, capability: 33 / 9 }, { cost: 15 / 9, capability: 31 / 9 }, { cost: 3, capability: 5 },
    ])
  })

  it('reproduz a tabela de referência no Balanceado e usa Opus no Agressivo', async () => {
    const efforts = ['low', 'medium', 'high', 'xhigh']
    // Evita que o cache do Codex substitua os esforços definidos no fixture.
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({ models: [] }))
    const fixture = {
      claude: [{ id: 'claude-opus-5-5', costTier: 'high', capabilityTier: 5, efforts: ['low', 'medium', 'xhigh'] }],
      codex: [
        { id: 'gpt-6.2-sol', costTier: 'medium', capabilityTier: 4, efforts },
        { id: 'gpt-6-luna', costTier: 'low', capabilityTier: 3, efforts },
      ],
      opencode: [{ id: 'opencode/deepseek-v4.1-flash-free', costTier: 'free', capabilityTier: 2, efforts: [] }],
    } satisfies typeof catalog
    const original = { ...catalog }
    try {
      Object.assign(catalog, fixture)
      const [, balanced, aggressive] = await getPresets()
      const opusMedium = claude('claude-opus-5-5', 'medium')
      expect(assignments(balanced)).toMatchObject({
        arquiteto: opusMedium,
        'ui-ux': opusMedium,
        'operador-principal': codex('gpt-6.2-sol', 'medium'),
        'operador-pesado': codex('gpt-6.2-sol', 'high'),
        'operador-economico': codex('gpt-6-luna', 'low'),
        'telas-a-partir-de-design-pronto': codex('gpt-6.2-sol', 'medium'),
        auxiliar: deepSeekFree,
        'testes-unitarios-com-cenarios-descritos': deepSeekFree,
      })
      expect(aggressive.playbook.map(({ assignment }) => assignment?.modelId)).toEqual(Array(9).fill('claude-opus-5-5'))
      // No Opus do fixture, a preferência high cai em medium e o próximo nível é xhigh.
      expect(assignments(aggressive)['operador-pesado']).toEqual(claude('claude-opus-5-5', 'xhigh'))
    } finally {
      Object.assign(catalog, original)
    }
  })

  it('exclui um modelo grátis forte do Operador principal no Balanceado', async () => {
    await classify('modelo-novo', 4)
    const [economic, balanced] = await getPresets()
    expect(assignments(economic)['operador-principal']).toEqual(codex('modelo-novo', 'high'))
    expect(assignments(balanced)['operador-principal']).toEqual(codex('gpt-6.2-sol', 'low'))
    // O mesmo modelo é elegível mesmo no Balanceado para outro papel, se for suficiente.
    expect(assignments(balanced)['operador-pesado']).toEqual(codex('modelo-novo', 'high'))
  })

  it('desempata modelos classificados depois dos curados, por agente e modelo', async () => {
    installed = new Set(['codex'])
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: ['modelo-z', 'modelo-a', 'modelo-caro'].map((slug) => ({
        slug, supported_reasoning_levels: [{ effort: 'medium' }],
      })),
    }))
    await classify('modelo-z', 4)
    await classify('modelo-a', 4)
    // Empata em capacidade e custo com o gpt-6.2-astra, que é curado.
    await classify('modelo-caro', 5, 'high')
    const [economic, , aggressive] = await getPresets()
    // Entre classificados empatados, vence o menor id, independente da ordem de listagem.
    expect(assignments(economic).auxiliar).toEqual(codex('modelo-a', 'medium'))
    expect(aggressive.playbook.map(({ assignment }) => assignment?.modelId)).toEqual(Array(9).fill('gpt-6.2-astra'))
  })

  it('produz a mesma resposta em requisições consecutivas', async () => {
    expect(await getPresets()).toEqual(await getPresets())
  })

  it('preenche todos os papéis usando apenas o agente instalado', async () => {
    installed = new Set(['claude'])
    for (const { playbook } of await getPresets()) {
      expect(playbook).toHaveLength(9)
      expect(playbook.map(({ assignment }) => assignment?.agentId)).toEqual(Array(9).fill('claude'))
      expect(playbook[0].assignment?.modelId).toBe('claude-opus-5-5')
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
    expect(assignments(presets[0]).arquiteto).toEqual(codex('gpt-6.2-astra', 'low'))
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
      expect(playbook.filter(({ assignment }) => assignment)).toHaveLength(2)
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

  it('expõe os papéis padrão sem atribuição para o cartão Personalizado, mesmo com playbook global salvo', async () => {
    const getDefaultRoles = async () => {
      const response = await app.request('/api/default-roles')
      expect(response.status).toBe(200)
      return response.json()
    }
    const expected = defaultRoles.map(({ id, name, whenToUse }) => ({ id, name, whenToUse }))
    expect(await getDefaultRoles()).toEqual(expected)

    const [balanced] = (await getPresets()).filter(({ id }) => id === 'balanced')
    const saved = await app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(balanced.playbook.slice(0, 2)),
    })
    expect(saved.status).toBe(200)
    expect(await getDefaultRoles()).toEqual(expected)
  })
})
