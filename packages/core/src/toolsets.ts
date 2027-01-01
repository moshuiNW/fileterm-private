export type BuiltinToolId = 'file' | 'command' | 'tunnel'
export type ToolsetId = `toolset:${string}`
export type ToolId = BuiltinToolId | ToolsetId
export type WorkspaceView = ToolId | 'none'

/** Empty names on built-in tools use the current locale's label. */
export interface BottomTool {
  id: ToolId
  name: string
  hidden: boolean
}

export interface ToolsetIndex {
  revision: number
  tools: BottomTool[]
  imported95: true
  migrationWarning?: string
}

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

export interface ToolsetData {
  revision: number
  config: ExecutionConfig | null
  /** Legacy display-only projects remain readable until their original configuration is imported. */
  catalogue: ProjectInfo[]
  memos: Record<string, Memo>
  initialChoice?: { key: string; id: string }
}
