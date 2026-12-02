import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import type { Playbook } from '../src/playbook.js'
import type { Preset } from '../src/presets.js'
import type { ProjectPlaybook } from '../src/project-playbook.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('preset por projeto', () => {
  let root: string
  let home: string
  let repo: string
  let app: LocalApp

  const review = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.' }
  const design = { id: 'design', name: 'Design', whenToUse: 'Desenhe uma interface.' }
  const tests = { id: 'testes', name: 'Testes', whenToUse: 'Escreva testes.' }
  const playbookDir = () => join(repo, '.playbook')
  const projectMarkdown = () => readFile(join(playbookDir(), 'playbook.md'), 'utf8')
  const projectYaml = async () => parse(await readFile(join(playbookDir(), 'playbook.yaml'), 'utf8'))
  const choiceOnDisk = async () => JSON.parse(await readFile(join(playbookDir(), 'preset.json'), 'utf8'))

  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command === 'git') {
      return { exitCode: 0, stdout: execFileSync('git', args, { cwd, encoding: 'utf8' }), stderr: '' }
    }
    return { exitCode: 1, stdout: '', stderr: '' }
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'playbook-generator-project-preset-'))
    home = join(root, 'home')
    repo = join(root, 'projeto')
    await Promise.all([mkdir(home), mkdir(repo)])
    execFileSync('git', ['init', '--quiet'], { cwd: repo })
    app = createLocalApp({ home, cwd: repo, runCommand })
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  async function send(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  async function ok<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
    const resolved = await response
    expect(resolved.status).toBe(status)
    return resolved.status === 204 ? undefined as T : resolved.json()
  }

  async function preset(name: string, roles: Playbook): Promise<Preset> {
    const created = await ok<Preset>(send('POST', '/api/presets', { name }), 201)
    await ok(send('PUT', `/api/presets/${created.id}/roles`, roles))
    return { ...created, roles }
  }

  const activate = (id: string) => ok(send('PUT', '/api/presets/active', { id }))
  const choose = (id: string) => ok<ProjectPlaybook>(send('PUT', '/api/playbook/project/preset', { id }))
  const project = () => ok<ProjectPlaybook>(app.request('/api/playbook/project'))
  const saveProject = (roles: Playbook) => ok<ProjectPlaybook>(send('PUT', '/api/playbook/project', roles))

  it('sem escolha usa o preset ativo e acompanha a troca do ativo', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    await activate(economic.id)
    await saveProject([review, tests])

    expect(await project()).toEqual({
      hasGlobal: true,
      base: { id: economic.id, name: 'Econômico', usesActive: true },
      roles: [{ ...review, origin: 'herdado' }, { ...tests, origin: 'adicionado' }],
    })
    expect(await ok(app.request('/api/playbook/project/preset'))).toEqual({
      presetId: null, base: { id: economic.id, name: 'Econômico', usesActive: true },
    })

    await activate(client.id)
    expect(await project()).toMatchObject({
      base: { id: client.id, name: 'Cliente X', usesActive: true },
      roles: [{ ...review, origin: 'herdado' }, { ...design, origin: 'herdado' }, { ...tests, origin: 'adicionado' }],
    })
    expect(await projectMarkdown()).toContain('## Design')
    await expect(readFile(join(playbookDir(), 'preset.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('aplica as operações sobre o preset escolhido e ignora trocas do ativo', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    await activate(economic.id)
    const projectReview = { ...review, whenToUse: 'Revise somente a API.' }
    await saveProject([projectReview])

    const chosen = await choose(client.id)
    expect(chosen).toEqual({
      hasGlobal: true,
      base: { id: client.id, name: 'Cliente X', usesActive: false },
      chosenPresetId: client.id,
      roles: [{ ...projectReview, origin: 'substituído', globalRole: review }, { ...design, origin: 'herdado' }],
    })
    expect(await project()).toEqual(chosen)
    expect(await choiceOnDisk()).toEqual({ id: client.id })
    let markdown = await projectMarkdown()
    expect(markdown).toContain('Revise somente a API.')
    expect(markdown).toContain('## Design')

    const other = await preset('Outro', [tests])
    await activate(other.id)
    expect(await project()).toEqual(chosen)
    markdown = await projectMarkdown()
    expect(markdown).toContain('## Design')
    expect(markdown).not.toContain('## Testes')

    expect((await send('PUT', '/api/playbook/project/preset', { id: 'nao-existe' })).status).toBe(404)
    expect(await choiceOnDisk()).toEqual({ id: client.id })
  })

  it('mantém as operações ao trocar de base e reporta as que ficaram sem papel', async () => {
    const full = await preset('Completo', [review, design])
    const small = await preset('Enxuto', [tests])
    await activate(full.id)
    const projectReview = { ...review, name: 'Revisão da API' }
    const api = { id: 'api', name: 'API', whenToUse: 'Implemente o endpoint.' }
    await saveProject([projectReview, api])
    const operations = await projectYaml()
    expect(operations).toEqual([
      { op: 'substitute', id: review.id, role: projectReview },
      { op: 'disable', id: design.id },
      { op: 'add', id: api.id, role: api },
    ])

    // Changing the base keeps the operations file as written.
    const rebased = await choose(small.id)
    expect(rebased).toEqual({
      hasGlobal: true,
      base: { id: small.id, name: 'Enxuto', usesActive: false },
      chosenPresetId: small.id,
      roles: [{ ...tests, origin: 'herdado' }, { ...projectReview, origin: 'adicionado' }, { ...api, origin: 'adicionado' }],
      detachedOperations: [
        { op: 'substitute', id: review.id, name: projectReview.name, effect: 'adicionado' },
        { op: 'disable', id: design.id, effect: 'ignorado' },
      ],
    })
    expect(await projectYaml()).toEqual(operations)
    const markdown = await projectMarkdown()
    expect(markdown).toContain('## Revisão da API')
    expect(markdown).toContain('## Testes')
    expect(markdown).not.toContain('## Design')

    // Going back restores the original origins.
    expect((await choose(full.id)).roles).toEqual([
      { ...projectReview, origin: 'substituído', globalRole: review },
      { ...design, origin: 'desativado' },
      { ...api, origin: 'adicionado' },
    ])

    // Saving rewrites the operations against the current base.
    await choose(small.id)
    const saved = await saveProject([tests, projectReview, api])
    expect(saved.detachedOperations).toBeUndefined()
    expect(await projectYaml()).toEqual([
      { op: 'add', id: review.id, role: projectReview },
      { op: 'add', id: api.id, role: api },
    ])
  })

  it('regenera o Markdown do projeto ao editar o preset escolhido', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review])
    await activate(economic.id)
    await choose(client.id)
    expect(await projectMarkdown()).not.toContain('## Design')

    await ok(send('PUT', `/api/presets/${client.id}/roles`, [review, design]))
    expect(await projectMarkdown()).toContain('## Design')
    expect((await project()).roles).toEqual([{ ...review, origin: 'herdado' }, { ...design, origin: 'herdado' }])

    // Editing the ativo does not touch a project that chose another preset.
    const before = await projectMarkdown()
    await ok(send('PUT', `/api/presets/${economic.id}/roles`, [tests]))
    expect(await projectMarkdown()).toBe(before)
  })

  it('volta ao preset ativo com aviso quando o preset escolhido é apagado', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    await activate(economic.id)
    await choose(client.id)
    expect(await projectMarkdown()).toContain('## Design')

    await ok(send('DELETE', `/api/presets/${client.id}`), 204)
    const fallback = await project()
    expect(fallback).toEqual({
      hasGlobal: true,
      base: { id: economic.id, name: 'Econômico', usesActive: true },
      chosenPresetId: client.id,
      warning: {
        code: 'chosen_preset_missing',
        presetId: client.id,
        message: 'O preset escolhido para este projeto foi apagado. O projeto está usando o preset ativo (Econômico).',
      },
      roles: [{ ...review, origin: 'herdado' }],
    })
    expect(await projectMarkdown()).not.toContain('## Design')
    expect(await choiceOnDisk()).toEqual({ id: client.id })

    // The warning stays across restarts until the developer picks another preset.
    app = createLocalApp({ home, cwd: repo, runCommand })
    expect((await project()).warning?.code).toBe('chosen_preset_missing')
    const other = await preset('Outro', [tests])
    expect((await choose(other.id)).warning).toBeUndefined()
  })

  it('limpar a escolha volta ao preset ativo', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    await activate(economic.id)
    await choose(client.id)

    const cleared = await ok<ProjectPlaybook>(send('DELETE', '/api/playbook/project/preset'))
    expect(cleared).toEqual({
      hasGlobal: true,
      base: { id: economic.id, name: 'Econômico', usesActive: true },
      roles: [{ ...review, origin: 'herdado' }],
    })
    await expect(readFile(join(playbookDir(), 'preset.json'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await projectMarkdown()).not.toContain('## Design')

    await activate(client.id)
    expect((await project()).base).toEqual({ id: client.id, name: 'Cliente X', usesActive: true })
    expect(await projectMarkdown()).toContain('## Design')
  })
})
