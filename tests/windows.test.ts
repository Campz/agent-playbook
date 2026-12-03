import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import { createCommandRunner } from '../src/server/command-runner.js'
import { delegationCommands } from '../src/server/delegation.js'
import type { ExecFile } from '../src/server/command-runner.js'

type Call = { file: string; args: string[]; windowsVerbatimArguments: boolean }

const npm = String.raw`C:\Users\Dev\AppData\Roaming\npm`
const comSpec = String.raw`C:\Windows\System32\cmd.exe`
const env = {
  Path: String.raw`C:\Windows\System32;"${npm}";C:\Program Files\Git\cmd`,
  PATHEXT: '.COM;.EXE;.BAT;.CMD;.VBS',
  ComSpec: comSpec,
}

/** A simulated Windows machine: the files in PATH and what each program prints. */
function windowsMachine(files: string[], outputs: Record<string, string> = {}) {
  const calls: Call[] = []
  const execFile: ExecFile = (file, args, { windowsVerbatimArguments }, callback) => {
    calls.push({ file, args, windowsVerbatimArguments })
    const line = [file, ...args].join(' ')
    const output = Object.entries(outputs).find(([pattern]) => line.includes(pattern))?.[1]
    if (output === undefined) callback(Object.assign(new Error('exit 1'), { code: 1 }), '', 'falhou')
    else callback(null, output, '')
  }
  const known = new Set(files.map((file) => file.toLowerCase()))
  const runCommand = createCommandRunner({ platform: 'win32', env, execFile, isFile: async (path) => known.has(path.toLowerCase()) })
  return { calls, runCommand }
}

