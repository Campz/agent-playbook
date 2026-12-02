import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { PresetError, PresetLibrary as Library } from '../src/presets.js'
import { PlaybookEditor } from './playbook-editor.js'
import { strings } from './strings.js'

const text = strings.presets

async function request(path: string, method: string, body?: unknown) {
  const response = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const failure: Partial<PresetError> | null = await response.json().catch(() => null)
    throw new Error(failure?.message ?? text.actionError)
  }
  return response.status === 204 ? null : response.json()
}

export function PresetLibrary({ active }: { active: boolean }) {
  const [library, setLibrary] = useState<Library | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [editorRevision, setEditorRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()
  const [newName, setNewName] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [renaming, setRenaming] = useState<string>()

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/presets')
      if (!response.ok) throw new Error(text.loadError)
      const next: Library = await response.json()
      setLibrary(next)
      setLoadError(false)
      setSelectedId((current) => next.presets.some(({ id }) => id === current) ? current : next.activeId)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const selected = library?.presets.find(({ id }) => id === selectedId)
  const selectedIsActive = selected !== undefined && selected.id === library?.activeId

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setActionError(undefined)
    try {
      await action()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : text.actionError)
    } finally {
      setBusy(false)
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      const created: { id: string } = await request('/api/presets', 'POST', {
        name: newName,
        sourceId: sourceId || undefined,
      })
      setNewName('')
      setSourceId('')
      setSelectedId(created.id)
      await refresh()
    })
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || renaming === undefined) return
    void run(async () => {
      await request(`/api/presets/${selected.id}`, 'PATCH', { name: renaming })
      setRenaming(undefined)
      await refresh()
    })
  }

  function setActive() {
    if (!selected) return
    void run(async () => {
      await request('/api/presets/active', 'PUT', { id: selected.id })
      await refresh()
      setEditorRevision((revision) => revision + 1)
    })
  }

  function remove() {
    if (!selected || selectedIsActive || !window.confirm(text.confirmRemove(selected.name))) return
    void run(async () => {
      await request(`/api/presets/${selected.id}`, 'DELETE')
      setSelectedId(library?.activeId)
      await refresh()
    })
  }

  function duplicate() {
    if (!selected) return
    setSourceId(selected.id)
    setNewName(text.copyOf(selected.name))
    document.getElementById('new-preset-name')?.focus()
  }

  if (loadError) return <section className="preset-library" hidden={!active}><p role="alert">{text.loadError}</p></section>
  if (!library) return <section className="preset-library" hidden={!active}><p role="status">{text.loading}</p></section>

  if (library.presets.length === 0) {
    return (
      <div hidden={!active}>
        <PlaybookEditor
          active={active}
          scope="global"
          title={text.firstTitle}
          note={text.firstSave}
          onSaved={() => void refresh()}
        />
      </div>
    )
  }

  return (
    <div hidden={!active}>
      <section className="preset-library" aria-labelledby="preset-library-title">
        <h2 id="preset-library-title">{text.title}</h2>
        <p>{text.activeHint}</p>
        <ul className="preset-list" aria-label={text.list}>
          {library.presets.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                aria-pressed={preset.id === selectedId}
                onClick={() => {
                  setSelectedId(preset.id)
                  setRenaming(undefined)
                  setActionError(undefined)
                }}
              >
                {preset.name}
              </button>
              {preset.id === library.activeId && <span className="preset-badge">{text.active}</span>}
              {preset.invalid && <span className="preset-badge preset-badge-invalid">{text.invalid}</span>}
            </li>
          ))}
        </ul>

        {selected && (
          <div className="preset-actions">
            <button type="button" disabled={busy || selectedIsActive} onClick={setActive}>{text.setActive}</button>
            <button type="button" disabled={busy || selected.invalid} onClick={duplicate}>{text.duplicate}</button>
            <button type="button" disabled={busy} onClick={() => setRenaming(selected.name)}>{text.rename}</button>
            <button
              type="button"
              disabled={busy || selectedIsActive}
              title={selectedIsActive ? text.removeActiveHint : undefined}
              onClick={remove}
            >
              {text.remove}
            </button>
          </div>
        )}
        {selectedIsActive && <p className="preset-hint">{text.removeActiveHint}</p>}

        {selected && renaming !== undefined && (
          <form className="preset-form" onSubmit={rename}>
            <label>
              {text.newName}
              <input value={renaming} autoFocus onChange={(event) => setRenaming(event.target.value)} />
            </label>
            <div className="preset-actions">
              <button type="submit" disabled={busy}>{text.saveName}</button>
              <button type="button" onClick={() => setRenaming(undefined)}>{text.cancel}</button>
            </div>
          </form>
        )}

        <form className="preset-form" onSubmit={create}>
          <h3>{text.newTitle}</h3>
          <label>
            {text.name}
            <input id="new-preset-name" value={newName} onChange={(event) => setNewName(event.target.value)} />
          </label>
          <label>
            {text.source}
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
              <option value="">{text.defaultRoles}</option>
              {library.presets.filter(({ invalid }) => !invalid).map(({ id, name }) => (
                <option key={id} value={id}>{text.duplicateOf(name)}</option>
              ))}
            </select>
          </label>
          <div className="preset-actions">
            <button type="submit" disabled={busy}>{text.create}</button>
          </div>
        </form>
        {actionError && <p role="alert">{actionError}</p>}
      </section>

      {selected && (
        <PlaybookEditor
          key={`${selected.id}-${editorRevision}`}
          active={active}
          scope="preset"
          endpoint={`/api/presets/${selected.id}/roles`}
          title={text.editing(selected.name)}
          note={selectedIsActive ? text.activeEditing : undefined}
        />
      )}
    </div>
  )
}
