// Marks delegated work so an agent with the binding block installed acts as a delegate, not an orchestrator.
export const delegationEnvironmentVariable = 'PLAYBOOK_DELEGATED'
export const delegationMarker = '[agent-playbook: delegated task]'

export function delegationCommand(command: string): string {
  return `${delegationEnvironmentVariable}=1 ${command} "${delegationMarker}\n<task>" < /dev/null`
}
