import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { defaultRoles } from './default-roles.js'

export function createPlaybookStore(home: string) {
  const directory = join(home, '.config', 'playbook-generator')
  const target = join(directory, 'playbook.yaml')

  return {
    async exists() {
      try {
        await stat(target)
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
        throw error
      }
    },
    async load(): Promise<Playbook | PlaybookError> {
      let contents: string
      try {
        contents = await readFile(target, 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        return defaultRoles.map(({ id, name, whenToUse }) => ({ id, name, whenToUse }))
      }

      let value: unknown
      try {
        value = parse(contents)
      } catch {
        return { error: 'invalid_playbook_file', issues: [{ message: 'A sintaxe do YAML é inválida.' }] }
      }
      const result = playbookSchema.safeParse(value)
      return result.success
        ? result.data
        : { error: 'invalid_playbook_file', issues: playbookIssues(result.error) }
    },
    async save(playbook: Playbook) {
      await mkdir(directory, { recursive: true })
      const temporary = `${target}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, stringify(playbook), { flag: 'wx' })
        await rename(temporary, target)
      } finally {
        await rm(temporary, { force: true })
      }
    },
  }
}
