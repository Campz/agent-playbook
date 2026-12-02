import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { CommandRunner } from './app.js'

const pattern = '.playbook/'

export async function ensurePlaybookExcluded(projectPath: string, runCommand: CommandRunner) {
  const result = await runCommand('git', ['rev-parse', '--git-common-dir'], projectPath)
  const gitDirectory = result.stdout.replace(/\r?\n$/, '')
  if (result.exitCode !== 0 || !gitDirectory) {
    throw new Error(`Não foi possível localizar o diretório comum do Git em ${projectPath}.`)
  }

  const target = resolve(projectPath, gitDirectory, 'info', 'exclude')
  // Exclude patterns can contain arbitrary filename bytes.
  const previous = await readFile(target, 'latin1').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return ''
  })
  let found = false
  let contents = previous.split(/(?<=\n)/).filter((line) => {
    if (line.replace(/\r?\n$/, '') !== pattern) return true
    if (found) return false
    found = true
    return true
  }).join('')

  if (!found) {
    const newline = previous.includes('\r\n') ? '\r\n' : '\n'
    if (contents && !contents.endsWith('\n')) contents += newline
    contents += pattern + newline
  }
  if (contents === previous) return

  await mkdir(dirname(target), { recursive: true })
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, contents, { encoding: 'latin1', flag: 'wx' })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}
