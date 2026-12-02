import type { AgentId } from './detection.js'

export const costTiers = ['free', 'low', 'medium', 'high'] as const
export const capabilityTiers = ['low', 'medium', 'high'] as const

export type Classification = {
  costTier: (typeof costTiers)[number]
  capabilityTier: (typeof capabilityTiers)[number]
}

export type Model = {
  id: string
  efforts: readonly string[]
} & (
  | (Classification & { classification: 'curated' | 'developer' })
  | { costTier: null; capabilityTier: null; classification: 'unclassified' }
)

export type Models = {
  agents: { id: AgentId; models: Model[] }[]
}
