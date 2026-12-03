import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { AgentId, DetectedAgent } from '../detection.js'
import type { Role } from '../playbook.js'
import type { AppDependencies } from './app.js'
import { delegationCommand } from './delegation.js'

type DetectionEnvironment = Pick<AppDependencies, 'cwd' | 'runCommand'>
export type AgentPathEnvironment = Pick<AppDependencies, 'home' | 'cwd' | 'codexHome' | 'claudeConfigDir' | 'xdgConfigHome'>

type LiveModel = { id: string; efforts?: string[] }

type AgentIdentity = {
  id: AgentId
  name: string
  binary: string
}

type Assignment = NonNullable<Role['assignment']>

export interface AgentAdapter extends AgentIdentity {
  globalInstructionsPath(environment: AgentPathEnvironment): string
  detect(environment: DetectionEnvironment): Promise<DetectedAgent>
  listModels?(environment: AppDependencies): Promise<LiveModel[] | null>
  buildDelegationCommand(assignment: Assignment): string
}

const VERSION_TIMEOUT_MS = 5_000
const MODEL_LIST_TIMEOUT_MS = 30_000
const version = String.raw`v?(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)(?=\s|$)`

function createVersionAdapter(
  identity: AgentIdentity,
  globalInstructionsPath: AgentAdapter['globalInstructionsPath'],
  prefix: string,
  buildDelegationCommand: AgentAdapter['buildDelegationCommand'],
  listModels?: AgentAdapter['listModels'],
): AgentAdapter {
  const versionPattern = new RegExp(`^\\s*(?:${prefix}\\s+)?${version}`, 'im')
  const { id, name, binary } = identity

  return {
    ...identity,
    globalInstructionsPath,
    listModels,
    buildDelegationCommand,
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

function shellArgument(value: string): string {
  return /^[\w./-][\w./#=-]*$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`
}

function effortArgument(effort: string | undefined): string {
  // Validated Claude Code and Codex assignments always specify an effort.
  if (effort === undefined) throw new Error('Missing delegation effort')
  return shellArgument(effort)
}

function configDirectory({ home, cwd }: AgentPathEnvironment, configured: string | undefined, defaultDirectory: string) {
  return configured ? resolve(cwd, configured) : resolve(home, defaultDirectory)
}

function codexDirectory(environment: AgentPathEnvironment) {
  return configDirectory(environment, environment.codexHome, '.codex')
}

async function listCodexModels(environment: AppDependencies): Promise<LiveModel[] | null> {
  try {
    const cache: { models?: unknown } | null = JSON.parse(
      await readFile(join(codexDirectory(environment), 'models_cache.json'), 'utf8'),
    )
    if (!Array.isArray(cache?.models)) return null

    const models = cache.models.flatMap((entry): LiveModel[] => {
      if (typeof entry?.slug !== 'string' || !entry.slug.trim() || entry.visibility === 'hide') return []

      const levels: unknown = entry.supported_reasoning_levels
      const efforts = Array.isArray(levels)
        ? levels.flatMap((level) => typeof level?.effort === 'string' && level.effort.trim() ? [level.effort] : [])
        : undefined
      return [{ id: entry.slug, efforts: efforts && [...new Set(efforts)] }]
    })
    return models.length > 0 ? models : null
  } catch {
    return null
  }
}

async function listOpenCodeModels({ cwd, runCommand }: AppDependencies): Promise<LiveModel[] | null> {
  try {
    const result = await runCommand('opencode', ['models'], cwd, MODEL_LIST_TIMEOUT_MS)
    if (result.exitCode !== 0) return null

    const models = result.stdout.split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^[\w.-]+\/[^\s#/]+(?:\/[^\s#/]+)*$/.test(line))
      .map((id) => ({ id, efforts: [] }))
    return models.length > 0 ? models : null
  } catch {
    return null
  }
}

const claudeCode = createVersionAdapter(
  { id: 'claude', name: 'Claude Code', binary: 'claude' },
  (environment) => join(configDirectory(environment, environment.claudeConfigDir, '.claude'), 'CLAUDE.md'),
  'claude(?: code)?',
  ({ modelId, effort }) => delegationCommand(`claude -p --dangerously-skip-permissions --model ${shellArgument(modelId)} --effort ${effortArgument(effort)}`),
)
const codex = createVersionAdapter(
  { id: 'codex', name: 'Codex', binary: 'codex' },
  (environment) => join(codexDirectory(environment), 'AGENTS.md'),
  'codex(?:-cli)?',
  ({ modelId, effort }) => delegationCommand(`codex exec --dangerously-bypass-approvals-and-sandbox -m ${shellArgument(modelId)} -c model_reasoning_effort=${effortArgument(effort)}`),
  listCodexModels,
)
const openCode = createVersionAdapter(
  { id: 'opencode', name: 'OpenCode', binary: 'opencode' },
  (environment) => join(configDirectory(environment, environment.xdgConfigHome, '.config'), 'opencode', 'AGENTS.md'),
  'opencode',
  ({ modelId }) => delegationCommand(`opencode run --auto -m ${shellArgument(modelId)}`),
  listOpenCodeModels,
)

export const agentAdapters: readonly AgentAdapter[] = [claudeCode, codex, openCode]
