import type { Playbook } from './playbook.js'

export const firstPresetName = 'Meu playbook'

export type PresetSummary = {
  id: string
  name: string
  invalid?: true
}

export type PresetLibrary = {
  activeId?: string
  presets: PresetSummary[]
}

export type Preset = {
  id: string
  name: string
  roles: Playbook
}

export type PresetError = {
  error: 'invalid_preset_name' | 'duplicate_preset_name' | 'preset_not_found' | 'active_preset_delete'
  message: string
}
