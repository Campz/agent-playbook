import { useCallback, useEffect, useState } from 'react'
import type { Detection } from '../src/detection.js'
import type { Model, Models } from '../src/models.js'
import { strings } from './strings.js'

type DetectionState =
  | { status: 'loading' }
  | { status: 'success'; detection: Detection; inventory: Models | null }
  | { status: 'error' }

export function AgentModels({ agentId, models }: { agentId: string; models: Model[] }) {
  if (models.length === 0) return <p className="muted agent-models-empty">{strings.noModels}</p>
  return (
    <table className="model-table" aria-label={`${strings.model} · ${agentId}`}>
      <thead>
        <tr>
          <th scope="col">{strings.model}</th>
          <th scope="col">{strings.efforts}</th>
        </tr>
      </thead>
      <tbody>
        {models.map((model) => (
          <tr key={model.id}>
            <th scope="row"><code>{model.id}</code></th>
            <td>
              {model.efforts.length
                ? <span className="chips">{model.efforts.map((effort) => <span key={effort} className="chip">{effort}</span>)}</span>
                : <span className="muted">{strings.noEfforts}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AgentsPanel({ onContinue, onRedetect }: { onContinue?: () => void; onRedetect: () => void }) {
  const [state, setState] = useState<DetectionState>({ status: 'loading' })
  const detect = useCallback(async (method: 'GET' | 'POST') => {
    setState({ status: 'loading' })
    try {
      const response = await fetch('/api/detection', { method })
      if (!response.ok) throw new Error(strings.detectionError)
      const detection: Detection = await response.json()
      if (method === 'POST') onRedetect()
      const inventory = await fetch('/api/models')
        .then((result) => result.ok ? result.json() : null)
        .catch(() => null)
      setState({ status: 'success', detection, inventory })
    } catch {
      setState({ status: 'error' })
    }
  }, [onRedetect])

  useEffect(() => {
    void detect('GET')
  }, [detect])

  const agents = state.status === 'success' ? state.detection.agents : []
  const installed = agents.filter(({ installed }) => installed)
  const missing = agents.filter(({ installed }) => !installed)

  return (
    <section className="panel" aria-labelledby="detection-title">
      <header className="panel-head">
        <div>
          <h2 id="detection-title">{strings.detectionTitle}</h2>
          <p className="muted">{onContinue ? strings.firstRunHint : strings.detectionIntro}</p>
        </div>
        <div className="actions">
          <button type="button" className="btn" disabled={state.status === 'loading'} onClick={() => void detect('POST')}>
            {strings.detectAgain}
          </button>
          {onContinue && state.status === 'success' && (
            <button type="button" className="btn btn-primary" onClick={onContinue}>{strings.continue}</button>
          )}
        </div>
      </header>
      <div aria-live="polite">
        {state.status === 'loading' && <p role="status" className="muted">{strings.detecting}</p>}
        {state.status === 'error' && <p role="alert" className="alert">{strings.detectionError}</p>}
        {state.status === 'success' && (
          <>
            {state.inventory === null && <p role="alert" className="alert">{strings.modelsError}</p>}
            {installed.length === 0 && <p className="empty">{strings.noAgentsDetected}</p>}
            {installed.length > 0 && (
              <ul className="agent-list">
                {installed.map((agent) => {
                  const inventory = state.inventory?.agents.find(({ id }) => id === agent.id)
                  const models = inventory?.models
                  return (
                    <li key={agent.id}>
                      <details className="agent-row">
                        <summary>
                          <span className="agent-name">{agent.name}</span>
                          <span className="agent-version">
                            <span className="visually-hidden">{strings.version}: </span>
                            {agent.version ?? strings.unknownVersion}
                          </span>
                          <span className="badge badge-ok">{strings.installed}</span>
                          {models && <span className="agent-count muted">{strings.modelCount(models.length)}</span>}
                          <span className="chevron" aria-hidden="true" />
                          {inventory?.liveListing === 'failed' && (
                            <span className="alert alert-warn agent-listing-warning">{strings.liveListingFailed}</span>
                          )}
                        </summary>
                        <div className="agent-models">
                          {models ? <AgentModels agentId={agent.name} models={models} /> : <p className="muted">{strings.modelsError}</p>}
                        </div>
                      </details>
                    </li>
                  )
                })}
              </ul>
            )}
            {missing.length > 0 && (
              <p className="muted small">{strings.notDetected(missing.map(({ name }) => name).join(', '))}</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
