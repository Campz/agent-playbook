import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import type { AppDependencies, CommandRunner } from './app.js'

const runCommand: CommandRunner = (command, args, cwd, timeout) =>
  new Promise((resolve) => {
    execFile(command, args, { cwd, encoding: 'utf8', timeout, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
      const exitCode = typeof error?.code === 'number' ? error.code : error ? 1 : 0
      resolve({ exitCode, stdout, stderr: stderr || error?.message || '' })
    })
  })

export function getLocalDependencies(port: number): AppDependencies {
  return {
    home: homedir(),
    cwd: process.cwd(),
    codexHome: process.env.CODEX_HOME,
    claudeConfigDir: process.env.CLAUDE_CONFIG_DIR,
    xdgConfigHome: process.env.XDG_CONFIG_HOME,
    runCommand,
    port,
  }
}
