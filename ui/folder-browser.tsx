import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { driveListPath } from '../src/context.js'
import type { AppContext, FolderError, FolderListing, FolderShortcuts } from '../src/context.js'
import { Dialog } from './dialog.js'
import { strings } from './strings.js'

const text = strings.folderBrowser

type Listing =
  | { state: 'loading'; path?: string }
  | { state: 'ready'; listing: FolderListing }
  | { state: 'error'; path?: string; message: string }

/**
 * Breadcrumb segments of an absolute path: each one is the path up to and including it. Windows
 * paths start at the list of drives.
 */
function segments(path: string) {
  const drives = { name: text.drives, path: driveListPath }
  if (path === driveListPath) return [drives]
  const windows = /^[a-zA-Z]:[\\/]/.test(path)
  const separator = windows ? '\\' : '/'
  const parts = path.split(/[\\/]/).filter(Boolean)
  const result: { name: string; path: string }[] = [windows ? drives : { name: '/', path: '/' }]
  let current = windows ? '' : '/'
  for (const [index, part] of parts.entries()) {
    current = windows && index === 0 ? `${part}${separator}` : current.endsWith(separator) ? current + part : current + separator + part
    result.push({ name: part, path: current })
  }
  return result
}

function FolderBrowserBody({ onOpened }: { onOpened: (context: AppContext) => void }) {
  const [listing, setListing] = useState<Listing>({ state: 'loading' })
  const [showHidden, setShowHidden] = useState(false)
  const [shortcuts, setShortcuts] = useState<FolderShortcuts>()
  const [opening, setOpening] = useState<string>()
  const [openError, setOpenError] = useState<string>()
  const listRef = useRef<HTMLUListElement>(null)
  const crumbsRef = useRef<HTMLOListElement>(null)
  const request = useRef<AbortController>(undefined)
  const focusList = useRef(false)

  const browse = useCallback(async (path: string | undefined, hidden: boolean, focus = false) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    focusList.current = focus
    setOpenError(undefined)
    setListing({ state: 'loading', path })
    try {
      const query = new URLSearchParams()
      if (path) query.set('path', path)
      if (hidden) query.set('hidden', 'true')
      const response = await fetch(`/api/folders?${query}`, { signal: controller.signal })
      const body: FolderListing | FolderError | null = await response.json().catch(() => null)
      if (controller.signal.aborted) return
      if (!response.ok || !body || 'error' in body) {
        setListing({ state: 'error', path, message: body && 'message' in body ? body.message : text.loadError })
        return
      }
      setListing({ state: 'ready', listing: body })
    } catch {
      if (!controller.signal.aborted) setListing({ state: 'error', path, message: text.loadError })
    }
  }, [])

  useEffect(() => {
    void browse(undefined, false, true)
    void fetch('/api/folders/shortcuts')
      .then((response) => response.ok ? response.json() : undefined)
      .then(setShortcuts, () => {})
    return () => request.current?.abort()
  }, [browse])

  useEffect(() => {
    if (listing.state !== 'ready') return
    const crumbs = crumbsRef.current
    if (crumbs) crumbs.scrollLeft = crumbs.scrollWidth
    if (focusList.current) {
      focusList.current = false
      const first = listRef.current?.querySelector<HTMLButtonElement>('.folder-enter')
      first?.focus()
    }
  }, [listing])

  const currentPath = listing.state === 'ready' ? listing.listing.path : listing.path

  function go(path: string) {
    void browse(path, showHidden, true)
  }

  function toggleHidden() {
    const next = !showHidden
    setShowHidden(next)
    void browse(currentPath, next)
  }

  async function open(path: string) {
    setOpening(path)
    setOpenError(undefined)
    try {
      const response = await fetch('/api/projects/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
      })
      const body: AppContext | { error?: string; message?: string } | null = await response.json().catch(() => null)
      if (!response.ok || !body || !('mode' in body)) {
        setOpenError(body && 'message' in body && body.message ? body.message : text.openError)
        return
      }
      onOpened(body)
    } catch {
      setOpenError(text.openError)
    } finally {
      setOpening(undefined)
    }
  }

  /** Up/Down/Home/End move between folders; Enter or click enters; Backspace or Alt+Up goes up. */
  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('.folder-enter') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next = -1
    if (event.key === 'ArrowDown') next = Math.min(index + 1, buttons.length - 1)
    else if (event.key === 'ArrowUp' && !event.altKey) next = Math.max(index - 1, 0)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttons.length - 1
    if (next >= 0) {
      event.preventDefault()
      buttons[next]?.focus()
    }
  }

  function onBodyKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const typing = target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text'
    const parent = listing.state === 'ready' ? listing.listing.parent : null
    if (parent && !typing && (event.key === 'Backspace' || (event.altKey && event.key === 'ArrowUp'))) {
      event.preventDefault()
      go(parent)
    }
  }

  const busy = opening !== undefined
  const crumbs = currentPath ? segments(currentPath) : []

  return (
    <div className="folder-browser" onKeyDown={onBodyKeyDown}>
      {shortcuts && (
        <nav className="folder-shortcuts" aria-label={text.shortcuts}>
          <div className="folder-shortcut-group">
            <span className="pane-label">{text.places}</span>
            <div className="folder-chips">
              <button type="button" className="folder-chip" title={shortcuts.home.path} onClick={() => go(shortcuts.home.path)}>
                <span className="folder-icon folder-icon-home" aria-hidden="true" />{text.home}
              </button>
              {shortcuts.parents.map(({ path, name }) => (
                <button key={path} type="button" className="folder-chip" title={path} onClick={() => go(path)}>
                  <span className="folder-icon" aria-hidden="true" />{name}
                </button>
              ))}
            </div>
          </div>
          {shortcuts.projects.some(({ available }) => available) && (
            <div className="folder-shortcut-group">
              <span className="pane-label">{text.recent}</span>
              <div className="folder-chips">
                {shortcuts.projects.filter(({ available }) => available).map(({ path, name }) => (
                  <button
                    key={path}
                    type="button"
                    className="folder-chip folder-chip-repo"
                    title={text.openPath(path)}
                    disabled={busy}
                    onClick={() => void open(path)}
                  >
                    <span className="folder-icon folder-icon-repo" aria-hidden="true" />{name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>
      )}

      <div className="folder-toolbar">
        <nav aria-label={text.breadcrumb} className="folder-crumbs-wrap">
          <ol className="folder-crumbs" ref={crumbsRef}>
            {crumbs.map(({ name, path }, index) => (
              <li key={path}>
                {index === crumbs.length - 1
                  ? <span aria-current="location" className="folder-crumb-current">{name}</span>
                  : <button type="button" className="folder-crumb" onClick={() => go(path)}>{name}</button>}
              </li>
            ))}
          </ol>
        </nav>
        <label className="folder-hidden-toggle">
          <input type="checkbox" checked={showHidden} onChange={toggleHidden} />
          <span>{text.showHidden}</span>
        </label>
      </div>

      <div className="folder-list-wrap" aria-busy={listing.state === 'loading'}>
        {listing.state === 'loading' && <p role="status" className="folder-state muted">{text.loading}</p>}
        {listing.state === 'error' && (
          <div className="folder-state" role="alert">
            <p className="alert">{listing.message}</p>
            <div className="actions">
              {shortcuts && <button type="button" className="btn btn-small" onClick={() => go(shortcuts.home.path)}>{text.backHome}</button>}
              {listing.path && segments(listing.path).length > 1 && (
                <button type="button" className="btn btn-small btn-ghost" onClick={() => go(segments(listing.path!).at(-2)!.path)}>{text.up}</button>
              )}
            </div>
          </div>
        )}
        {listing.state === 'ready' && listing.listing.folders.length === 0 && (
          <p className="folder-state muted">{showHidden ? text.empty : text.emptyVisible}</p>
        )}
        {listing.state === 'ready' && listing.listing.folders.length > 0 && (
          <ul className="folder-list" ref={listRef} aria-label={listing.listing.path === driveListPath ? text.drives : text.subfolders(listing.listing.path)} onKeyDown={onListKeyDown}>
            {listing.listing.folders.map(({ name, path, hidden, repository }) => (
              <li key={path} className={repository ? 'folder-row folder-row-repo' : 'folder-row'}>
                <button type="button" className="folder-enter" title={path} onClick={() => go(path)}>
                  <span className={repository ? 'folder-icon folder-icon-repo' : 'folder-icon'} aria-hidden="true" />
                  <span className={hidden ? 'folder-name muted' : 'folder-name'}>{name}</span>
                  {repository && <span className="badge badge-accent">{text.repository}</span>}
                </button>
                {repository && (
                  <button
                    type="button"
                    className="btn btn-small btn-primary folder-open"
                    aria-label={text.openNamed(name)}
                    disabled={busy}
                    onClick={() => void open(path)}
                  >
                    {opening === path ? text.opening : text.open}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {openError && <p role="alert" className="alert">{openError}</p>}

      <div className="folder-footer">
        <p className="small muted">{text.hint}</p>
        <div className="actions actions-end">
          <button type="button" className="btn" onClick={(event) => event.currentTarget.closest('dialog')?.close()}>{text.cancel}</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || listing.state !== 'ready' || listing.listing.path === driveListPath}
            onClick={() => listing.state === 'ready' && void open(listing.listing.path)}
          >
            {opening === currentPath ? text.opening : text.openCurrent}
          </button>
        </div>
      </div>
    </div>
  )
}

export function FolderBrowser({ open, onClose, onOpened }: {
  open: boolean
  onClose: () => void
  onOpened: (context: AppContext) => void
}) {
  return (
    <Dialog open={open} title={text.title} onClose={onClose} className="dialog-wide">
      <button type="button" className="btn btn-ghost btn-icon dialog-close" aria-label={text.close} onClick={onClose}>×</button>
      <FolderBrowserBody onOpened={onOpened} />
    </Dialog>
  )
}
