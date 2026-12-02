import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalApp } from './local-app.js'
import type { LocalApp } from './local-app.js'
import type { CommandResult, CommandRunner } from '../src/server/app.js'

describe('/api/detection', () => {
  let temporaryDirectory: string
  let output: Map<string, CommandResult>
  let app: LocalApp

  const claude = { id: 'claude', name: 'Claude Code' }
  const codex = { id: 'codex', name: 'Codex' }
  const openCode = { id: 'opencode', name: 'OpenCode' }
  const unavailable = { installed: false, version: null }

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), 'playbook-generator-'))
    const home = join(temporaryDirectory, 'home')
    const cwd = join(temporaryDirectory, 'projeto')
    await Promise.all([mkdir(home), mkdir(cwd)])
    execFileSync('git', ['init', '--quiet'], { cwd })

    output = new Map()
    const runCommand: CommandRunner = async (command, args, commandCwd) => {
      if (args.length !== 1 || args[0] !== '--version' || commandCwd !== cwd) {
        throw new Error(`Comando inesperado: ${command} ${args.join(' ')}`)
      }
      const result = output.get(command)
      if (!result) throw new Error(`spawn ${command} ENOENT`)
      return result
    }
    app = createLocalApp({ home, cwd, runCommand })
  })

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  async function requestDetection(method: 'GET' | 'POST' = 'GET') {
    const response = await app.request('/api/detection', { method })
    expect(response.status).toBe(200)
    return response.json()
  }

  it('reporta as versões dos três agentes instalados', async () => {
    output.set('claude', { exitCode: 0, stdout: '2.1.333 (Claude Code)\n', stderr: '' })
    output.set('codex', { exitCode: 0, stdout: 'codex-cli 0.172.0\n', stderr: '' })
    output.set('opencode', { exitCode: 0, stdout: 'opencode v2.4.3\n', stderr: '' })

    expect(await requestDetection()).toEqual({
      agents: [
        { ...claude, installed: true, version: '2.1.333' },
        { ...codex, installed: true, version: '0.172.0' },
        { ...openCode, installed: true, version: '2.4.3' },
      ],
    })
  })

  it('reporta apenas o agente que consegue executar', async () => {
    output.set('opencode', { exitCode: 0, stdout: '', stderr: 'v2.4.3\n' })

    expect(await requestDetection()).toEqual({
      agents: [
        { ...claude, ...unavailable },
        { ...codex, ...unavailable },
        { ...openCode, installed: true, version: '2.4.3' },
      ],
    })
  })

  it('reporta um shim quebrado como não instalado mesmo quando imprime uma versão', async () => {
    output.set('codex', { exitCode: 1, stdout: 'codex-cli 0.172.0\n', stderr: 'runtime ausente' })

    expect(await requestDetection()).toEqual({
      agents: [{ ...claude, ...unavailable }, { ...codex, ...unavailable }, { ...openCode, ...unavailable }],
    })
  })

  it('atualiza o resultado após refazer a detecção', async () => {
    const original = {
      agents: [{ ...claude, ...unavailable }, { ...codex, ...unavailable }, { ...openCode, ...unavailable }],
    }
    expect(await requestDetection()).toEqual(original)

    output.set('claude', { exitCode: 0, stdout: '2.1.333 (Claude Code)\n', stderr: '' })
    expect(await requestDetection()).toEqual(original)

    const updated = {
      agents: [
        { ...claude, installed: true, version: '2.1.333' },
        { ...codex, ...unavailable },
        { ...openCode, ...unavailable },
      ],
    }
    expect(await requestDetection('POST')).toEqual(updated)
    expect(await requestDetection()).toEqual(updated)
  })
})
