import type { Model } from '../src/models.js'
import { strings } from './strings.js'

export function AgentModels({ agentId, agentName, models }: {
  agentId: string
  agentName: string
  models: Model[]
}) {
  return (
    <section className="agent-models" aria-labelledby={`models-${agentId}`}>
      <h3 id={`models-${agentId}`}>{agentName}</h3>
      <ul className="model-list">
        {models.map((model) => (
          <li key={model.id}>
            <strong><code>{model.id}</code></strong>
            <dl className="model-attributes">
              <div>
                <dt>{strings.efforts}</dt>
                <dd>{model.efforts.length ? model.efforts.join(', ') : strings.noEfforts}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  )
}
