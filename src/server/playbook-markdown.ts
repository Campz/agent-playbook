import type { Playbook } from '../playbook.js'
import type { InvalidAssignment } from '../playbook-validation.js'
import type { AgentAdapter } from './agents.js'
import { delegationCommands, delegationMarker } from './delegation.js'

function codeBlock(language: string, code: string) {
  let fenceLength = 3
  for (const [run] of code.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, run.length + 1)
  const fence = '`'.repeat(fenceLength)
  return `${fence}${language}\n${code}\n${fence}`
}

export function renderPlaybookMarkdown(
  playbook: Playbook,
  adapters: readonly AgentAdapter[],
  invalidAssignments: readonly InvalidAssignment[],
  platform: NodeJS.Platform,
): string {
  const windows = platform === 'win32'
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
      ...windows
        ? [
          '- On Windows, each command comes in two forms. Use the POSIX shell form if you run commands in bash, zsh or Git Bash, and the PowerShell form if you run them in PowerShell.',
          '- In the PowerShell form, the task argument is in single quotes: write each single quote in the task as two single quotes, and avoid double quotes, which Windows PowerShell 5.1 can drop when passing arguments to programs.',
        ]
        : [],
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
    const { posix, powerShell } = delegationCommands(adapter.delegationProgram(assignment), platform)
    const native = `If you are ${adapter.name}, use your native subagent mechanism with ${settings}.`

    sections.push(`- Agent: ${adapter.name}\n- Model: ${modelId}\n- Effort: ${effort ?? 'Not applicable'}`)
    if (powerShell === undefined) {
      sections.push(`${native} Otherwise, delegate using this command.`, codeBlock('sh', posix))
      continue
    }
    sections.push(
      `${native} Otherwise, delegate using the command for the shell you run in.`,
      'POSIX shell (bash, zsh, Git Bash):',
      codeBlock('sh', posix),
      'PowerShell:',
      codeBlock('powershell', powerShell),
    )
  }

  return `${sections.join('\n\n')}\n`
}
