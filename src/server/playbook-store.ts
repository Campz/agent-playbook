import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parse, stringify } from 'yaml'
import type { z } from 'zod'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { firstPresetName } from '../presets.js'
import type { Preset, PresetError, PresetLibrary, PresetSummary } from '../presets.js'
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
    await mkdir(directory, { recursive: true })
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

const presetIdPattern = /^[A-Za-z0-9-]{1,64}$/

export function isPresetId(value: string) {
  return presetIdPattern.test(value)
}

function comparableName(name: string) {
  return name.trim().normalize('NFC').toLocaleLowerCase('pt-BR')
}

export function presetNameError(name: unknown, presets: readonly PresetSummary[], exceptId?: string): PresetError | undefined {
  if (typeof name !== 'string' || !name.trim()) {
    return { error: 'invalid_preset_name', message: 'Informe o nome do preset.' }
  }
  const comparable = comparableName(name)
  const existing = presets.find(({ id, name }) => id !== exceptId && comparableName(name) === comparable)
  if (existing) {
    return { error: 'duplicate_preset_name', message: `Já existe um preset chamado “${existing.name}”.` }
  }
}

async function writeAtomic(target: string, contents: string) {
  await mkdir(dirname(target), { recursive: true })
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, contents, { flag: 'wx' })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { force: true })
  }
}

function readYaml(contents: string): { value: unknown } | undefined {
  try {
    return { value: parse(contents) }
  } catch {
    return undefined
  }
}

/**
 * The developer's preset library in the global data directory:
 *   presets/<id>.yaml  one file per preset ({ id, name, roles })
 *   presets/active.json  { "id": "<id do preset ativo>" }
 *   playbook.md  the global markdown, always generated from the preset ativo
 * A legacy playbook.yaml (single global playbook) is migrated to "Meu playbook".
 */
