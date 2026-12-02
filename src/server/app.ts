import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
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
import { agentAdapters } from './agents.js'
import { createBindingRoutes } from './orchestrator-binding.js'
import { createClassificationStore, listModels, parseClassification } from './model-inventory.js'
import { renderPlaybookMarkdown } from './playbook-markdown.js'
import { createPlaybookStore, createProjectPlaybookStore, defaultPlaybook } from './playbook-store.js'
import { defaultRoles } from './default-roles.js'
import { ensurePlaybookExcluded } from './git-exclude.js'
import { generatePresets } from './preset-generator.js'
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
  const classifications = createClassificationStore(home)
  const playbook = createPlaybookStore(home)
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
    const global = await playbook.loadSaved()
    if (!global) return { hasGlobal: false, roles: applyProjectOperations(defaultPlaybook(), []) }
    if (!Array.isArray(global)) return global
    const operations = await project.load()
    if (!Array.isArray(operations)) return operations
    return { hasGlobal: true, roles: applyProjectOperations(global, operations) }
  }

  function detectAgents() {
    return Promise.all(agentAdapters.map((adapter) => adapter.detect({ cwd, runCommand })))
  }

  app.route('/api/binding', createBindingRoutes(home, playbook.markdownPath, () => detection ??= detectAgents()))

  function getInventory() {
    detection ??= detectAgents()
    inventory ??= detection.then((agents) => listModels(dependencies, agents))
    return inventory
  }

  async function getInvalidAssignments(roles: Playbook) {
    if (!roles.some(({ assignment }) => assignment)) return []
    return validatePlaybook(roles, await classifications.apply(await getInventory()))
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

  async function saveGlobal(roles: Playbook, project: Awaited<ReturnType<typeof getProjectStore>>) {
    const refreshProject = project && await project.exists()
    const operations = refreshProject ? await project.load() : []
    if (!Array.isArray(operations)) return operations
    const markdown = await renderMarkdown(roles)
    const projectMarkdown = refreshProject
      ? await renderMarkdown(applyProjectOperations(roles, operations).filter(({ origin }) => origin !== 'desativado'))
      : undefined

    const save = () => playbook.save(roles, markdown)
    if (project && projectMarkdown !== undefined) await project.saveMarkdown(projectMarkdown, save)
    else await save()
    return operations
  }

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
    return c.json(await classifications.apply(await getInventory()))
  })

  app.get('/api/presets', async (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json(generatePresets(await classifications.apply(await getInventory()), defaultRoles))
  })

  app.get('/api/default-roles', (c) => c.json(defaultPlaybook()))

  app.get('/api/playbook/global/status', async (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json({ exists: await playbook.exists() })
  })

  app.get('/api/playbook/global', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await playbook.load()
    return Array.isArray(result) ? c.json(result) : c.json(result, 500)
  })

  app.get('/api/playbook/global/validation', async (c) => {
    c.header('Cache-Control', 'no-store')
    const result = await playbook.load()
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
      const saved = await saveGlobal(result.data, await getProjectStore())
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
      const global = await playbook.loadSaved()
      if (!global) {
        const saved = await saveGlobal(result.data, project)
        if (!Array.isArray(saved)) return c.json(saved, 500)
        return c.json({ hasGlobal: true, roles: applyProjectOperations(result.data, saved), createdGlobal: true } satisfies ProjectPlaybookSave)
      }
      if (!Array.isArray(global)) return c.json(global, 500)
      const operations = diffProjectPlaybook(global, result.data)
      const roles = applyProjectOperations(global, operations)
      const active = roles.filter(({ origin }) => origin !== 'desativado')
      await project.save(operations, await renderMarkdown(active))
      return c.json({ hasGlobal: true, roles } satisfies ProjectPlaybookSave)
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

  app.put('/api/classifications', async (c) => {
    const input = await c.req.json().catch(() => null)
    const classification = parseClassification(input)
    if (!classification || typeof input.agentId !== 'string' || typeof input.modelId !== 'string') {
      return c.json({ error: 'invalid_classification' }, 400)
    }

    const { agentId, modelId } = input
    const { agents } = await getInventory()
    const model = agents.find((agent) => agent.id === agentId)?.models.find((entry) => entry.id === modelId)
    if (!model) return c.json({ error: 'model_not_found' }, 404)
    if (model.classification === 'curated') return c.json({ error: 'curated_model' }, 409)

    await classifications.save(agentId, modelId, classification)
    return c.json({ ...model, ...classification, classification: 'developer' })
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
