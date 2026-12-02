import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import type { AppContext, RecentProject } from '../context.js'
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
import { applyProjectOperations, diffProjectPlaybook } from './project-operations.js'
import { createRecentProjectsStore } from './recent-projects.js'

const contextInput = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('global') }),
  z.strictObject({ mode: z.literal('project'), projectPath: z.string().min(1) }),
])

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
  home: string
  cwd: string
  runCommand: CommandRunner
}

export function createApp(dependencies: AppDependencies) {
  const { home, cwd, runCommand } = dependencies
  const app = new Hono()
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

  async function loadProject(): Promise<ProjectPlaybook | PlaybookError | undefined> {
    const project = await getProjectStore()
    if (!project) return
    const active = await presets.loadActive()
    if (!active) return { hasGlobal: false, roles: applyProjectOperations(defaultPlaybook(), []) }
    if ('error' in active) return active
    const operations = await project.load()
    if (!Array.isArray(operations)) return operations
    return { hasGlobal: true, roles: applyProjectOperations(active.roles, operations) }
  }

  function detectAgents() {
    return Promise.all(agentAdapters.map((adapter) => adapter.detect({ cwd, runCommand })))
  }

  app.route('/api/binding', createBindingRoutes(home, presets.markdownPath, () => detection ??= detectAgents()))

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
    return renderPlaybookMarkdown(roles, agentAdapters, invalidAssignments)
  }

  function saveInOrder<T>(save: () => Promise<T>) {
    const saving = pendingSave.then(save)
    pendingSave = saving.then(() => {}, () => {})
    return saving
  }

  /**
   * Regenerates the global markdown (and the current project's markdown) from the roles
   * that are about to become the preset ativo, then runs the commit that makes them so.
   */
  async function commitActive(roles: Playbook, commit: () => Promise<void>) {
    const project = await getProjectStore()
    const refreshProject = project && await project.exists()
    const operations = refreshProject ? await project.load() : []
    if (!Array.isArray(operations)) return operations
    const markdown = await renderMarkdown(roles)
    const projectMarkdown = refreshProject
      ? await renderMarkdown(applyProjectOperations(roles, operations).filter(({ origin }) => origin !== 'desativado'))
      : undefined

    const save = () => presets.saveMarkdown(markdown, commit)
    if (project && projectMarkdown !== undefined) await project.saveMarkdown(projectMarkdown, save)
    else await save()
    return operations
  }

  async function createFirstPreset(preset: Preset) {
    return commitActive(preset.roles, async () => {
      await presets.writePreset(preset)
      await presets.writeActive(preset.id)
    })
  }

  /** Saves roles into the preset ativo, creating "Meu playbook" when the library is empty. */
  async function saveGlobal(roles: Playbook) {
    const active = await presets.loadActive()
    if (active && !('error' in active)) {
      return commitActive(roles, () => presets.writePreset({ ...active, roles }))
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
      return Array.isArray(saved) ? c.json(result.data) : c.json(saved, 500)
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
      const active = await presets.loadActive()
      if (!active) {
        const saved = await saveGlobal(result.data)
        if (!Array.isArray(saved)) return c.json(saved, 500)
        return c.json({ hasGlobal: true, roles: applyProjectOperations(result.data, saved), createdGlobal: true } satisfies ProjectPlaybookSave)
      }
      if ('error' in active) return c.json(active, 500)
      const global = active.roles
      const operations = diffProjectPlaybook(global, result.data)
      const roles = applyProjectOperations(global, operations)
      const enabled = roles.filter(({ origin }) => origin !== 'desativado')
      await project.save(operations, await renderMarkdown(enabled))
      return c.json({ hasGlobal: true, roles } satisfies ProjectPlaybookSave)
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
        const created = await createFirstPreset(preset)
        if (!Array.isArray(created)) return c.json(created, 500)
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
      await presets.writePreset(renamed)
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
      const library = await presets.library()
      if ('error' in library) return c.json(library, 500)
      const updated = { ...preset, roles: result.data }
      if (library.activeId === preset.id) {
        const saved = await commitActive(updated.roles, () => presets.writePreset(updated))
        if (!Array.isArray(saved)) return c.json(saved, 500)
      } else {
        await presets.writePreset(updated)
      }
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
      await presets.remove(id)
      return c.body(null, 204)
    })
  })

  app.put('/api/presets/active', async (c) => {
    const input: { id?: unknown } | null = await c.req.json().catch(() => null)
    return saveInOrder(async () => {
      const preset = typeof input?.id === 'string' ? await findPreset(input.id) : undefined
      if (!preset) return presetError(c, presetNotFound)
      if ('error' in preset) return c.json(preset, 500)
      const saved = await commitActive(preset.roles, () => presets.writeActive(preset.id))
      if (!Array.isArray(saved)) return c.json(saved, 500)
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

  app.get('/api/projects/recent', async (c) => {
    c.header('Cache-Control', 'no-store')
    await getContext()
    const paths = await recentProjects.load()
    const projects = await Promise.all(paths.map(async (path): Promise<RecentProject> => ({
      path,
      name: basename(path) || path,
      available: await resolveProjectRoot(path) === path,
    })))
    return c.json(projects)
  })

  app.put('/api/context', async (c) => {
    const input = contextInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: 'invalid_context' }, 400)
    return saveInOrder(async () => {
      await getContext()
      let next: AppContext = { mode: 'global' }
      if (input.data.mode === 'project') {
        const { projectPath } = input.data
        if (!(await recentProjects.load()).includes(projectPath)) {
          return c.json({ error: 'project_not_recent' }, 404)
        }
        const project = await openProject(projectPath, true)
        if (!project) return c.json({ error: 'project_unavailable' }, 409)
        next = project
      }
      currentContext = Promise.resolve(next)
      return c.json(next)
    })
  })

  const uiDirectory = fileURLToPath(new URL('../ui/', import.meta.url))
  const staticUi = serveStatic({ root: uiDirectory })
  app.get('/', staticUi)
  app.get('/assets/*', staticUi)

  return app
}
