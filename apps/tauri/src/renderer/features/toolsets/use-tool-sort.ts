import { useId, useRef, useState, type PointerEvent } from 'react'
import type { ToolId, ToolsetIndex } from '@fileterm/core'
import { usePointerSortFallback, type PointerSortTarget } from '../../hooks/use-pointer-sort-fallback'
import { reorderTools } from './toolset-model'
import { library } from './toolset-store'
import { messageOf } from './toolset-library'

export function useToolSort(
  index: ToolsetIndex | undefined,
  slots: ToolId[],
  axis: 'x' | 'y',
  error: (message: string) => void,
  disabled = false
) {
  const sortId = useId()
  const [source, setSource] = useState<ToolId | null>(null)
  const [marker, setMarker] = useState<{ id: ToolId; after: boolean } | null>(null)
  const dragged = useRef(false)
  const ended = useRef(0)
  function resolve(from: ToolId, target: PointerSortTarget | null, y: number, x: number) {
    const id = slots.find((item) => item === target?.id)
    if (!target || target.kind !== sortId || !id || id === from || disabled) return null
    const rect = target.element.getBoundingClientRect()
    return { id, after: axis === 'x' ? x >= rect.left + rect.width / 2 : y >= rect.top + rect.height / 2 }
  }
  function clear() {
    setMarker(null)
    setSource(null)
    ended.current = performance.now()
  }
  function move(from: ToolId, to: ToolId, after: boolean) {
    if (!index || disabled) return
    error('')
    void library
      .changeTools(index, reorderTools(index.tools, slots, from, to, after))
      .catch((reason) => error(messageOf(reason)))
  }
  const start = usePointerSortFallback<ToolId>({
    cancelOnEscape: true,
    scrollContainer: axis === 'y' ? '.toolset-contents' : undefined,
    onStart(id) {
      dragged.current = true
      setSource(id)
    },
    onTarget(from, target, y, x) {
      const next = resolve(from, target, y, x)
      setMarker((prev) => (prev?.id === next?.id && prev?.after === next?.after ? prev : next))
    },
    onLeave() {
      setMarker(null)
    },
    onDrop(from, target, y, x) {
      const position = resolve(from, target, y, x)
      clear()
      if (position) move(from, position.id, position.after)
    },
    onCancel: clear
  })
  return {
    move,
    dragging: !!source,
    ignore: (detail: number) =>
      detail > 0 && (dragged.current || (detail > 1 && ended.current > 0 && performance.now() - ended.current < 500)),
    props: (id: ToolId) => ({
      'data-fileterm-sort-kind': sortId,
      'data-fileterm-sort-id': id,
      'data-dragging': source === id || undefined,
      'data-placement': marker?.id === id ? (marker.after ? 'after' : 'before') : undefined,
      onPointerDown: (event: PointerEvent) => {
        dragged.current = false
        if (disabled || !index || slots.length < 2) return
        if (
          axis === 'y' &&
          (!(event.target instanceof Element) || !event.target.closest('[data-fileterm-sort-handle]'))
        )
          return
        start(event, id)
      }
    })
  }
}
