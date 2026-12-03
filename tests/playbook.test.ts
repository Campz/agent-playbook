import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('playbook global', () => {
  let home: string
  let app: LocalApp
  const role = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.\nConfira as falhas.' }
  const dataDir = () => join(home, '.config', 'agent-playbook')
  const yamlPath = () => join(dataDir(), 'playbook.yaml')
  const activePresetPath = async () => {
    const { id } = JSON.parse(await readFile(join(dataDir(), 'presets', 'active.json'), 'utf8'))
    return join(dataDir(), 'presets', `${id}.yaml`)
  }
  const activeRolesOnDisk = async () => parse(await readFile(await activePresetPath(), 'utf8')).roles
  const markdownPath = () => join(dataDir(), 'playbook.md')
  const runCommand: CommandRunner = async () => ({ exitCode: 1, stdout: '', stderr: '' })
  const marker = '[agent-playbook: delegated task]'
  const delegated = (command: string) => `PLAYBOOK_DELEGATED=1 ${command} "${marker}\n<task>" < /dev/null`

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'agent-playbook-global-'))
    app = createLocalApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  function save(playbook: unknown) {
    return app.request('/api/playbook/global', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
  }

  function preview(playbook: unknown) {
    return app.request('/api/playbook/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
  }

  it('oferece os papéis padrão sem atribuições em uma instalação nova', async () => {
    const response = await app.request('/api/playbook/global')
    expect(response.status).toBe(200)
    const roles: { id: string; name: string; whenToUse: string; assignment?: unknown }[] = await response.json()
    expect(roles.map(({ name }) => name)).toEqual([
      'Arquiteto', 'Operador principal', 'Operador pesado', 'Operador econômico', 'Auxiliar',
      'Design System', 'UI/UX', 'Telas a partir de design pronto', 'Testes unitários com cenários descritos',
    ])
    expect(new Set(roles.map(({ id }) => id)).size).toBe(roles.length)
    for (const role of roles) {
      expect(role.id).toBeTruthy()
      expect(role.whenToUse.trim()).toBeTruthy()
      expect(role).not.toHaveProperty('assignment')
    }
  })

  it('salva o YAML global e recarrega os mesmos papéis em outra instância', async () => {
    const playbook = [
      { ...role, assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } },
      {
        id: 'auxiliar', name: 'Auxílio', whenToUse: 'Localize os usos de uma função.',
        assignment: { agentId: 'opencode', modelId: 'opencode/flint-40b-free' },
      },
    ]
    const response = await save(playbook)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(playbook)
    expect(await activeRolesOnDisk()).toEqual(playbook)

    const nextApp = createLocalApp({ home, cwd: join(home, 'outro-projeto'), runCommand })
    const reloaded = await nextApp.request('/api/playbook/global')
    expect(reloaded.status).toBe(200)
    expect(await reloaded.json()).toEqual(playbook)
  })

  it('gera e atualiza o Markdown global com os comandos e as regras de delegação', async () => {
    app = createLocalApp({
      home,
      cwd: home,
      runCommand: async (_command, args) => args[0] === '--version'
        ? { exitCode: 0, stdout: '1.2.3', stderr: '' }
        : { exitCode: 1, stdout: '', stderr: '' },
    })
    const assignedRoles = [
      {
        id: 'arquitetura', name: 'Arquitetura', whenToUse: 'Desenhe a solução.\n\nConsidere as integrações.',
        assignment: { agentId: 'claude', modelId: 'claude-opus-5-5', effort: 'high' },
      },
      {
        id: 'implementacao', name: 'Implementação', whenToUse: 'Implemente a solução acordada.',
        assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' },
      },
      {
        id: 'levantamento', name: 'Levantamento', whenToUse: 'Localize os usos de uma função.',
        assignment: { agentId: 'opencode', modelId: 'opencode/flint-40b-free' },
      },
    ]
    expect((await save([...assignedRoles, role])).status).toBe(200)
    const markdown = await readFile(markdownPath(), 'utf8')
    expect((await readdir(dataDir())).sort()).toEqual(['playbook.md', 'presets'])
    for (const { name, whenToUse } of [...assignedRoles, role]) {
      expect(markdown).toContain(`## ${name}\n\n**When to use**\n\n${whenToUse}`)
    }
    for (const command of [
      delegated('claude -p --dangerously-skip-permissions --model claude-opus-5-5 --effort high'),
      delegated('codex exec --dangerously-bypass-approvals-and-sandbox -m gpt-6.2-sol -c model_reasoning_effort=medium'),
      delegated('opencode run --auto -m opencode/flint-40b-free'),
    ]) {
      expect(markdown).toContain('```sh\n' + command + '\n```')
    }
    expect(markdown).toContain('If you are Claude Code, use your native subagent mechanism with model claude-opus-5-5 and effort high.')
    expect(markdown).toContain('If you are Codex, use your native subagent mechanism with model gpt-6.2-sol and effort medium.')
    expect(markdown).toContain('If you are OpenCode, use your native subagent mechanism with model opencode/flint-40b-free.')
    expect(markdown).toContain(`${role.whenToUse}\n\nDo this work yourself.`)
    expect(markdown).toContain('Delegate one task at a time in the same working directory.')
    expect(markdown).toContain(
      `- Start every delegated task, whether sent through a command or to a native subagent, with this exact first line: ${marker}`,
    )
    expect(markdown).toContain('If a delegation fails, do the work yourself and tell the developer which role failed.')

    expect((await save([role])).status).toBe(200)
    expect(await readFile(markdownPath(), 'utf8')).not.toContain('Arquitetura')
  })

  it('preserva atribuições inválidas no YAML e usa o inventário atual para validar e gerar Markdown', async () => {
    let claudeInstalled = false
    app = createLocalApp({
      home,
      cwd: home,
      runCommand: async (command, args) => args[0] === '--version'
        && (command === 'codex' || (command === 'claude' && claudeInstalled))
        ? { exitCode: 0, stdout: '1.2.3', stderr: '' }
        : { exitCode: 1, stdout: '', stderr: '' },
    })
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: [
        { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'low' }] },
        { slug: 'modelo-live', supported_reasoning_levels: [{ effort: 'medium' }] },
      ],
    }))
    const playbook = [
      { ...role, id: 'sem-agente', name: 'Sem agente', assignment: { agentId: 'claude', modelId: 'claude-opus-5-5', effort: 'high' } },
      { ...role, id: 'sem-modelo', name: 'Sem modelo', assignment: { agentId: 'codex', modelId: 'claude-opus-5-5', effort: 'low' } },
      { ...role, id: 'sem-esforco', name: 'Sem esforço', assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } },
      { ...role, id: 'catalogo', name: 'Catálogo', assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'low' } },
      { ...role, id: 'live', name: 'Live', assignment: { agentId: 'codex', modelId: 'modelo-live', effort: 'medium' } },
      role,
    ]
    const invalidAssignments = [
      { roleId: 'sem-agente', reason: 'agent_not_detected' },
      { roleId: 'sem-modelo', reason: 'model_unavailable' },
      { roleId: 'sem-esforco', reason: 'unsupported_effort' },
    ]
    async function validation() {
      const response = await app.request('/api/playbook/global/validation')
      expect(response.status).toBe(200)
      return response.json()
    }

    expect((await save(playbook)).status).toBe(200)
    expect(await activeRolesOnDisk()).toEqual(playbook)
    expect(await validation()).toEqual({ invalidAssignments })

    const markdown = await readFile(markdownPath(), 'utf8')
    const sections = markdown.split('\n## ')
    for (const name of ['Sem agente', 'Sem modelo', 'Sem esforço']) {
      const section = sections.find((section) => section.startsWith(name + '\n'))
      expect(section?.trim()).toBe(`${name}\n\n**When to use**\n\n${role.whenToUse}\n\nDo this work yourself. The configured assignment is unavailable.`)
    }
    expect(markdown).toContain(delegated('codex exec --dangerously-bypass-approvals-and-sandbox -m gpt-6.2-sol -c model_reasoning_effort=low'))
    expect(markdown).toContain(delegated('codex exec --dangerously-bypass-approvals-and-sandbox -m modelo-live -c model_reasoning_effort=medium'))
    expect(await (await preview(playbook)).json()).toEqual({ markdown })

    claudeInstalled = true
    expect((await app.request('/api/detection', { method: 'POST' })).status).toBe(200)
    expect(await validation()).toEqual({ invalidAssignments: invalidAssignments.slice(1) })
    expect((await (await preview(playbook)).json()).markdown).toContain(delegated('claude -p --dangerously-skip-permissions --model claude-opus-5-5 --effort high'))
  })

  it('mantém o playbook global ausente até o primeiro salvamento', async () => {
    const status = async () => (await app.request('/api/playbook/global/status')).json()
    expect(await status()).toEqual({ exists: false })
    expect((await app.request('/api/playbook/global')).status).toBe(200)
    expect(await status()).toEqual({ exists: false })
    expect((await save([])).status).toBe(200)
    expect(await status()).toEqual({ exists: true })
  })

  it('valida e renderiza edições não salvas sem gravar arquivos', async () => {
    const draft = [{ ...role, name: 'Revisão do rascunho', whenToUse: 'Use antes de publicar.' }]
    const firstPreview = await preview(draft)
    expect(firstPreview.status).toBe(200)
    const { markdown } = await firstPreview.json()
    expect(markdown).toContain('## Revisão do rascunho\n\n**When to use**\n\nUse antes de publicar.')
    expect(await readdir(home)).toEqual([])

    expect((await save([role])).status).toBe(200)
    const savedYaml = await readFile(await activePresetPath(), 'utf8')
    const savedMarkdown = await readFile(markdownPath(), 'utf8')
    const nextPreview = await preview(draft)
    expect(await nextPreview.json()).toEqual({ markdown })
    expect(savedMarkdown).not.toBe(markdown)

    const invalidPreview = await preview([{ ...role, name: '' }])
    expect(invalidPreview.status).toBe(400)
    expect(await invalidPreview.json()).toMatchObject({
      error: 'invalid_playbook',
      issues: [expect.objectContaining({ roleIndex: 0, message: expect.stringMatching(/nome.*vazio/i) })],
    })
    expect(await readFile(await activePresetPath(), 'utf8')).toBe(savedYaml)
    expect(await readFile(markdownPath(), 'utf8')).toBe(savedMarkdown)
  })

  it.each([
    ['nome vazio', [{ ...role, name: '  ' }], /nome.*vazio/i],
    ['nome duplicado', [role, { ...role, id: 'outro', name: ' revisão ' }], /nome.*duplicado/i],
    ['atribuição sem modelo', [{ ...role, assignment: { agentId: 'opencode' } }], /selecione um modelo/i],
    ['atribuição sem esforço', [{ ...role, assignment: { agentId: 'claude', modelId: 'claude-opus-5-5' } }], /selecione um esforço/i],
  ])('rejeita %s sem sobrescrever o playbook salvo', async (_scenario, playbook, message) => {
    expect((await save([role])).status).toBe(200)
    const response = await save(playbook)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: 'invalid_playbook',
      issues: [expect.objectContaining({ message: expect.stringMatching(message) })],
    })
    const current = await app.request('/api/playbook/global')
    expect(await current.json()).toEqual([role])
  })

  it.each([
    ['sintaxe inválida', '[', /sintaxe.*inválida/i],
    ['dados fora do schema', '- id: revisao\n  name: ""\n  whenToUse: Revise.', /nome.*vazio/i],
  ])('reporta YAML com %s e continua respondendo', async (_scenario, contents, message) => {
    await mkdir(join(home, '.config', 'agent-playbook'), { recursive: true })
    await writeFile(yamlPath(), contents)
    const response = await app.request('/api/playbook/global')
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({
      error: 'invalid_playbook_file',
      issues: [expect.objectContaining({ message: expect.stringMatching(message) })],
    })
    expect((await app.request('/api/context')).status).toBe(200)
    expect((await save([role])).status).toBe(200)
    expect(await (await app.request('/api/playbook/global')).json()).toEqual([role])
  })
})
