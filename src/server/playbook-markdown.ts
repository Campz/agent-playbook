import type { Playbook } from '../playbook.js'
import type { InvalidAssignment } from '../playbook-validation.js'
import type { AgentAdapter } from './agents.js'
import { delegationMarker } from './delegation.js'

export function renderPlaybookMarkdown(
  playbook: Playbook,
  adapters: readonly AgentAdapter[],
  invalidAssignments: readonly InvalidAssignment[],
): string {
  const invalidRoleIds = new Set(invalidAssignments.map(({ roleId }) => roleId))
  const sections = [
    '# Delegation Playbook',
    'This is the developer’s delegation playbook. You are the orchestrator. Decide which role each piece of work belongs to.',
    [
      '## Delegation rules',
      '- Delegate one task at a time in the same working directory.',
      '- If a delegation fails, do the work yourself and tell the developer which role failed.',
      `- Start every delegated task, whether sent through a command or to a native subagent, with this exact first line: ${delegationMarker}`,
      '- In commands, keep that first line and replace `<task>` with the task description, inside the same quoted shell argument.',
    ].join('\n'),
  ]

  for (const { id, name, whenToUse, assignment } of playbook) {
    sections.push(`## ${name}`, `**When to use**\n\n${whenToUse}`)
    if (invalidRoleIds.has(id)) {
      sections.push('Do this work yourself. The configured assignment is unavailable.')
      continue
    }
    if (!assignment) {
      sections.push('Do this work yourself.')
      continue
    }

    const { agentId, modelId, effort } = assignment
    const adapter = adapters.find(({ id }) => id === agentId)
    if (!adapter) throw new Error(`Missing agent adapter for ${agentId}`)
    const settings = effort === undefined ? `model ${modelId}` : `model ${modelId} and effort ${effort}`
    const command = adapter.buildDelegationCommand(assignment)
    let fenceLength = 3
    for (const [run] of command.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, run.length + 1)
    const fence = '`'.repeat(fenceLength)

    sections.push(
      `- Agent: ${adapter.name}\n- Model: ${modelId}\n- Effort: ${effort ?? 'Not applicable'}`,
      `If you are ${adapter.name}, use your native subagent mechanism with ${settings}. Otherwise, delegate using this command.`,
      `${fence}sh\n${command}\n${fence}`,
    )
  }

  return `${sections.join('\n\n')}\n`
}
