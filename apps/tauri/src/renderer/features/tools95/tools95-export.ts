import { isDesktopRuntime } from '../../../bridge/runtime-api'

export type Tools95ExportResult =
  { kind: 'saved'; path: string } | { kind: 'cancelled' } | { kind: 'downloaded'; filename: string }

export function toolsetFilename(name: string, kind: 'notes' | 'config') {
  const clean =
    Array.from(name.trim())
      .slice(0, 48)
      .map((c) => (c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? '_' : c))
      .join('') || '95'
  return kind === 'notes'
    ? `fileterm-${clean}-notes.json`
    : clean === '95'
      ? 'fileterm-95tools-config.json'
      : `fileterm-${clean}-config.json`
}

export async function exportTools95Configuration(
  configJson: string,
  kind: 'notes' | 'config',
  name: string
): Promise<Tools95ExportResult> {
  const filename = toolsetFilename(name, kind)
  if (isDesktopRuntime()) {
    const { exportTools95Config } = await import('../../../bridge/tauri-api')
    const path = await exportTools95Config(configJson, name)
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
