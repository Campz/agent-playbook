import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { basename, dirname, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { driveListPath } from '../context.js'
import type { AppContext, FolderError, FolderShortcuts, RecentProject } from '../context.js'
import type { DetectedAgent } from '../detection.js'
import type { Models } from '../models.js'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { validatePlaybook } from '../playbook-validation.js'
import type { ProjectPlaybook, ProjectPlaybookSave } from '../project-playbook.js'
import { firstPresetName } from '../presets.js'
import type { Preset, PresetError } from '../presets.js'
import { agentAdapters } from './agents.js'
import { createBindingRoutes } from './orchestrator-binding.js'
import { listModels } from './model-inventory.js'
import { renderPlaybookMarkdown } from './playbook-markdown.js'
import { createPresetStore, createProjectPlaybookStore, defaultPlaybook, isPresetId, presetNameError } from './playbook-store.js'
import { ensurePlaybookExcluded } from './git-exclude.js'
import { folderError, listDrives, listFolder } from './folder-browser.js'
import { applyProjectOperationsOver, diffProjectPlaybook } from './project-operations.js'
import type { ProjectOperations } from './project-operations.js'
import { createRecentProjectsStore } from './recent-projects.js'
import { localAccessGuard } from './local-access.js'

const contextInput = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('global') }),
  z.strictObject({ mode: z.literal('project'), projectPath: z.string().min(1) }),
])

const openProjectInput = z.strictObject({ path: z.string().refine(isAbsolute) })

const folderErrorStatus = {
  invalid_path: 400,
  folder_not_found: 404,
  not_a_folder: 422,
  folder_permission_denied: 403,
} as const satisfies Record<FolderError['error'], number>

export type CommandResult = {
  exitCode: number
  stdout: string
  stderr: string
}

export type CommandRunner = (
  command: string,
  args: string[],
  cwd: string,
  timeoutMs?: number,
) => Promise<CommandResult>

export type AppDependencies = {
  /** The operating system the app runs on, as `process.platform` names it. */
  platform: NodeJS.Platform
  home: string
  cwd: string
  codexHome?: string
  claudeConfigDir?: string
  xdgConfigHome?: string
  runCommand: CommandRunner
  /** Windows only: whether a drive root such as `D:\` exists. Probes the file system when absent. */
  driveExists?: (root: string) => Promise<boolean>
  /** The port the server listens on; only requests addressed to it are accepted. */
  port: number
}

