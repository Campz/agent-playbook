import { costTiers } from '../models.js'
import type { Models } from '../models.js'
import type { Role } from '../playbook.js'
import { presetIds } from '../presets.js'
import type { Preset, PresetId } from '../presets.js'
import { catalog } from './catalog.js'
import type { defaultRoles } from './default-roles.js'

const effortLevels = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']

function compareIds(a: string, b: string) {
  return a === b ? 0 : a < b ? -1 : 1
}

function chooseEffort(preset: PresetId, efforts: readonly string[], preferred?: string) {
  const ordered = effortLevels.filter((level) => efforts.includes(level))
  const fallback = ordered[0] ?? efforts.toSorted(compareIds)[0]
  if (preset === 'economic') return fallback

  const medium = effortLevels.indexOf('medium')
  const distance = (effort: string) => Math.abs(effortLevels.indexOf(effort) - medium)
  const balanced = preferred && efforts.includes(preferred)
    ? preferred
    : ordered.reduce((closest, level) => distance(level) < distance(closest) ? level : closest, fallback)
  if (preset === 'balanced') return balanced

  const index = ordered.indexOf(balanced)
  return (index >= 0 ? ordered[index + 1] : undefined) ?? balanced
}

export function generatePresets({ agents }: Models, roles: typeof defaultRoles): Preset[] {
  // Posição no catálogo curado: agentes na ordem do catálogo, modelos na ordem de cada agente.
  const catalogOrder = Object.entries(catalog).flatMap(([agentId, models]) => models.map(({ id }) => `${agentId}\0${id}`))
  const candidates = agents.flatMap(({ id: agentId, models }) => models.flatMap((model) => {
    if (model.classification === 'unclassified') return []
    // Codex e Claude precisam oferecer um esforço para formar uma atribuição válida.
    if (agentId !== 'opencode' && model.efforts.length === 0) return []
    return [{
      agentId,
      modelId: model.id,
      efforts: model.efforts,
      cost: costTiers.indexOf(model.costTier),
      capability: model.capabilityTier,
      // Modelos classificados pelo desenvolvedor vêm depois dos curados.
      position: model.classification === 'curated' ? catalogOrder.indexOf(`${agentId}\0${model.id}`) : catalogOrder.length,
    }]
  }))

  return presetIds.map((id) => {
    const ranked = candidates.toSorted((a, b) => {
      const cost = a.cost - b.cost
      const capability = a.capability - b.capability
      const preference = id === 'economic' ? cost : id === 'balanced' ? capability || cost : -capability || cost
      return preference || a.position - b.position || compareIds(a.agentId, b.agentId) || compareIds(a.modelId, b.modelId)
    })
    let assigned = 0
    let cost = 0
    let capability = 0
    const playbook = roles.map(({ requiredCapability, preferredEffort, allowFreeInBalanced, ...role }): Role => {
      const model = ranked.find((candidate) => candidate.capability >= requiredCapability
        && (id !== 'balanced' || allowFreeInBalanced !== false || candidate.cost > 0))
      if (!model) return role
      assigned += 1
      cost += model.cost
      capability += model.capability
      const { agentId, modelId, efforts } = model
      const effort = agentId === 'opencode' ? undefined : chooseEffort(id, efforts, preferredEffort)
      return { ...role, assignment: { agentId, modelId, ...(effort === undefined ? {} : { effort }) } }
    })
    return { id, playbook, indicator: assigned ? { cost: cost / assigned, capability: capability / assigned } : null }
  })
}
