import { useSyncExternalStore } from 'react'
import { EXECUTION_KEY, readExecutionConfig, type ExecutionConfig } from './execution-model'

type State = { config: ExecutionConfig | null; error: string }
const listeners = new Set<() => void>()

function load(): State {
  try {
    const raw = localStorage.getItem(EXECUTION_KEY)
    return { config: raw ? readExecutionConfig(JSON.parse(raw)) : null, error: '' }
  } catch {
    return { config: null, error: '无法读取 95 执行配置，请重新导入原配置。笔记仍保留。' }
  }
}

let state = load()
const snapshot = () => state
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function saveExecution(config: ExecutionConfig) {
  let error = ''
  try {
    localStorage.setItem(EXECUTION_KEY, JSON.stringify(config))
  } catch {
    error = '95 执行配置仅在本次窗口有效，请立即导出配置。'
  }
  state = { config, error }
  listeners.forEach((listener) => listener())
}

export function updateExecution(update: (config: ExecutionConfig) => ExecutionConfig) {
  if (state.config) saveExecution(update(state.config))
}

export const useExecution = () => useSyncExternalStore(subscribe, snapshot)
