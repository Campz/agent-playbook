import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

/** A native modal dialog: focus trap, Esc to close and backdrop come from the browser. */
export function Dialog({ open, title, onClose, className, children }: {
  open: boolean
  title: string
  onClose: () => void
  className?: string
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
    <dialog ref={ref} className={className ? `dialog ${className}` : 'dialog'} aria-labelledby={titleId} onClose={onClose}>
      {open && (
        <>
          <h3 id={titleId}>{title}</h3>
          {children}
        </>
      )}
    </dialog>
  )
}