export function createPresetStore(home: string) {
  const directory = resolve(home, '.config', 'playbook-generator')
  const presetsDirectory = join(directory, 'presets')
  const activeTarget = join(presetsDirectory, 'active.json')
  const legacyTarget = join(directory, 'playbook.yaml')
  const files = createPlaybookFiles(directory)
  const presetPath = (id: string) => join(presetsDirectory, `${id}.yaml`)
  let migrating: Promise<PlaybookError | undefined> | undefined

  async function readPreset(id: string): Promise<Preset | PlaybookError | undefined> {
    if (!isPresetId(id)) return undefined
    const contents = await readFile(presetPath(id), 'utf8').catch(whenMissing)
    if (contents === undefined) return undefined
    const invalid = (message: string): PlaybookError => ({ error: 'invalid_preset_file', issues: [{ message }] })
    const parsed = readYaml(contents)
    if (!parsed) return invalid('A sintaxe do YAML é inválida.')
    const value = parsed.value as Partial<Record<'name' | 'roles', unknown>> | null
    if (typeof value !== 'object' || value === null || typeof value.name !== 'string' || !value.name.trim()) {
      return invalid('O preset precisa de um nome.')
    }
    const roles = playbookSchema.safeParse(value.roles)
    if (!roles.success) return { error: 'invalid_preset_file', issues: playbookIssues(roles.error) }
    return { id, name: value.name, roles: roles.data }
  }

  async function listPresets(): Promise<PresetSummary[]> {
    const entries = await readdir(presetsDirectory).catch(whenMissing) ?? []
    const ids = entries.filter((entry) => entry.endsWith('.yaml')).map((entry) => entry.slice(0, -5)).filter(isPresetId)
    const presets = await Promise.all(ids.map(async (id): Promise<PresetSummary | undefined> => {
      const preset = await readPreset(id)
      if (!preset) return undefined
      if ('error' in preset) {
        const contents = await readFile(presetPath(id), 'utf8').catch(whenMissing)
        const value = contents === undefined ? undefined : readYaml(contents)?.value as { name?: unknown } | undefined
        const name = typeof value?.name === 'string' && value.name.trim() ? value.name : id
        return { id, name, invalid: true }
      }
      return { id, name: preset.name }
    }))
    return presets
      .filter((preset) => preset !== undefined)
      .sort((first, second) => first.name.localeCompare(second.name, 'pt-BR') || first.id.localeCompare(second.id))
  }

  async function readActiveId() {
    const contents = await readFile(activeTarget, 'utf8').catch(whenMissing)
    try {
      const value: unknown = contents === undefined ? undefined : JSON.parse(contents)
      const id = (value as { id?: unknown } | undefined)?.id
      return typeof id === 'string' ? id : undefined
    } catch {
      return undefined
    }
  }

  const writePreset = (preset: Preset) => writeAtomic(presetPath(preset.id), stringify(preset))
  const writeActive = (id: string) => writeAtomic(activeTarget, JSON.stringify({ id }, null, 2) + '\n')

  // Order matters for interruptions: the preset is written before the legacy file is removed,
  // and a library with presets never migrates again.
  async function migrateLegacy(): Promise<PlaybookError | undefined> {
    if ((await listPresets()).length) return
    const contents = await readFile(legacyTarget, 'utf8').catch(whenMissing)
    if (contents === undefined) return
    const parsed = readYaml(contents)
    if (!parsed) return { error: 'invalid_playbook_file', issues: [{ message: 'A sintaxe do YAML é inválida.' }] }
    const roles = playbookSchema.safeParse(parsed.value)
    if (!roles.success) return { error: 'invalid_playbook_file', issues: playbookIssues(roles.error) }
    const preset: Preset = { id: randomUUID(), name: firstPresetName, roles: roles.data }
    await writePreset(preset)
    await writeActive(preset.id)
    await rm(legacyTarget, { force: true })
  }

  function migrate() {
    const running = migrating ??= migrateLegacy()
    return running.finally(() => {
      if (migrating === running) migrating = undefined
    })
  }

  async function library(): Promise<PresetLibrary | PlaybookError> {
    const error = await migrate()
    if (error) return error
    const presets = await listPresets()
    const savedId = await readActiveId()
    const activeId = presets.some(({ id }) => id === savedId) ? savedId : presets[0]?.id
    return { activeId, presets }
  }

  return {
    markdownPath: files.markdownPath,
    library,
    async load(id: string) {
      const error = await migrate()
      return error ?? await readPreset(id)
    },
    /** The preset ativo; undefined when the library is empty. */
    async loadActive(): Promise<Preset | PlaybookError | undefined> {
      const state = await library()
      if ('error' in state) return state
      return state.activeId === undefined ? undefined : await readPreset(state.activeId)
    },
    create(name: string, roles: Playbook): Preset {
      return { id: randomUUID(), name: name.trim(), roles }
    },
    writePreset,
    writeActive,
    async remove(id: string) {
      await rm(presetPath(id), { force: true })
    },
    /** Writes the global markdown, then commits; restores the markdown if the commit fails. */
    saveMarkdown: files.saveMarkdown,
  }
}

/**
 * The project's data in <project>/.playbook/:
 *   playbook.yaml  the project's operations over its base preset (absent when there are none)
 *   preset.json  { "id": "<id do preset escolhido>" }, absent when the project uses the preset ativo
 *   playbook.md  the generated markdown of the playbook do projeto
 */
export function createProjectPlaybookStore(projectPath: string) {
  const directory = join(projectPath, '.playbook')
  const files = createPlaybookFiles(directory)
  const choiceTarget = join(directory, 'preset.json')
  return {
    /** The chosen preset id, or undefined when the project uses the preset ativo. */
    async loadChoice(): Promise<string | undefined> {
      const contents = await readFile(choiceTarget, 'utf8').catch(whenMissing)
      try {
        const value: unknown = contents === undefined ? undefined : JSON.parse(contents)
        const id = (value as { id?: unknown } | undefined)?.id
        return typeof id === 'string' && isPresetId(id) ? id : undefined
      } catch {
        return undefined
      }
    },
    async saveChoice(id: string | undefined) {
      if (id === undefined) await rm(choiceTarget, { force: true })
      else await writeAtomic(choiceTarget, JSON.stringify({ id }, null, 2) + '\n')
    },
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
