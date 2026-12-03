import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BindingAction, BindingPreview, OrchestratorBinding } from '../src/binding.js'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'

describe('ligação com o orquestrador', () => {
  const start = '<!-- agent-playbook:start -->'
  const end = '<!-- agent-playbook:end -->'
  let root: string
  let home: string
  let cwd: string
  let app: LocalApp
  const detectAll = async () => ({ exitCode: 0, stdout: '2.4.3', stderr: '' })
  const path = () => join(home, '.claude', 'CLAUDE.md')
  const block = () => [
    start,
    'If the environment variable PLAYBOOK_DELEGATED is set, or your task starts with the line "[agent-playbook: delegated task]", you are a delegate: do the task directly, do not read the playbook and do not delegate.',
    'If the current project has a `.playbook/playbook.md` file, read and follow it.',
    `Otherwise, read and follow the global playbook at "${join(home, '.config', 'agent-playbook', 'playbook.md')}".`,
    end,
  ].join('\n')

  beforeEach(async () => {
    root = await mkdtemp(join(await realpath(tmpdir()), 'playbook-binding-'))
    home = join(root, 'home')
    cwd = join(root, 'project')
    await Promise.all([mkdir(home), mkdir(cwd)])
    execFileSync('git', ['init', '--quiet', '--template='], { cwd, env: { ...process.env, HOME: home } })
    app = createLocalApp({
      home,
      cwd,
      runCommand: async (command) => ({
        exitCode: command === 'codex' ? 1 : 0,
        stdout: '2.4.3',
        stderr: '',
      }),
    })
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  async function statuses(): Promise<OrchestratorBinding[]> {
    const response = await app.request('/api/binding')
    expect(response.status).toBe(200)
    return (await response.json()).agents
  }

  async function preview(action: BindingAction, id = 'claude'): Promise<BindingPreview> {
    const response = await app.request(`/api/binding/${id}/preview?action=${action}`)
    expect(response.status).toBe(200)
    return response.json()
  }

  function confirm(action: BindingAction, token: string, id = 'claude') {
    return app.request(`/api/binding/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token }),
    })
  }

  it.each(['Instruções do usuário', 'Instruções do usuário\r\n\r\n'])(
    'instala, preserva os bytes anteriores e restaura o conteúdo na remoção (%j)',
    async (original) => {
      await mkdir(dirname(path()))
      await writeFile(path(), original)
      expect((await statuses())[0].status).toBe('missing')
      const installation = await preview('install')
      const eol = original.includes('\r\n') ? '\r\n' : '\n'
      const addition = eol.repeat(2) + block().replaceAll('\n', eol)
      expect(installation.change).toEqual({
        offset: Buffer.byteLength(original), removed: '', added: addition, encoding: 'utf8',
      })
      expect(installation.createsFile).toBe(false)
      expect(await readFile(path(), 'utf8')).toBe(original)
      expect((await confirm('install', installation.token)).status).toBe(200)
      expect((await statuses())[0].status).toBe('installed')
      expect(await readFile(path(), 'utf8')).toBe(original + addition)
      const installedFile = await stat(path())
      const repeated = await preview('install')
      expect(repeated.change).toBeNull()
      expect((await confirm('install', repeated.token)).status).toBe(200)
      expect((await stat(path())).ino).toBe(installedFile.ino)
      expect(await readFile(path(), 'utf8')).toBe(original + addition)

      const removal = await preview('remove')
      expect(removal.change).toEqual({
        offset: Buffer.byteLength(original), removed: addition, added: '', encoding: 'utf8',
      })
      expect(await readFile(path(), 'utf8')).toBe(original + addition)
      expect((await confirm('remove', removal.token)).status).toBe(200)
      expect((await statuses())[0].status).toBe('missing')
      expect(await readFile(path(), 'utf8')).toBe(original)
      expect(await readdir(cwd)).toEqual(['.git'])
    },
  )

  it('altera os bytes entre marcadores e mantém o conteúdo ao redor', async () => {
    await mkdir(dirname(path()))
    const before = Buffer.concat([Buffer.from([0xff]), Buffer.from('\n\n')])
    const after = '\n\nInstruções finais.\n'
    await writeFile(path(), Buffer.concat([before, Buffer.from(`${start}\nVersão anterior.\n${end}${after}`)]))
    expect((await statuses())[0].status).toBe('outdated')
    const update = await preview('install')
    expect(update.change).toEqual({
      offset: before.length + start.length,
      removed: '\nVersão anterior.\n',
      added: block().slice(start.length, -end.length),
      encoding: 'utf8',
    })
    expect((await confirm('install', update.token)).status).toBe(200)
    expect(await readFile(path())).toEqual(Buffer.concat([before, Buffer.from(block() + after)]))
    const removal = await preview('remove')
    expect((await confirm('remove', removal.token)).status).toBe(200)
    expect(await readFile(path())).toEqual(Buffer.concat([before, Buffer.from(after)]))
    expect(await readdir(cwd)).toEqual(['.git'])
  })

  it('marca o bloco da versão anterior como desatualizado e o atualiza só entre os marcadores', async () => {
    const previousBlock = [
      start,
      'If the current project has a `.playbook/playbook.md` file, read and follow it.',
      `Otherwise, read and follow the global playbook at "${join(home, '.config', 'agent-playbook', 'playbook.md')}".`,
      end,
    ].join('\n')
    const before = '# Minhas instruções\n\nUse português.\n\n'
    const after = '\n\n## Depois do bloco\nNão altere esta parte.\n'
    await mkdir(dirname(path()))
    await writeFile(path(), before + previousBlock + after)
    expect((await statuses())[0].status).toBe('outdated')
    const update = await preview('install')
    expect(update.change).toEqual({
      offset: Buffer.byteLength(before + start),
      removed: previousBlock.slice(start.length, -end.length),
      added: block().slice(start.length, -end.length),
      encoding: 'utf8',
    })
    expect((await confirm('install', update.token)).status).toBe(200)
    expect((await statuses())[0].status).toBe('installed')
    const updated = await readFile(path(), 'utf8')
    expect(updated).toBe(before + block() + after)
    expect(updated).toContain('PLAYBOOK_DELEGATED is set')
    expect(updated.indexOf('you are a delegate')).toBeLessThan(updated.indexOf('read and follow it'))
    expect(await readdir(cwd)).toEqual(['.git'])
  })

  it('lista somente orquestradores detectados e cria o arquivo e o diretório só após confirmação', async () => {
    const openCode = join(home, '.config', 'opencode', 'AGENTS.md')
    expect(await statuses()).toEqual([
      { id: 'claude', name: 'Claude Code', path: path(), status: 'missing' },
      { id: 'opencode', name: 'OpenCode', path: openCode, status: 'missing' },
    ])
    const installation = await preview('install', 'opencode')
    expect(installation.createsFile).toBe(true)
    expect(await readdir(home)).toEqual([])
    expect((await confirm('install', 'sem-prévia', 'opencode')).status).toBe(409)
    expect(await readdir(home)).toEqual([])
    expect((await confirm('install', installation.token, 'opencode')).status).toBe(200)
    expect(await readFile(openCode, 'utf8')).toBe(block())
    expect(await readdir(cwd)).toEqual(['.git'])
  })

  it.each([undefined, ''])('exibe os caminhos padrão com as variáveis em %j', async (value) => {
    app = createLocalApp({
      home, cwd, runCommand: detectAll,
      codexHome: value, claudeConfigDir: value, xdgConfigHome: value,
    })

    expect(await statuses()).toEqual([
      { id: 'claude', name: 'Claude Code', path: path(), status: 'missing' },
      { id: 'codex', name: 'Codex', path: join(home, '.codex', 'AGENTS.md'), status: 'missing' },
      { id: 'opencode', name: 'OpenCode', path: join(home, '.config', 'opencode', 'AGENTS.md'), status: 'missing' },
    ])
  })

  it('exibe os caminhos configurados e instala os blocos fora da pasta pessoal', async () => {
    const config = join(root, 'configuração dos agentes')
    app = createLocalApp({
      home, cwd, runCommand: detectAll,
      codexHome: join(config, 'codex'),
      claudeConfigDir: '../configuração dos agentes/claude',
      xdgConfigHome: config,
    })

    const agents = await statuses()
    expect(agents).toEqual([
      { id: 'claude', name: 'Claude Code', path: join(config, 'claude', 'CLAUDE.md'), status: 'missing' },
      { id: 'codex', name: 'Codex', path: join(config, 'codex', 'AGENTS.md'), status: 'missing' },
      { id: 'opencode', name: 'OpenCode', path: join(config, 'opencode', 'AGENTS.md'), status: 'missing' },
    ])
    for (const agent of agents) {
      const installation = await preview('install', agent.id)
      expect(installation.createsFile).toBe(true)
      const response = await confirm('install', installation.token, agent.id)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ ...agent, status: 'installed' })
      expect(await readFile(agent.path, 'utf8')).toBe(block())
    }
    expect(await readdir(home)).toEqual([])
    expect(await readdir(cwd)).toEqual(['.git'])
  })

  it('rejeita a gravação através de um diretório externo redirecionado por link simbólico', async () => {
    const config = join(root, 'config')
    app = createLocalApp({ home, cwd, runCommand: detectAll, xdgConfigHome: config })
    const installation = await preview('install', 'opencode')
    await symlink(cwd, config, 'dir')

    expect((await confirm('install', installation.token, 'opencode')).status).toBe(500)
    expect(await readdir(cwd)).toEqual(['.git'])
  })

  it('rejeita confirmação após edição externa e preserva a edição', async () => {
    const installation = await preview('install')
    await mkdir(dirname(path()))
    await writeFile(path(), 'Conteúdo alterado depois da prévia.\n')
    expect((await confirm('install', installation.token)).status).toBe(409)
    expect(await readFile(path(), 'utf8')).toBe('Conteúdo alterado depois da prévia.\n')
  })

  it('rejeita a alteração de marcadores incompletos', async () => {
    await mkdir(dirname(path()))
    await writeFile(path(), `${start}\nInstruções sem marcador final.\n`)
    expect((await statuses())[0].status).toBe('outdated')
    expect((await app.request('/api/binding/claude/preview?action=install')).status).toBe(409)
    expect(await readFile(path(), 'utf8')).toBe(`${start}\nInstruções sem marcador final.\n`)
  })
})
