import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Detection, DetectedAgent } from '../src/detection.js'
import type { Models } from '../src/models.js'
import type { Playbook, PlaybookError, PlaybookIssue, Role } from '../src/playbook.js'
import { invalidAssignmentReason } from '../src/playbook-validation.js'
import { strings } from './strings.js'

type DraftRole = Omit<Role, 'assignment'> & { assignment?: Partial<NonNullable<Role['assignment']>> }
type Inventory = { agents: DetectedAgent[]; models: Models }
const endpoint = '/api/playbook/global'

function IssueList({ issues }: { issues: PlaybookIssue[] }) {
  return issues.length > 0 && (
    <ul className="playbook-issues" role="alert">
      {issues.map(({ message, roleIndex }, index) => (
        <li key={index}>{roleIndex === undefined ? message : strings.roleIssue(roleIndex + 1, message)}</li>
      ))}
    </ul>
  )
}

type PreviewResult = { markdown: string } | { issues: PlaybookIssue[] } | { error: true }

function MarkdownPreview({ roles, active }: { roles: DraftRole[]; active: boolean }) {
  const [preview, setPreview] = useState<{ roles: DraftRole[]; result: PreviewResult } | null>(null)
  const result = preview?.roles === roles ? preview.result : null

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    function show(result: PreviewResult) {
      if (!controller.signal.aborted) setPreview({ roles, result })
    }
    async function load() {
      const response = await fetch('/api/playbook/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(roles),
        signal: controller.signal,
      })
      if (response.status === 400) {
        const body: PlaybookError = await response.json()
        show({ issues: body.issues })
      } else if (response.ok) {
        const body: { markdown: string } = await response.json()
        show(body)
      } else {
        show({ error: true })
      }
    }
    const timer = window.setTimeout(() => void load().catch(() => show({ error: true })), 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [active, roles])

  return (
    <section className="markdown-preview" aria-labelledby="markdown-preview-title">
      <h3 id="markdown-preview-title">{strings.markdownPreview}</h3>
      {!result && <p role="status">{strings.loadingMarkdownPreview}</p>}
      {result && 'issues' in result && <IssueList issues={result.issues} />}
      {result && 'error' in result && <p role="alert">{strings.markdownPreviewError}</p>}
      {result && 'markdown' in result && <pre tabIndex={0} lang="en">{result.markdown}</pre>}
    </section>
  )
}

