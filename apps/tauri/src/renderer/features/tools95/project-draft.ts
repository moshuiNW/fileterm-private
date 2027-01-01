import type {
  ExecutionField,
  ExecutionProject,
  ExecutionStep,
  ExecutionConfig,
  Memo,
  ToolsetData
} from '@fileterm/core'
import { basename, templateFor, readExecutionConfig } from './execution-model'
import { memoId } from './notes-model'

export const EMPTY_CONFIG = readExecutionConfig([])
export type PendingDraft = {
  draft: DraftProject
  original: DraftProject | null
  key: string | null
  step: string
  base: ToolsetData
}
type DraftField = ExecutionField & { _95OriginalKey?: string }
export type DraftProject = {
  [key: string]: unknown
  key: string
  name: string
  category: string
  fields: DraftField[]
  steps: ExecutionStep[]
}

function createKey(existing: ExecutionProject[]) {
  const keys = new Set(existing.map((project) => project.key))
  let key = ''
  do {
    key = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  } while (keys.has(key))
  return key
}

export function createStepId(steps: ExecutionStep[]) {
  const ids = new Set(steps.map((step) => step.id))
  let index = steps.length + 1
  while (ids.has(`step-${index}`)) index++
  return `step-${index}`
}

export function blankProject(existing: ExecutionProject[], category = '自定义'): DraftProject {
  return {
    key: createKey(existing),
    name: '',
    category,
    fields: [],
    steps: [{ id: 'step-1', title: '执行步骤 1', commandTemplate: '', notes: '' }]
  }
}

export function cloneForEdit(config: ExecutionConfig, project: ExecutionProject): DraftProject {
  return {
    ...project,
    fields: project.fields.map((field) => ({ ...field, _95OriginalKey: field.key })),
    steps: project.steps.map((step) => ({
      ...step,
      commandTemplate: templateFor(config, project, step),
      sourceScript: step.sourceScript ? { ...step.sourceScript } : undefined
    }))
  }
}

// A change to another project must not force the user to abandon this draft.
// Compare only the configuration the editor can replace, plus records it would remove.
export function canSaveDraft(base: ToolsetData, current: ToolsetData, key: string | null, draft: DraftProject) {
  if (base === current || !key) return true
  const retained = new Set(draft.steps.map((step) => step.id))
  const snapshot = (data: ToolsetData) => {
    const config = data.config
    const project = config?.projects.find((item) => item.key === key)
    if (!config || !project) return null
    return JSON.stringify([
      project,
      config.paramValues[key],
      project.steps.map((step) => [
        templateFor(config, project, step),
        retained.has(step.id) ? null : data.memos[memoId(key, step.id)]
      ])
    ])
  }
  const original = snapshot(base)
  return original !== null && original === snapshot(current)
}

