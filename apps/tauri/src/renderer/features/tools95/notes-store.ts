import { createContext, use } from 'react'
import type { ExecutionConfig, Memo, ProjectInfo, ToolsetData, ToolsetId } from '@fileterm/core'
import { library, type PanelMemory } from '../toolsets/toolset-store'

export type Notebook = {
  id: ToolsetId
  name: string
  memory: PanelMemory
  data: ToolsetData
  projects: ProjectInfo[]
  error: string
  saving: boolean
}

export const NotebookContext = createContext<Notebook | null>(null)

export function useNotebook() {
  const book = use(NotebookContext)
  if (!book) throw new Error('未选择工具集。')
  const { id, data } = book
  function saveMemo(key: string, value: Memo) {
    const memos = { ...data.memos }
    if (!value.reviewed && !value.text) delete memos[key]
    else memos[key] = value
    void library.save(id, data, { ...data, memos }, true).catch(() => {})
  }
  function updateExecution(update: (config: ExecutionConfig) => ExecutionConfig) {
    if (data.config) void library.save(id, data, { ...data, config: update(data.config) }, true).catch(() => {})
  }
  return {
    ...book,
    memos: data.memos,
    config: data.config,
    saveMemo,
    updateExecution,
    commit: (next: ToolsetData) => library.save(id, data, next)
  }
}
