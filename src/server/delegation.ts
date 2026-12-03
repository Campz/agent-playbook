// Marks delegated work so an agent with the binding block installed acts as a delegate, not an orchestrator.
export const delegationEnvironmentVariable = 'PLAYBOOK_DELEGATED'
export const delegationMarker = '[agent-playbook: delegated task]'

/** The ways a delegation command is written: POSIX shells always, PowerShell on Windows. */
export type DelegationCommands = { posix: string; powerShell?: string }

function posixArgument(value: string): string {
  return /^[\w./-][\w./#=-]*$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`
}

/** PowerShell also reads the typographic single quotes as quotes, so they are doubled too. */
function powerShellArgument(value: string): string {
  return /^[\w./-][\w./=-]*$/.test(value) ? value : `'${value.replace(/['‘’‚‛]/g, '$&$&')}'`
}

/**
 * The POSIX form sets the delegation variable and closes stdin with `< /dev/null`. The PowerShell
 * form leaves the variable out, since `$env:` would last for the rest of the orchestrator's
 * session (the task's first line already marks the delegate), and closes stdin by piping `$null`.
 */
export function delegationCommands(program: readonly string[], platform: NodeJS.Platform): DelegationCommands {
  const posix = `${delegationEnvironmentVariable}=1 ${program.map(posixArgument).join(' ')} "${delegationMarker}\n<task>" < /dev/null`
  if (platform !== 'win32') return { posix }
  return { posix, powerShell: `$null | ${program.map(powerShellArgument).join(' ')} '${delegationMarker}\n<task>'` }
}
