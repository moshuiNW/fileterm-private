import { isDesktopRuntime } from '../../../bridge/runtime-api'

export type Tools95ExportResult =
  { kind: 'saved'; path: string } | { kind: 'cancelled' } | { kind: 'downloaded'; filename: string }

export async function exportTools95Configuration(
  configJson: string,
  kind: 'notes' | 'config' = 'notes'
): Promise<Tools95ExportResult> {
  const filename = kind === 'notes' ? 'fileterm-95-notes.json' : 'fileterm-95tools-config.json'
  if (isDesktopRuntime()) {
    const { exportTools95Config } = await import('../../../bridge/tauri-api')
    const path = await exportTools95Config(configJson)
    return path ? { kind: 'saved', path } : { kind: 'cancelled' }
  }

  const blob = new Blob([configJson], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { kind: 'downloaded', filename }
}
