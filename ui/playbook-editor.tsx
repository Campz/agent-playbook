import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { Detection, DetectedAgent } from '../src/detection.js'
import type { Models } from '../src/models.js'
import type { Playbook, PlaybookError, PlaybookIssue, Role } from '../src/playbook.js'
import { invalidAssignmentReason } from '../src/playbook-validation.js'
import { sameRole } from '../src/project-playbook.js'
import type { PresetLibrary } from '../src/presets.js'
import type { EffectiveRole, ProjectPlaybook, ProjectPlaybookSave } from '../src/project-playbook.js'
import { strings } from './strings.js'

type DraftRole = Omit<Role, 'assignment'> & { assignment?: Partial<NonNullable<Role['assignment']>> }
type Inventory = { agents: DetectedAgent[]; models: Models }
type RoleOrigin = EffectiveRole['origin']
type RoleDraft = { role: DraftRole; globalRole?: Role; origin?: RoleOrigin }
type ProjectMeta = Omit<ProjectPlaybook, 'roles' | 'hasGlobal'>
type Draft = { roles: RoleDraft[]; hasGlobal?: boolean; project?: ProjectMeta }

function globalDraft(playbook: Playbook): Draft {
  return { roles: playbook.map((role) => ({ role })) }
}

function projectDraft({ hasGlobal, roles, ...project }: ProjectPlaybook): Draft {
  return {
    hasGlobal,
    project,
    roles: roles.map((entry): RoleDraft => {
      const { id, name, whenToUse, assignment, origin } = entry
      const role = { id, name, whenToUse, assignment }
      const globalRole = origin === 'substituído' ? entry.globalRole : role
      return { role, origin, globalRole: hasGlobal && origin !== 'adicionado' ? globalRole : undefined }
    }),
  }
}

function inheritedOrigin(role: DraftRole, globalRole: Role): RoleOrigin {
  return sameRole(role, globalRole) ? 'herdado' : 'substituído'
}

function playbookFileError(error: PlaybookError['error'] | undefined) {
  if (error === 'invalid_playbook_file') return strings.invalidPlaybookFile
  if (error === 'invalid_preset_file') return strings.invalidPresetFile
  if (error === 'invalid_project_playbook_file') return strings.invalidProjectPlaybookFile
}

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

const missingPreset = '__apagado__'

function ProjectPresetPicker({ project, disabled, dirty, onChanged }: {
  project: ProjectMeta
  disabled: boolean
  dirty: boolean
  onChanged: (playbook: ProjectPlaybook) => void
}) {
  const [library, setLibrary] = useState<PresetLibrary | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [changing, setChanging] = useState(false)
  const [changeError, setChangeError] = useState(false)
  const { base, chosenPresetId, warning, detachedOperations } = project

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch('/api/presets', { signal: controller.signal })
      if (!response.ok) throw new Error(strings.projectPreset.loadError)
      const body: PresetLibrary = await response.json()
      if (!controller.signal.aborted) setLibrary(body)
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setLoadError(true)
    })
    return () => controller.abort()
  }, [base?.id, chosenPresetId])

  const activeName = library?.presets.find(({ id }) => id === library.activeId)?.name
  const value = warning ? missingPreset : chosenPresetId ?? ''

  async function change(next: string) {
    if (next === value || next === missingPreset) return
    if (dirty && !window.confirm(strings.projectPreset.confirmDiscard)) return
    setChanging(true)
    setChangeError(false)
    try {
      const response = await fetch('/api/playbook/project/preset', next
        ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: next }) }
        : { method: 'DELETE' })
      if (!response.ok) throw new Error(strings.projectPreset.changeError)
      onChanged(await response.json())
    } catch {
      setChangeError(true)
    } finally {
      setChanging(false)
    }
  }

  return (
    <div className="project-preset">
      <label>
        {strings.projectPreset.label}
        <select value={value} disabled={disabled || changing || !library} onChange={(event) => void change(event.target.value)}>
          <option value="">{activeName ? strings.projectPreset.useActive(activeName) : strings.projectPreset.useActiveUnknown}</option>
          {warning && <option value={missingPreset} disabled>{strings.projectPreset.deleted}</option>}
          {library?.presets.map(({ id, name, invalid }) => (
            <option key={id} value={id} disabled={invalid}>{invalid ? `${name} (${strings.presets.invalid})` : name}</option>
          ))}
        </select>
      </label>
      <p>{strings.projectPreset.hint}</p>
      {warning && <p role="alert" className="assignment-warning">{warning.message}</p>}
      {loadError && <p role="alert">{strings.projectPreset.loadError}</p>}
      {changeError && <p role="alert">{strings.projectPreset.changeError}</p>}
      {base && detachedOperations && detachedOperations.length > 0 && (
        <div className="detached-operations" role="note">
          <p>{strings.projectPreset.detachedTitle(base.name)}</p>
          <ul>
            {detachedOperations.map((operation) => (
              <li key={operation.id}>
                {operation.op === 'substitute'
                  ? strings.projectPreset.detachedSubstitute(operation.name)
                  : strings.projectPreset.detachedDisable(operation.id)}
              </li>
            ))}
          </ul>
          <p>{strings.projectPreset.detachedHint}</p>
        </div>
      )}
    </div>
  )
}

