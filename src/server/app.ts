import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { fileURLToPath } from 'node:url'
import type { AppContext } from '../context.js'

export type CommandResult = {
  exitCode: number
  stdout: string
  stderr: string
}

export type CommandRunner = (
  command: string,
  args: string[],
  cwd: string,
) => Promise<CommandResult>

export type AppDependencies = {
  home: string
  cwd: string
  runCommand: CommandRunner
}

export function createApp({ cwd, runCommand }: AppDependencies) {
  const app = new Hono()

  app.get('/api/context', async (c) => {
    const result = await runCommand('git', ['rev-parse', '--show-toplevel'], cwd)
    const projectPath = result.stdout.replace(/\r?\n$/, '')
    const context: AppContext =
      result.exitCode === 0 && projectPath
        ? { mode: 'project', projectPath }
        : { mode: 'global' }
    c.header('Cache-Control', 'no-store')
    return c.json(context)
  })

  const uiDirectory = fileURLToPath(new URL('../ui/', import.meta.url))
  const staticUi = serveStatic({ root: uiDirectory })
  app.get('/', staticUi)
  app.get('/assets/*', staticUi)

  return app
}
