import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DetectedAgent } from '../detection.js'
import { capabilityTiers, costTiers } from '../models.js'
import type { Classification, Model, Models } from '../models.js'
import { agentAdapters } from './agents.js'
import type { AppDependencies } from './app.js'
import { catalog } from './catalog.js'

export async function listModels(dependencies: AppDependencies, agents: DetectedAgent[]): Promise<Models> {
  return {
    agents: await Promise.all(agentAdapters
      .filter((adapter) => agents.some((agent) => agent.id === adapter.id && agent.installed))
      .map(async (adapter) => {
        const live = await adapter.listModels?.(dependencies) ?? []
        const entries = new Map(live.map((model) => [model.id, model]))
        const models: Model[] = catalog[adapter.id].map((model) => ({
          ...model,
          efforts: entries.get(model.id)?.efforts ?? model.efforts,
          classification: 'curated',
        }))
        for (const model of models) entries.delete(model.id)
        for (const model of entries.values()) {
          models.push({
            id: model.id,
            efforts: model.efforts ?? [],
            costTier: null,
            capabilityTier: null,
            classification: 'unclassified',
          })
        }
        return { id: adapter.id, models }
      })),
  }
}

export function parseClassification(value: unknown): Classification | undefined {
  if (!value || typeof value !== 'object') return undefined
  const input = value as Partial<Record<keyof Classification, unknown>>
  const costTier = costTiers.find((tier) => tier === input.costTier)
  const capabilityTier = capabilityTiers.find((tier) => tier === input.capabilityTier)
  if (costTier && capabilityTier) return { costTier, capabilityTier }
}

export function createClassificationStore(home: string) {
  const directory = join(home, '.config', 'playbook-generator', 'model-classifications')

  function classificationPath(agentId: string, modelId: string) {
    const key = createHash('sha256').update(JSON.stringify([agentId, modelId])).digest('hex')
    return join(directory, `${key}.json`)
  }

  async function read(agentId: string, modelId: string) {
    try {
      const contents = await readFile(classificationPath(agentId, modelId), 'utf8')
      const stored = JSON.parse(contents)
      // Converte a escala legada ao ler, sem regravar o arquivo.
      const legacy = stored?.capabilityTier
      const capabilityTier = legacy === 'low' ? 2 : legacy === 'medium' ? 3 : legacy === 'high' ? 4 : legacy
      return parseClassification({ ...stored, capabilityTier })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  return {
    async apply(inventory: Models): Promise<Models> {
      return {
        agents: await Promise.all(inventory.agents.map(async ({ id, models }) => ({
          id,
          models: await Promise.all(models.map(async (model): Promise<Model> => {
            if (model.classification !== 'unclassified') return model
            const classification = await read(id, model.id)
            return classification ? { ...model, ...classification, classification: 'developer' } : model
          })),
        }))),
      }
    },
    async save(agentId: string, modelId: string, classification: Classification) {
      await mkdir(directory, { recursive: true })
      const target = classificationPath(agentId, modelId)
      const temporary = `${target}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, JSON.stringify({ agentId, modelId, ...classification }, null, 2) + '\n', { flag: 'wx' })
        await rename(temporary, target)
      } finally {
        await rm(temporary, { force: true })
      }
    },
  }
}
