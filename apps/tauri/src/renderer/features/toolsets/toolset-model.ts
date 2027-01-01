import type {
  BottomTool,
  BuiltinToolId,
  ToolId,
  ToolsetData,
  ToolsetId,
  ToolsetIndex,
  WorkspaceView,
  ProjectInfo,
  Memo
} from '@fileterm/core'
import { EXECUTION_KEY, readExecutionConfig } from '../tools95/execution-model'
import { readCatalogue } from '../tools95/notes-model'

export type ToolLabels = Record<BuiltinToolId, string>
export type ToolScope = 'ssh' | 'adb' | 'local'
export const legacyId: ToolsetId = 'toolset:95'
export const builtins: BuiltinToolId[] = ['file', 'command', 'tunnel']
export const initialTools: BottomTool[] = [
  ...builtins.map((id) => ({ id, name: '', hidden: false })),
  { id: legacyId, name: '95', hidden: false }
]

export function isToolset(id: WorkspaceView): id is ToolsetId {
  return id.startsWith('toolset:')
}
export function displayName(tool: BottomTool, labels: ToolLabels) {
  return tool.name || (isToolset(tool.id) ? '' : labels[tool.id])
}
export function nameError(name: string, tools: BottomTool[], labels: ToolLabels, editing?: ToolId) {
  const normalize = (value: string) => value.trim().normalize('NFKC').toLowerCase()
  const value = normalize(name)
  if (!value) return '请输入名称。'
  if (
    tools.some(
      (tool) =>
        tool.id !== editing &&
        (normalize(tool.name) === value || (!isToolset(tool.id) && normalize(labels[tool.id]) === value))
    )
  )
    return '名称已被使用，请换一个名称。'
  return ''
}

export function availableTools(tools: BottomTool[], scope: ToolScope, tunnels: boolean) {
  return tools.filter(
    (tool) =>
      !tool.hidden && (tool.id === 'tunnel' ? scope !== 'local' && tunnels : tool.id !== 'file' || scope !== 'local')
  )
}

export function resolveView(view: WorkspaceView, previous: BottomTool[], visible: BottomTool[]): WorkspaceView {
  const ids = new Set(visible.map((tool) => tool.id))
  if (view !== 'none' && ids.has(view)) return view
  const index = previous.findIndex((tool) => tool.id === view)
  const candidates = index < 0 ? [] : [...previous.slice(index + 1), ...previous.slice(0, index).reverse()]
  return candidates.find((item) => ids.has(item.id))?.id ?? visible[0]?.id ?? 'none'
}

/** Reorder the selected slots only. Hidden, unsupported and overflow items keep their original indexes. */
export function reorderTools(tools: BottomTool[], slots: ToolId[], from: ToolId, to: ToolId, after: boolean) {
  const selected = new Set(slots)
  const moving = tools.filter((tool) => selected.has(tool.id))
  const source = moving.findIndex((tool) => tool.id === from)
  if (from === to || source < 0 || !selected.has(to)) return tools
  const [item] = moving.splice(source, 1)
  const target = moving.findIndex((tool) => tool.id === to)
  if (target < 0) return tools
  moving.splice(target + Number(after), 0, item)
  let i = 0
  const next = tools.map((tool) => (selected.has(tool.id) ? moving[i++] : tool))
  return next.every((item, index) => tools[index] === item) ? tools : next
}

export function fitTabs(
  tools: BottomTool[],
  active: WorkspaceView,
  widths: number[],
  available: number,
  moreWidth: number
) {
  const activeIndex = Math.max(
    0,
    tools.findIndex((tool) => tool.id === active)
  )
  if (widths.reduce((sum, width) => sum + width, 0) <= available) return tools
  let remaining = available - moreWidth - (widths[activeIndex] ?? 0)
  return tools.filter((_, i) => {
    if (i === activeIndex) return true
    if (widths[i] > remaining) return false
    remaining -= widths[i]
    return true
  })
}

export function blankData(): ToolsetData {
  return { revision: 1, config: null, catalogue: [], memos: {} }
}

export function copyStructure(data: ToolsetData): ToolsetData {
  return structuredClone({
    ...blankData(),
    catalogue: data.catalogue,
    config: data.config ? { ...data.config, paramValues: {} } : null
  })
}

export function projectsOf(data: ToolsetData): ProjectInfo[] {
  return data.config ? [...readCatalogue(data.config, true), ...data.catalogue] : data.catalogue
}

function validCatalogue(item: ProjectInfo) {
  return (
    typeof item?.key === 'string' &&
    !!item.key &&
    typeof item.name === 'string' &&
    typeof item.category === 'string' &&
    Array.isArray(item.steps) &&
    item.steps.length > 0 &&
    item.steps.every(
      (step) =>
        typeof step?.id === 'string' &&
        !!step.id &&
        typeof step.title === 'string' &&
        typeof step.description === 'string' &&
        Array.isArray(step.fields) &&
        step.fields.every((field) => typeof field?.key === 'string')
    )
  )
}
function validMemo(value: Memo) {
  return typeof value?.text === 'string' && typeof value.reviewed === 'boolean'
}

/** Legacy keys are left intact. Only the committed index marks successful initialization. */
export function migrate95(storage: Pick<Storage, 'getItem'>): { index: ToolsetIndex; data: ToolsetData } {
  const data = blankData()
  const issues = new Set<string>()
  function load(key: string, label: string, parse: (raw: unknown) => void) {
    const value = storage.getItem(key)
    if (value === null) return
    try {
      parse(JSON.parse(value))
    } catch {
      issues.add(label)
    }
  }
  load(EXECUTION_KEY, '配置', (raw) => {
    if (!Array.isArray(raw) && !Array.isArray((raw as { projects?: unknown })?.projects)) throw new Error()
    data.config = readExecutionConfig(raw)
  })
  load('fileterm.notes95.catalogue.v1', '目录', (raw) => {
    if (!Array.isArray(raw)) throw new Error()
    const keys = new Set(data.config?.projects.map((project) => project.key))
    for (const item of raw) {
      if (!validCatalogue(item)) {
        issues.add('目录')
        continue
      }
      if (!keys.has(item.key)) {
        data.catalogue.push(item)
        keys.add(item.key)
      }
    }
  })
  load('fileterm.notes95.memos.v1', '笔记', (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error()
    const entries = Object.entries(raw).filter(([, memo]) => validMemo(memo))
    if (entries.length !== Object.keys(raw).length) issues.add('笔记')
    data.memos = Object.fromEntries(entries)
  })
  load('fileterm.notes95.choice.v1', '上次选择', (raw) => {
    const choice = raw as { key: string; id: string }
    if (typeof choice?.key !== 'string' || typeof choice.id !== 'string') throw new Error()
    data.initialChoice = { key: choice.key, id: choice.id }
  })
  const migrationWarning = issues.size
    ? `原工具集的${[...issues].join('、')}部分无法读取。已保留旧数据，可重新导入备份。`
    : undefined
  return { index: { revision: 1, imported95: true, tools: initialTools, migrationWarning }, data }
}
