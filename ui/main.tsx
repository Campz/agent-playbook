import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createRoot } from 'react-dom/client'
import type { AppContext, RecentProject } from '../src/context.js'
import { AgentsPanel } from './agent-models.js'
import { FolderBrowser } from './folder-browser.js'
import { OrchestratorPanel } from './orchestrator-bindings.js'
import { PlaybookEditor } from './playbook-editor.js'
import { PresetLibrary } from './preset-library.js'
import { strings } from './strings.js'
import './style.css'

type ViewState = AppContext | { mode: 'loading' } | { mode: 'error' }
type Tab = 'agents' | 'playbook' | 'orchestrator'
type EditorScope = 'project' | 'global'

const tabs: Tab[] = ['agents', 'playbook', 'orchestrator']

async function loadContext(): Promise<AppContext> {
  const response = await fetch('/api/context')
  if (!response.ok) {
    throw new Error(strings.error)
  }
  return response.json()
}

/** WAI-ARIA tabs: arrows/Home/End move between tabs, only the selected tab is in the tab order. */
function TabList<T extends string>({ items, current, label, labels, idPrefix, className, onSelect }: {
  items: T[]
  current: T | undefined
  label: string
  labels: Record<T, string>
  idPrefix: string
  className: string
  onSelect: (item: T) => void
}) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.indexOf(current ?? items[0])
    const next = event.key === 'ArrowRight' ? (index + 1) % items.length
      : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length
        : event.key === 'Home' ? 0
          : event.key === 'End' ? items.length - 1
            : -1
    if (next < 0) return
    event.preventDefault()
    onSelect(items[next])
    refs.current[items[next]]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className={className} onKeyDown={onKeyDown}>
      {items.map((item) => (
        <button
          key={item}
          ref={(element) => { refs.current[item] = element }}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${item}`}
          aria-selected={item === current}
          aria-controls={`${idPrefix}-panel-${item}`}
          tabIndex={item === (current ?? items[0]) ? 0 : -1}
          onClick={() => onSelect(item)}
        >
          {labels[item]}
        </button>
      ))}
    </div>
  )
}

function Workspace({ context }: { context: AppContext }) {
  const [tab, setTab] = useState<Tab | 'loading'>('loading')
  const [editor, setEditor] = useState<{ revision: number; scope: EditorScope } | null>(null)
  const [orchestratorRevision, setOrchestratorRevision] = useState(0)
  const refreshBindings = useCallback(() => setOrchestratorRevision((revision) => revision + 1), [])

  useEffect(() => {
    const scope = context.mode
    const controller = new AbortController()
    function startEditor() {
      if (controller.signal.aborted) return
      setEditor({ revision: 0, scope })
      setTab('playbook')
    }
    async function start() {
      const response = await fetch('/api/playbook/global/status', { signal: controller.signal })
      if (!response.ok) throw new Error(strings.playbookLoadError.global)
      const status: { exists: boolean } = await response.json()
      if (status.exists) startEditor()
      else if (!controller.signal.aborted) setTab('agents')
    }
    void start().catch(startEditor)
    return () => controller.abort()
  }, [context.mode])

  function openEditor(scope: EditorScope) {
    setEditor((previous) => ({ revision: (previous?.revision ?? 0) + 1, scope }))
    setTab('playbook')
  }

  function selectTab(next: Tab) {
    if (next === 'playbook' && !editor) openEditor(context.mode)
    else setTab(next)
    if (next === 'orchestrator' && tab !== 'orchestrator') refreshBindings()
  }

  function switchEditor(scope: EditorScope) {
    if (editor?.scope !== scope) openEditor(scope)
  }

  if (tab === 'loading') return <p role="status" className="muted page-status">{strings.loadingPlaybook}</p>

  const panelProps = (item: Tab) => ({
    role: 'tabpanel',
    id: `main-panel-${item}`,
    'aria-labelledby': `main-tab-${item}`,
    hidden: tab !== item,
    className: 'tab-panel',
  })

  return (
    <>
      <TabList
        items={tabs}
        current={tab}
        label={strings.tabs.label}
        labels={{ agents: strings.tabs.agents, playbook: strings.tabs.playbook, orchestrator: strings.tabs.orchestrator }}
        idPrefix="main"
        className="tabs"
        onSelect={selectTab}
      />
      <div {...panelProps('agents')}>
        <AgentsPanel onContinue={editor ? undefined : () => openEditor(context.mode)} onRedetect={refreshBindings} />
      </div>
      <div {...panelProps('playbook')}>
        {editor && context.mode === 'project' && (
          <TabList
            items={['project', 'global'] as EditorScope[]}
            current={editor.scope}
            label={strings.playbookViews}
            labels={{ project: strings.playbookProject, global: strings.presets.title }}
            idPrefix="playbook"
            className="segmented"
            onSelect={switchEditor}
          />
        )}
        {editor?.scope === 'project' && (
          <div role="tabpanel" id="playbook-panel-project" aria-labelledby="playbook-tab-project">
            <PlaybookEditor key={`playbook-${editor.revision}`} active={tab === 'playbook'} scope="project" />
          </div>
        )}
        {editor?.scope === 'global' && (
          <div role={context.mode === 'project' ? 'tabpanel' : undefined} id="playbook-panel-global" aria-labelledby={context.mode === 'project' ? 'playbook-tab-global' : undefined}>
            <PresetLibrary key={`presets-${editor.revision}`} active={tab === 'playbook'} />
          </div>
        )}
      </div>
      <div {...panelProps('orchestrator')}>
        {tab === 'orchestrator' && <OrchestratorPanel key={orchestratorRevision} />}
      </div>
    </>
  )
}

function App() {
  const [context, setContext] = useState<ViewState>({ mode: 'loading' })
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [recentError, setRecentError] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [switchError, setSwitchError] = useState<string>()
  const [browsing, setBrowsing] = useState(false)
  const active = context.mode === 'global' || context.mode === 'project'
  const selectedPath = context.mode === 'project' ? context.projectPath : ''

  const refreshRecent = useCallback(async () => {
    try {
      const response = await fetch('/api/projects/recent')
      if (!response.ok) throw new Error(strings.recentProjectsError)
      setRecent(await response.json())
      setRecentError(false)
    } catch {
      setRecentError(true)
    }
  }, [])

  useEffect(() => {
    void loadContext().then(setContext, () => setContext({ mode: 'error' }))
  }, [])

  useEffect(() => {
    if (active) void refreshRecent()
  }, [active, refreshRecent])

  async function switchContext(path: string) {
    setSwitching(true)
    setSwitchError(undefined)
    try {
      const next: AppContext = path ? { mode: 'project', projectPath: path } : { mode: 'global' }
      const response = await fetch('/api/context', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      if (!response.ok) {
        const failure: { error?: string } | null = await response.json().catch(() => null)
        setSwitchError(failure?.error === 'project_unavailable' ? strings.projectUnavailableError : strings.switchProjectError)
        return
      }
      setContext(await response.json())
    } catch {
      setSwitchError(strings.switchProjectError)
    } finally {
      await refreshRecent()
      setSwitching(false)
    }
  }

  function opened(next: AppContext) {
    setBrowsing(false)
    setSwitchError(undefined)
    setContext(next)
    void refreshRecent()
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <h1 className="brand"><span className="brand-mark" aria-hidden="true" />{strings.title}</h1>
          {active && (
            <div className="context">
              <label className="inline-field">
                <span>{strings.recentProjects}</span>
                <select value={selectedPath} disabled={switching} aria-describedby="context-mode" onChange={(event) => void switchContext(event.target.value)}>
                  <option value="">{strings.contextPresets}</option>
                  {selectedPath && !recent.some(({ path }) => path === selectedPath) && (
                    <option value={selectedPath}>{selectedPath}</option>
                  )}
                  {recent.map(({ path, name, available }) => (
                    <option key={path} value={path} title={path} disabled={!available}>
                      {available ? name : strings.projectUnavailable(name)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn context-open" disabled={switching} onClick={() => setBrowsing(true)}>
                {strings.openProject}
              </button>
            </div>
          )}
        </div>
        <div className="app-header-inner context-line" id="context-mode" aria-live="polite">
          {context.mode === 'loading' && <span>{strings.loading}</span>}
          {context.mode === 'error' && <span role="alert">{strings.error}</span>}
          {context.mode === 'global' && <span className="badge">{strings.globalMode}</span>}
          {context.mode === 'project' && (
            <>
              <span className="badge badge-accent">{strings.projectMode}</span>
              <span className="visually-hidden">{strings.repositoryRoot}: </span>
              <code title={context.projectPath}>{context.projectPath}</code>
            </>
          )}
        </div>
      </header>
      <main>
        {recentError && <p role="alert" className="alert">{strings.recentProjectsError}</p>}
        {switchError && <p role="alert" className="alert">{switchError}</p>}
        <FolderBrowser open={browsing} onClose={() => setBrowsing(false)} onOpened={opened} />
        {active && <div inert={switching}><Workspace key={selectedPath} context={context} /></div>}
      </main>
    </>
  )
}

document.title = strings.title
const root = createRoot(document.getElementById('root')!)
root.render(<App />)
