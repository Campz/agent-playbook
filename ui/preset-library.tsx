import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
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

/** A native modal dialog: focus trap, Esc to close and backdrop come from the browser. */
function Dialog({ open, title, onClose, children }: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      {open && (
        <>
          <h3 id={titleId}>{title}</h3>
          {children}
        </>
      )}
    </dialog>
  )
}

export function PresetLibrary({ active }: { active: boolean }) {
  const [library, setLibrary] = useState<Library | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [editorRevision, setEditorRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [renaming, setRenaming] = useState<string>()
  const menuRef = useRef<HTMLDetailsElement>(null)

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

  useEffect(() => {
    function dismiss(event: Event) {
      const menu = menuRef.current
      if (!menu?.open) return
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return
        menu.open = false
        menu.querySelector('summary')?.focus()
      } else if (!menu.contains(event.target as Node)) {
        menu.open = false
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
    }
  }, [])

  const selected = library?.presets.find(({ id }) => id === selectedId)
  const selectedIsActive = selected !== undefined && selected.id === library?.activeId

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setActionError(undefined)
    try {
      await action()
      return true
    } catch (error) {
      setActionError(error instanceof Error ? error.message : text.actionError)
      return false
    } finally {
      setBusy(false)
    }
  }

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false
  }

  function openCreate(source?: { id: string; name: string }) {
    closeMenu()
    setActionError(undefined)
    setSourceId(source?.id ?? '')
    setNewName(source ? text.copyOf(source.name) : '')
    setCreating(true)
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
      setCreating(false)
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
    closeMenu()
    if (!selected) return
    void run(async () => {
      await request('/api/presets/active', 'PUT', { id: selected.id })
      await refresh()
      setEditorRevision((revision) => revision + 1)
    })
  }

  function remove() {
    closeMenu()
    if (!selected || selectedIsActive || !window.confirm(text.confirmRemove(selected.name))) return
    void run(async () => {
      await request(`/api/presets/${selected.id}`, 'DELETE')
      setSelectedId(library?.activeId)
      await refresh()
    })
  }

  if (loadError) return <section className="panel" hidden={!active}><p role="alert" className="alert">{text.loadError}</p></section>
  if (!library) return <section className="panel" hidden={!active}><p role="status" className="muted">{text.loading}</p></section>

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

  const switcher = (
    <div className="preset-switcher">
      <label className="inline-field">
        <span>{text.switcher}</span>
        <select
          value={selectedId ?? ''}
          disabled={busy}
          onChange={(event) => {
            setSelectedId(event.target.value)
            setActionError(undefined)
          }}
        >
          {library.presets.map(({ id, name, invalid }) => (
            <option key={id} value={id}>
              {id === library.activeId ? text.activeOption(name) : name}{invalid ? ` (${text.invalid})` : ''}
            </option>
          ))}
        </select>
      </label>
      {selectedIsActive && <span className="badge badge-accent" title={text.activeHint}>{text.active}</span>}
      {selected?.invalid && <span className="badge badge-warn">{text.invalid}</span>}
      {selected && (
        <details className="menu" ref={menuRef}>
          <summary className="btn btn-ghost btn-icon" aria-label={text.actions} title={text.actions}>⋯</summary>
          <div className="menu-items" role="group" aria-label={text.actions}>
            <button type="button" disabled={busy || selectedIsActive} onClick={setActive}>{text.setActive}</button>
            <button type="button" disabled={busy || selected.invalid} onClick={() => openCreate(selected)}>{text.duplicate}</button>
            <button type="button" disabled={busy} onClick={() => {
              closeMenu()
              setActionError(undefined)
              setRenaming(selected.name)
            }}>{text.rename}</button>
            <button
              type="button"
              className="danger"
              disabled={busy || selectedIsActive}
              title={selectedIsActive ? text.removeActiveHint : undefined}
              onClick={remove}
            >
              {text.remove}
            </button>
            {selectedIsActive && <p className="muted small">{text.removeActiveHint}</p>}
          </div>
        </details>
      )}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => openCreate()}>+ {text.newShort}</button>
    </div>
  )

  return (
    <div hidden={!active}>
      {actionError && !creating && renaming === undefined && <p role="alert" className="alert">{actionError}</p>}

      <Dialog open={creating} title={text.newTitle} onClose={() => setCreating(false)}>
        <form className="dialog-form" onSubmit={create}>
          <label className="field">
            <span>{text.name}</span>
            <input value={newName} autoFocus required onChange={(event) => setNewName(event.target.value)} />
          </label>
          <label className="field">
            <span>{text.source}</span>
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
              <option value="">{text.defaultRoles}</option>
              {library.presets.filter(({ invalid }) => !invalid).map(({ id, name }) => (
                <option key={id} value={id}>{text.duplicateOf(name)}</option>
              ))}
            </select>
          </label>
          {actionError && <p role="alert" className="alert">{actionError}</p>}
          <div className="actions actions-end">
            <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>{text.cancel}</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{text.create}</button>
          </div>
        </form>
      </Dialog>

      <Dialog open={renaming !== undefined} title={text.renameTitle} onClose={() => setRenaming(undefined)}>
        <form className="dialog-form" onSubmit={rename}>
          <label className="field">
            <span>{text.newName}</span>
            <input value={renaming ?? ''} autoFocus required onChange={(event) => setRenaming(event.target.value)} />
          </label>
          {actionError && <p role="alert" className="alert">{actionError}</p>}
          <div className="actions actions-end">
            <button type="button" className="btn btn-ghost" onClick={() => setRenaming(undefined)}>{text.cancel}</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{text.saveName}</button>
          </div>
        </form>
      </Dialog>

      {selected && (
        <PlaybookEditor
          key={`${selected.id}-${editorRevision}`}
          active={active}
          scope="preset"
          endpoint={`/api/presets/${selected.id}/roles`}
          title={text.editing(selected.name)}
          note={selectedIsActive ? text.activeEditing : text.activeHint}
          toolbar={switcher}
        />
      )}
    </div>
  )
}
