import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { createLocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('projetos recentes', () => {
  let directory: string
  let home: string
  let alpha: string
  let beta: string

  const context = { mode: 'global' } as const
  const role = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise o código.' }
  const activeBase = { id: expect.any(String), name: 'Meu playbook', usesActive: true }
  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command !== 'git') return { exitCode: 1, stdout: '', stderr: '' }
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    return { exitCode: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  beforeEach(async () => {
    directory = await mkdtemp(join(await realpath(tmpdir()), 'playbook-generator-recent-'))
    home = join(directory, 'home')
    alpha = join(directory, 'projeto alfa')
    beta = join(directory, 'projeto beta')
    await Promise.all([mkdir(home), mkdir(join(alpha, 'src'), { recursive: true }), mkdir(beta)])
    for (const cwd of [alpha, beta]) {
      expect((await runCommand('git', ['init', '--quiet'], cwd)).exitCode).toBe(0)
    }
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  function create(cwd: string) {
    return createLocalApp({ home, cwd, runCommand })
  }

  async function open(cwd: string, projectPath = cwd) {
    const app = create(cwd)
    const response = await app.request('/api/context')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ mode: 'project', projectPath })
    return app
  }

  function put(app: ReturnType<typeof create>, endpoint: string, body: unknown) {
    return app.request(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  function switchContext(app: ReturnType<typeof create>, next: AppContext) {
    return put(app, '/api/context', next)
  }

  async function savedProjects() {
    return JSON.parse(await readFile(join(home, '.config', 'playbook-generator', 'recent-projects.json'), 'utf8'))
  }

  async function list(app: ReturnType<typeof create>) {
    const response = await app.request('/api/projects/recent')
    expect(response.status).toBe(200)
    return response.json()
  }

  it('registra a raiz e move o projeto reaberto para o início sem duplicar', async () => {
    await open(join(alpha, 'src'), alpha)
    expect(await savedProjects()).toEqual([alpha])
    await open(beta)
    expect(await savedProjects()).toEqual([beta, alpha])

    const app = await open(alpha)
    expect(await savedProjects()).toEqual([alpha, beta])
    expect(await list(app)).toEqual([
      { path: alpha, name: 'projeto alfa', available: true },
      { path: beta, name: 'projeto beta', available: true },
    ])
  })

  it('troca de projeto, reaplica a exclusão e carrega o playbook efetivo', async () => {
    const betaApp = await open(beta)
    const betaRole = { ...role, name: 'Revisão no beta' }
    expect((await put(betaApp, '/api/playbook/global', [role])).status).toBe(200)
    expect((await put(betaApp, '/api/playbook/project', [betaRole])).status).toBe(200)
    const exclude = join(beta, '.git', 'info', 'exclude')
    await writeFile(exclude, '# regra do projeto\n')
    const app = await open(alpha)

    const next = { mode: 'project', projectPath: beta } as const
    const response = await switchContext(app, next)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(next)
    expect(await (await app.request('/api/context')).json()).toEqual(next)
    expect(await readFile(exclude, 'utf8')).toBe('# regra do projeto\n.playbook/\n')
    expect(await savedProjects()).toEqual([beta, alpha])
    expect(await (await app.request('/api/playbook/project')).json()).toEqual({
      hasGlobal: true,
      base: activeBase,
      roles: [{ ...betaRole, origin: 'substituído', globalRole: role }],
    })
  })

  it('volta ao modo global e ainda permite reabrir um projeto recente', async () => {
    const app = await open(alpha)
    const response = await switchContext(app, context)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(context)
    expect(await (await app.request('/api/context')).json()).toEqual(context)
    expect((await app.request('/api/playbook/project')).status).toBe(404)
    expect((await app.request('/api/playbook/global')).status).toBe(200)
    expect(await savedProjects()).toEqual([alpha])
    expect((await switchContext(app, { mode: 'project', projectPath: alpha })).status).toBe(200)
  })

  it.each(['pasta', 'diretório Git'])('desabilita o projeto após remover seu %s', async (target) => {
    await open(beta)
    const app = await open(alpha)
    await rm(target === 'pasta' ? beta : join(beta, '.git'), { recursive: true })

    expect(await list(app)).toEqual([
      { path: alpha, name: 'projeto alfa', available: true },
      { path: beta, name: 'projeto beta', available: false },
    ])
    const response = await switchContext(app, { mode: 'project', projectPath: beta })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'project_unavailable' })
    expect(await (await app.request('/api/context')).json()).toEqual({ mode: 'project', projectPath: alpha })
    expect(await savedProjects()).toEqual([alpha, beta])
  })
})
