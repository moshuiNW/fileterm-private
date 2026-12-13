export type FieldHint = {
  key: string
  status: '必填' | '选填' | '系统提供' | '未声明'
  label: string
  help: string
}

export type StepInfo = {
  id: string
  title: string
  description: string
  fields: FieldHint[]
  script: boolean
  custom: boolean
}

export type ProjectInfo = { key: string; name: string; category: string; steps: StepInfo[] }
export type Memo = { text: string; reviewed: boolean }
export const EMPTY_MEMO: Memo = { text: '', reviewed: false }
export const NOTES_SCHEMA = 'fileterm-95-notes/v1'
export const memoId = (project: string, step: string) => JSON.stringify([project, step])

function record(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {}
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function fieldHints(template: string, fields: Map<string, Record<string, unknown>>): FieldHint[] {
  const keys = new Set(Array.from(template.matchAll(/\{([A-Za-z0-9_]+)\}/g), (match) => match[1]))
  return Array.from(keys, (key) => {
    if (key === 'REMOTE_RUN_DIR') {
      return { key, status: '系统提供', label: '项目目录', help: '根据远端运行根目录与项目标识自动生成，不需要手填。' }
    }
    const field = fields.get(key)
    if (!field)
      return { key, status: '未声明', label: '缺少字段说明', help: '项目中没有同名定义，无法判断格式和必填性。' }
    const label = text(field.label) || key
    return {
      key,
      label,
      status: field.required === true ? '必填' : '选填',
      help: text(field.help) || text(field.help_text) || text(field.description)
    }
  })
}

// Display projection only. Execution data lives in execution-store; note exports remain independent.
export function readCatalogue(raw: unknown, allowEmpty = false): ProjectInfo[] {
  const root = record(raw)
  const projects = Array.isArray(raw) ? raw : array(root.projects)
  if (!projects.length && !allowEmpty) throw new Error('未找到 95 项目，当前目录未更改。')
  const overrides = record(root.customCommands)
  const seen = new Set<string>()
  return projects.map((value, index) => {
    const project = record(value)
    const key = text(project.key) || text(project.internal_key) || `project-${index + 1}`
    const name = text(project.name)
    const category = text(project.category) || '未分类'
    if (!name || seen.has(key)) throw new Error(`第 ${index + 1} 个项目缺少名称或标识重复。`)
    seen.add(key)
    const fields = new Map<string, Record<string, unknown>>()
    for (const item of array(project.fields ?? record(project.input_schema).fields)) {
      const field = record(item)
      const fieldKey = text(field.key)
      if (fieldKey) fields.set(fieldKey, field)
    }
    const stepIds = new Set<string>()
    const steps = array(project.steps).map((item, i) => {
      const step = record(item)
      const id = text(step.id) || `step-${i + 1}`
      if (!Object.keys(step).length || stepIds.has(id)) throw new Error(`${name} 的第 ${i + 1} 步无效或标识重复。`)
      stepIds.add(id)
      const override = overrides[`${key}::${id}`]
      const custom = typeof override === 'string'
      const template = custom ? override : text(step.commandTemplate ?? step.command_template)
      return {
        id,
        title: text(step.title) || `步骤 ${i + 1}`,
        description: text(step.notes) || text(step.implementation_notes),
        script: !!(text(record(step.sourceScript).relativePath) || text(record(step.source_script).relative_path)),
        custom,
        fields: fieldHints(template, fields)
      }
    })
    if (!steps.length) throw new Error(`${name} 没有可阅读的步骤。`)
    return { key, name, category, steps }
  })
}

export function stepHint(step: StepInfo) {
  return [
    step.title,
    ...step.fields.map((f) => `{${f.key}} · ${f.status} · ${f.label} ${f.help}`.trim()),
    step.description
  ]
    .filter(Boolean)
    .join('\n')
}

export function exportMemos(projects: ProjectInfo[], memos: Record<string, Memo>) {
  const entries = projects.flatMap((project) =>
    project.steps.flatMap((step) => {
      const memo = memos[memoId(project.key, step.id)]
      return memo?.text.trim() || memo?.reviewed
        ? [
            {
              project: project.key,
              name: project.name,
              step: step.id,
              title: step.title,
              text: memo.text,
              reviewed: memo.reviewed
            }
          ]
        : []
    })
  )
  return { schema: NOTES_SCHEMA, entries }
}

export function mergeMemos(raw: unknown, projects: ProjectInfo[], existing: Record<string, Memo>) {
  const root = record(raw)
  if (root.schema !== NOTES_SCHEMA) throw new Error('不是 95 笔记文件。')
  const known = new Set(projects.flatMap((p) => p.steps.map((s) => memoId(p.key, s.id))))
  const memos = { ...existing }
  let added = 0
  const entries = array(root.entries)
  for (const item of entries) {
    const entry = record(item)
    const id = memoId(text(entry.project), text(entry.step))
    if (!known.has(id) || memos[id] || typeof entry.text !== 'string' || typeof entry.reviewed !== 'boolean') continue
    memos[id] = { text: entry.text, reviewed: entry.reviewed }
    added++
  }
  return { memos, added, skipped: entries.length - added }
}