export function prepareDraft(
  draft: DraftProject,
  editingOriginalKey: string | null,
  config: ExecutionConfig,
  memos: Record<string, Memo>
) {
  const name = draft.name.trim()
  const key = draft.key.trim()
  if (!name) throw new Error('请填写项目名称。')
  if (!key || (editingOriginalKey !== key && config.projects.some((project) => project.key === key)))
    throw new Error('项目标识为空或已被使用，请关闭编辑器后重新创建。')
  if (!draft.steps.length) throw new Error('至少保留一个步骤。')
  const fieldKeys = draft.fields.map((field) => field.key.trim())
  if (fieldKeys.some((fieldKey) => !fieldKey) || new Set(fieldKeys).size !== fieldKeys.length)
    throw new Error('字段名称不能为空且不能重复。')
  const stepIds = draft.steps.map((item) => item.id.trim())
  if (stepIds.some((stepId) => !stepId) || new Set(stepIds).size !== stepIds.length)
    throw new Error('步骤标识不能为空且不能重复。')

  const normalizedFields = draft.fields.map((field) => {
    const { _95OriginalKey: originalKey, ...rest } = field
    const fieldKey = field.key.trim()
    return {
      ...rest,
      key: fieldKey,
      label: field.label.trim() || fieldKey,
      defaultValue: String(field.defaultValue ?? ''),
      default: String(field.defaultValue ?? ''),
      required: Boolean(field.required),
      help: String(field.help ?? '').trim(),
      help_text: String(field.help ?? '').trim(),
      _95OriginalKey: originalKey
    }
  })
  const savedFields = normalizedFields.map(({ _95OriginalKey: _originalKey, ...field }) => field)
  const fieldRenames = new Map(
    normalizedFields
      .filter((field) => field._95OriginalKey && field._95OriginalKey !== field.key)
      .map((field) => [field._95OriginalKey as string, field.key])
  )
  const inputSchema =
    draft.input_schema && typeof draft.input_schema === 'object'
      ? { ...(draft.input_schema as Record<string, unknown>), fields: savedFields }
      : draft.input_schema
  const savedSteps = draft.steps.map((item, index) => {
    const path = item.sourceScript?.relativePath.trim() ?? ''
    const sourceScript = path
      ? {
          ...(item.sourceScript ?? {}),
          relativePath: path,
          filename: item.sourceScript?.filename.trim() || basename(path)
        }
      : undefined
    const commandTemplate = item.commandTemplate.replace(/\{([A-Za-z0-9_]+)\}/g, (placeholder, fieldKey: string) =>
      fieldRenames.has(fieldKey) ? `{${fieldRenames.get(fieldKey)}}` : placeholder
    )
    const notes = item.notes.trim()
    return {
      ...item,
      id: stepIds[index],
      title: item.title.trim() || `步骤 ${index + 1}`,
      notes,
      implementation_notes: notes,
      commandTemplate,
      command_template: commandTemplate,
      sourceScript,
      source_script: sourceScript
        ? {
            ...(item.source_script && typeof item.source_script === 'object'
              ? (item.source_script as Record<string, unknown>)
              : {}),
            relative_path: sourceScript.relativePath,
            filename: sourceScript.filename
          }
        : undefined
    }
  })
  const savedProject = {
    ...draft,
    key,
    internal_key: key,
    name,
    category: draft.category.trim() || '自定义',
    fields: savedFields,
    input_schema: inputSchema,
    steps: savedSteps
  } as ExecutionProject
  const previous = config.projects.find((project) => project.key === editingOriginalKey)
  const nextProjects = previous
    ? config.projects.map((project) => (project.key === editingOriginalKey ? savedProject : project))
    : [savedProject, ...config.projects]
  const nextCustomCommands = { ...config.customCommands }
  if (editingOriginalKey) {
    for (const oldStep of previous?.steps ?? []) delete nextCustomCommands[`${editingOriginalKey}::${oldStep.id}`]
  }
  const existingParams = config.paramValues[key] ?? {}
  const nextParams = { ...existingParams }
  for (const [oldKey] of fieldRenames) delete nextParams[oldKey]
  for (const field of normalizedFields) {
    const oldKey = field._95OriginalKey
    const newKey = field.key
    if (oldKey && oldKey !== newKey && existingParams[oldKey] !== undefined) nextParams[newKey] = existingParams[oldKey]
  }
  const savedFieldKeys = new Set(normalizedFields.map((field) => field.key))
  for (const oldField of previous?.fields ?? []) {
    if (!savedFieldKeys.has(oldField.key) && !fieldRenames.has(oldField.key)) delete nextParams[oldField.key]
  }
  const nextConfig: ExecutionConfig = {
    ...config,
    projects: nextProjects,
    customCommands: nextCustomCommands,
    paramValues: { ...config.paramValues, [key]: nextParams }
  }
  const currentStepIds = new Set(savedSteps.map((item) => item.id))
  const nextMemos = { ...memos }
  if (editingOriginalKey) {
    for (const oldStep of previous?.steps ?? []) {
      if (!currentStepIds.has(oldStep.id)) delete nextMemos[memoId(key, oldStep.id)]
    }
  }
  return { config: nextConfig, memos: nextMemos, project: savedProject }
}
export function duplicateProject(config: ExecutionConfig, project: ExecutionProject) {
  const key = createKey(config.projects)
  const copy = {
    ...project,
    key,
    internal_key: key,
    name: `${project.name}（副本）`,
    fields: project.fields.map((field) => ({ ...field })),
    steps: project.steps.map((step) => ({
      ...step,
      sourceScript: step.sourceScript ? { ...step.sourceScript } : undefined
    }))
  }
  const overrides = { ...config.customCommands }
  for (const step of project.steps) {
    const oldKey = `${project.key}::${step.id}`
    if (typeof overrides[oldKey] === 'string') overrides[`${key}::${step.id}`] = overrides[oldKey]
  }
  const next: ExecutionConfig = {
    ...config,
    projects: [copy, ...config.projects],
    customCommands: overrides,
    paramValues: { ...config.paramValues, [key]: { ...(config.paramValues[project.key] ?? {}) } }
  }
  return { config: next, project: copy }
}
export function removeProject(config: ExecutionConfig, project: ExecutionProject, memos: Record<string, Memo>) {
  const next: ExecutionConfig = {
    ...config,
    projects: config.projects.filter((item) => item.key !== project.key),
    customCommands: Object.fromEntries(
      Object.entries(config.customCommands).filter(
        ([key]) => !project.steps.some((step) => key === `${project.key}::${step.id}`)
      )
    ),
    paramValues: Object.fromEntries(Object.entries(config.paramValues).filter(([key]) => key !== project.key))
  }
  const nextMemos = { ...memos }
  project.steps.forEach((item) => delete nextMemos[memoId(project.key, item.id)])
  return { config: next, memos: nextMemos }
}
