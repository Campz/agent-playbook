import { useEffect, useState } from 'react'
import type { BindingAction, BindingPreview, BindingStatus, OrchestratorBinding } from '../src/binding.js'
import { strings } from './strings.js'

const labels = strings.binding
type Verb = 'install' | 'update' | 'remove'

const statusBadge: Record<BindingStatus, string> = {
  installed: 'badge badge-ok',
  missing: 'badge',
  outdated: 'badge badge-warn',
}

function installVerb(status: BindingStatus): Verb {
  return status === 'missing' ? 'install' : 'update'
}

function DiffLines({ text, sign }: { text: string; sign: '-' | '+' }) {
  const lines = text.replace(/\n$/, '').split('\n')
  return (
    <pre className={sign === '-' ? 'diff diff-removed' : 'diff diff-added'} tabIndex={0}>
      {lines.map((line, index) => <span key={index} className="diff-line" data-sign={sign}>{line}{'\n'}</span>)}
    </pre>
  )
}

function DiffPreview({ preview }: { preview: BindingPreview }) {
  return (
    <div className="diff-preview">
      <p className="small muted">
        {labels.diff}
        {preview.createsFile && <> · {labels.createsFile}</>}
        {preview.change && <> · {labels.offset(preview.change.offset)}</>}
        {preview.change?.encoding === 'hex' && <> {labels.hex}</>}
      </p>
      {preview.change ? (
        <>
          {preview.change.removed && <><p className="visually-hidden">{labels.removed}</p><DiffLines text={preview.change.removed} sign="-" /></>}
          {preview.change.added && <><p className="visually-hidden">{labels.added}</p><DiffLines text={preview.change.added} sign="+" /></>}
        </>
      ) : <p>{labels.noChanges}</p>}
    </div>
  )
}

/** Install/update/remove for one agente, always through a preview and a confirmation. */
function BindingControls({ agent, actions, compact, onChanged }: {
  agent: OrchestratorBinding
  actions: BindingAction[]
  compact?: boolean
  onChanged: (agent: OrchestratorBinding) => void
}) {
  const [preview, setPreview] = useState<(BindingPreview & { action: BindingAction }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const url = `/api/binding/${agent.id}`
  const verbFor = (action: BindingAction): Verb => action === 'remove' ? 'remove' : installVerb(agent.status)

  useEffect(() => {
    setPreview(null)
    setError('')
  }, [agent.id])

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
      onChanged(await response.json())
    } catch {
      setError(labels.confirmError)
    } finally {
      setPreview(null)
      setBusy(false)
    }
  }

  const available = actions.filter((action) => action === 'install' ? agent.status !== 'installed' : agent.status !== 'missing')

  return (
    <div className={compact ? 'binding binding-compact' : 'binding'}>
      <div className="binding-head">
        <div className="binding-title">
          {compact && <strong>{agent.name}</strong>}
          <span className={statusBadge[agent.status]} role="status">{labels.status[agent.status]}</span>
          {!compact && <span className="muted small">{labels.statusHint[agent.status]}</span>}
        </div>
        <div className="actions">
          {available.map((action) => (
            <button
              key={action}
              type="button"
              className={action === 'install' && !compact ? 'btn btn-primary' : 'btn'}
              disabled={busy}
              aria-expanded={preview?.action === action}
              onClick={() => void showPreview(action)}
            >
              {labels.action[verbFor(action)]}…
            </button>
          ))}
        </div>
      </div>
      {!compact && (
        <p className="small muted binding-path">{labels.file}: <code>{agent.path}</code></p>
      )}
      {error && <p role="alert" className="alert">{error}</p>}
      {preview && (
        <div className="binding-preview" role="region" aria-label={labels.previewTitle[verbFor(preview.action)]}>
          <h4>{labels.previewTitle[verbFor(preview.action)]}{compact && <> · {agent.name}</>}</h4>
          {compact && <p className="small muted"><code>{agent.path}</code></p>}
          <DiffPreview preview={preview} />
          <div className="actions">
            {preview.change && (
              <button
                type="button"
                className={preview.action === 'remove' ? 'btn btn-danger' : 'btn btn-primary'}
                disabled={busy}
                onClick={() => void confirm()}
              >
                {labels.confirmAction[verbFor(preview.action)]}
              </button>
            )}
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setPreview(null)}>{labels.cancel}</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function OrchestratorPanel() {
  const [agents, setAgents] = useState<OrchestratorBinding[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/binding', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const result: { agents: OrchestratorBinding[] } = await response.json()
        setAgents(result.agents)
        const current = result.agents.find(({ status }) => status !== 'missing') ?? result.agents[0]
        setSelectedId(current?.id)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [])

  function changed(updated: OrchestratorBinding) {
    setAgents((current) => current?.map((agent) => agent.id === updated.id ? updated : agent) ?? null)
  }

  const selected = agents?.find(({ id }) => id === selectedId)
  const withBlock = agents?.filter(({ id, status }) => id !== selectedId && status !== 'missing') ?? []
  const withoutBlock = agents?.filter(({ id, status }) => id !== selectedId && status === 'missing') ?? []

  return (
    <section className="panel" aria-labelledby="orchestrator-title">
      <header className="panel-head">
        <div>
          <h2 id="orchestrator-title">{labels.title}</h2>
          <p className="muted">{labels.intro}</p>
        </div>
      </header>
      {failed && <p role="alert" className="alert">{labels.loadError}</p>}
      {!failed && agents === null && <p role="status" className="muted">{labels.loading}</p>}
      {agents?.length === 0 && <p className="empty">{labels.none}</p>}
      {agents && agents.length > 0 && (
        <div className="orchestrator">
          <fieldset className="agent-picker">
            <legend>{labels.choose}</legend>
            {agents.map((agent) => (
              <label key={agent.id} className="agent-option">
                <input
                  type="radio"
                  name="orchestrator"
                  value={agent.id}
                  checked={agent.id === selectedId}
                  onChange={() => setSelectedId(agent.id)}
                />
                <span className="agent-option-name">{agent.name}</span>
                <span className={statusBadge[agent.status]}>{labels.status[agent.status]}</span>
              </label>
            ))}
          </fieldset>

          {selected && (
            <div className="card">
              <h3>{selected.name}</h3>
              <BindingControls agent={selected} actions={['install', 'remove']} onChanged={changed} />
            </div>
          )}

          {withBlock.length > 0 && (
            <div className="callout" role="note">
              <h3>{labels.previous}</h3>
              <p className="small muted">{labels.previousHint}</p>
              {withBlock.map((agent) => (
                <BindingControls key={agent.id} agent={agent} actions={['remove']} compact onChanged={changed} />
              ))}
            </div>
          )}

          {withoutBlock.length > 0 && (
            <details className="disclosure">
              <summary>{labels.others}</summary>
              <p className="small muted">{labels.othersHint}</p>
              {withoutBlock.map((agent) => (
                <BindingControls key={agent.id} agent={agent} actions={['install']} compact onChanged={changed} />
              ))}
            </details>
          )}
        </div>
      )}
    </section>
  )
}
