import { useEffect, useState } from 'react'
import type { BindingAction, BindingPreview, OrchestratorBinding } from '../src/binding.js'
import { strings } from './strings.js'

const labels = strings.binding

function BindingControls({ agent: initialAgent }: { agent: OrchestratorBinding }) {
  const [agent, setAgent] = useState(initialAgent)
  const [preview, setPreview] = useState<(BindingPreview & { action: BindingAction }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = `/api/binding/${agent.id}`
  const install = agent.status === 'missing' ? labels.install : labels.update

  async function showPreview(action: BindingAction) {
    setBusy(true)
    setError('')
    setPreview(null)
    try {
      const response = await fetch(`${url}/preview?action=${action}`)
      if (!response.ok) throw new Error()
      const result: BindingPreview = await response.json()
      setPreview({ ...result, action })
    } catch {
      setError(labels.previewError)
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${url}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: preview.action, token: preview.token }),
      })
      if (response.status === 409) {
        setError(labels.conflict)
        return
      }
      if (!response.ok) throw new Error()
      setAgent(await response.json())
    } catch {
      setError(labels.confirmError)
    } finally {
      setPreview(null)
      setBusy(false)
    }
  }

  return (
    <div>
      <h3>{agent.name}</h3>
      <p role="status">{labels.status[agent.status]}</p>
      <p><code>{agent.path}</code></p>
      <div className="binding-actions">
        {agent.status !== 'installed' && (
          <button type="button" disabled={busy} onClick={() => void showPreview('install')}>
            {labels.preview} {install}
          </button>
        )}
        {agent.status !== 'missing' && (
          <button type="button" disabled={busy} onClick={() => void showPreview('remove')}>
            {labels.preview} {labels.remove}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          <h4>{labels.diff}</h4>
          {preview.createsFile && <p>{labels.createsFile}</p>}
          {preview.change ? (
            <>
              <p>{labels.offset(preview.change.offset)} {preview.change.encoding === 'hex' && labels.hex}</p>
              {preview.change.removed && (
                <><p>{labels.removed}</p><pre>{preview.change.removed}</pre></>
              )}
              {preview.change.added && (
                <><p>{labels.added}</p><pre>{preview.change.added}</pre></>
              )}
            </>
          ) : <p>{labels.noChanges}</p>}
          <div className="binding-actions">
            {preview.change && (
              <button type="button" disabled={busy} onClick={() => void confirm()}>
                {labels.confirm} {preview.action === 'remove' ? labels.remove : install}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setPreview(null)}>{labels.cancel}</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function OrchestratorBindings() {
  const [agents, setAgents] = useState<OrchestratorBinding[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    void fetch('/api/binding')
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const result: { agents: OrchestratorBinding[] } = await response.json()
        setAgents(result.agents)
      })
      .catch(() => setFailed(true))
  }, [])

  return (
    <section className="orchestrator-bindings" aria-labelledby="orchestrator-title">
      <h2 id="orchestrator-title">{labels.title}</h2>
      {failed && <p role="alert">{labels.loadError}</p>}
      {!failed && agents === null && <p role="status">{labels.loading}</p>}
      {agents?.length === 0 && <p>{labels.none}</p>}
      {agents?.map((agent) => <BindingControls key={agent.id} agent={agent} />)}
    </section>
  )
}
