import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  subtitle,
  children,
  close,
  small = false,
}: {
  title: string
  subtitle: string
  children: ReactNode
  close: () => void
  small?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={small ? 'small-modal' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-frame">
        <div className="modal-head">
          <div>
            <h2 id={id}>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  )
}
