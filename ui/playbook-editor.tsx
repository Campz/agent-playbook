import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode, RefObject } from 'react'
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

const text = strings.editor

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

function roleLabel(role: DraftRole, position: number) {
  return role.name.trim() || strings.unnamedRole(position)
}

function assignmentSummary(role: DraftRole, inventory: Inventory | null) {
  const { assignment } = role
  if (!assignment?.agentId) return strings.noAssignment
  const agentName = inventory?.agents.find(({ id }) => id === assignment.agentId)?.name ?? assignment.agentId
  return [agentName, assignment.modelId, assignment.effort].filter(Boolean).join(' · ')
}

/** Validation issues; when `onSelect` is given, each papel issue jumps to that papel. */
function IssueList({ issues, onSelect }: { issues: PlaybookIssue[]; onSelect?: (roleIndex: number) => void }) {
  return issues.length > 0 && (
    <ul className="issues" role="alert">
      {issues.map(({ message, roleIndex }, index) => {
        const label = roleIndex === undefined ? message : strings.roleIssue(roleIndex + 1, message)
        return (
          <li key={index}>
            {roleIndex !== undefined && onSelect
              ? <button type="button" className="link" onClick={() => onSelect(roleIndex)}>{label}</button>
              : label}
          </li>
        )
      })}
    </ul>
  )
}

type PreviewResult = { markdown: string } | { issues: PlaybookIssue[] } | { error: true }

function MarkdownPreview({ roles, onClose }: { roles: DraftRole[]; onClose: () => void }) {
  const [preview, setPreview] = useState<{ roles: DraftRole[]; result: PreviewResult } | null>(null)
  const result = preview?.roles === roles ? preview.result : null

  useEffect(() => {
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
  }, [roles])

  return (
    <section className="markdown-preview" id="markdown-preview" aria-labelledby="markdown-preview-title">
      <header className="pane-head">
        <h3 id="markdown-preview-title">{strings.markdownPreview}</h3>
        <button type="button" className="btn btn-ghost btn-icon" aria-label={strings.closePreview} title={strings.closePreview} onClick={onClose}>×</button>
      </header>
      {!result && <p role="status" className="muted small">{strings.loadingMarkdownPreview}</p>}
      {result && 'issues' in result && <IssueList issues={result.issues} />}
      {result && 'error' in result && <p role="alert" className="alert">{strings.markdownPreviewError}</p>}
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
      <label className="inline-field">
        <span>{strings.projectPreset.label}</span>
        <select
          value={value}
          disabled={disabled || changing || !library}
          aria-describedby="project-preset-hint"
          onChange={(event) => void change(event.target.value)}
        >
          <option value="">{activeName ? strings.projectPreset.useActive(activeName) : strings.projectPreset.useActiveUnknown}</option>
          {warning && <option value={missingPreset} disabled>{strings.projectPreset.deleted}</option>}
          {library?.presets.map(({ id, name, invalid }) => (
            <option key={id} value={id} disabled={invalid}>{invalid ? `${name} (${strings.presets.invalid})` : name}</option>
          ))}
        </select>
      </label>
      <p id="project-preset-hint" className="muted small">{strings.projectPreset.hint}</p>
      {warning && <p role="alert" className="alert alert-warn">{warning.message}</p>}
      {loadError && <p role="alert" className="alert">{strings.projectPreset.loadError}</p>}
      {changeError && <p role="alert" className="alert">{strings.projectPreset.changeError}</p>}
      {base && detachedOperations && detachedOperations.length > 0 && (
        <details className="callout callout-warn" role="note">
          <summary>{strings.projectPreset.detachedTitle(base.name)}</summary>
          <ul>
            {detachedOperations.map((operation) => (
              <li key={operation.id}>
                {operation.op === 'substitute'
                  ? strings.projectPreset.detachedSubstitute(operation.name)
                  : strings.projectPreset.detachedDisable(operation.id)}
              </li>
            ))}
          </ul>
          <p className="small">{strings.projectPreset.detachedHint}</p>
        </details>
      )}
    </div>
  )
}