function RoleCard({ role, position, inventory, onChange, onRemove }: {
  role: DraftRole
  position: number
  inventory: Inventory | null
  onChange: (role: DraftRole) => void
  onRemove: () => void
}) {
  const { assignment } = role
  const invalidReason = inventory && invalidAssignmentReason(assignment, inventory.models)
  const warningId = `assignment-warning-${role.id}`
  const agent = inventory?.agents.find(({ id }) => id === assignment?.agentId)
  const models = inventory?.models.agents.find(({ id }) => id === agent?.id)?.models ?? []
  const model = models.find(({ id }) => id === assignment?.modelId)
  const efforts = model?.efforts ?? []
  const effort = efforts.find((value) => value === assignment?.effort)
  const savedValues = [assignment?.agentId, assignment?.modelId, assignment?.effort].filter(Boolean)

  function selectAgent(value: string) {
    const agent = inventory?.agents.find(({ id }) => id === value)
    onChange({ ...role, assignment: agent && { agentId: agent.id } })
  }

  return (
    <fieldset className={invalidReason ? 'role-card role-card-invalid' : 'role-card'} aria-describedby={invalidReason ? warningId : undefined}>
      <legend>{role.name.trim() || strings.unnamedRole(position)}</legend>
      {invalidReason && <p className="assignment-warning" id={warningId}>{strings.invalidAssignment[invalidReason]}</p>}
      <label>
        {strings.roleName}
        <input value={role.name} onChange={(event) => onChange({ ...role, name: event.target.value })} />
      </label>
      <label>
        {strings.whenToUse}
        <textarea rows={3} value={role.whenToUse} onChange={(event) => onChange({ ...role, whenToUse: event.target.value })} />
      </label>
      <div className="role-assignment">
        <label>
          {strings.agent}
          <select disabled={!inventory?.agents.length} value={agent?.id ?? ''} onChange={(event) => selectAgent(event.target.value)}>
            <option value="">{strings.noAssignment}</option>
            {inventory?.agents.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>
          {strings.model}
          <select disabled={!models.length} value={model?.id ?? ''} onChange={(event) => onChange({
            ...role, assignment: { agentId: agent?.id, modelId: event.target.value || undefined },
          })}>
            <option value="">{strings.selectModel}</option>
            {models.map(({ id }) => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>
        <label>
          {strings.effort}
          <select disabled={!efforts.length} value={effort ?? ''} onChange={(event) => onChange({
            ...role, assignment: { ...assignment, effort: event.target.value || undefined },
          })}>
            <option value="">{model && !efforts.length ? strings.noEfforts : strings.selectEffort}</option>
            {efforts.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {model && !efforts.length && agent?.id !== 'opencode' && <p>{strings.modelWithoutEfforts}</p>}
      {assignment && (!agent || (assignment.modelId && !model) || (assignment.effort && !effort)) && (
        <div className="role-actions">
          <p>{strings.currentAssignment(savedValues.join(' / '))}</p>
          <button type="button" onClick={() => onChange({ ...role, assignment: undefined })}>{strings.clearAssignment}</button>
        </div>
      )}
      <button type="button" onClick={onRemove}>{strings.removeRole}</button>
    </fieldset>
  )
}

export function PlaybookEditor({ active, initialPlaybook }: { active: boolean; initialPlaybook?: Playbook }) {
  const [roles, setRoles] = useState<DraftRole[] | null>(initialPlaybook ?? null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [inventoryError, setInventoryError] = useState(false)
  const [issues, setIssues] = useState<PlaybookIssue[]>([])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  useEffect(() => {
    if (initialPlaybook) return
    const controller = new AbortController()
    async function load() {
      const response = await fetch(endpoint, { signal: controller.signal })
      if (!response.ok) {
        const body: PlaybookError | null = await response.json().catch(() => null)
        if (body?.error === 'invalid_playbook_file') {
          setLoadError(strings.invalidPlaybookFile)
          setIssues(body.issues)
          return
        }
        throw new Error(strings.playbookLoadError)
      }
      const playbook: Playbook = await response.json()
      setRoles(playbook)
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setLoadError(strings.playbookLoadError)
    })
    return () => controller.abort()
  }, [initialPlaybook])

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    setInventory(null)
    setInventoryError(false)
    async function load() {
      const options = { signal: controller.signal }
      const [detectionResponse, modelsResponse] = await Promise.all([
        fetch('/api/detection', options),
        fetch('/api/models', options),
      ])
      if (!detectionResponse.ok || !modelsResponse.ok) throw new Error(strings.modelsError)
      const detection: Detection = await detectionResponse.json()
      const models: Models = await modelsResponse.json()
      setInventory({ agents: detection.agents.filter(({ installed }) => installed), models })
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setInventoryError(true)
    })
    return () => controller.abort()
  }, [active])

  function update(nextRoles: DraftRole[]) {
    setRoles(nextRoles)
    setIssues([])
    setSaveStatus('idle')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!roles || saveStatus === 'saving') return
    setSaveStatus('saving')
    setIssues([])
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(roles),
      })
      if (response.status === 400) {
        const body: PlaybookError = await response.json()
        setIssues(body.issues)
        setSaveStatus('idle')
        return
      }
      if (!response.ok) throw new Error(strings.playbookSaveError)
      const playbook: Playbook = await response.json()
      setRoles(playbook)
      setSaveStatus('saved')
    } catch {
      setSaveStatus('error')
    }
  }

  return (
    <section className="playbook-editor" aria-labelledby="playbook-editor-title" hidden={!active}>
      <h2 id="playbook-editor-title">{strings.playbookGlobal}</h2>
      {loadError && <p role="alert">{loadError}</p>}
      {!roles && !loadError && <p role="status">{strings.loadingPlaybook}</p>}
      {roles && inventoryError && <p role="alert">{strings.assignmentOptionsError}</p>}
      {roles && inventory?.agents.length === 0 && <p>{strings.noDetectedAgents}</p>}
      {!roles && <IssueList issues={issues} />}
      {roles && (
        <form onSubmit={(event) => void save(event)}>
          <fieldset className="playbook-fields" disabled={saveStatus === 'saving'}>
            {roles.map((role, index) => (
              <RoleCard
                key={role.id}
                role={role}
                position={index + 1}
                inventory={inventory}
                onChange={(edited) => update(roles.map((item) => item.id === role.id ? edited : item))}
                onRemove={() => update(roles.filter((item) => item.id !== role.id))}
              />
            ))}
            <div className="role-actions">
              <button type="button" onClick={() => update([...roles, {
                id: crypto.randomUUID(), name: '', whenToUse: '',
              }])}>{strings.addRole}</button>
              <button type="submit">{saveStatus === 'saving' ? strings.savingPlaybook : strings.savePlaybook}</button>
            </div>
          </fieldset>
          <IssueList issues={issues} />
          {saveStatus === 'saved' && <p role="status">{strings.playbookSaved}</p>}
          {saveStatus === 'error' && <p role="alert">{strings.playbookSaveError}</p>}
        </form>
      )}
      {roles && <MarkdownPreview roles={roles} active={active} />}
    </section>
  )
}
