import { homedir } from 'node:os'
import type { AppDependencies } from './app.js'
import { createCommandRunner } from './command-runner.js'

export function getLocalDependencies(port: number): AppDependencies {
  return {
    platform: process.platform,
    home: homedir(),
    cwd: process.cwd(),
    codexHome: process.env.CODEX_HOME,
    claudeConfigDir: process.env.CLAUDE_CONFIG_DIR,
    xdgConfigHome: process.env.XDG_CONFIG_HOME,
    runCommand: createCommandRunner({ platform: process.platform, env: process.env }),
    port,
  }
}
