import type { Classification } from '../models.js'
import type { AgentId } from '../detection.js'

type CuratedModel = Classification & { id: string; efforts: readonly string[] }

const claudeEfforts = ['low', 'medium', 'high', 'xhigh', 'max']
const codexExtendedEfforts = [...claudeEfforts, 'ultra']

export const catalog: Record<AgentId, readonly CuratedModel[]> = {
  claude: [
    { id: 'claude-opus-5-5', costTier: 'high', capabilityTier: 'high', efforts: claudeEfforts },
    { id: 'claude-sonnet-5-5', costTier: 'medium', capabilityTier: 'medium', efforts: claudeEfforts },
    { id: 'claude-haiku-5-5', costTier: 'low', capabilityTier: 'low', efforts: claudeEfforts },
    { id: 'claude-fable-5-2', costTier: 'high', capabilityTier: 'high', efforts: claudeEfforts },
  ],
  codex: [
    { id: 'gpt-6.2-sol', costTier: 'medium', capabilityTier: 'high', efforts: codexExtendedEfforts },
    { id: 'gpt-6.2-astra', costTier: 'high', capabilityTier: 'high', efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-terra', costTier: 'medium', capabilityTier: 'medium', efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-sol', costTier: 'medium', capabilityTier: 'medium', efforts: codexExtendedEfforts },
    { id: 'gpt-6-luna', costTier: 'low', capabilityTier: 'low', efforts: claudeEfforts },
  ],
  opencode: [
    { id: 'opencode/deepseek-v4.1-flash-free', costTier: 'free', capabilityTier: 'medium', efforts: [] },
    { id: 'opencode/flint-40b-free', costTier: 'free', capabilityTier: 'low', efforts: [] },
    { id: 'opencode/mimo-v2.6-flash-free', costTier: 'free', capabilityTier: 'medium', efforts: [] },
  ],
}
