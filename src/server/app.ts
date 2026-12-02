import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { fileURLToPath } from 'node:url'
import type { AppContext } from '../context.js'
import type { DetectedAgent } from '../detection.js'
import type { Models } from '../models.js'
import { playbookIssues, playbookSchema } from '../playbook.js'
import type { Playbook, PlaybookError } from '../playbook.js'
import { validatePlaybook } from '../playbook-validation.js'
import { agentAdapters } from './agents.js'
import { createBindingRoutes } from './orchestrator-binding.js'
import { createClassificationStore, listModels, parseClassification } from './model-inventory.js'
import { renderPlaybookMarkdown } from './playbook-markdown.js'
import { createPlaybookStore } from './playbook-store.js'
import { defaultRoles } from './default-roles.js'
import { generatePresets } from './preset-generator.js'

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
  let detection: Promise<DetectedAgent[]> | undefined
  let inventory: Promise<Models> | undefined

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

  app.put('/api/playbook/global', async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    const invalidAssignments = await getInvalidAssignments(result.data)
    await playbook.save(result.data, renderPlaybookMarkdown(result.data, agentAdapters, invalidAssignments))
    return c.json(result.data)
  })

  app.post('/api/playbook/preview', async (c) => {
    const input: unknown = await c.req.json().catch(() => null)
    const result = playbookSchema.safeParse(input)
    if (!result.success) {
      return c.json({ error: 'invalid_playbook', issues: playbookIssues(result.error) } satisfies PlaybookError, 400)
    }
    const invalidAssignments = await getInvalidAssignments(result.data)
    return c.json({ markdown: renderPlaybookMarkdown(result.data, agentAdapters, invalidAssignments) })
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
    const result = await runCommand('git', ['rev-parse', '--show-toplevel'], cwd)
    const projectPath = result.stdout.replace(/\r?\n$/, '')
    const context: AppContext =
      result.exitCode === 0 && projectPath
        ? { mode: 'project', projectPath }
        : { mode: 'global' }
    c.header('Cache-Control', 'no-store')
    return c.json(context)
  })

  const uiDirectory = fileURLToPath(new URL('../ui/', import.meta.url))
  const staticUi = serveStatic({ root: uiDirectory })
  app.get('/', staticUi)
  app.get('/assets/*', staticUi)

  return app
}
