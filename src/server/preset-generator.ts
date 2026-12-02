import { capabilityTiers, costTiers } from '../models.js'
import type { Models } from '../models.js'
import type { Role } from '../playbook.js'
import { presetIds } from '../presets.js'
import type { Preset, PresetId } from '../presets.js'
import type { defaultRoles } from './default-roles.js'

const effortLevels = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
const targetEfforts = { balanced: 'medium', aggressive: 'high' }

function compareIds(a: string, b: string) {
  return a === b ? 0 : a < b ? -1 : 1
}

function chooseEffort(preset: PresetId, efforts: readonly string[]) {
  // Econômico usa o menor nível. Os outros usam o nível mais próximo do alvo,
  // preferindo o menor em empate. Níveis sem ordem conhecida são o último recurso.
  const target = preset === 'economic' ? 0 : effortLevels.indexOf(targetEfforts[preset])
  const byPreference = effortLevels.toSorted((a, b) => {
    const rankA = effortLevels.indexOf(a)
    const rankB = effortLevels.indexOf(b)
    return Math.abs(rankA - target) - Math.abs(rankB - target) || rankA - rankB
  })
  return byPreference.find((level) => efforts.includes(level)) ?? efforts.toSorted(compareIds)[0]
}

export function generatePresets({ agents }: Models, roles: typeof defaultRoles): Preset[] {
  const candidates = agents.flatMap(({ id: agentId, models }) => models.flatMap((model) => {
    if (model.classification === 'unclassified') return []
    // Codex e Claude precisam oferecer um esforço para formar uma atribuição válida.
    if (agentId !== 'opencode' && model.efforts.length === 0) return []
    return [{
      agentId,
      modelId: model.id,
      efforts: model.efforts,
      cost: costTiers.indexOf(model.costTier),
      capability: capabilityTiers.indexOf(model.capabilityTier) + 1,
    }]
  }))

  return presetIds.map((id) => {
    const ranked = candidates.toSorted((a, b) => {
      const cost = a.cost - b.cost
      const capability = a.capability - b.capability
      const preference = id === 'economic' ? cost : id === 'balanced' ? capability || cost : -capability || cost
      return preference || compareIds(a.agentId, b.agentId) || compareIds(a.modelId, b.modelId)
    })
    let assigned = 0
    let cost = 0
    let capability = 0
    const playbook = roles.map(({ requiredCapability, ...role }): Role => {
      const minimum = capabilityTiers.indexOf(requiredCapability) + 1
      const model = ranked.find((candidate) => candidate.capability >= minimum)
      if (!model) return role
      assigned += 1
      cost += model.cost
      capability += model.capability
      const { agentId, modelId, efforts } = model
      const effort = agentId === 'opencode' ? undefined : chooseEffort(id, efforts)
      return { ...role, assignment: { agentId, modelId, ...(effort === undefined ? {} : { effort }) } }
    })
    return { id, playbook, indicator: assigned ? { cost: cost / assigned, capability: capability / assigned } : null }
  })
}
