import { z } from 'zod'
import { roleSchema } from '../playbook.js'
import type { Playbook } from '../playbook.js'
import { sameRole } from '../project-playbook.js'
import type { DetachedOperation, EffectiveRole } from '../project-playbook.js'

const operationId = z.string().refine((id) => id.trim().length > 0, 'O identificador do papel não pode ficar vazio.')

export const projectOperationsSchema = z.array(z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('add'), id: operationId, role: roleSchema }),
  z.strictObject({ op: z.literal('substitute'), id: operationId, role: roleSchema }),
  z.strictObject({ op: z.literal('disable'), id: operationId }),
], 'Use uma operação add, substitute ou disable.'), 'O playbook do projeto deve ser uma lista de operações.').superRefine((operations, context) => {
  const ids = new Set<string>()
  operations.forEach((operation, index) => {
    if (ids.has(operation.id)) {
      context.addIssue({ code: 'custom', path: [index, 'id'], message: 'Só pode haver uma operação por papel.' })
    }
    if ('role' in operation && operation.role.id !== operation.id) {
      context.addIssue({ code: 'custom', path: [index, 'role', 'id'], message: 'O identificador do papel deve corresponder ao da operação.' })
    }
    ids.add(operation.id)
  })
})

export type ProjectOperations = z.infer<typeof projectOperationsSchema>

export function diffProjectPlaybook(global: Playbook, draft: Playbook): ProjectOperations {
  const remaining = new Map(draft.map((role) => [role.id, role]))
  const operations: ProjectOperations = []
  for (const globalRole of global) {
    const { id } = globalRole
    const role = remaining.get(id)
    if (!role) operations.push({ op: 'disable', id })
    else if (!sameRole(role, globalRole)) operations.push({ op: 'substitute', id, role })
    remaining.delete(id)
  }
  for (const role of remaining.values()) operations.push({ op: 'add', id: role.id, role })
  return operations
}

/**
 * Applies the project's operations over the base preset. Operations are kept as written even
 * when the base changes; one whose papel id is not in the base is applied this way:
 * a substitute becomes an adicionado role, a disable is ignored, and both are reported.
 * The next save of the project playbook rewrites the operations against the current base.
 */
export function applyProjectOperations(global: Playbook, operations: ProjectOperations): EffectiveRole[] {
  return applyProjectOperationsOver(global, operations).roles
}

export function applyProjectOperationsOver(global: Playbook, operations: ProjectOperations) {
  const remaining = new Map(operations.map((operation) => [operation.id, operation]))
  const roles = global.map((globalRole): EffectiveRole => {
    const operation = remaining.get(globalRole.id)
    remaining.delete(globalRole.id)
    if (!operation) return { ...globalRole, origin: 'herdado' }
    if (operation.op === 'disable') return { ...globalRole, origin: 'desativado' }
    return { ...operation.role, origin: 'substituído', globalRole }
  })
  const detachedOperations: DetachedOperation[] = []
  for (const operation of remaining.values()) {
    if (operation.op === 'disable') {
      detachedOperations.push({ op: 'disable', id: operation.id, effect: 'ignorado' })
      continue
    }
    roles.push({ ...operation.role, origin: 'adicionado' })
    if (operation.op === 'substitute') {
      detachedOperations.push({ op: 'substitute', id: operation.id, name: operation.role.name, effect: 'adicionado' })
    }
  }
  return { roles, detachedOperations }
}
