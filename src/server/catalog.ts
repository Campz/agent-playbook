import type { Model } from '../models.js'
import type { AgentId } from '../detection.js'

const claudeEfforts = ['low', 'medium', 'high', 'xhigh', 'max']
const codexExtendedEfforts = [...claudeEfforts, 'ultra']

export const catalog: Record<AgentId, readonly Model[]> = {
  claude: [
    { id: 'claude-opus-5-5', efforts: claudeEfforts },
    { id: 'claude-sonnet-5-5', efforts: claudeEfforts },
    { id: 'claude-haiku-5-5', efforts: claudeEfforts },
    { id: 'claude-fable-5-2', efforts: claudeEfforts },
  ],
  codex: [
    { id: 'gpt-6.2-sol', efforts: codexExtendedEfforts },
    { id: 'gpt-6.2-astra', efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-terra', efforts: codexExtendedEfforts },
    { id: 'gpt-6.1-sol', efforts: codexExtendedEfforts },
    { id: 'gpt-6-luna', efforts: claudeEfforts },
  ],
  opencode: [
    { id: 'opencode/deepseek-v4.1-flash-free', efforts: [] },
    { id: 'opencode/flint-40b-free', efforts: [] },
    { id: 'opencode/mimo-v2.6-flash-free', efforts: [] },
  ],
}
