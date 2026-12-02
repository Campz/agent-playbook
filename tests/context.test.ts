import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLocalApp } from './local-app.js'
import type { CommandRunner } from '../src/server/app.js'

describe('GET /api/context', () => {
  let temporaryDirectory: string
  let home: string
  let repository: string
  let subfolder: string
  let outside: string

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(await realpath(tmpdir()), 'playbook-generator-'))
    home = join(temporaryDirectory, 'home')
    repository = join(temporaryDirectory, 'projeto com espaços')
    subfolder = join(repository, 'src')
    outside = join(temporaryDirectory, 'fora')
    await Promise.all([mkdir(home), mkdir(subfolder, { recursive: true }), mkdir(outside)])
    execFileSync('git', ['init', '--quiet'], { cwd: repository })
  })

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true })
  })

  async function requestContext(cwd: string) {
    const runCommand: CommandRunner = async (command, args, commandCwd) => {
      if (command === 'git' && args.join(' ') === 'rev-parse --git-common-dir' && commandCwd === repository) {
        return { exitCode: 0, stdout: '.git\n', stderr: '' }
      }
      if (command !== 'git' || args.join(' ') !== 'rev-parse --show-toplevel') {
        throw new Error(`Comando inesperado: ${command} ${args.join(' ')}`)
      }

      if (commandCwd === repository || commandCwd === subfolder) {
        return { exitCode: 0, stdout: `${repository}\n`, stderr: '' }
      }
      return { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }
    }

    return createLocalApp({ home, cwd, runCommand }).request('/api/context')
  }

  it('reporta o modo projeto quando iniciado na raiz do repositório', async () => {
    const response = await requestContext(repository)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ mode: 'project', projectPath: repository })
  })

  it('reporta a raiz do repositório quando iniciado em uma subpasta', async () => {
    const response = await requestContext(subfolder)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ mode: 'project', projectPath: repository })
  })

  it('reporta o modo global quando iniciado fora de um repositório', async () => {
    const response = await requestContext(outside)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ mode: 'global' })
  })
})
