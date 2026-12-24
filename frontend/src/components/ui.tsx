import { useEffect, useRef, type ReactNode } from 'react'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function ErrorNote({ error }: { error: Error | null | undefined }) {
  return error ? (
    <p role="alert" className="error">
      {error.message}
    </p>
  ) : null
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
  return (
    <span className="avatar" title={name}>
      {initials}
    </span>
  )
}

/** The native dialog element traps focus, closes on Escape and restores focus for us. */
export function Modal(props: {
  label: string
  className?: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={props.label}
      className={props.className}
      onCancel={(event) => {
        if (event.target !== ref.current) return
        event.preventDefault()
        props.onClose()
      }}
      onMouseDown={(event) => event.target === ref.current && props.onClose()}
    >
      <div className="dialog-body">{props.children}</div>
    </dialog>
  )
}
