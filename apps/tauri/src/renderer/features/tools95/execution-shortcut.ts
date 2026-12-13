export function matchesExecutionShortcut(event: {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  isComposing: boolean
  defaultPrevented: boolean
}) {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key === 'Enter' &&
    !event.isComposing &&
    !event.defaultPrevented
  )
}

export function handleExecutionShortcut(event: KeyboardEvent, run: () => void, blocked = false) {
  if (blocked || !matchesExecutionShortcut(event)) return false
  event.preventDefault()
  event.stopImmediatePropagation()
  if (!event.repeat) run()
  return true
}
