import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Playbook } from '../src/playbook.js'
import type { Preset } from '../src/presets.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('regeneração dos projetos recentes', () => {
  let root: string
  let home: string
  let alpha: string
  let beta: string
  let gamma: string
  let app: LocalApp

  const review = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.' }
  const design = { id: 'design', name: 'Design', whenToUse: 'Desenhe uma interface.' }
  const tests = { id: 'testes', name: 'Testes', whenToUse: 'Escreva testes.' }
  const docs = { id: 'docs', name: 'Documentação', whenToUse: 'Escreva a documentação.' }

  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command !== 'git') return { exitCode: 1, stdout: '', stderr: '' }
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    return { exitCode: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  const markdownOf = (project: string) => readFile(join(project, '.playbook', 'playbook.md'), 'utf8')
  const hasPlaybookDirectory = (project: string) => stat(join(project, '.playbook')).then(() => true, () => false)

  beforeEach(async () => {
    root = await mkdtemp(join(await realpath(tmpdir()), 'playbook-generator-regeneration-'))
    home = join(root, 'home')
    alpha = join(root, 'alfa')
    beta = join(root, 'beta')
    gamma = join(root, 'gama')
    await Promise.all([home, alpha, beta, gamma].map((path) => mkdir(path)))
    for (const repo of [alpha, beta, gamma]) spawnSync('git', ['init', '--quiet'], { cwd: repo })
    // The app under test runs outside any repository: every project is reached as a recent one.
    app = createLocalApp({ home, cwd: home, runCommand })
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  function send(target: LocalApp, method: string, path: string, body?: unknown) {
    return target.request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  async function ok<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
    const resolved = await response
    expect(resolved.status).toBe(status)
    expect(resolved.headers.get('Playbook-Failed-Projects')).toBeNull()
    return resolved.status === 204 ? undefined as T : resolved.json()
  }

  async function preset(name: string, roles: Playbook): Promise<Preset> {
    const created = await ok<Preset>(send(app, 'POST', '/api/presets', { name }), 201)
    await ok(send(app, 'PUT', `/api/presets/${created.id}/roles`, roles))
    return { ...created, roles }
  }

  const activate = (id: string) => ok(send(app, 'PUT', '/api/presets/active', { id }))

  /** Opens the project in its own app, which records it as recent. */
  async function open(project: string) {
    const projectApp = createLocalApp({ home, cwd: project, runCommand })
    expect(await ok(projectApp.request('/api/context'))).toEqual({ mode: 'project', projectPath: project })
    return projectApp
  }

  async function choose(project: string, presetId: string) {
    await ok(send(await open(project), 'PUT', '/api/playbook/project/preset', { id: presetId }))
  }

  async function useActive(project: string, roles: Playbook) {
    await ok(send(await open(project), 'PUT', '/api/playbook/project', roles))
  }

  it('editar ou renomear um preset regenera os projetos que o escolheram e não os demais', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review])
    await activate(economic.id)
    await choose(alpha, client.id)
    await choose(beta, economic.id)
    await open(gamma)
    const betaBefore = await markdownOf(beta)

    await ok(send(app, 'PUT', `/api/presets/${client.id}/roles`, [review, design]))
    expect(await markdownOf(alpha)).toContain('## Design')
    expect(await markdownOf(beta)).toBe(betaBefore)
    expect(await hasPlaybookDirectory(gamma)).toBe(false)

    // A rename goes through the same regeneration.
    await rm(join(alpha, '.playbook', 'playbook.md'))
    await ok(send(app, 'PATCH', `/api/presets/${client.id}`, { name: 'Cliente Y' }))
    expect(await markdownOf(alpha)).toContain('## Design')
    expect(await markdownOf(beta)).toBe(betaBefore)
    expect(await hasPlaybookDirectory(gamma)).toBe(false)
  })

  it('trocar o preset ativo regenera os projetos que usam o ativo', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    const other = await preset('Outro', [docs])
    await activate(economic.id)
    await useActive(alpha, [review, tests])
    await choose(beta, other.id)
    await open(gamma)
    const betaBefore = await markdownOf(beta)
    expect(await markdownOf(alpha)).not.toContain('## Design')

    await activate(client.id)
    const markdown = await markdownOf(alpha)
    expect(markdown).toContain('## Design')
    expect(markdown).toContain('## Testes')
    expect(await markdownOf(beta)).toBe(betaBefore)
    expect(await hasPlaybookDirectory(gamma)).toBe(false)

    // Editing the ativo also reaches them.
    await ok(send(app, 'PUT', `/api/presets/${client.id}/roles`, [docs]))
    expect(await markdownOf(alpha)).toContain('## Documentação')
    expect(await markdownOf(alpha)).not.toContain('## Design')
  })

  it('apagar um preset escolhido regenera os projetos com o fallback para o ativo', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review, design])
    await activate(economic.id)
    await choose(alpha, client.id)
    await choose(beta, client.id)
    await open(gamma)
    expect(await markdownOf(alpha)).toContain('## Design')
    expect(await markdownOf(beta)).toContain('## Design')

    await ok(send(app, 'DELETE', `/api/presets/${client.id}`), 204)
    for (const project of [alpha, beta]) {
      const markdown = await markdownOf(project)
      expect(markdown).toContain('## Revisão')
      expect(markdown).not.toContain('## Design')
    }
    expect(await hasPlaybookDirectory(gamma)).toBe(false)
  })

  it('inclui o projeto aberto pelo mesmo caminho', async () => {
    const economic = await preset('Econômico', [review])
    await activate(economic.id)
    await choose(beta, economic.id)
    const alphaApp = await open(alpha)
    await ok(send(alphaApp, 'PUT', '/api/playbook/project/preset', { id: economic.id }))

    await ok(send(alphaApp, 'PUT', `/api/presets/${economic.id}/roles`, [review, tests]))
    expect(await markdownOf(alpha)).toContain('## Testes')
    expect(await markdownOf(beta)).toContain('## Testes')
  })

  it('ignora sem erro projetos recentes indisponíveis', async () => {
    const economic = await preset('Econômico', [review])
    await activate(economic.id)
    await choose(alpha, economic.id)
    await choose(beta, economic.id)
    await choose(gamma, economic.id)
    const betaBefore = await markdownOf(beta)

    await rm(gamma, { recursive: true })
    // Beta keeps its .playbook/ but is no longer a git repository.
    await rm(join(beta, '.git'), { recursive: true })

    await ok(send(app, 'PUT', `/api/presets/${economic.id}/roles`, [review, design]))
    expect(await markdownOf(alpha)).toContain('## Design')
    expect(await markdownOf(beta)).toBe(betaBefore)
    expect(await hasPlaybookDirectory(gamma)).toBe(false)
  })

  it('reporta o projeto que não pôde ser atualizado sem impedir os outros nem a mudança', async () => {
    const economic = await preset('Econômico', [review])
    const client = await preset('Cliente X', [review])
    await activate(economic.id)
    await choose(alpha, client.id)
    await choose(beta, client.id)
    // The markdown path is a directory, so alpha's markdown cannot be written.
    await rm(join(alpha, '.playbook', 'playbook.md'))
    await mkdir(join(alpha, '.playbook', 'playbook.md'))

    const response = await send(app, 'PUT', `/api/presets/${client.id}/roles`, [review, design])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([review, design])
    const failed = JSON.parse(decodeURIComponent(response.headers.get('Playbook-Failed-Projects') ?? '[]'))
    expect(failed).toEqual([{ path: alpha, message: expect.any(String) }])
    expect(await markdownOf(beta)).toContain('## Design')
    expect(await ok(app.request(`/api/presets/${client.id}/roles`))).toEqual([review, design])
  })
})
