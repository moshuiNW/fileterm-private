import type { ExecutionConfig, ExecutionProject, ToolsetData } from '@fileterm/core'
import { readExecutionConfig, stepKey } from '../tools95/execution-model'
import { memoId, NOTES_SCHEMA, readCatalogue } from '../tools95/notes-model'
import { blankData, projectsOf } from './toolset-model'

export type ToolFile = { kind: 'config'; config: ExecutionConfig } | { kind: 'notes'; raw: unknown }
export type ConflictMode = 'skip' | 'copy'

export async function readToolFile(file: Pick<File, 'size' | 'text'>): Promise<ToolFile> {
  if (file.size > 8 * 1024 * 1024) throw new Error('文件超过 8 MB。')
  let raw
  try {
    raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(error instanceof SyntaxError ? 'JSON 格式有误，内容未更改。' : '无法读取文件。')
  }
  if (raw?.schema === NOTES_SCHEMA) {
    if (!Array.isArray(raw.entries)) throw new Error('笔记文件缺少记录列表。')
    return { kind: 'notes', raw }
  }
  readCatalogue(raw)
  return { kind: 'config', config: readExecutionConfig(raw) }
}

export function fromConfig(config: ExecutionConfig): ToolsetData {
  return { ...blankData(), config }
}

export function previewProjects(data: ToolsetData, source: ExecutionConfig, selected: Set<string>, mode: ConflictMode) {
  const existing = data.config?.projects ?? []
  const keys = new Set(existing.map((item) => item.key))
  const used = new Set([...keys, ...source.projects.map((item) => item.key), ...data.catalogue.map((item) => item.key)])
  const additions: ExecutionProject[] = []
  const restored = new Set<string>()
  const overrides: [string, string][] = []
  const params: [string, Record<string, string>][] = []
  let skipped = 0
  let copies = 0
  for (const project of source.projects) {
    if (!selected.has(project.key)) continue
    let key = project.key
    const duplicate = keys.has(key)
    if (duplicate) {
      if (mode === 'skip') {
        skipped++
        continue
      }
      let suffix = 1
      do {
        key = `${project.key}-copy-${suffix++}`
      } while (used.has(key))
      used.add(key)
      copies++
    }
    if (data.catalogue.some((item) => item.key === key)) restored.add(key)
    additions.push(duplicate ? { ...project, key, internal_key: key, name: `${project.name}（副本）` } : project)
    for (const step of project.steps) {
      const value = source.customCommands[stepKey(project.key, step.id)]
      if (typeof value === 'string') overrides.push([stepKey(key, step.id), value])
    }
    if (Object.hasOwn(source.paramValues, project.key)) params.push([key, source.paramValues[project.key]])
  }
  const config: ExecutionConfig = {
    ...(data.config ?? source),
    projects: [...existing, ...additions],
    customCommands: { ...data.config?.customCommands, ...Object.fromEntries(overrides) },
    paramValues: { ...data.config?.paramValues, ...Object.fromEntries(params) }
  }
  return {
    additions,
    skipped,
    copies,
    restored: restored.size,
    next: { ...data, config, catalogue: data.catalogue.filter((item) => !restored.has(item.key)) }
  }
}

export function previewReplacement(data: ToolsetData, config: ExecutionConfig) {
  const incoming = new Map(config.projects.map((item) => [item.key, item]))
  const valid = new Set(config.projects.flatMap((project) => project.steps.map((step) => memoId(project.key, step.id))))
  const retained = Object.entries(data.memos).filter(([id]) => valid.has(id))
  const affected = projectsOf(data).flatMap((project) => {
    const next = incoming.get(project.key)
    const previous = data.config?.projects.find((item) => item.key === project.key)
    const changed =
      !next ||
      !previous ||
      JSON.stringify(next) !== JSON.stringify(previous) ||
      JSON.stringify(config.paramValues[project.key]) !== JSON.stringify(data.config?.paramValues[project.key]) ||
      previous.steps.some((step) => {
        const key = stepKey(project.key, step.id)
        return config.customCommands[key] !== data.config?.customCommands[key]
      })
    return changed ? [{ key: project.key, name: project.name, action: next ? '变更' : '移除' }] : []
  })
  const values = Object.entries(data.config?.paramValues ?? {}).reduce(
    (count, [key, params]) =>
      count + Object.entries(params).filter(([field, value]) => config.paramValues[key]?.[field] !== value).length,
    0
  )
  return {
    affected,
    values,
    lost: Object.keys(data.memos).length - retained.length,
    next: { ...data, config, catalogue: [], memos: Object.fromEntries(retained) }
  }
}
