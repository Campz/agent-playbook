import type { Models } from './models.js'
import type { Playbook, Role } from './playbook.js'

export type InvalidAssignmentReason = 'agent_not_detected' | 'model_unavailable' | 'unsupported_effort'

export type InvalidAssignment = {
  roleId: string
  reason: InvalidAssignmentReason
}

export function invalidAssignmentReason(
  assignment: Partial<NonNullable<Role['assignment']>> | undefined,
  inventory: Models,
): InvalidAssignmentReason | undefined {
  if (!assignment?.agentId) return

  // The inventory contains only detected agents, including those with no models.
  const agent = inventory.agents.find(({ id }) => id === assignment.agentId)
  if (!agent) return 'agent_not_detected'
  if (!assignment.modelId) return

  const model = agent.models.find(({ id }) => id === assignment.modelId)
  if (!model) return 'model_unavailable'
  if (assignment.effort !== undefined && !model.efforts.includes(assignment.effort)) {
    return 'unsupported_effort'
  }
}

export function validatePlaybook(playbook: Playbook, inventory: Models): InvalidAssignment[] {
  return playbook.flatMap(({ id, assignment }) => {
    const reason = invalidAssignmentReason(assignment, inventory)
    return reason ? [{ roleId: id, reason }] : []
  })
}
