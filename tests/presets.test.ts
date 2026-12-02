import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import type { Playbook } from '../src/playbook.js'
import type { Preset, PresetLibrary } from '../src/presets.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('biblioteca de presets', () => {
  let root: string
  let home: string
  let app: LocalApp

  const review = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.' }
  const design = { id: 'design', name: 'Design', whenToUse: 'Desenhe uma interface.' }
  const assigned = { ...review, assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } } as const
  const dataDir = () => join(home, '.config', 'playbook-generator')
  const presetsDir = () => join(dataDir(), 'presets')
  const markdownPath = () => join(dataDir(), 'playbook.md')
  const legacyPath = () => join(dataDir(), 'playbook.yaml')
  const readMarkdown = () => readFile(markdownPath(), 'utf8')
  const presetOnDisk = async (id: string) => parse(await readFile(join(presetsDir(), `${id}.yaml`), 'utf8'))
  const activeOnDisk = async () => JSON.parse(await readFile(join(presetsDir(), 'active.json'), 'utf8')).id

  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command === 'git') {
      try {
        return { exitCode: 0, stdout: execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }), stderr: '' }
      } catch {
        return { exitCode: 128, stdout: '', stderr: '' }
      }
    }
    return command === 'claude' && args[0] === '--version'
      ? { exitCode: 0, stdout: '2.4.3', stderr: '' }
      : { exitCode: 1, stdout: '', stderr: '' }
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'playbook-generator-presets-'))
    home = join(root, 'home')
    await mkdir(home)
    app = createLocalApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  function send(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  async function library(): Promise<PresetLibrary> {
    const response = await app.request('/api/presets')
    expect(response.status).toBe(200)
    return response.json()
  }

  async function create(name: string, sourceId?: string): Promise<Preset> {
    const response = await send('POST', '/api/presets', { name, sourceId })
    expect(response.status).toBe(201)
    return response.json()
  }

  async function saveRoles(id: string, roles: Playbook) {
    const response = await send('PUT', `/api/presets/${id}/roles`, roles)
    expect(response.status).toBe(200)
  }

  async function activate(id: string) {
    const response = await send('PUT', '/api/presets/active', { id })
    expect(response.status).toBe(200)
    return response.json()
  }

  it('cria o preset “Meu playbook” ativo no primeiro salvamento de uma instalação nova', async () => {
    expect(await library()).toEqual({ presets: [] })
    expect(await (await app.request('/api/playbook/global/status')).json()).toEqual({ exists: false })

    expect((await send('PUT', '/api/playbook/global', [assigned])).status).toBe(200)

    const { activeId, presets } = await library()
    expect(presets).toEqual([{ id: activeId, name: 'Meu playbook' }])
    expect(await activeOnDisk()).toBe(activeId)
    expect(await presetOnDisk(activeId!)).toEqual({ id: activeId, name: 'Meu playbook', roles: [assigned] })
    expect((await readdir(dataDir())).sort()).toEqual(['playbook.md', 'presets'])
    expect((await readdir(presetsDir())).sort()).toEqual(['active.json', `${activeId}.yaml`].sort())
    expect(await readMarkdown()).toContain('## Revisão')
    expect(await (await app.request('/api/playbook/global/status')).json()).toEqual({ exists: true })
  })

  it('cria, duplica, renomeia, apaga e troca o preset ativo', async () => {
    const first = await create('Econômico')
    expect(first.roles.length).toBeGreaterThan(0)
    for (const role of first.roles) expect(role).not.toHaveProperty('assignment')
    expect(await library()).toEqual({ activeId: first.id, presets: [{ id: first.id, name: 'Econômico' }] })
    expect(await readMarkdown()).toContain('## Arquiteto')

    await saveRoles(first.id, [assigned, design])
    const copy = await create('Cliente X', first.id)
    expect(copy.id).not.toBe(first.id)
    expect(copy.roles).toEqual([assigned, design])
    expect(await presetOnDisk(copy.id)).toEqual({ id: copy.id, name: 'Cliente X', roles: [assigned, design] })

    await saveRoles(copy.id, [design])
    expect((await presetOnDisk(first.id)).roles).toEqual([assigned, design])

    const renamed = await send('PATCH', `/api/presets/${copy.id}`, { name: '  Cliente Y ' })
    expect(renamed.status).toBe(200)
    expect(await renamed.json()).toEqual({ id: copy.id, name: 'Cliente Y', roles: [design] })
    expect((await send('GET', `/api/presets/${copy.id}`)).status).toBe(200)
    expect(await (await app.request(`/api/presets/${copy.id}/roles`)).json()).toEqual([design])

    expect((await activate(copy.id)).activeId).toBe(copy.id)
    expect(await activeOnDisk()).toBe(copy.id)

    expect((await send('DELETE', `/api/presets/${first.id}`)).status).toBe(204)
    expect(await library()).toEqual({ activeId: copy.id, presets: [{ id: copy.id, name: 'Cliente Y' }] })
    expect((await readdir(presetsDir())).sort()).toEqual(['active.json', `${copy.id}.yaml`].sort())
    expect((await send('DELETE', `/api/presets/${first.id}`)).status).toBe(404)
    expect((await send('PUT', '/api/presets/active', { id: first.id })).status).toBe(404)
    expect((await app.request('/api/presets/..%2Factive')).status).toBe(404)
  })

  it('não apaga o preset ativo', async () => {
    const only = await create('Único')
    const response = await send('DELETE', `/api/presets/${only.id}`)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      error: 'active_preset_delete', message: expect.stringMatching(/preset ativo não pode ser apagado/i),
    })
    expect(await library()).toEqual({ activeId: only.id, presets: [{ id: only.id, name: 'Único' }] })
  })

  it('exige nomes de preset preenchidos e únicos', async () => {
    const first = await create('Econômico')
    const second = await create('Cliente X')
    for (const name of ['', '   ', undefined, 42]) {
      const response = await send('POST', '/api/presets', { name })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'invalid_preset_name', message: 'Informe o nome do preset.' })
    }
    const duplicate = await send('POST', '/api/presets', { name: ' econômico ' })
    expect(duplicate.status).toBe(409)
    expect(await duplicate.json()).toEqual({ error: 'duplicate_preset_name', message: 'Já existe um preset chamado “Econômico”.' })

    const renameTaken = await send('PATCH', `/api/presets/${second.id}`, { name: 'ECONÔMICO' })
    expect(renameTaken.status).toBe(409)
    expect((await send('PATCH', `/api/presets/${second.id}`, { name: '' })).status).toBe(400)
    expect((await send('PATCH', `/api/presets/${first.id}`, { name: 'econômico' })).status).toBe(200)
    expect((await library()).presets.map(({ name }) => name)).toEqual(['Cliente X', 'econômico'])
    expect((await send('POST', '/api/presets', { name: 'Outro', sourceId: 'inexistente' })).status).toBe(404)
  })

  it('gera o Markdown global, no mesmo caminho, sempre a partir do preset ativo', async () => {
    const first = await create('Econômico')
    await saveRoles(first.id, [review])
    expect(await readMarkdown()).toContain('## Revisão')

    const second = await create('Cliente X')
    await saveRoles(second.id, [design])
    expect(await readMarkdown()).not.toContain('## Design')

    await activate(second.id)
    const switched = await readMarkdown()
    expect(switched).toContain('## Design')
    expect(switched).not.toContain('## Revisão')
    expect(await (await app.request('/api/playbook/global')).json()).toEqual([design])

    await saveRoles(first.id, [review, { ...design, id: 'outro', name: 'Outro papel' }])
    expect(await readMarkdown()).toBe(switched)

    expect((await send('PUT', '/api/playbook/global', [design, review])).status).toBe(200)
    expect((await presetOnDisk(second.id)).roles).toEqual([design, review])
    expect(await readMarkdown()).toContain('## Revisão')
    expect((await readdir(dataDir())).sort()).toEqual(['playbook.md', 'presets'])
  })

  it('migra o playbook global existente para “Meu playbook” ativo sem perder papéis', async () => {
    await mkdir(dataDir(), { recursive: true })
    await writeFile(legacyPath(), stringify([assigned, design]))
    await writeFile(markdownPath(), 'markdown antigo')

    expect(await (await app.request('/api/playbook/global')).json()).toEqual([assigned, design])
    const { activeId, presets } = await library()
    expect(presets).toEqual([{ id: activeId, name: 'Meu playbook' }])
    expect(await presetOnDisk(activeId!)).toEqual({ id: activeId, name: 'Meu playbook', roles: [assigned, design] })
    await expect(readFile(legacyPath())).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readMarkdown()).toBe('markdown antigo')

    const nextApp = createLocalApp({ home, cwd: home, runCommand })
    expect(await (await nextApp.request('/api/presets')).json()).toEqual({ activeId, presets })
  })

  it('não migra de novo quando a migração foi interrompida depois de gravar o preset', async () => {
    await mkdir(presetsDir(), { recursive: true })
    const migrated = { id: 'migrado', name: 'Meu playbook', roles: [review] }
    await writeFile(join(presetsDir(), 'migrado.yaml'), stringify(migrated))
    await writeFile(legacyPath(), stringify([review]))

    expect(await library()).toEqual({ activeId: 'migrado', presets: [{ id: 'migrado', name: 'Meu playbook' }] })
    expect(await (await app.request('/api/playbook/global')).json()).toEqual([review])
  })

  it('reporta um playbook legado inválido sem migrar e o substitui no primeiro salvamento', async () => {
    await mkdir(dataDir(), { recursive: true })
    await writeFile(legacyPath(), '[')
    const response = await app.request('/api/presets')
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ error: 'invalid_playbook_file' })
    expect((await send('PUT', '/api/playbook/global', [review])).status).toBe(200)
    expect((await library()).presets.map(({ name }) => name)).toEqual(['Meu playbook'])
  })

  it('usa o preset ativo como base do playbook do projeto', async () => {
    const repo = join(root, 'projeto')
    await mkdir(repo)
    execFileSync('git', ['init', '--quiet'], { cwd: repo })
    app = createLocalApp({ home, cwd: repo, runCommand })

    const first = await create('Econômico')
    await saveRoles(first.id, [review])
    const second = await create('Cliente X')
    await saveRoles(second.id, [review, design])

    const api = { id: 'api', name: 'API', whenToUse: 'Implemente o endpoint.' }
    expect((await send('PUT', '/api/playbook/project', [review, api])).status).toBe(200)
    const projectMarkdown = () => readFile(join(repo, '.playbook', 'playbook.md'), 'utf8')
    expect(await projectMarkdown()).not.toContain('## Design')

    await activate(second.id)
    const project = await (await app.request('/api/playbook/project')).json()
    expect(project).toEqual({
      hasGlobal: true,
      base: { id: second.id, name: 'Cliente X', usesActive: true },
      roles: [
        { ...review, origin: 'herdado' },
        { ...design, origin: 'herdado' },
        { ...api, origin: 'adicionado' },
      ],
    })
    expect(await projectMarkdown()).toContain('## Design')
  })

  it('cria o primeiro preset no primeiro salvamento feito em um projeto', async () => {
    const repo = join(root, 'projeto')
    await mkdir(repo)
    execFileSync('git', ['init', '--quiet'], { cwd: repo })
    app = createLocalApp({ home, cwd: repo, runCommand })

    const response = await send('PUT', '/api/playbook/project', [review])
    expect(await response.json()).toMatchObject({ createdGlobal: true })
    const { activeId, presets } = await library()
    expect(presets).toEqual([{ id: activeId, name: 'Meu playbook' }])
    expect((await presetOnDisk(activeId!)).roles).toEqual([review])
  })

  it('mantém o bloco dos orquestradores apontando para o mesmo Markdown global', async () => {
    const block = (await (await app.request('/api/binding/claude/preview?action=install')).json()).change.added
    const preview = await (await app.request('/api/binding/claude/preview?action=install')).json()
    const confirmed = await send('POST', '/api/binding/claude/confirm', { action: 'install', token: preview.token })
    expect(confirmed.status).toBe(200)
    expect(block).toContain(`read and follow the global playbook at "${markdownPath()}"`)

    const first = await create('Econômico')
    const second = await create('Cliente X', first.id)
    await saveRoles(second.id, [design])
    await activate(second.id)

    const [binding] = (await (await app.request('/api/binding')).json()).agents
    expect(binding).toMatchObject({ id: 'claude', status: 'installed' })
    expect(await readFile(join(home, '.claude', 'CLAUDE.md'), 'utf8')).toContain(markdownPath())
    expect(await readMarkdown()).toContain('## Design')
  })
})
