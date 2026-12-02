import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppContext } from '../src/context.js'
import type { Detection } from '../src/detection.js'
import type { Model, Models } from '../src/models.js'
import type { Playbook } from '../src/playbook.js'
import { AgentModels } from './agent-models.js'
import { OrchestratorBindings } from './orchestrator-bindings.js'
import { PlaybookEditor } from './playbook-editor.js'
import { PresetPicker } from './preset-picker.js'
import { strings } from './strings.js'
import './style.css'

type ViewState = AppContext | { mode: 'loading' } | { mode: 'error' }
type DetectionState =
  | { status: 'loading' }
  | { status: 'success'; detection: Detection; inventory: Models | null }
  | { status: 'error' }

async function loadContext(): Promise<AppContext> {
  const response = await fetch('/api/context')
  if (!response.ok) {
    throw new Error(strings.error)
  }
  return response.json()
}

function AgentDetection({ onContinue, onRedetect }: { onContinue?: () => void; onRedetect: () => void }) {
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

  function updateModel(agentId: string, model: Model) {
    setState((current) => {
      if (current.status !== 'success' || !current.inventory) return current
      const agents = current.inventory.agents.map((agent) => agent.id === agentId
        ? { ...agent, models: agent.models.map((entry) => entry.id === model.id ? model : entry) }
        : agent)
      return { ...current, inventory: { agents } }
    })
  }

  return (
    <section className="detection" aria-labelledby="detection-title">
      <h2 id="detection-title">{strings.detectionTitle}</h2>
      <div aria-live="polite">
        {state.status === 'loading' && <p>{strings.detecting}</p>}
        {state.status === 'error' && <p>{strings.detectionError}</p>}
        {state.status === 'success' && (
          <table>
            <thead>
              <tr>
                <th scope="col">{strings.agent}</th>
                <th scope="col">{strings.status}</th>
                <th scope="col">{strings.version}</th>
              </tr>
            </thead>
            <tbody>
              {state.detection.agents.map((agent) => (
                <tr key={agent.id}>
                  <th scope="row">{agent.name}</th>
                  <td>{agent.installed ? strings.installed : strings.notInstalled}</td>
                  <td>{agent.version ?? (agent.installed ? strings.unknownVersion : strings.noVersion)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <button type="button" disabled={state.status === 'loading'} onClick={() => void detect('POST')}>
        {strings.detectAgain}
      </button>
      {onContinue && state.status === 'success' && (
        <button type="button" onClick={onContinue}>{strings.viewPresets}</button>
      )}
      {state.status === 'success' && (
        <div className="models">
          {state.inventory === null && <p role="alert">{strings.modelsError}</p>}
          {state.inventory?.agents.map(({ id, models }) => (
            <AgentModels
              key={id}
              agentId={id}
              agentName={state.detection.agents.find((agent) => agent.id === id)?.name ?? id}
              models={models}
              onSave={(model) => updateModel(id, model)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function App({ context }: { context: ViewState }) {
  const [view, setView] = useState<'loading' | 'detection' | 'presets' | 'playbook'>('loading')
  const [editor, setEditor] = useState<{ revision: number; scope: 'project' | 'global'; initialPlaybook?: Playbook } | null>(null)
  const [bindingRevision, setBindingRevision] = useState(0)
  const refreshBindings = useCallback(() => setBindingRevision((revision) => revision + 1), [])

  useEffect(() => {
    if (context.mode !== 'global' && context.mode !== 'project') return
    const scope = context.mode
    const controller = new AbortController()
    function startEditor() {
      if (controller.signal.aborted) return
      setEditor({ revision: 0, scope })
      setView('playbook')
    }
    async function start() {
      const response = await fetch('/api/playbook/global/status', { signal: controller.signal })
      if (!response.ok) throw new Error(strings.playbookLoadError.global)
      const status: { exists: boolean } = await response.json()
      if (status.exists) startEditor()
      else if (!controller.signal.aborted) setView('detection')
    }
    void start().catch(startEditor)
    return () => controller.abort()
  }, [context.mode])

  function openEditor(scope: 'project' | 'global', initialPlaybook?: Playbook) {
    setEditor((previous) => ({ revision: (previous?.revision ?? 0) + 1, scope, initialPlaybook }))
    setView('playbook')
  }

  function switchEditor(scope: 'project' | 'global') {
    if (editor?.scope === scope) setView('playbook')
    else openEditor(scope)
  }

  return (
    <main>
      <h1>{strings.title}</h1>
      <section aria-live="polite">
        {context.mode === 'loading' && <p>{strings.loading}</p>}
        {context.mode === 'error' && <p>{strings.error}</p>}
        {context.mode === 'global' && <h2>{strings.globalMode}</h2>}
        {context.mode === 'project' && (
          <>
            <h2>{strings.projectMode}</h2>
            <dl>
              <dt>{strings.repositoryRoot}</dt>
              <dd>
                <code>{context.projectPath}</code>
              </dd>
            </dl>
          </>
        )}
      </section>
      {editor && (
        <nav className="app-navigation" aria-label={strings.navigation}>
          <button type="button" aria-pressed={view === 'detection'} onClick={() => setView('detection')}>
            {strings.detectionTitle}
          </button>
          <button type="button" aria-pressed={view === 'presets'} onClick={() => setView('presets')}>
            {strings.presets}
          </button>
          {context.mode === 'project' && (
            <button type="button" aria-pressed={view === 'playbook' && editor.scope === 'project'} onClick={() => switchEditor('project')}>
              {strings.playbookProject}
            </button>
          )}
          <button type="button" aria-pressed={view === 'playbook' && editor.scope === 'global'} onClick={() => switchEditor('global')}>
            {strings.playbookGlobal}
          </button>
        </nav>
      )}
      {view === 'loading' && (context.mode === 'global' || context.mode === 'project') && <p role="status">{strings.loadingPlaybook}</p>}
      {view === 'detection' && (
        <AgentDetection onContinue={editor ? undefined : () => setView('presets')} onRedetect={refreshBindings} />
      )}
      {view === 'presets' && (
        <PresetPicker
          onSelect={(playbook) => openEditor(editor?.scope ?? (context.mode === 'project' ? 'project' : 'global'), playbook)}
          onBack={editor ? undefined : () => setView('detection')}
        />
      )}
      {editor && (
        <PlaybookEditor key={`playbook-${editor.revision}`} active={view === 'playbook'} scope={editor.scope} initialPlaybook={editor.initialPlaybook} />
      )}
      <OrchestratorBindings key={`bindings-${bindingRevision}`} />
    </main>
  )
}

document.title = strings.title
const root = createRoot(document.getElementById('root')!)
root.render(<App context={{ mode: 'loading' }} />)
void loadContext().then(
  (context) => root.render(<App context={context} />),
  () => root.render(<App context={{ mode: 'error' }} />),
)
