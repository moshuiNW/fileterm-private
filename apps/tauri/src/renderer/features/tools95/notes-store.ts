import { useSyncExternalStore } from 'react'
import { type Memo, type ProjectInfo } from './notes-model'

const CATALOGUE_KEY = 'fileterm.notes95.catalogue.v1'
const MEMOS_KEY = 'fileterm.notes95.memos.v1'
const listeners = new Set<() => void>()

type Notebook = { projects: ProjectInfo[]; memos: Record<string, Memo>; error: string }

function load(): Notebook {
  const data: Notebook = { projects: [], memos: {}, error: '' }
  try {
    const projects: unknown = JSON.parse(localStorage.getItem(CATALOGUE_KEY) ?? '[]')
    const memos: unknown = JSON.parse(localStorage.getItem(MEMOS_KEY) ?? '{}')
    if (
      !Array.isArray(projects) ||
      !projects.every(
        (p) =>
          typeof p?.name === 'string' &&
          Array.isArray(p.steps) &&
          p.steps.every((s: { fields?: unknown }) => Array.isArray(s?.fields))
      )
    )
      throw new Error()
    if (
      !memos ||
      typeof memos !== 'object' ||
      Array.isArray(memos) ||
      !Object.values(memos).every((m) => typeof m?.text === 'string' && typeof m?.reviewed === 'boolean')
    )
      throw new Error()
    data.projects = projects
    data.memos = memos as Record<string, Memo>
  } catch {
    data.error = '无法读取本地笔记，请检查本地存储。'
  }
  return data
}

let data = load()
const snapshot = () => data

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function save(key: 'projects' | 'memos', value: ProjectInfo[] | Record<string, Memo>) {
  let error = ''
  try {
    localStorage.setItem(key === 'projects' ? CATALOGUE_KEY : MEMOS_KEY, JSON.stringify(value))
  } catch {
    error = key === 'projects' ? '目录仅在本次窗口有效。' : '本地存储失败，请立即导出笔记。'
  }
  data = { ...data, [key]: value, error }
  listeners.forEach((notify) => notify())
}

export function saveMemo(id: string, value: Memo) {
  const memos = { ...data.memos }
  if (!value.reviewed && !value.text) delete memos[id]
  else memos[id] = value
  save('memos', memos)
}

export const saveProjects = (projects: ProjectInfo[]) => save('projects', projects)
export const saveMemos = (memos: Record<string, Memo>) => save('memos', memos)
export const useNotebook = () => useSyncExternalStore(subscribe, snapshot)
