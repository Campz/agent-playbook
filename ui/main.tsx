import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppContext } from '../src/context.js'
import type { Detection } from '../src/detection.js'
import type { Model, Models } from '../src/models.js'
import { AgentModels } from './agent-models.js'
import { PlaybookEditor } from './playbook-editor.js'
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

function AgentDetection() {
  const [state, setState] = useState<DetectionState>({ status: 'loading' })
  const detect = useCallback(async (method: 'GET' | 'POST') => {
    setState({ status: 'loading' })
    try {
      const response = await fetch('/api/detection', { method })
      if (!response.ok) throw new Error(strings.detectionError)
      const detection: Detection = await response.json()
      const inventory = await fetch('/api/models')
        .then((result) => result.ok ? result.json() : null)
        .catch(() => null)
      setState({ status: 'success', detection, inventory })
    } catch {
      setState({ status: 'error' })
    }
  }, [])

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
  const [view, setView] = useState<'detection' | 'playbook'>('detection')
  const [editorOpened, setEditorOpened] = useState(false)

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
      <nav className="app-navigation" aria-label={strings.navigation}>
        <button type="button" aria-pressed={view === 'detection'} onClick={() => setView('detection')}>
          {strings.detectionTitle}
        </button>
        <button type="button" aria-pressed={view === 'playbook'} onClick={() => {
          setEditorOpened(true)
          setView('playbook')
        }}>
          {strings.playbookGlobal}
        </button>
      </nav>
      <div hidden={view !== 'detection'}><AgentDetection /></div>
      {editorOpened && <PlaybookEditor active={view === 'playbook'} />}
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
