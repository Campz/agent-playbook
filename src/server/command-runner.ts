import { execFile as nodeExecFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { win32 } from 'node:path'
import type { CommandRunner } from './app.js'

type ExecFileOptions = {
  cwd: string
  timeout?: number
  windowsHide: boolean
  windowsVerbatimArguments: boolean
}

type ExecFileCallback = (error: (Error & { code?: unknown }) | null, stdout: string, stderr: string) => void

export type ExecFile = (file: string, args: string[], options: ExecFileOptions, callback: ExecFileCallback) => void

export type CommandRunnerEnvironment = {
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  execFile?: ExecFile
  /** Whether the path is an existing file. Only used on Windows, to find commands in PATH. */
  isFile?: (path: string) => Promise<boolean>
}

const realExecFile: ExecFile = (file, args, options, callback) => {
  nodeExecFile(file, args, { ...options, encoding: 'utf8', killSignal: 'SIGKILL' }, callback)
}

const realIsFile = (path: string) => stat(path).then((stats) => stats.isFile(), () => false)

/** Characters cmd.exe treats specially, escaped with a caret. */
const cmdMetaCharacters = /([()\][%!^"`<>&|;, *?])/g

/** Windows reads environment variable names without regard to case (Path, PATH). */
function environmentValue(env: CommandRunnerEnvironment['env'], name: string) {
  const key = Object.keys(env).find((candidate) => candidate.toUpperCase() === name)
  return key === undefined ? undefined : env[key]
}

/**
 * The file Windows would run for `command`: each PATH directory in turn, with each PATHEXT
 * extension. The current directory is not searched, so a project cannot plant an agent shim.
 */
async function resolveWindowsCommand(command: string, env: CommandRunnerEnvironment['env'], isFile: (path: string) => Promise<boolean>) {
  const extensions = (environmentValue(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
  const names = extensions.some((extension) => command.toLowerCase().endsWith(extension.toLowerCase()))
    ? [command]
    : extensions.map((extension) => command + extension.toLowerCase())
  const directories = /[\\/]/.test(command)
    ? ['']
    : (environmentValue(env, 'PATH') ?? '').split(';').map((directory) => directory.replace(/^"(.*)"$/, '$1')).filter(Boolean)
  for (const directory of directories) {
    for (const name of names) {
      const path = directory ? win32.join(directory, name) : name
      if (await isFile(path)) return path
    }
  }
}

/**
 * Quotes an argument for the program's own command-line parser (backslashes before a quote are
 * doubled), then escapes every cmd.exe metacharacter with a caret, quotes included, so cmd.exe
 * never sees an unescaped `&`, `|`, `%` or `"`. Batch shims such as npm's `claude.cmd` pass `%*`
 * on to another command line that cmd.exe parses again, hence the second escape.
 */
export function cmdArgument(argument: string) {
  const quoted = `"${argument.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`
  return quoted.replace(cmdMetaCharacters, '^$1').replace(cmdMetaCharacters, '^$1')
}

function cmdCommand(path: string) {
  return path.replace(cmdMetaCharacters, '^$1')
}

/**
 * Runs a program without a shell. On Windows, batch files (`.cmd`, `.bat`, as npm installs agent
 * shims) cannot be started that way since CVE-2024-27980, so they go through
 * `cmd.exe /d /s /c` with every argument escaped by `cmdArgument`. Arguments with line breaks or
 * NUL characters, which cmd.exe cannot carry, are refused.
 */
export function createCommandRunner({
  platform,
  env,
  execFile = realExecFile,
  isFile = realIsFile,
}: CommandRunnerEnvironment): CommandRunner {
  const run = (file: string, args: string[], cwd: string, timeout: number | undefined, windowsVerbatimArguments = false) =>
    new Promise<Awaited<ReturnType<CommandRunner>>>((resolve) => {
      execFile(file, args, { cwd, timeout, windowsHide: true, windowsVerbatimArguments }, (error, stdout, stderr) => {
        const exitCode = typeof error?.code === 'number' ? error.code : error ? 1 : 0
        resolve({ exitCode, stdout, stderr: stderr || error?.message || '' })
      })
    })

  if (platform !== 'win32') return (command, args, cwd, timeout) => run(command, args, cwd, timeout)

  return async (command, args, cwd, timeout) => {
    const path = await resolveWindowsCommand(command, env, isFile)
    if (path === undefined) return { exitCode: 1, stdout: '', stderr: `${command}: command not found` }
    if (!/\.(?:cmd|bat)$/i.test(path)) return run(path, args, cwd, timeout)
    if (args.some((argument) => /[\r\n\0]/.test(argument))) {
      return { exitCode: 1, stdout: '', stderr: `${command}: argument not supported by cmd.exe` }
    }
    const commandLine = [cmdCommand(path), ...args.map(cmdArgument)].join(' ')
    const shell = environmentValue(env, 'COMSPEC') || 'cmd.exe'
    return run(shell, ['/d', '/s', '/c', `"${commandLine}"`], cwd, timeout, true)
  }
}