export function createApp(dependencies: AppDependencies) {
  const { platform, home, cwd, runCommand, port, driveExists } = dependencies
  const app = new Hono()
  app.use('*', localAccessGuard(port))
  const presets = createPresetStore(home)
  const recentProjects = createRecentProjectsStore(home)
  let currentContext: Promise<AppContext> | undefined
  let detection: Promise<DetectedAgent[]> | undefined
  let inventory: Promise<Models> | undefined
  let pendingSave = Promise.resolve()

  async function resolveProjectRoot(directory: string) {
    const result = await runCommand('git', ['rev-parse', '--show-toplevel'], directory)
    const projectPath = result.stdout.replace(/\r?\n$/, '')
    if (result.exitCode === 0 && projectPath) return projectPath
  }

  async function openProject(directory: string, requireRoot = false): Promise<AppContext | undefined> {
    const projectPath = await resolveProjectRoot(directory)
    if (!projectPath || (requireRoot && projectPath !== directory)) return
    await ensurePlaybookExcluded(projectPath, runCommand)
    await recentProjects.record(projectPath)
    return { mode: 'project', projectPath }
  }

  function getContext() {
    return currentContext ??= openProject(cwd).then(
      (project) => project ?? { mode: 'global' },
      (error) => {
        currentContext = undefined
        throw error
      },
    )
  }

  async function getProjectStore() {
    const context = await getContext()
    if (context.mode === 'project') return createProjectPlaybookStore(context.projectPath)
  }

  /**
   * A change to the library that is about to be committed. Base resolution sees the library
   * as it will be after the change.
   */
  type PresetChange = {
    /** A preset whose roles are about to be written. */
    preset?: Preset
    /** The id about to become the preset ativo. */
    activeId?: string
    /** A preset about to be deleted. */
    removedId?: string
  }

  type ResolvedBase = { preset: Preset; usesActive: boolean; chosenPresetId?: string }

  /**
   * The preset a project's operations are applied over: the chosen preset when it exists,
   * otherwise the preset ativo. Undefined while the library is empty.
   */
  async function resolveBase(chosenId: string | undefined, change: PresetChange = {}):
    Promise<ResolvedBase | PlaybookError | undefined> {
    const load = async (id: string) => {
      if (id === change.removedId) return undefined
      return change.preset?.id === id ? change.preset : await presets.load(id)
    }
    if (chosenId !== undefined) {
      const chosen = await load(chosenId)
      if (chosen && 'error' in chosen) return chosen
      if (chosen) return { preset: chosen, usesActive: false, chosenPresetId: chosenId }
    }
    let activeId = change.activeId
    if (activeId === undefined) {
      const library = await presets.library()
      if ('error' in library) return library
      activeId = library.activeId
    }
    const active = activeId === undefined ? undefined : await load(activeId)
    if (!active || 'error' in active) return active
    return { preset: active, usesActive: true, chosenPresetId: chosenId }
  }

  function describeProject(base: ResolvedBase, operations: ProjectOperations): ProjectPlaybook {
    const { preset, usesActive, chosenPresetId } = base
    const { roles, detachedOperations } = applyProjectOperationsOver(preset.roles, operations)
    const playbook: ProjectPlaybook = { hasGlobal: true, base: { id: preset.id, name: preset.name, usesActive }, roles }
    if (chosenPresetId !== undefined) playbook.chosenPresetId = chosenPresetId
    if (chosenPresetId !== undefined && usesActive) {
      playbook.warning = {
        code: 'chosen_preset_missing',
        presetId: chosenPresetId,
        message: `O preset escolhido para este projeto foi apagado. O projeto está usando o preset ativo (${preset.name}).`,
      }
    }
    if (detachedOperations.length) playbook.detachedOperations = detachedOperations
    return playbook
  }

  async function loadProject(): Promise<ProjectPlaybook | PlaybookError | undefined> {
    const project = await getProjectStore()
    if (!project) return
    const base = await resolveBase(await project.loadChoice())
    if (!base) return { hasGlobal: false, roles: applyProjectOperationsOver(defaultPlaybook(), []).roles }
    if ('error' in base) return base
    const operations = await project.load()
    if (!Array.isArray(operations)) return operations
    return describeProject(base, operations)
  }

  function detectAgents() {
    return Promise.all(agentAdapters.map((adapter) => adapter.detect({ cwd, runCommand })))
  }

  app.route('/api/binding', createBindingRoutes(dependencies, presets.markdownPath, () => detection ??= detectAgents()))

  function getInventory() {
    detection ??= detectAgents()
    inventory ??= detection.then((agents) => listModels(dependencies, agents))
    return inventory
  }

  async function getInvalidAssignments(roles: Playbook) {
    if (!roles.some(({ assignment }) => assignment)) return []
    return validatePlaybook(roles, await getInventory())
  }

  async function renderMarkdown(roles: Playbook) {
    const invalidAssignments = await getInvalidAssignments(roles)
    return renderPlaybookMarkdown(roles, agentAdapters, invalidAssignments, platform)
  }

  function saveInOrder<T>(save: () => Promise<T>) {
    const saving = pendingSave.then(save)
    pendingSave = saving.then(() => {}, () => {})
    return saving
  }

  function projectMarkdown(playbook: ProjectPlaybook) {
    return renderMarkdown(playbook.roles.filter(({ origin }) => origin !== 'desativado'))
  }

  /** A project whose markdown could not be regenerated after a library change. */
  type ProjectUpdateFailure = { path: string; message: string }

  /**
   * The projects whose markdown a library change can reach: the open project and every recent
   * project that is still available. Only projects that already have `.playbook/` are returned.
   */
  async function projectsWithPlaybook() {
    const context = await getContext()
    const paths = new Set(await recentProjects.load())
    if (context.mode === 'project') paths.add(context.projectPath)
    const projects = await Promise.all([...paths].map(async (path) => {
      try {
        if (await resolveProjectRoot(path) !== path) return undefined
        const project = createProjectPlaybookStore(path)
        return await project.exists() ? { path, project } : undefined
      } catch {
        return undefined
      }
    }))
    return projects.filter((entry) => entry !== undefined)
  }

  /** The project's markdown after the change, or undefined when the change does not reach it. */
  async function markdownAfterChange(project: ReturnType<typeof createProjectPlaybookStore>, change: PresetChange) {
    const chosenId = await project.loadChoice()
    const base = await resolveBase(chosenId, change)
    if (base && 'error' in base) return base
    const affected = base !== undefined && (
      base.preset.id === change.preset?.id
      || (base.usesActive && change.activeId !== undefined)
      || (chosenId !== undefined && chosenId === change.removedId))
    if (!affected) return
    const operations = await project.load()
    if (!Array.isArray(operations)) return operations
    return projectMarkdown(describeProject(base, operations))
  }

  function failureMessage(error: unknown) {
    if (error instanceof Error) return error.message
    if (typeof error === 'object' && error !== null && 'error' in error) return String(error.error)
    return String(error)
  }

  /**
   * Runs the commit of a library change and regenerates the markdown it affects: the global
   * markdown when the preset ativo changes (restored if the commit fails), and the markdown of
   * every project with `.playbook/` whose base preset (chosen, or the ativo) changes. A project
   * that cannot be regenerated is reported and does not fail the change.
   */
  async function commitPresetChange(change: PresetChange, commit: () => Promise<void>):
    Promise<PlaybookError | ProjectUpdateFailure[]> {
    let activeChanges = change.activeId !== undefined
    if (!activeChanges && change.preset) {
      const library = await presets.library()
      if ('error' in library) return library
      activeChanges = change.preset.id === library.activeId
    }
    let globalMarkdown: string | undefined
    if (activeChanges) {
      const active = await resolveBase(undefined, change)
      if (active && 'error' in active) return active
      if (active) globalMarkdown = await renderMarkdown(active.preset.roles)
    }

    const failures: ProjectUpdateFailure[] = []
    const updates: { path: string; save: () => Promise<void> }[] = []
    for (const { path, project } of await projectsWithPlaybook()) {
      try {
        const markdown = await markdownAfterChange(project, change)
        if (markdown === undefined) continue
        if (typeof markdown !== 'string') failures.push({ path, message: failureMessage(markdown) })
        else updates.push({ path, save: () => project.saveMarkdown(markdown, async () => {}) })
      } catch (error) {
        failures.push({ path, message: failureMessage(error) })
      }
    }

    if (globalMarkdown === undefined) await commit()
    else await presets.saveMarkdown(globalMarkdown, commit)

    for (const { path, save } of updates) {
      try {
        await save()
      } catch (error) {
        failures.push({ path, message: failureMessage(error) })
      }
    }
    return failures
  }

  /**
   * Projects that could not be regenerated are reported in the `Playbook-Failed-Projects`
   * header, a URI-encoded JSON list of { path, message }, so response bodies keep their shape.
   */
  function reportFailures(c: Context, failures: ProjectUpdateFailure[]) {
    if (failures.length) c.header('Playbook-Failed-Projects', encodeURIComponent(JSON.stringify(failures)))
  }

  async function createFirstPreset(preset: Preset) {
    return commitPresetChange({ preset, activeId: preset.id }, async () => {
      await presets.writePreset(preset)
      await presets.writeActive(preset.id)
    })
  }

  /** Saves roles into the preset ativo, creating "Meu playbook" when the library is empty. */
  async function saveGlobal(roles: Playbook) {
    const active = await presets.loadActive()
    if (active && !('error' in active)) {
      const preset = { ...active, roles }
      return commitPresetChange({ preset }, () => presets.writePreset(preset))
    }
    if (active && active.error !== 'invalid_playbook_file') return active
    // An empty library, or an unreadable legacy file, which the first save replaces as before.
    return createFirstPreset(presets.create(firstPresetName, roles))
  }

  function presetError(c: Context, error: PresetError) {
    const status = error.error === 'invalid_preset_name' ? 400 : error.error === 'preset_not_found' ? 404 : 409
    return c.json(error, status)
  }

  const presetNotFound: PresetError = { error: 'preset_not_found', message: 'O preset não foi encontrado.' }

  app.get('/api/detection', async (c) => {
    detection ??= detectAgents()
    c.header('Cache-Control', 'no-store')
    return c.json({ agents: await detection })
  })

  app.post('/api/detection', async (c) => {
    detection = detectAgents()
    inventory = undefined
    c.header('Cache-Control', 'no-store')
    return c.json({ agents: await detection })
  })

  app.get('/api/models', async (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json(await getInventory())
  })

  app.get('/api/playbook/global/status', async (c) => {
    c.header('Cache-Control', 'no-store')
    const library = await presets.library()
    return c.json({ exists: 'error' in library || library.presets.length > 0 })
  })

  async function loadGlobal() {
    const active = await presets.loadActive()
    return active === undefined ? defaultPlaybook() : 'error' in active ? active : active.roles
  }

  app.get('/api/playbook/global', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await loadGlobal()
    return Array.isArray(result) ? c.json(result) : c.json(result, 500)
  })

  app.get('/api/playbook/global/validation', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await loadGlobal()
    if (!Array.isArray(result)) return c.json(result, 500)
    return c.json({ invalidAssignments: await getInvalidAssignments(result) })
  })

  app.get('/api/playbook/project', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await loadProject()
    if (!result) return c.json({ error: 'project_not_found' }, 404)
    return 'error' in result ? c.json(result, 500) : c.json(result)
  })

  app.get('/api/playbook/project/validation', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await loadProject()
    if (!result) return c.json({ error: 'project_not_found' }, 404)
    if ('error' in result) return c.json(result, 500)
    const active = result.roles.filter(({ origin }) => origin !== 'desativado')
    return c.json({ invalidAssignments: await getInvalidAssignments(active) })
  })

  app.put('/api/playbook/global', async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    return saveInOrder(async () => {
      const saved = await saveGlobal(result.data)
      if (!Array.isArray(saved)) return c.json(saved, 500)
      reportFailures(c, saved)
      return c.json(result.data)
    })
  })

  app.put('/api/playbook/project', async (c) => {
    const project = await getProjectStore()
    if (!project) return c.json({ error: 'project_not_found' }, 404)
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    return saveInOrder(async () => {
      const base = await resolveBase(await project.loadChoice())
      if (!base) {
        const saved = await saveGlobal(result.data)
        if (!Array.isArray(saved)) return c.json(saved, 500)
        reportFailures(c, saved)
        const created = await loadProject()
        if (!created || 'error' in created) return c.json(created ?? { error: 'project_not_found' }, 500)
        return c.json({ ...created, createdGlobal: true } satisfies ProjectPlaybookSave)
      }
      if ('error' in base) return c.json(base, 500)
      // Operations are rewritten against the current base: detached ones are settled here.
      const operations = diffProjectPlaybook(base.preset.roles, result.data)
      const playbook = describeProject(base, operations)
      await project.save(operations, await projectMarkdown(playbook))
      return c.json(playbook satisfies ProjectPlaybookSave)
    })
  })

  app.get('/api/playbook/project/preset', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await loadProject()
    if (!result) return c.json({ error: 'project_not_found' }, 404)
    if ('error' in result) return c.json(result, 500)
    const { chosenPresetId, base, warning } = result
    return c.json({ presetId: chosenPresetId ?? null, base, warning })
  })

  app.put('/api/playbook/project/preset', async (c) => {
    const project = await getProjectStore()
    if (!project) return c.json({ error: 'project_not_found' }, 404)
    const input: { id?: unknown } | null = await c.req.json().catch(() => null)
    return saveInOrder(async () => {
      const preset = typeof input?.id === 'string' ? await findPreset(input.id) : undefined
      if (!preset) return presetError(c, presetNotFound)
      if ('error' in preset) return c.json(preset, 500)
      const operations = await project.load()
      if (!Array.isArray(operations)) return c.json(operations, 500)
      const playbook = describeProject({ preset, usesActive: false, chosenPresetId: preset.id }, operations)
      await project.saveMarkdown(await projectMarkdown(playbook), () => project.saveChoice(preset.id))
      return c.json(playbook)
    })
  })

  app.delete('/api/playbook/project/preset', async (c) => {
    const project = await getProjectStore()
    if (!project) return c.json({ error: 'project_not_found' }, 404)
    return saveInOrder(async () => {
      const base = await resolveBase(undefined)
      if (base && 'error' in base) return c.json(base, 500)
      const operations = await project.load()
      if (!Array.isArray(operations)) return c.json(operations, 500)
      if (!base) {
        await project.saveChoice(undefined)
        return c.json({ hasGlobal: false, roles: applyProjectOperationsOver(defaultPlaybook(), []).roles } satisfies ProjectPlaybook)
      }
      const playbook = describeProject(base, operations)
      if (await project.exists()) {
        await project.saveMarkdown(await projectMarkdown(playbook), () => project.saveChoice(undefined))
      }
      return c.json(playbook)
    })
  })

  app.get('/api/presets', async (c) => {
    c.header('Cache-Control', 'no-store')
    const library = await presets.library()
    return 'error' in library ? c.json(library, 500) : c.json(library)
  })

  async function findPreset(id: string) {
    if (!isPresetId(id)) return undefined
    return presets.load(id)
  }

  app.get('/api/presets/:id', async (c) => {
    c.header('Cache-Control', 'no-store')
    const preset = await findPreset(c.req.param('id'))
    if (!preset) return presetError(c, presetNotFound)
    return 'error' in preset ? c.json(preset, 500) : c.json(preset)
  })

  app.get('/api/presets/:id/roles', async (c) => {
    c.header('Cache-Control', 'no-store')
    const preset = await findPreset(c.req.param('id'))
    if (!preset) return presetError(c, presetNotFound)
    return 'error' in preset ? c.json(preset, 500) : c.json(preset.roles)
  })

  app.post('/api/presets', async (c) => {
    const input: { name?: unknown; sourceId?: unknown } | null = await c.req.json().catch(() => null)
    return saveInOrder(async () => {
      const library = await presets.library()
      if ('error' in library) return c.json(library, 500)
      const nameError = presetNameError(input?.name, library.presets)
      if (nameError) return presetError(c, nameError)
      let roles = defaultPlaybook()
      if (input?.sourceId !== undefined) {
        const source = typeof input.sourceId === 'string' ? await findPreset(input.sourceId) : undefined
        if (!source) return presetError(c, presetNotFound)
        if ('error' in source) return c.json(source, 500)
        roles = source.roles
      }
      const preset = presets.create(input?.name as string, roles)
      if (library.presets.length === 0) {
        const saved = await createFirstPreset(preset)
        if (!Array.isArray(saved)) return c.json(saved, 500)
        reportFailures(c, saved)
      } else {
        await presets.writePreset(preset)
      }
      return c.json(preset, 201)
    })
  })

  app.patch('/api/presets/:id', async (c) => {
    const input: { name?: unknown } | null = await c.req.json().catch(() => null)
    return saveInOrder(async () => {
      const preset = await findPreset(c.req.param('id'))
      if (!preset) return presetError(c, presetNotFound)
      if ('error' in preset) return c.json(preset, 500)
      const library = await presets.library()
      if ('error' in library) return c.json(library, 500)
      const nameError = presetNameError(input?.name, library.presets, preset.id)
      if (nameError) return presetError(c, nameError)
      const renamed = { ...preset, name: (input?.name as string).trim() }
      const saved = await commitPresetChange({ preset: renamed }, () => presets.writePreset(renamed))
      if (!Array.isArray(saved)) return c.json(saved, 500)
      reportFailures(c, saved)
      return c.json(renamed)
    })
  })

  app.put('/api/presets/:id/roles', async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    return saveInOrder(async () => {
      const preset = await findPreset(c.req.param('id'))
      if (!preset) return presetError(c, presetNotFound)
      if ('error' in preset) return c.json(preset, 500)
      const updated = { ...preset, roles: result.data }
      const saved = await commitPresetChange({ preset: updated }, () => presets.writePreset(updated))
      if (!Array.isArray(saved)) return c.json(saved, 500)
      reportFailures(c, saved)
      return c.json(updated.roles)
    })
  })

  app.delete('/api/presets/:id', async (c) => {
    return saveInOrder(async () => {
      const id = c.req.param('id')
      const library = await presets.library()
      if ('error' in library) return c.json(library, 500)
      if (!library.presets.some((preset) => preset.id === id)) return presetError(c, presetNotFound)
      if (library.activeId === id) {
        return presetError(c, { error: 'active_preset_delete', message: 'O preset ativo não pode ser apagado. Ative outro preset antes.' })
      }
      const saved = await commitPresetChange({ removedId: id }, () => presets.remove(id))
      if (!Array.isArray(saved)) return c.json(saved, 500)
      reportFailures(c, saved)
      return c.body(null, 204)
    })
  })

  app.put('/api/presets/active', async (c) => {
    const input: { id?: unknown } | null = await c.req.json().catch(() => null)
    return saveInOrder(async () => {
      const preset = typeof input?.id === 'string' ? await findPreset(input.id) : undefined
      if (!preset) return presetError(c, presetNotFound)
      if ('error' in preset) return c.json(preset, 500)
      const saved = await commitPresetChange({ activeId: preset.id }, () => presets.writeActive(preset.id))
      if (!Array.isArray(saved)) return c.json(saved, 500)
      reportFailures(c, saved)
      const library = await presets.library()
      return 'error' in library ? c.json(library, 500) : c.json(library)
    })
  })

  app.post('/api/playbook/preview', async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    return c.json({ markdown: await renderMarkdown(result.data) })
  })

  app.get('/api/context', async (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json(await getContext())
  })

  async function listRecentProjects() {
    const paths = await recentProjects.load()
    return Promise.all(paths.map(async (path): Promise<RecentProject> => ({
      path,
      name: basename(path) || path,
      available: await resolveProjectRoot(path) === path,
    })))
  }

  app.get('/api/projects/recent', async (c) => {
    c.header('Cache-Control', 'no-store')
    await getContext()
    return c.json(await listRecentProjects())
  })

  /**
   * Makes `directory`'s project the open one. Switching to a recent project and opening a folder
   * from the folder browser both go through here.
   */
  function switchToProject(directory: string, requireRoot: boolean) {
    return saveInOrder(async () => {
      await getContext()
      const project = await openProject(directory, requireRoot)
      if (project) currentContext = Promise.resolve(project)
      return project
    })
  }

  app.put('/api/context', async (c) => {
    const input = contextInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: 'invalid_context' }, 400)
    if (input.data.mode === 'global') {
      return saveInOrder(async () => {
        await getContext()
        const next: AppContext = { mode: 'global' }
        currentContext = Promise.resolve(next)
        return c.json(next)
      })
    }
    const { projectPath } = input.data
    if (!(await recentProjects.load()).includes(projectPath)) {
      return c.json({ error: 'project_not_recent' }, 404)
    }
    const project = await switchToProject(projectPath, true)
    if (!project) return c.json({ error: 'project_unavailable' }, 409)
    return c.json(project)
  })

  app.get('/api/folders', async (c) => {
    c.header('Cache-Control', 'no-store')
    const path = c.req.query('path') || home
    const listing = platform === 'win32' && path === driveListPath
      ? await listDrives(driveExists)
      : await listFolder(path, c.req.query('hidden') === 'true', platform)
    if ('error' in listing) return c.json(listing, folderErrorStatus[listing.error])
    return c.json(listing)
  })

  app.get('/api/folders/shortcuts', async (c) => {
    c.header('Cache-Control', 'no-store')
    await getContext()
    const projects = await listRecentProjects()
    const parents = [...new Set(projects.map(({ path }) => dirname(path)))]
      .filter((path) => path !== home)
      .map((path) => ({ path, name: basename(path) || path }))
    return c.json({ home: { path: home, name: basename(home) || home }, parents, projects } satisfies FolderShortcuts)
  })

  app.post('/api/projects/open', async (c) => {
    const input = openProjectInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json(folderError('invalid_path'), 400)
    const listing = await listFolder(input.data.path, false, platform)
    if ('error' in listing) return c.json(listing, folderErrorStatus[listing.error])
    const project = await switchToProject(listing.path, false)
    if (!project) {
      return c.json({ error: 'not_a_repository', message: 'Esta pasta não está dentro de um repositório Git.' }, 422)
    }
    return c.json(project)
  })

  const uiDirectory = fileURLToPath(new URL('../ui/', import.meta.url))
  const staticUi = serveStatic({ root: uiDirectory })
  app.get('/', staticUi)
  app.get('/assets/*', staticUi)

  return app
}