describe('execução de comandos no Windows', () => {
  it('roda um atalho .cmd pelo cmd.exe, com o caminho resolvido e os argumentos escapados', async () => {
    const { calls, runCommand } = windowsMachine([`${npm}\\claude.cmd`], { 'claude.cmd': '2.1.333 (Claude Code)\n' })
    expect(await runCommand('claude', ['--version'], 'C:\\projeto', 5_000)).toEqual({ exitCode: 0, stdout: '2.1.333 (Claude Code)\n', stderr: '' })
    expect(calls).toEqual([{
      file: comSpec,
      args: ['/d', '/s', '/c', String.raw`"C:\Users\Dev\AppData\Roaming\npm\claude.cmd ^^^"--version^^^""`],
      windowsVerbatimArguments: true,
    }])
  })

  it('escapa os metacaracteres do cmd.exe para que um argumento não vire outro comando', async () => {
    const { calls, runCommand } = windowsMachine([String.raw`C:\Program Files\Git\cmd\agente.bat`])
    await runCommand('agente', ['a & del "x" | %PATH% !y! ^z\\'], 'C:\\', 5_000)
    const commandLine = calls[0]!.args[3]!
    expect(commandLine).toBe(String.raw`"C:\Program^ Files\Git\cmd\agente.bat ^^^"a^^^ ^^^&^^^ del^^^ \^^^"x\^^^"^^^ ^^^|^^^ ^^^%PATH^^^%^^^ ^^^!y^^^!^^^ ^^^^z\\^^^""`)
    // Outside the outer quotes, every metacharacter of the argument is preceded by a caret.
    const inner = commandLine.slice(1, -1)
    expect(inner.replace(/\^./g, '')).not.toMatch(/[&|%!"<>]/)
  })

  it('recusa quebras de linha num argumento passado pelo cmd.exe', async () => {
    const { calls, runCommand } = windowsMachine([`${npm}\\codex.cmd`])
    expect(await runCommand('codex', ['a\r\nb'], 'C:\\')).toMatchObject({ exitCode: 1 })
    expect(calls).toEqual([])
  })

  it('roda executáveis nativos diretamente, sem shell, e não procura na pasta atual', async () => {
    const { calls, runCommand } = windowsMachine([String.raw`C:\Program Files\Git\cmd\git.exe`, String.raw`C:\projeto\claude.cmd`], { 'git.exe': 'C:/projeto\n' })
    expect(await runCommand('git', ['rev-parse', '--show-toplevel'], 'C:\\projeto')).toMatchObject({ exitCode: 0, stdout: 'C:/projeto\n' })
    expect(await runCommand('claude', ['--version'], 'C:\\projeto')).toMatchObject({ exitCode: 1 })
    expect(calls).toEqual([{ file: String.raw`C:\Program Files\Git\cmd\git.exe`, args: ['rev-parse', '--show-toplevel'], windowsVerbatimArguments: false }])
  })

  it('prefere a extensão que vem antes no PATHEXT dentro da mesma pasta', async () => {
    const { calls, runCommand } = windowsMachine([`${npm}\\opencode.cmd`, `${npm}\\opencode.exe`], { 'opencode.exe': 'v2.4.3' })
    expect(await runCommand('opencode', ['--version'], 'C:\\')).toMatchObject({ exitCode: 0 })
    expect(calls[0]!.file).toBe(`${npm}\\opencode.exe`)
  })

  it('fora do Windows, roda o comando pelo nome, sem shell', async () => {
    const calls: Call[] = []
    const runCommand = createCommandRunner({
      platform: 'linux',
      env: {},
      execFile: (file, args, { windowsVerbatimArguments }, callback) => {
        calls.push({ file, args, windowsVerbatimArguments })
        callback(null, 'ok', '')
      },
    })
    expect(await runCommand('claude', ['--version'], '/projeto')).toEqual({ exitCode: 0, stdout: 'ok', stderr: '' })
    expect(calls).toEqual([{ file: 'claude', args: ['--version'], windowsVerbatimArguments: false }])
  })
})

describe('app no Windows', () => {
  let directory: string
  let app: LocalApp
  let calls: Call[]

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'agent-playbook-windows-'))
    const home = join(directory, 'home')
    const cwd = join(directory, 'fora-de-repositorio')
    await Promise.all([mkdir(home), mkdir(cwd)])
    const machine = windowsMachine(
      [`${npm}\\claude.cmd`, `${npm}\\codex.cmd`, `${npm}\\opencode.cmd`],
      {
        'claude.cmd ^^^"--version': '2.1.333 (Claude Code)\n',
        'opencode.cmd ^^^"--version': 'opencode v2.4.3\n',
        'opencode.cmd ^^^"models': 'opencode/flint-40b-free\r\nanthropic/claude-sonnet-4-5\r\n',
      },
    )
    calls = machine.calls
    const drives = new Set(['C:\\', 'D:\\'])
    app = createLocalApp({ platform: 'win32', home, cwd, runCommand: machine.runCommand, driveExists: async (root) => drives.has(root) })
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('detecta agentes instalados como atalhos .cmd do npm', async () => {
    expect(await (await app.request('/api/detection')).json()).toEqual({
      agents: [
        { id: 'claude', name: 'Claude Code', installed: true, version: '2.1.333' },
        { id: 'codex', name: 'Codex', installed: false, version: null },
        { id: 'opencode', name: 'OpenCode', installed: true, version: '2.4.3' },
      ],
    })
  })

  it('lista os modelos do OpenCode pelo atalho .cmd', async () => {
    const { agents } = await (await app.request('/api/models')).json()
    const openCode = agents.find(({ id }: { id: string }) => id === 'opencode')
    expect(openCode).not.toHaveProperty('liveListing')
    expect(openCode.models).toEqual(expect.arrayContaining([
      { id: 'opencode/flint-40b-free', efforts: [] },
      { id: 'anthropic/claude-sonnet-4-5', efforts: [] },
    ]))
    expect(calls).toContainEqual({ file: comSpec, args: ['/d', '/s', '/c', `"${npm}\\opencode.cmd ^^^"models^^^""`], windowsVerbatimArguments: true })
  })

  it('gera cada comando nas formas POSIX e PowerShell', async () => {
    const playbook = [
      { id: 'arquiteto', name: 'Arquiteto', whenToUse: 'Planeje.', assignment: { agentId: 'claude', modelId: 'claude-opus-5-5', effort: 'high' } },
      { id: 'leve', name: 'Leve', whenToUse: 'Localize.', assignment: { agentId: 'opencode', modelId: 'anthropic/claude-sonnet-4-5' } },
    ]
    const response = await app.request('/api/playbook/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playbook),
    })
    const { markdown } = await response.json()
    expect(markdown).toContain([
      '- In commands, keep that first line and replace `<task>` with the task description, inside the same quoted shell argument.',
      '- On Windows, each command comes in two forms. Use the POSIX shell form if you run commands in bash, zsh or Git Bash, and the PowerShell form if you run them in PowerShell.',
      '- In the PowerShell form, the task argument is in single quotes: write each single quote in the task as two single quotes, and avoid double quotes, which Windows PowerShell 5.1 can drop when passing arguments to programs.',
    ].join('\n'))
    expect(markdown).toContain([
      'If you are Claude Code, use your native subagent mechanism with model claude-opus-5-5 and effort high. Otherwise, delegate using the command for the shell you run in.',
      'POSIX shell (bash, zsh, Git Bash):',
      '```sh\nPLAYBOOK_DELEGATED=1 claude -p --dangerously-skip-permissions --model claude-opus-5-5 --effort high "[agent-playbook: delegated task]\n<task>" < /dev/null\n```',
      'PowerShell:',
      "```powershell\n$null | claude -p --dangerously-skip-permissions --model claude-opus-5-5 --effort high '[agent-playbook: delegated task]\n<task>'\n```",
    ].join('\n\n'))
    expect(markdown).toContain("```powershell\n$null | opencode run --auto -m anthropic/claude-sonnet-4-5 '[agent-playbook: delegated task]\n<task>'\n```")
    expect(markdown.match(/\$env:|PLAYBOOK_DELEGATED/g)).toEqual(['PLAYBOOK_DELEGATED', 'PLAYBOOK_DELEGATED'])
  })

  it('aplica as regras de aspas de cada shell aos argumentos', () => {
    expect(delegationCommands(['opencode', 'run', '-m', "it's/modelo x", 'a’b', '$env:X', 'model_reasoning_effort=high'], 'win32')).toEqual({
      posix: `PLAYBOOK_DELEGATED=1 opencode run -m 'it'\\''s/modelo x' 'a’b' '$env:X' model_reasoning_effort=high "[agent-playbook: delegated task]\n<task>" < /dev/null`,
      powerShell: `$null | opencode run -m 'it''s/modelo x' 'a’’b' '$env:X' model_reasoning_effort=high '[agent-playbook: delegated task]\n<task>'`,
    })
    expect(delegationCommands(['claude', '-p'], 'darwin')).toEqual({ posix: expect.any(String) })
  })

  it('lista as unidades acima da raiz de uma unidade', async () => {
    const root = await (await app.request(`/api/folders?path=${encodeURIComponent('/')}`)).json()
    expect(root).toMatchObject({ path: '/', parent: '::drives' })

    const response = await app.request(`/api/folders?path=${encodeURIComponent('::drives')}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      path: '::drives',
      parent: null,
      repository: false,
      folders: [
        { name: 'C:', path: 'C:\\', hidden: false, repository: false },
        { name: 'D:', path: 'D:\\', hidden: false, repository: false },
      ],
    })
  })
})

describe('app no Linux', () => {
  it('não oferece a lista de unidades e mantém a raiz sem pasta acima', async () => {
    const home = await mkdtemp(join(tmpdir(), 'agent-playbook-linux-'))
    try {
      const app = createLocalApp({ home, cwd: home, runCommand: async () => ({ exitCode: 1, stdout: '', stderr: '' }) })
      expect(await (await app.request(`/api/folders?path=${encodeURIComponent('/')}`)).json()).toMatchObject({ path: '/', parent: null })
      expect((await app.request(`/api/folders?path=${encodeURIComponent('::drives')}`)).status).toBe(400)
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
