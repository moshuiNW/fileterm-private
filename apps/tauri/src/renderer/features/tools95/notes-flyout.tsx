import { useLayoutEffect, useRef, type RefObject, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// Anchor to the dock rather than the viewport. Both the file manager and the terminal frame clip overflow.
export function NotesFlyout({
  bar,
  label,
  onClose,
  children,
  toast = false
}: {
  bar: RefObject<HTMLDivElement | null>
  label: string
  onClose: () => void
  children: ReactNode
  toast?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = panel.current
    const anchor = bar.current
    if (!element || !anchor) return
    const frame = anchor.closest('.session-workspace, .local-terminal-workspace')
    const dock = frame?.querySelector('.terminal-dock-bar')
    function position() {
      if (!element || !anchor) return
      const rect = anchor.getBoundingClientRect()
      const input = dock?.getBoundingClientRect()
      const top = input?.height ? Math.min(rect.top, input.top) : rect.top
      const available = top > 130 ? top - 9 : window.innerHeight - 10
      element.style.bottom = `${window.innerHeight - available}px`
      element.style.right = `${Math.max(8, window.innerWidth - rect.right + 8)}px`
      element.style.maxHeight = `${Math.max(60, available - 10)}px`
      element.style.visibility =
        anchor.clientHeight && rect.top < window.innerHeight && !anchor.closest('.file-panel-collapsed')
          ? 'visible'
          : 'hidden'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(anchor)
    if (frame) observer.observe(frame)
    if (dock) observer.observe(dock)
    window.addEventListener('resize', position)
    const previous = document.activeElement
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape' || document.querySelector('.n95-menu:not([inert]), .custom-select-dropdown')) return
      e.stopPropagation()
      onClose()
      if (previous instanceof HTMLElement) previous.focus()
    }
    function outside(e: PointerEvent) {
      if (
        e.target instanceof Element &&
        !element?.contains(e.target) &&
        !anchor?.contains(e.target) &&
        !e.target.closest('.n95-menu, .custom-select-dropdown')
      )
        onClose()
    }
    if (!toast) {
      window.addEventListener('keydown', key, true)
      window.addEventListener('pointerdown', outside, true)
      element.querySelector<HTMLInputElement>('input[type=search]')?.focus()
    }
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', outside, true)
    }
  }, [bar, toast, onClose])
  return createPortal(
    <div
      ref={panel}
      className={toast ? 'n95-popup n95-status' : 'n95-popup'}
      aria-label={label}
      role={toast ? 'status' : 'dialog'}
    >
      {children}
    </div>,
    document.body
  )
}
