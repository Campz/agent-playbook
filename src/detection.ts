export const agentIds = ['claude', 'codex', 'opencode'] as const
export type AgentId = (typeof agentIds)[number]

export type DetectedAgent = {
  id: AgentId
  name: string
} & (
  | { installed: true; version: string | null }
  | { installed: false; version: null }
)

export type Detection = {
  agents: DetectedAgent[]
}