function RoleCard({ role, origin, position, inventory, removeLabel, onChange, onRemove, onRevert }: {
  role: DraftRole
  origin?: RoleOrigin
  position: number
  inventory: Inventory | null
  removeLabel: string
  onChange: (role: DraftRole) => void
  onRemove: () => void
  onRevert?: () => void
}) {
  const label = role.name.trim() || strings.unnamedRole(position)
  if (origin === 'desativado') {
    return (
      <fieldset className="role-card">
        <legend>{label}</legend>
        <p className="role-origin">{strings.roleOrigin[origin]}</p>
        <p>{role.whenToUse}</p>
        <button type="button" onClick={onRevert}>{strings.revertRole}</button>
      </fieldset>
    )
  }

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
      <legend>{label}</legend>
      {origin && <p className="role-origin">{strings.roleOrigin[origin]}</p>}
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
      <div className="role-actions">
        <button type="button" onClick={onRemove}>{removeLabel}</button>
        {onRevert && <button type="button" onClick={onRevert}>{strings.revertRole}</button>}
      </div>
    </fieldset>
  )
}

export type EditorScope = 'global' | 'project' | 'preset'

export function PlaybookEditor({ active, scope, endpoint = `/api/playbook/${scope}`, title, note, onSaved }: {
  active: boolean
  scope: EditorScope
  endpoint?: string
  title?: string
  note?: string
  onSaved?: () => void
}) {
  const heading = title ?? (scope === 'project' ? strings.playbookProject : strings.activePreset)
  const [draft, setDraft] = useState<Draft | null>(null)
  const activeRoles = useMemo(() => draft?.roles.filter(({ origin }) => origin !== 'desativado').map(({ role }) => role), [draft])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [inventoryError, setInventoryError] = useState(false)
  const [issues, setIssues] = useState<PlaybookIssue[]>([])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | EditorScope>('idle')
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch(endpoint, { signal: controller.signal })
      if (!response.ok) {
        const body: PlaybookError | null = await response.json().catch(() => null)
        if (controller.signal.aborted) return
        setLoadError(playbookFileError(body?.error) ?? strings.playbookLoadError[scope])
        setIssues(body?.issues ?? [])
        return
      }
      setDraft(scope === 'project' ? projectDraft(await response.json()) : globalDraft(await response.json()))
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setLoadError(strings.playbookLoadError[scope])
    })
    return () => controller.abort()
  }, [endpoint, scope])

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

  function update(roles: RoleDraft[]) {
    setDraft((current) => current && { ...current, roles })
    setDirty(true)
    setIssues([])
    setSaveError(null)
    setSaveStatus('idle')
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeRoles || saveStatus === 'saving') return
    setSaveStatus('saving')
    setIssues([])
    setSaveError(null)
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activeRoles),
      })
      if (!response.ok) {
        const body: PlaybookError | null = await response.json().catch(() => null)
        setIssues(body?.issues ?? [])
        if (response.status !== 400) setSaveError(playbookFileError(body?.error) ?? strings.playbookSaveError[scope])
        setSaveStatus('idle')
        return
      }
      if (scope === 'project') {
        const saved: ProjectPlaybookSave = await response.json()
        setDraft(projectDraft(saved))
        setDirty(false)
        setSaveStatus(saved.createdGlobal ? 'global' : 'project')
      } else {
        setDraft(globalDraft(await response.json()))
        setDirty(false)
        setSaveStatus(scope)
      }
      onSaved?.()
    } catch {
      setSaveError(strings.playbookSaveError[scope])
      setSaveStatus('idle')
    }
  }

  return (
    <section className="playbook-editor" aria-labelledby="playbook-editor-title" hidden={!active}>
      <h2 id="playbook-editor-title">{heading}</h2>
      {note && <p>{note}</p>}
      {draft?.hasGlobal === false && <p>{strings.firstProjectSave}</p>}
      {draft?.project?.base && (
        <ProjectPresetPicker
          project={draft.project}
          disabled={saveStatus === 'saving'}
          dirty={dirty}
          onChanged={(playbook) => {
            setDraft(projectDraft(playbook))
            setDirty(false)
            setIssues([])
            setSaveError(null)
            setSaveStatus('idle')
          }}
        />
      )}
      {loadError && <p role="alert">{loadError}</p>}
      {!draft && !loadError && <p role="status">{strings.loadingPlaybook}</p>}
      {draft && inventoryError && <p role="alert">{strings.assignmentOptionsError}</p>}
      {draft && inventory?.agents.length === 0 && <p>{strings.noDetectedAgents}</p>}
      {!draft && <IssueList issues={issues} />}
      {draft && (
        <form onSubmit={(event) => void save(event)}>
          <fieldset className="playbook-fields" disabled={saveStatus === 'saving'}>
            {draft.roles.map((entry, index) => {
              const { role, origin, globalRole } = entry
              const replace = (next: RoleDraft) => update(draft.roles.map((item) => item === entry ? next : item))
              const revert = globalRole && (origin === 'substituído' || origin === 'desativado')
                ? () => replace({ role: globalRole, globalRole, origin: 'herdado' })
                : undefined
              return (
                <RoleCard
                  key={role.id}
                  role={role}
                  origin={origin}
                  position={index + 1}
                  inventory={inventory}
                  removeLabel={globalRole ? strings.disableRole : strings.removeRole}
                  onChange={(edited) => replace({
                    role: edited, globalRole, origin: globalRole ? inheritedOrigin(edited, globalRole) : origin,
                  })}
                  onRemove={() => globalRole
                    ? replace({ role: globalRole, globalRole, origin: 'desativado' })
                    : update(draft.roles.filter((item) => item !== entry))}
                  onRevert={revert}
                />
              )
            })}
            <div className="role-actions">
              <button type="button" onClick={() => update([...draft.roles, {
                role: { id: crypto.randomUUID(), name: '', whenToUse: '' },
                origin: scope === 'project' ? (draft.hasGlobal ? 'adicionado' : 'herdado') : undefined,
              }])}>{strings.addRole}</button>
              <button type="submit">{saveStatus === 'saving' ? strings.savingPlaybook : strings.savePlaybook}</button>
            </div>
          </fieldset>
          <IssueList issues={issues} />
          {saveStatus !== 'idle' && saveStatus !== 'saving' && <p role="status">{strings.playbookSaved[saveStatus]}</p>}
          {saveError && <p role="alert">{saveError}</p>}
        </form>
      )}
      {activeRoles && <MarkdownPreview roles={activeRoles} active={active} />}
    </section>
  )
}
