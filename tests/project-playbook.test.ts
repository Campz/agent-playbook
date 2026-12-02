import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import type { Playbook } from '../src/playbook.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('playbook do projeto', () => {
  let temporaryDirectory: string
  let home: string
  let repo: string
  let app: LocalApp

  const review = { id: 'revisao', name: 'Revisão', whenToUse: 'Revise os cenários.' }
  const design = { id: 'design', name: 'Design', whenToUse: 'Desenhe uma interface.' }
  const projectYaml = () => join(repo, '.playbook', 'playbook.yaml')
  const projectMarkdown = () => join(repo, '.playbook', 'playbook.md')
  const activeBase = { id: expect.any(String), name: 'Meu playbook', usesActive: true }

  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command === 'git') {
      return { exitCode: 0, stdout: execFileSync('git', args, { cwd, encoding: 'utf8' }), stderr: '' }
    }
    return { exitCode: 1, stdout: '', stderr: '' }
  }

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'playbook-generator-project-'))
    home = join(temporaryDirectory, 'home')
    repo = join(temporaryDirectory, 'projeto com espaços')
    await Promise.all([mkdir(home), mkdir(repo)])
    execFileSync('git', ['init', '--quiet'], { cwd: repo })
    app = createLocalApp({ home, cwd: repo, runCommand })
  })

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  function save(scope: 'project' | 'global', playbook: Playbook) {
    return app.request(`/api/playbook/${scope}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
  }

  it('herda todos os papéis do global ao abrir um projeto sem .playbook', async () => {
    expect((await save('global', [review, design])).status).toBe(200)
    const response = await app.request('/api/playbook/project')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      hasGlobal: true,
      base: activeBase,
      roles: [{ ...review, origin: 'herdado' }, { ...design, origin: 'herdado' }],
    })
    await expect(readFile(projectMarkdown())).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('persiste operações por papel inteiro e as remove ao reverter para herdado', async () => {
    const globalReview = { ...review, assignment: { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } } as const
    const projectReview = { ...review, whenToUse: 'Revise somente a API.' }
    const api = { id: 'api', name: 'API', whenToUse: 'Implemente o endpoint.' }
    expect((await save('global', [globalReview, design])).status).toBe(200)
    expect((await save('project', [projectReview, api])).status).toBe(200)
    expect(parse(await readFile(projectYaml(), 'utf8'))).toEqual([
      { op: 'substitute', id: review.id, role: projectReview },
      { op: 'disable', id: design.id },
      { op: 'add', id: api.id, role: api },
    ])

    app = createLocalApp({ home, cwd: repo, runCommand })
    const read = await app.request('/api/playbook/project')
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual({
      hasGlobal: true,
      base: activeBase,
      roles: [
        { ...projectReview, origin: 'substituído', globalRole: globalReview },
        { ...design, origin: 'desativado' },
        { ...api, origin: 'adicionado' },
      ],
    })
    const markdown = await readFile(projectMarkdown(), 'utf8')
    expect(markdown).toContain('Revise somente a API.\n\nDo this work yourself.')
    expect(markdown).toContain('## API')
    expect(markdown).not.toContain('## Design')

    const reverted = await save('project', [globalReview, design])
    expect(reverted.status).toBe(200)
    expect(await reverted.json()).toEqual({
      hasGlobal: true,
      base: activeBase,
      roles: [{ ...globalReview, origin: 'herdado' }, { ...design, origin: 'herdado' }],
    })
    await expect(readFile(projectYaml())).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(projectMarkdown(), 'utf8')).toContain('## Design')
  })

  it('salva o Markdown efetivo sem criar YAML quando o projeto herda tudo', async () => {
    expect((await save('global', [review, design])).status).toBe(200)
    expect((await save('project', [review, design])).status).toBe(200)
    expect(await readdir(join(repo, '.playbook'))).toEqual(['playbook.md'])
    expect(await readFile(projectMarkdown(), 'utf8')).toContain('## Revisão')
  })

  it('cria o playbook global no primeiro salvamento feito em um projeto', async () => {
    const before = await app.request('/api/playbook/project')
    expect(before.status).toBe(200)
    expect(await before.json()).toMatchObject({ hasGlobal: false })

    const response = await save('project', [review])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      createdGlobal: true, hasGlobal: true, base: activeBase, roles: [{ ...review, origin: 'herdado' }],
    })
    const globalDir = join(home, '.config', 'playbook-generator')
    const { id } = JSON.parse(await readFile(join(globalDir, 'presets', 'active.json'), 'utf8'))
    expect(parse(await readFile(join(globalDir, 'presets', `${id}.yaml`), 'utf8'))).toEqual({ id, name: 'Meu playbook', roles: [review] })
    expect(await readFile(join(globalDir, 'playbook.md'), 'utf8')).toContain('## Revisão')
    await expect(readdir(join(repo, '.playbook'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('atualiza os papéis herdados e o Markdown do projeto quando salva o global', async () => {
    const projectReview = { ...review, name: 'Revisão da API' }
    expect((await save('global', [review, design])).status).toBe(200)
    expect((await save('project', [projectReview, design])).status).toBe(200)
    const previousYaml = await readFile(projectYaml(), 'utf8')
    const nextDesign = { ...design, whenToUse: 'Desenhe os fluxos de navegação.' }
    const nextReview = { ...review, name: 'Revisão geral' }
    const tests = { id: 'testes', name: 'Testes', whenToUse: 'Escreva testes.' }
    expect((await save('global', [nextReview, nextDesign, tests])).status).toBe(200)

    expect(await (await app.request('/api/playbook/project')).json()).toEqual({
      hasGlobal: true,
      base: activeBase,
      roles: [
        { ...projectReview, origin: 'substituído', globalRole: nextReview },
        { ...nextDesign, origin: 'herdado' },
        { ...tests, origin: 'herdado' },
      ],
    })
    expect(await readFile(projectYaml(), 'utf8')).toBe(previousYaml)
    const markdown = await readFile(projectMarkdown(), 'utf8')
    expect(markdown).toContain('## Revisão da API')
    expect(markdown).toContain('Desenhe os fluxos de navegação.')
    expect(markdown).toContain('## Testes')
    expect(markdown).not.toContain('## Revisão geral')
  })

  it('salva o global e reporta o projeto cujo Markdown não pode ser atualizado', async () => {
    expect((await save('global', [review])).status).toBe(200)
    await mkdir(projectMarkdown(), { recursive: true })

    const response = await save('global', [design])
    expect(response.status).toBe(200)
    const failed = JSON.parse(decodeURIComponent(response.headers.get('Playbook-Failed-Projects') ?? '[]'))
    expect(failed).toEqual([{ path: repo, message: expect.any(String) }])
    expect(await (await app.request('/api/playbook/global')).json()).toEqual([design])
    const globalMarkdown = await readFile(join(home, '.config/playbook-generator/playbook.md'), 'utf8')
    expect(globalMarkdown).toContain('## Design')
  })

  it('valida atribuições do playbook efetivo e marca as inválidas no Markdown do projeto', async () => {
    const assignment = { agentId: 'codex', modelId: 'gpt-6.2-sol', effort: 'medium' } as const
    const inherited = { ...review, assignment }
    const disabled = { ...design, assignment }
    expect((await save('global', [inherited, disabled])).status).toBe(200)
    expect((await save('project', [inherited])).status).toBe(200)

    const response = await app.request('/api/playbook/project/validation')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      invalidAssignments: [{ roleId: review.id, reason: 'agent_not_detected' }],
    })
    const markdown = await readFile(projectMarkdown(), 'utf8')
    expect(markdown).toContain('Revise os cenários.\n\nDo this work yourself. The configured assignment is unavailable.')
    expect(markdown).not.toContain('codex exec')
    expect(markdown).not.toContain('## Design')
  })

  it('reporta operações inválidas do YAML do projeto', async () => {
    expect((await save('global', [review])).status).toBe(200)
    await mkdir(join(repo, '.playbook'))
    await writeFile(projectYaml(), '- { op: disable, id: revisao }\n- { op: disable, id: revisao }\n')

    const response = await app.request('/api/playbook/project')
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: 'invalid_project_playbook_file', issues: [{ roleIndex: 1, message: 'Só pode haver uma operação por papel.' }],
    })
  })

  it('abre o projeto com uma única entrada local de exclusão e mantém o .gitignore', async () => {
    const exclude = join(repo, '.git', 'info', 'exclude')
    const gitignore = join(repo, '.gitignore')
    await rm(join(repo, '.git', 'info'), { recursive: true })
    await writeFile(gitignore, 'node_modules/\n')

    expect((await app.request('/api/context')).status).toBe(200)
    expect(await readFile(exclude, 'utf8')).toBe('.playbook/\n')
    await writeFile(exclude, '# regras locais\r\n.playbook/\r\nrascunhos/\r\n.playbook/')

    for (let restart = 0; restart < 2; restart++) {
      app = createLocalApp({ home, cwd: repo, runCommand })
      expect((await app.request('/api/context')).status).toBe(200)
      expect(await readFile(exclude, 'utf8')).toBe('# regras locais\r\n.playbook/\r\nrascunhos/\r\n')
    }
    expect(await readFile(gitignore, 'utf8')).toBe('node_modules/\n')
    expect(execFileSync('git', ['check-ignore', '.playbook/playbook.md'], { cwd: repo, encoding: 'utf8' }))
      .toBe('.playbook/playbook.md\n')
  })

  it('grava a exclusão no diretório comum ao abrir uma subpasta de um worktree', async () => {
    execFileSync('git', ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.test', 'commit', '--quiet', '--allow-empty', '-m', 'Inicial'], { cwd: repo })
    const worktree = join(temporaryDirectory, 'worktree')
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', worktree], { cwd: repo })
    const subdirectory = join(worktree, 'src')
    await mkdir(subdirectory)
    app = createLocalApp({ home, cwd: subdirectory, runCommand })

    const response = await app.request('/api/context')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ mode: 'project', projectPath: worktree })
    const exclude = await readFile(join(repo, '.git', 'info', 'exclude'), 'utf8')
    expect(exclude.split('\n').filter((line) => line === '.playbook/')).toHaveLength(1)
    expect(execFileSync('git', ['check-ignore', '.playbook/playbook.md'], { cwd: worktree, encoding: 'utf8' }))
      .toBe('.playbook/playbook.md\n')
  })
})
