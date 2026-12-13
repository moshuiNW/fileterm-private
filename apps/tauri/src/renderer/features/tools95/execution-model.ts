import { readCatalogue } from './notes-model'

export const EXECUTION_KEY = 'fileterm.extension.tools95.v1'
export const DEFAULT_SCRIPTS_ROOT = 'D:\\CTF\\95_py'
export const DEFAULT_REMOTE_BASE_DIR = '/tmp/95tools'

export type ExecutionField = {
  key: string
  label: string
  defaultValue: string
  required: boolean
  [key: string]: unknown
}
export type ExecutionStep = {
  id: string
  title: string
  commandTemplate: string
  notes: string
  sourceScript?: { relativePath: string; filename: string }
  [key: string]: unknown
}
export type ExecutionProject = {
  key: string
  name: string
  category: string
  fields: ExecutionField[]
  steps: ExecutionStep[]
  [key: string]: unknown
}
export type ExecutionConfig = {
  version: 1
  scriptsRoot: string
  remoteBaseDir: string
  projects: ExecutionProject[]
  customCommands: Record<string, string>
  paramValues: Record<string, Record<string, string>>
  autoUploadScript: boolean
  appendCarriageReturn: boolean
  [key: string]: unknown
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const string = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : fallback
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const stringMap = (value: unknown) =>
  Object.fromEntries(
    Object.entries(object(value)).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  )

export const stepKey = (project: string, step: string) => `${project}::${step}`
export const basename = (path: string) => path.trim().replace(/\\/g, '/').split('/').at(-1) ?? ''

// Normalize the two original formats, retaining execution data and additional field descriptions.
export function readExecutionConfig(raw: unknown): ExecutionConfig {
  const catalogue = readCatalogue(raw, true)
  const root = object(raw)
  const source = Array.isArray(raw) ? raw : array(root.projects)
  const projects = source.map((value, index) => {
    const item = object(value)
    const display = catalogue[index]
    const fields = array(item.fields ?? object(item.input_schema).fields)
      .map((value) => {
        const field = object(value)
        return {
          ...field,
          key: string(field.key).trim(),
          label: string(field.label) || string(field.key),
          defaultValue: string(field.defaultValue ?? field.default),
          required: field.required === true
        }
      })
      .filter((field) => field.key)
    const steps = array(item.steps).map((value, i) => {
      const step = object(value)
      const script = object(step.sourceScript ?? step.source_script)
      const relativePath = string(script.relativePath ?? script.relative_path).trim()
      return {
        ...step,
        id: display.steps[i].id,
        title: display.steps[i].title,
        notes: display.steps[i].description,
        commandTemplate: string(step.commandTemplate ?? step.command_template),
        sourceScript: relativePath
          ? { relativePath, filename: string(script.filename).trim() || basename(relativePath) }
          : undefined
      }
    })
    return { ...item, key: display.key, name: display.name, category: display.category, fields, steps }
  })
  return {
    ...root,
    version: 1,
    scriptsRoot: string(root.scriptsRoot).trim() || DEFAULT_SCRIPTS_ROOT,
    remoteBaseDir: string(root.remoteBaseDir).trim() || DEFAULT_REMOTE_BASE_DIR,
    projects,
    customCommands: stringMap(root.customCommands),
    paramValues: Object.fromEntries(
      Object.entries(object(root.paramValues)).map(([key, values]) => [key, stringMap(values)])
    ),
    autoUploadScript: root.autoUploadScript !== false,
    appendCarriageReturn: root.appendCarriageReturn !== false
  }
}

export function buildRemoteRunDir(base: string, projectKey: string) {
  const path = (base.trim() || DEFAULT_REMOTE_BASE_DIR).replace(/\/+$/, '')
  const key = projectKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'run'
  return `${path}/${key}`
}

export function joinLocalPath(root: string, path: string) {
  const relative = path.trim()
  if (/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(relative)) return relative
  const base = root.trim() || DEFAULT_SCRIPTS_ROOT
  const separator = /[\\]|^[a-z]:/i.test(base) ? '\\' : '/'
  return `${base.replace(/[\\/]+$/, '')}${separator}${relative.replace(/[\\/]+/g, separator)}`
}

export const templateFor = (config: ExecutionConfig, project: ExecutionProject, step: ExecutionStep) =>
  config.customCommands[stepKey(project.key, step.id)] ?? step.commandTemplate
export const placeholders = (template: string) => [
  ...new Set(Array.from(template.matchAll(/\{([A-Za-z0-9_]+)\}/g), (m) => m[1]))
]

export function renderExecution(
  config: ExecutionConfig,
  project: ExecutionProject,
  step: ExecutionStep,
  template = templateFor(config, project, step)
) {
  const fields = new Map(project.fields.map((field) => [field.key, field]))
  const params = config.paramValues[project.key] ?? {}
  const remoteRunDir = buildRemoteRunDir(config.remoteBaseDir, project.key)
  const missing = new Set<string>()
  const command = template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
    if (key === 'REMOTE_RUN_DIR') return remoteRunDir
    const field = fields.get(key)
    const value = params[key] ?? field?.defaultValue
    if ((!field || field.required) && !value?.trim()) {
      missing.add(key)
      return match
    }
    // Explicitly clearing an optional parameter must not restore its old default.
    return value ?? ''
  })
  return { command, missing: [...missing], remoteRunDir }
}
