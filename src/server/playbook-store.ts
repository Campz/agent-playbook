import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import type { z } from 'zod'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { defaultRoles } from './default-roles.js'
import { projectOperationsSchema } from './project-operations.js'
import type { ProjectOperations } from './project-operations.js'

function whenMissing(error: NodeJS.ErrnoException): undefined {
  if (error.code !== 'ENOENT') throw error
  return undefined
}

function createPlaybookFiles(directory: string) {
  const yamlTarget = join(directory, 'playbook.yaml')
  const markdownTarget = join(directory, 'playbook.md')

  async function saveMarkdown(markdown: string, commit: () => Promise<void>) {
    const temporary = `${markdownTarget}.${randomUUID()}.tmp`
    const previous = await readFile(markdownTarget).catch(whenMissing)
    try {
      await writeFile(temporary, markdown, { flag: 'wx' })
      await rename(temporary, markdownTarget)
      try {
        await commit()
      } catch (error) {
        if (previous === undefined) {
          await rm(markdownTarget, { force: true })
        } else {
          await writeFile(temporary, previous, { flag: 'wx' })
          await rename(temporary, markdownTarget)
        }
        throw error
      }
    } finally {
      await rm(temporary, { force: true })
    }
  }

  return {
    markdownPath: markdownTarget,
    async load<T>(schema: z.ZodType<T>, error: 'invalid_playbook_file' | 'invalid_project_playbook_file'):
      Promise<T | PlaybookError | undefined> {
      const contents = await readFile(yamlTarget, 'utf8').catch(whenMissing)
      if (contents === undefined) return undefined
      let value: unknown
      try {
        value = parse(contents)
      } catch {
        return { error, issues: [{ message: 'A sintaxe do YAML é inválida.' }] }
      }
      const result = schema.safeParse(value)
      return result.success ? result.data : { error, issues: playbookIssues(result.error) }
    },
    async save(value: Playbook | ProjectOperations | undefined, markdown: string) {
      await mkdir(directory, { recursive: true })
      const temporary = `${yamlTarget}.${randomUUID()}.tmp`
      try {
        if (value !== undefined) await writeFile(temporary, stringify(value), { flag: 'wx' })
        await saveMarkdown(markdown, async () => {
          if (value === undefined) await rm(yamlTarget, { force: true })
          else await rename(temporary, yamlTarget)
        })
      } finally {
        await rm(temporary, { force: true })
      }
    },
    saveMarkdown,
  }
}

export function defaultPlaybook(): Playbook {
  return defaultRoles.map(({ id, name, whenToUse }) => ({ id, name, whenToUse }))
}

export function createPlaybookStore(home: string) {
  const directory = resolve(home, '.config', 'playbook-generator')
  const files = createPlaybookFiles(directory)
  const loadSaved = () => files.load(playbookSchema, 'invalid_playbook_file')
  return {
    markdownPath: files.markdownPath,
    async exists() {
      return Boolean(await stat(join(directory, 'playbook.yaml')).catch(whenMissing))
    },
    async load() {
      return await loadSaved() ?? defaultPlaybook()
    },
    loadSaved,
    save: files.save,
  }
}

export function createProjectPlaybookStore(projectPath: string) {
  const directory = join(projectPath, '.playbook')
  const files = createPlaybookFiles(directory)
  return {
    async exists() {
      return (await stat(directory).catch(whenMissing))?.isDirectory() ?? false
    },
    async load() {
      return await files.load(projectOperationsSchema, 'invalid_project_playbook_file') ?? []
    },
    save(operations: ProjectOperations, markdown: string) {
      return files.save(operations.length ? operations : undefined, markdown)
    },
    saveMarkdown: files.saveMarkdown,
  }
}
