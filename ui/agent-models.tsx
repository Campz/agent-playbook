import { useState } from 'react'
import type { FormEvent } from 'react'
import { capabilityTiers, costTiers } from '../src/models.js'
import type { Model } from '../src/models.js'
import { strings } from './strings.js'

function ClassificationForm({ agentId, model, onSave }: {
  agentId: string
  model: Model
  onSave: (model: Model) => void
}) {
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setStatus('saving')
    try {
      const response = await fetch('/api/classifications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          modelId: model.id,
          costTier: values.get('costTier'),
          capabilityTier: values.get('capabilityTier'),
        }),
      })
      if (!response.ok) throw new Error(strings.classificationError)
      onSave(await response.json())
    } catch {
      setStatus('error')
    }
  }

  return (
    <details>
      <summary>{strings.classify}</summary>
      <form className="classification-form" onSubmit={(event) => void save(event)}>
        <label>
          {strings.costTier}
          <select name="costTier" required defaultValue="" disabled={status === 'saving'}>
            <option value="" disabled>{strings.selectTier}</option>
            {costTiers.map((tier) => <option key={tier} value={tier}>{strings.tiers[tier]}</option>)}
          </select>
        </label>
        <label>
          {strings.capabilityTier}
          <select name="capabilityTier" required defaultValue="" disabled={status === 'saving'}>
            <option value="" disabled>{strings.selectTier}</option>
            {capabilityTiers.map((tier) => <option key={tier} value={tier}>{strings.tiers[tier]}</option>)}
          </select>
        </label>
        <button type="submit" disabled={status === 'saving'}>
          {status === 'saving' ? strings.savingClassification : strings.saveClassification}
        </button>
      </form>
      {status === 'error' && <p role="alert">{strings.classificationError}</p>}
    </details>
  )
}

export function AgentModels({ agentId, agentName, models, onSave }: {
  agentId: string
  agentName: string
  models: Model[]
  onSave: (model: Model) => void
}) {
  return (
    <section className="agent-models" aria-labelledby={`models-${agentId}`}>
      <h3 id={`models-${agentId}`}>{agentName}</h3>
      <ul className="model-list">
        {models.map((model) => (
          <li key={model.id} className={model.classification === 'unclassified' ? 'unclassified' : undefined}>
            <strong><code>{model.id}</code></strong>
            <dl className="model-attributes">
              {model.classification === 'unclassified' ? (
                <div><dt>{strings.classification}</dt><dd>{strings.unclassified}</dd></div>
              ) : (
                <>
                  <div><dt>{strings.costTier}</dt><dd>{strings.tiers[model.costTier]}</dd></div>
                  <div><dt>{strings.capabilityTier}</dt><dd>{strings.tiers[model.capabilityTier]}</dd></div>
                </>
              )}
              <div>
                <dt>{strings.efforts}</dt>
                <dd>{model.efforts.length ? model.efforts.join(', ') : strings.noEfforts}</dd>
              </div>
            </dl>
            {model.classification === 'unclassified' && (
              <ClassificationForm agentId={agentId} model={model} onSave={onSave} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
