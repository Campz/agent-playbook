import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DetectedAgent } from '../detection.js'
import type { AppDependencies } from './app.js'

type DetectionEnvironment = Pick<AppDependencies, 'cwd' | 'runCommand'>

export type AgentId = 'claude' | 'codex' | 'opencode'
type LiveModel = { id: string; efforts?: string[] }

type AgentIdentity = {
  id: AgentId
  name: string
  binary: string
}

interface AgentAdapter extends AgentIdentity {
  detect(environment: DetectionEnvironment): Promise<DetectedAgent>
  listModels?(environment: AppDependencies): Promise<LiveModel[]>
}

const VERSION_TIMEOUT_MS = 5_000
const version = String.raw`v?(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)(?=\s|$)`

function createVersionAdapter(
  identity: AgentIdentity,
  prefix: string,
  listModels?: AgentAdapter['listModels'],
): AgentAdapter {
  const versionPattern = new RegExp(`^\\s*(?:${prefix}\\s+)?${version}`, 'im')
  const { id, name, binary } = identity

  return {
    ...identity,
    listModels,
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

async function listCodexModels({ home }: AppDependencies): Promise<LiveModel[]> {
  try {
    const cache: { models?: unknown } | null = JSON.parse(
      await readFile(join(home, '.codex', 'models_cache.json'), 'utf8'),
    )
    if (!Array.isArray(cache?.models)) return []

    return cache.models.flatMap((entry): LiveModel[] => {
      if (typeof entry?.slug !== 'string' || !entry.slug.trim() || entry.visibility === 'hide') return []

      const levels: unknown = entry.supported_reasoning_levels
      const efforts = Array.isArray(levels)
        ? levels.flatMap((level) => typeof level?.effort === 'string' && level.effort.trim() ? [level.effort] : [])
        : undefined
      return [{ id: entry.slug, efforts: efforts && [...new Set(efforts)] }]
    })
  } catch {
    return []
  }
}

async function listOpenCodeModels({ cwd, runCommand }: AppDependencies): Promise<LiveModel[]> {
  try {
    const result = await runCommand('opencode', ['models'], cwd, VERSION_TIMEOUT_MS)
    if (result.exitCode !== 0) return []

    return result.stdout.split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^[\w.-]+\/[^\s#/]+(?:\/[^\s#/]+)*$/.test(line))
      .map((id) => ({ id, efforts: [] }))
  } catch {
    return []
  }
}

const claudeCode = createVersionAdapter(
  { id: 'claude', name: 'Claude Code', binary: 'claude' },
  'claude(?: code)?',
)
const codex = createVersionAdapter(
  { id: 'codex', name: 'Codex', binary: 'codex' },
  'codex(?:-cli)?',
  listCodexModels,
)
const openCode = createVersionAdapter(
  { id: 'opencode', name: 'OpenCode', binary: 'opencode' },
  'opencode',
  listOpenCodeModels,
)

export const agentAdapters: readonly AgentAdapter[] = [claudeCode, codex, openCode]