function OriginBadge({ origin }: { origin?: RoleOrigin }) {
  if (!origin) return null
  return <span className={`badge badge-origin origin-${origin === 'substituído' ? 'substituido' : origin}`}>{strings.roleOrigin[origin]}</span>
}

function RoleDetail({ role, origin, position, inventory, removeLabel, nameRef, onChange, onRemove, onRevert }: {
  role: DraftRole
  origin?: RoleOrigin
  position: number
  inventory: Inventory | null
  removeLabel: string
  nameRef: RefObject<HTMLInputElement | null>
  onChange: (role: DraftRole) => void
  onRemove: () => void
  onRevert?: () => void
}) {
  const label = roleLabel(role, position)
  if (origin === 'desativado') {
    return (
      <div className="role-detail" aria-labelledby="role-detail-title">
        <header className="pane-head">
          <h3 id="role-detail-title">{label}</h3>
          <OriginBadge origin={origin} />
        </header>
        <p className="muted">{text.disabledHint}</p>
        {role.whenToUse && <p className="when-to-use">{role.whenToUse}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onRevert}>{strings.revertRole}</button>
        </div>
      </div>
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
    <div className="role-detail" aria-labelledby="role-detail-title">
      <header className="pane-head">
        <h3 id="role-detail-title">{label}</h3>
        <OriginBadge origin={origin} />
      </header>
      <label className="field">
        <span>{strings.roleName}</span>
        <input ref={nameRef} value={role.name} onChange={(event) => onChange({ ...role, name: event.target.value })} />
      </label>
      <label className="field">
        <span>{strings.whenToUse}</span>
        <textarea rows={4} value={role.whenToUse} onChange={(event) => onChange({ ...role, whenToUse: event.target.value })} />
      </label>
      <fieldset className={invalidReason ? 'assignment assignment-invalid' : 'assignment'} aria-describedby={invalidReason ? warningId : undefined}>
        <legend>{text.assignment}</legend>
        {invalidReason && <p className="alert alert-warn" id={warningId}>{strings.invalidAssignment[invalidReason]}</p>}
        <div className="assignment-fields">
          <label className="field">
            <span>{strings.agent}</span>
            <select disabled={!inventory?.agents.length} value={agent?.id ?? ''} onChange={(event) => selectAgent(event.target.value)}>
              <option value="">{strings.noAssignment}</option>
              {inventory?.agents.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{strings.model}</span>
            <select disabled={!models.length} value={model?.id ?? ''} onChange={(event) => onChange({
              ...role, assignment: { agentId: agent?.id, modelId: event.target.value || undefined },
            })}>
              <option value="">{strings.selectModel}</option>
              {models.map(({ id }) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{strings.effort}</span>
            <select disabled={!efforts.length} value={effort ?? ''} onChange={(event) => onChange({
              ...role, assignment: { ...assignment, effort: event.target.value || undefined },
            })}>
              <option value="">{model && !efforts.length ? strings.noEfforts : strings.selectEffort}</option>
              {efforts.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        {model && !efforts.length && agent?.id !== 'opencode' && <p className="muted small">{strings.modelWithoutEfforts}</p>}
        {assignment && (!agent || (assignment.modelId && !model) || (assignment.effort && !effort)) && (
          <div className="actions">
            <p className="small">{strings.currentAssignment(savedValues.join(' / '))}</p>
            <button type="button" className="btn btn-small" onClick={() => onChange({ ...role, assignment: undefined })}>{strings.clearAssignment}</button>
          </div>
        )}
      </fieldset>
      <footer className="actions role-detail-actions">
        {onRevert && <button type="button" className="btn" onClick={onRevert}>{strings.revertRole}</button>}
        <button type="button" className="btn btn-danger-ghost" onClick={onRemove}>{removeLabel}</button>
      </footer>
    </div>
  )
}

export type EditorScope = 'global' | 'project' | 'preset'

export function PlaybookEditor({ active, scope, endpoint = `/api/playbook/${scope}`, title, note, toolbar, onSaved }: {
  active: boolean
  scope: EditorScope
  endpoint?: string
  title?: string
  note?: string
  /** Replaces the visible heading in the editor bar (e.g. the preset switcher). */
  toolbar?: ReactNode
  onSaved?: () => void
}) {
  const heading = title ?? (scope === 'project' ? strings.playbookProject : strings.activePreset)
  const [draft, setDraft] = useState<Draft | null>(null)
  const activeEntries = useMemo(() => draft?.roles.filter(({ origin }) => origin !== 'desativado'), [draft])
  const activeRoles = useMemo(() => activeEntries?.map(({ role }) => role), [activeEntries])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [inventoryError, setInventoryError] = useState(false)
  const [issues, setIssues] = useState<PlaybookIssue[]>([])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | EditorScope>('idle')
  const [dirty, setDirty] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [previewOpen, setPreviewOpen] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const focusName = useRef(false)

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

  useEffect(() => {
    if (focusName.current) {
      focusName.current = false
      nameRef.current?.focus()
    }
  }, [selectedId])

  const selectedIndex = draft ? Math.max(0, draft.roles.findIndex(({ role }) => role.id === selectedId)) : 0
  const selectedEntry = draft?.roles[selectedIndex]

  const issueRoleIds = useMemo(() => new Set(issues.flatMap(({ roleIndex }) => {
    const entry = roleIndex === undefined ? undefined : activeEntries?.[roleIndex]
    return entry ? [entry.role.id] : []
  })), [issues, activeEntries])

  function update(roles: RoleDraft[]) {
    setDraft((current) => current && { ...current, roles })
    setDirty(true)
    setIssues([])
    setSaveError(null)
    setSaveStatus('idle')
  }

  function selectActiveIndex(roleIndex: number) {
    const entry = activeEntries?.[roleIndex]
    if (entry) {
      focusName.current = true
      setSelectedId(entry.role.id)
    }
  }

  function moveSelection(event: KeyboardEvent<HTMLUListElement>) {
    if (!draft || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const last = draft.roles.length - 1
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? last
        : Math.min(last, Math.max(0, selectedIndex + (event.key === 'ArrowDown' ? 1 : -1)))
    setSelectedId(draft.roles[next]?.role.id)
    listRef.current?.querySelectorAll<HTMLButtonElement>('.role-row')[next]?.focus()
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

  function addRole() {
    if (!draft) return
    const id = crypto.randomUUID()
    update([...draft.roles, {
      role: { id, name: '', whenToUse: '' },
      origin: scope === 'project' ? (draft.hasGlobal ? 'adicionado' : 'herdado') : undefined,
    }])
    focusName.current = true
    setSelectedId(id)
  }

  const saving = saveStatus === 'saving'
  const saveState = saving ? text.saving
    : saveStatus !== 'idle' ? strings.playbookSaved[saveStatus]
      : dirty ? text.dirty : ''

  return (
    <section className="editor" aria-labelledby="playbook-editor-title" hidden={!active}>
      <form onSubmit={(event) => void save(event)} className="editor-form">
        <div className="editor-bar">
          <div className="editor-bar-start">
            <h2 id="playbook-editor-title" className={toolbar ? 'visually-hidden' : undefined}>{heading}</h2>
            {toolbar}
          </div>
          {draft && (
            <div className="editor-bar-end">
              <span className={saveStatus !== 'idle' && !saving ? 'save-state save-state-ok' : 'save-state'} role="status">{saveState}</span>
              <button
                type="button"
                className="btn btn-toggle"
                aria-pressed={previewOpen}
                aria-controls="markdown-preview"
                onClick={() => setPreviewOpen((open) => !open)}
              >
                {text.preview}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? text.saving : text.save}</button>
            </div>
          )}
        </div>
        <div className="editor-messages">
          {note && <p className="muted small">{note}</p>}
          {draft?.hasGlobal === false && <p className="muted small">{strings.firstProjectSave}</p>}
          {draft?.project?.base && (
            <ProjectPresetPicker
              project={draft.project}
              disabled={saving}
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
          {loadError && <p role="alert" className="alert">{loadError}</p>}
          {!draft && !loadError && <p role="status" className="muted">{strings.loadingPlaybook}</p>}
          {draft && inventoryError && <p role="alert" className="alert">{strings.assignmentOptionsError}</p>}
          {draft && inventory?.agents.length === 0 && <p className="alert alert-info">{strings.noDetectedAgents}</p>}
          <IssueList issues={issues} onSelect={draft ? selectActiveIndex : undefined} />
          {saveError && <p role="alert" className="alert">{saveError}</p>}
        </div>
        {draft && (
          <fieldset className={previewOpen ? 'editor-body with-preview' : 'editor-body'} disabled={saving}>
            <div className="role-pane">
              <h3 className="pane-label" id="role-list-title">{text.roles} <span className="muted">{draft.roles.length}</span></h3>
              {draft.roles.length === 0 && <p className="muted small role-empty">{text.noRoles}</p>}
              <ul className="role-list" ref={listRef} aria-labelledby="role-list-title" onKeyDown={moveSelection}>
                {draft.roles.map(({ role, origin }, index) => {
                  const selected = index === selectedIndex
                  const invalid = origin !== 'desativado' && inventory && invalidAssignmentReason(role.assignment, inventory.models)
                  return (
                    <li key={role.id}>
                      <button
                        type="button"
                        className={origin === 'desativado' ? 'role-row role-row-disabled' : 'role-row'}
                        aria-current={selected ? 'true' : undefined}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => setSelectedId(role.id)}
                      >
                        <span className="role-row-name">{roleLabel(role, index + 1)}</span>
                        {(origin || invalid || issueRoleIds.has(role.id)) && (
                          <span className="role-row-badges">
                            <OriginBadge origin={origin} />
                            {invalid && <span className="badge badge-warn">{text.invalidBadge}</span>}
                            {issueRoleIds.has(role.id) && <span className="badge badge-error">{text.issueBadge}</span>}
                          </span>
                        )}
                        <span className="role-row-summary">{assignmentSummary(role, inventory)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <button type="button" className="btn btn-dashed" onClick={addRole}>+ {strings.addRole}</button>
            </div>
            <div className="detail-pane">
              {selectedEntry ? (() => {
                const entry = selectedEntry
                const { role, origin, globalRole } = entry
                const replace = (next: RoleDraft) => update(draft.roles.map((item) => item === entry ? next : item))
                const revert = globalRole && (origin === 'substituído' || origin === 'desativado')
                  ? () => replace({ role: globalRole, globalRole, origin: 'herdado' })
                  : undefined
                return (
                  <RoleDetail
                    key={role.id}
                    role={role}
                    origin={origin}
                    position={selectedIndex + 1}
                    inventory={inventory}
                    nameRef={nameRef}
                    removeLabel={globalRole ? strings.disableRole : strings.removeRole}
                    onChange={(edited) => replace({
                      role: edited, globalRole, origin: globalRole ? inheritedOrigin(edited, globalRole) : origin,
                    })}
                    onRemove={() => {
                      if (globalRole) {
                        replace({ role: globalRole, globalRole, origin: 'desativado' })
                        return
                      }
                      const remaining = draft.roles.filter((item) => item !== entry)
                      update(remaining)
                      setSelectedId(remaining[Math.min(selectedIndex, remaining.length - 1)]?.role.id)
                    }}
                    onRevert={revert}
                  />
                )
              })() : <p className="muted empty">{text.selectRole}</p>}
            </div>
            {previewOpen && activeRoles && (
              <MarkdownPreview roles={activeRoles} onClose={() => setPreviewOpen(false)} />
            )}
          </fieldset>
        )}
      </form>
    </section>
  )
}
