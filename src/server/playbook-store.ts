import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { defaultRoles } from './default-roles.js'

export function createPlaybookStore(home: string) {
  const directory = resolve(home, '.config', 'playbook-generator')
  const target = join(directory, 'playbook.yaml')
  const markdownTarget = join(directory, 'playbook.md')
  let pendingSave = Promise.resolve()

  async function saveFiles(playbook: Playbook, markdown: string) {
    await mkdir(directory, { recursive: true })
    const suffix = `.${randomUUID()}.tmp`
    const temporaryYaml = `${target}${suffix}`
    const temporaryMarkdown = `${markdownTarget}${suffix}`
    const previousMarkdown = await readFile(markdownTarget).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      return undefined
    })

    try {
      await writeFile(temporaryYaml, stringify(playbook), { flag: 'wx' })
      await writeFile(temporaryMarkdown, markdown, { flag: 'wx' })
      await rename(temporaryMarkdown, markdownTarget)
      try {
        await rename(temporaryYaml, target)
      } catch (error) {
        if (previousMarkdown === undefined) {
          await rm(markdownTarget)
        } else {
          await writeFile(temporaryMarkdown, previousMarkdown, { flag: 'wx' })
          await rename(temporaryMarkdown, markdownTarget)
        }
        throw error
      }
    } finally {
      await Promise.all([
        rm(temporaryYaml, { force: true }),
        rm(temporaryMarkdown, { force: true }),
      ])
    }
  }

  return {
    markdownPath: markdownTarget,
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
    save(playbook: Playbook, markdown: string) {
      const saving = pendingSave.then(() => saveFiles(playbook, markdown))
      pendingSave = saving.catch(() => {})
      return saving
    },
  }
}
