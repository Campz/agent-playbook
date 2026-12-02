import type { DetectedAgent } from '../detection.js'
import type { AppDependencies } from './app.js'

type DetectionEnvironment = Pick<AppDependencies, 'cwd' | 'runCommand'>

type AgentIdentity = {
  id: string
  name: string
  binary: string
}

interface AgentAdapter extends AgentIdentity {
  detect(environment: DetectionEnvironment): Promise<DetectedAgent>
}

const VERSION_TIMEOUT_MS = 5_000
const version = String.raw`v?(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)(?=\s|$)`

function createVersionAdapter(identity: AgentIdentity, prefix: string): AgentAdapter {
  const versionPattern = new RegExp(`^\\s*(?:${prefix}\\s+)?${version}`, 'im')
  const { id, name, binary } = identity

  return {
    ...identity,
    async detect({ cwd, runCommand }) {
      const unavailable = { id, name, installed: false, version: null } as const
      try {
        const result = await runCommand(binary, ['--version'], cwd, VERSION_TIMEOUT_MS)
        if (result.exitCode !== 0) return unavailable

        const parsedVersion = result.stdout.match(versionPattern) ?? result.stderr.match(versionPattern)
        return { id, name, installed: true, version: parsedVersion?.[1] ?? null }
      } catch {
        return unavailable
      }
    },
  }
}

const claudeCode = createVersionAdapter(
  { id: 'claude', name: 'Claude Code', binary: 'claude' },
  'claude(?: code)?',
)
const codex = createVersionAdapter(
  { id: 'codex', name: 'Codex', binary: 'codex' },
  'codex(?:-cli)?',
)
const openCode = createVersionAdapter(
  { id: 'opencode', name: 'OpenCode', binary: 'opencode' },
  'opencode',
)

export const agentAdapters: readonly AgentAdapter[] = [claudeCode, codex, openCode]
