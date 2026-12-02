import type { Role } from './playbook.js'

export type EffectiveRole = Role & (
  | { origin: 'herdado' | 'desativado' | 'adicionado' }
  | { origin: 'substituído'; globalRole: Role }
)

/** The preset the project's operations are applied over. */
export type ProjectBase = {
  id: string
  name: string
  /** True when the project made no (valid) choice and follows the preset ativo. */
  usesActive: boolean
}

/**
 * A project operation whose papel id does not exist in the current base preset.
 * A substitute becomes an adicionado role; a disable is ignored.
 */
export type DetachedOperation =
  | { op: 'substitute'; id: string; name: string; effect: 'adicionado' }
  | { op: 'disable'; id: string; effect: 'ignorado' }

export type ProjectPresetWarning = {
  code: 'chosen_preset_missing'
  presetId: string
  message: string
}

export type ProjectPlaybook = {
  hasGlobal: boolean
  /** Absent only when the library is still empty. */
  base?: ProjectBase
  /** The project's own choice, when it made one (it may point to a deleted preset). */
  chosenPresetId?: string
  warning?: ProjectPresetWarning
  detachedOperations?: DetachedOperation[]
  roles: EffectiveRole[]
}

export type ProjectPlaybookSave = ProjectPlaybook & { createdGlobal?: true }

type ComparableRole = Omit<Role, 'assignment'> & { assignment?: Partial<NonNullable<Role['assignment']>> }

export function sameRole(first: ComparableRole, second: ComparableRole): boolean {
  return first.id === second.id
    && first.name === second.name
    && first.whenToUse === second.whenToUse
    && first.assignment?.agentId === second.assignment?.agentId
    && first.assignment?.modelId === second.assignment?.modelId
    && first.assignment?.effort === second.assignment?.effort
}
