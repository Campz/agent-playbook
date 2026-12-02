import type { AgentId } from './detection.js'

export type BindingStatus = 'installed' | 'missing' | 'outdated'
export type BindingAction = 'install' | 'remove'

export type OrchestratorBinding = {
  id: AgentId
  name: string
  path: string
  status: BindingStatus
}

export type BindingPreview = {
  token: string
  createsFile: boolean
  change: {
    offset: number
    removed: string
    added: string
    encoding: 'utf8' | 'hex'
  } | null
}
