import type { Playbook } from './playbook.js'

export const presetIds = ['economic', 'balanced', 'aggressive'] as const
export type PresetId = (typeof presetIds)[number]

export type Preset = {
  id: PresetId
  playbook: Playbook
  indicator: { cost: number; capability: number } | null
}
