import type { Classification } from '../models.js'
import type { AgentId } from '../detection.js'

type CuratedModel = Classification & { id: string; efforts: readonly string[] }

const claudeEfforts = ['low', 'medium', 'high', 'xhigh', 'max']
const codexExtendedEfforts = [...claudeEfforts, 'ultra']

export const catalog: Record<AgentId, readonly CuratedModel[]> = {
  claude: [
    { id: 'claude-opus-5-5', costTier: 'high', capabilityTier: 5, efforts: claudeEfforts },
    { id: 'claude-sonnet-5-5', costTier: 'medium', capabilityTier: 3, efforts: claudeEfforts },
    { id: 'claude-haiku-5-5', costTier: 'low', capabilityTier: 2, efforts: claudeEfforts },
    { id: 'claude-fable-5-2', costTier: 'high', capabilityTier: 5, efforts: claudeEfforts },
  ],
  codex: [
    { id: 'gpt-6.2-sol', costTier: 'medium', capabilityTier: 4, efforts: codexExtendedEfforts },
    { id: 'gpt-6.2-astra', costTier: 'high', capabilityTier: 5, efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-terra', costTier: 'medium', capabilityTier: 3, efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-sol', costTier: 'medium', capabilityTier: 3, efforts: codexExtendedEfforts },
    { id: 'gpt-6-luna', costTier: 'low', capabilityTier: 3, efforts: claudeEfforts },
  ],
  opencode: [
    { id: 'opencode/deepseek-v4.1-flash-free', costTier: 'free', capabilityTier: 2, efforts: [] },
    { id: 'opencode/flint-40b-free', costTier: 'free', capabilityTier: 1, efforts: [] },
    { id: 'opencode/mimo-v2.6-flash-free', costTier: 'free', capabilityTier: 2, efforts: [] },
  ],
}
