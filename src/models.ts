import type { AgentId } from './detection.js'

export type Model = {
  id: string
  efforts: readonly string[]
}

export type Models = {
  agents: { id: AgentId; models: Model[]; liveListing?: 'failed' }[]
}
