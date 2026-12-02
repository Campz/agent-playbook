import type { Role } from './playbook.js'

export type EffectiveRole = Role & (
  | { origin: 'herdado' | 'desativado' | 'adicionado' }
  | { origin: 'substituído'; globalRole: Role }
)

export type ProjectPlaybook = {
  hasGlobal: boolean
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
