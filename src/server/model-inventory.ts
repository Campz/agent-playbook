import type { DetectedAgent } from '../detection.js'
import type { Model, Models } from '../models.js'
import { agentAdapters } from './agents.js'
import type { AppDependencies } from './app.js'
import { catalog } from './catalog.js'

export async function listModels(dependencies: AppDependencies, agents: DetectedAgent[]): Promise<Models> {
  return {
    agents: await Promise.all(agentAdapters
      .filter((adapter) => agents.some((agent) => agent.id === adapter.id && agent.installed))
      .map(async (adapter) => {
        const live = await adapter.listModels?.(dependencies)
        const entries = new Map(live?.map((model) => [model.id, model]))
        const models: Model[] = catalog[adapter.id].map((model) => ({
          id: model.id,
          efforts: entries.get(model.id)?.efforts ?? model.efforts,
        }))
        for (const model of models) entries.delete(model.id)
        for (const model of entries.values()) models.push({ id: model.id, efforts: model.efforts ?? [] })
        return live === null
          ? { id: adapter.id, models, liveListing: 'failed' as const }
          : { id: adapter.id, models }
      })),
  }
}
