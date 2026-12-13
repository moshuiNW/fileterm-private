import { useRef } from 'react'
import { clampNotesHeight, INITIAL_HEIGHT, resizeNotes, useNotesLayout } from './notes-layout'

export function NotesResizer() {
  const { height } = useNotesLayout()
  const drag = useRef<{ y: number; start: number; available: number; last: number } | null>(null)
  return (
    <div
      className="session-split-resizer n95-resizer"
      role="separator"
      aria-orientation="horizontal"
      aria-label="调整 95 工作台高度"
      title="拖动调整高度，双击恢复默认"
      tabIndex={0}
      onDoubleClick={() => resizeNotes(INITIAL_HEIGHT)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const available = e.currentTarget.parentElement!.getBoundingClientRect().height
        resizeNotes(clampNotesHeight(clampNotesHeight(height, available) + (e.key === 'ArrowUp' ? 12 : -12), available))
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return
        const available = e.currentTarget.parentElement!.getBoundingClientRect().height
        const start = clampNotesHeight(height, available)
        drag.current = { y: e.clientY, start, available, last: height }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const pos = drag.current
        if (!pos || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        pos.last = clampNotesHeight(pos.start + pos.y - e.clientY, pos.available)
        resizeNotes(pos.last, false)
      }}
      onLostPointerCapture={() => {
        if (drag.current) resizeNotes(drag.current.last)
        drag.current = null
      }}
    />
  )
}
