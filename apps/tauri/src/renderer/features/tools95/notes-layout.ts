import { useSyncExternalStore } from 'react'

const LAYOUT_KEY = 'fileterm.notes95.layout.v1'
const CHOICE_KEY = 'fileterm.notes95.choice.v1'
export const BAR_HEIGHT = 36
export const INITIAL_HEIGHT = 202
const MIN_HEIGHT = 150

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The panel can still be used when the browser disallows persistent preferences.
  }
}

const choiceKey = (toolsetId?: string) => (toolsetId ? `${CHOICE_KEY}.${toolsetId}` : CHOICE_KEY)
export function readChoice(toolsetId?: string, fallback?: { key: string; id: string }) {
  const last = read(choiceKey(toolsetId)) ?? fallback
  return {
    key: typeof last?.key === 'string' ? (last.key as string) : '',
    id: typeof last?.id === 'string' ? (last.id as string) : ''
  }
}

export function rememberChoice(key: string, id: string, toolsetId?: string) {
  write(choiceKey(toolsetId), { key, id })
}

export function forgetChoice(toolsetId: string) {
  try {
    localStorage.removeItem(choiceKey(toolsetId))
  } catch {
    /* A deleted id is never reused. */
  }
}

export function clampNotesHeight(value: number, available: number) {
  const max = Math.max(BAR_HEIGHT, Math.floor(Math.min((available * 7) / 10, available - 120)))
  return Math.min(max, Math.max(MIN_HEIGHT, Math.round(value)))
}

const saved = read(LAYOUT_KEY)
let layout = {
  compact: saved?.compact === true,
  height:
    typeof saved?.height === 'number' && Number.isFinite(saved.height) && saved.height >= MIN_HEIGHT
      ? (saved.height as number)
      : INITIAL_HEIGHT
}
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => layout
function change(next: typeof layout, persist = true) {
  if (persist) write(LAYOUT_KEY, next)
  if (layout.compact === next.compact && layout.height === next.height) return
  layout = next
  listeners.forEach((notify) => notify())
}

export function toggleNotesMode() {
  change({ ...layout, compact: !layout.compact })
}

export function resizeNotes(height: number, persist = true) {
  change({ ...layout, height }, persist)
}

export function useNotesLayout() {
  const state = useSyncExternalStore(subscribe, snapshot)
  const panelHeight = state.compact
    ? `${BAR_HEIGHT}px`
    : `clamp(${BAR_HEIGHT}px, ${state.height}px, min(70%, 100% - 120px))`
  return { ...state, panelHeight }
}
