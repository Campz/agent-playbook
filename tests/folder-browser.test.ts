import { spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('navegador de pastas', () => {
  let directory: string
  let home: string
  let repository: string
  let app: LocalApp

  const runCommand: CommandRunner = async (command, args, cwd) => {
    if (command !== 'git') return { exitCode: 1, stdout: '', stderr: '' }
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    return { exitCode: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  beforeEach(async () => {
    directory = await mkdtemp(join(await realpath(tmpdir()), 'playbook-generator-folders-'))
    home = join(directory, 'home')
    repository = join(home, 'projetos', 'loja')
    await mkdir(join(repository, 'src', 'componentes'), { recursive: true })
    for (const name of ['beta', 'Alfa', 'gama', '.config-oculta']) await mkdir(join(home, name))
    await writeFile(join(home, 'notas.txt'), 'segredo')
    await writeFile(join(home, '.bashrc'), 'segredo')
    expect((await runCommand('git', ['init', '--quiet'], repository)).exitCode).toBe(0)
    // cwd outside any repository: the app starts without a project.
    app = createLocalApp({ home, cwd: directory, runCommand })
  })

  afterEach(async () => {
    await chmod(join(home, 'gama'), 0o755).catch(() => {})
    await rm(directory, { recursive: true, force: true })
  })

  function list(query = '') {
    return app.request(`/api/folders${query}`)
  }

  function openFolder(path: string) {
    return app.request('/api/projects/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    })
  }

  it('lista só as subpastas da pasta pessoal, ordenadas, sem as ocultas', async () => {
    await symlink(join(home, 'beta'), join(home, 'atalho'))
    await symlink(join(home, 'notas.txt'), join(home, 'atalho-arquivo'))
    const response = await list()
    expect(response.status).toBe(200)
    const listing = await response.json()
    expect(listing).toEqual({
      path: home,
      parent: directory,
      repository: false,
      folders: ['Alfa', 'atalho', 'beta', 'gama', 'projetos'].map((name) => ({
        name, path: join(home, name), hidden: false, repository: false,
      })),
    })
    expect(JSON.stringify(listing)).not.toContain('segredo')
    expect(JSON.stringify(listing)).not.toContain('notas.txt')
  })

  it('inclui pastas ocultas quando pedido', async () => {
    const response = await list(`?path=${encodeURIComponent(home)}&hidden=true`)
    const { folders } = await response.json()
    expect(folders.map(({ name }: { name: string }) => name)).toEqual(['.config-oculta', 'Alfa', 'beta', 'gama', 'projetos'])
    expect(folders[0]).toMatchObject({ hidden: true })
  })

  it('marca as raízes de repositório Git', async () => {
    const response = await list(`?path=${encodeURIComponent(join(home, 'projetos'))}`)
    expect(await response.json()).toMatchObject({
      path: join(home, 'projetos'),
      parent: home,
      repository: false,
      folders: [{ name: 'loja', repository: true }],
    })
    const inside = await (await list(`?path=${encodeURIComponent(repository)}&hidden=true`)).json()
    expect(inside).toMatchObject({ repository: true, folders: [{ name: '.git', hidden: true, repository: false }, { name: 'src' }] })
  })

  it.each([
    ['caminho inexistente', () => join(home, 'nada'), 404, 'folder_not_found'],
    ['arquivo', () => join(home, 'notas.txt'), 422, 'not_a_folder'],
    ['caminho relativo', () => 'home', 400, 'invalid_path'],
  ])('recusa %s com uma mensagem clara', async (_, path, status, error) => {
    const response = await list(`?path=${encodeURIComponent(path())}`)
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error, message: expect.any(String) })
  })

  it.skipIf(process.getuid?.() === 0)('recusa uma pasta sem permissão de leitura', async () => {
    await chmod(join(home, 'gama'), 0o000)
    const response = await list(`?path=${encodeURIComponent(join(home, 'gama'))}`)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'folder_permission_denied', message: 'Sem permissão para ler esta pasta.' })
    expect((await list()).status).toBe(200)
  })

  it('abre a raiz do repositório ao escolher uma subpasta, aplica a exclusão e o adiciona aos recentes', async () => {
    const response = await openFolder(join(repository, 'src', 'componentes'))
    expect(response.status).toBe(200)
    const next = { mode: 'project', projectPath: repository }
    expect(await response.json()).toEqual(next)
    expect(await (await app.request('/api/context')).json()).toEqual(next)
    expect(await readFile(join(repository, '.git', 'info', 'exclude'), 'utf8')).toContain('.playbook/\n')
    expect(await (await app.request('/api/projects/recent')).json()).toEqual([
      { path: repository, name: 'loja', available: true },
    ])
    expect((await app.request('/api/playbook/project')).status).toBe(200)
  })

  it('recusa abrir uma pasta fora de um repositório Git', async () => {
    const response = await openFolder(join(home, 'beta'))
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ error: 'not_a_repository', message: expect.any(String) })
    expect(await (await app.request('/api/context')).json()).toEqual({ mode: 'global' })
    expect(await (await app.request('/api/projects/recent')).json()).toEqual([])
  })

  it('recusa abrir uma pasta inexistente', async () => {
    const response = await openFolder(join(home, 'nada'))
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ error: 'folder_not_found' })
  })

  it('oferece atalhos: pasta pessoal, pastas-mãe dos recentes e os recentes', async () => {
    const other = join(directory, 'trabalho', 'api')
    await mkdir(other, { recursive: true })
    expect((await runCommand('git', ['init', '--quiet'], other)).exitCode).toBe(0)
    expect((await openFolder(other)).status).toBe(200)
    expect((await openFolder(repository)).status).toBe(200)
    const sibling = join(directory, 'trabalho', 'web')
    await mkdir(sibling)
    expect((await runCommand('git', ['init', '--quiet'], sibling)).exitCode).toBe(0)
    expect((await openFolder(sibling)).status).toBe(200)

    const response = await app.request('/api/folders/shortcuts')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      home: { path: home, name: 'home' },
      parents: [
        { path: join(directory, 'trabalho'), name: 'trabalho' },
        { path: join(home, 'projetos'), name: 'projetos' },
      ],
      projects: [
        { path: sibling, name: 'web', available: true },
        { path: repository, name: 'loja', available: true },
        { path: other, name: 'api', available: true },
      ],
    })
  })
})
