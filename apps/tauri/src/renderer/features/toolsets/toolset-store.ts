import type { PendingDraft } from '../tools95/project-draft'
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { BottomTool, ToolsetData, ToolsetId, ToolsetIndex, WorkspaceView } from '@fileterm/core'
import { IndexedToolsetRepository } from '@fileterm/storage'
import { t } from '../../i18n'
import { ToolsetLibrary } from './toolset-library'
import { availableTools, initialTools, resolveView, type ToolScope } from './toolset-model'
import { forgetChoice } from '../tools95/notes-layout'

const channel =
  typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('fileterm.toolsets.v1')
    : null
export const library = new ToolsetLibrary(
  new IndexedToolsetRepository(),
  () => localStorage,
  (id) => channel?.postMessage(id ?? null)
)
if (channel) channel.onmessage = (event) => void library.refresh(event.data ?? undefined)

export function toolLabels() {
  return { file: t.file, command: t.command, tunnel: t.tunnel }
}

export function useTools(enabled = true) {
  const state = useSyncExternalStore(library.subscribe, library.snapshot)
  useEffect(() => {
    if (enabled) void library.start()
  }, [enabled])
  return state
}

export function useBook(id: ToolsetId) {
  const state = useSyncExternalStore(library.subscribe, () => library.book(id))
  useEffect(() => {
    void library.open(id).catch(() => {})
  }, [id])
  return state
}

export interface PanelMemory {
  editor?: PendingDraft
  releaseDraft?: () => void
  choice?: { key: string; id: string }
  query?: string
  category?: string
  filter?: string
  scroll: Map<string, number>
}

const sessions = new Map<string, Map<ToolsetId, PanelMemory>>()
export function panelMemory(tabId: string, id: ToolsetId) {
  let session = sessions.get(tabId)
  if (!session) {
    session = new Map()
    sessions.set(tabId, session)
  }
  let memory = session.get(id)
  if (!memory) {
    memory = { scroll: new Map() }
    session.set(id, memory)
  }
  return memory
}

const activeSessions = new Map<string, symbol>()
const draftLock = (id: ToolsetId) => `fileterm.draft.${id}`

function releaseDraft(memory: PanelMemory) {
  memory.releaseDraft?.()
  memory.releaseDraft = undefined
  memory.editor = undefined
}

export function rememberDraft(id: ToolsetId, memory: PanelMemory, editor?: PendingDraft) {
  if (!editor) return releaseDraft(memory)
  memory.editor = editor
  if (memory.releaseDraft || !navigator.locks) return
  // Keep a shared lock while the draft exists, even if the user switches workspace tabs.
  const closed = new Promise<void>((resolve) => {
    memory.releaseDraft = resolve
  })
  void navigator.locks
    .request(draftLock(id), { mode: 'shared' }, () => closed)
    .catch(() => {
      // The in-memory check still covers all sessions in this renderer.
    })
}

export async function deleteToolset(index: ToolsetIndex, id: ToolsetId, data: ToolsetData) {
  const warning = '其他会话中有未保存的项目，请先返回该会话保存或放弃修改。'
  const remove = async () => {
    if (Array.from(sessions.values()).some((session) => session.get(id)?.editor)) throw new Error(warning)
    await library.remove(index, id, data)
    for (const session of sessions.values()) session.delete(id)
    forgetChoice(id)
  }
  if (!navigator.locks) return remove()
  await navigator.locks.request(draftLock(id), { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error(warning)
    return remove()
  })
}

export function useBottomView(
  tabId: string,
  scope: ToolScope | null,
  tunnels: boolean,
  requested: WorkspaceView,
  onChange: (view: WorkspaceView) => void
) {
  const { index } = useTools(!!scope)
  const previous = useRef<BottomTool[] | undefined>(undefined)
  const tools = index?.tools ?? initialTools
  const collapsed = scope === 'local' && requested === 'file'
  const visible = scope ? availableTools(tools, scope, tunnels) : []
  const view = !scope
    ? 'file'
    : collapsed && visible.length
      ? 'file'
      : resolveView(requested, previous.current ?? tools, visible)
  useLayoutEffect(() => {
    if (!scope || !index) return
    previous.current = index.tools
    if (view !== requested) onChange(view)
  }, [scope, index, onChange, view, requested])
  useEffect(() => {
    const owner = Symbol()
    activeSessions.set(tabId, owner)
    return () => {
      // StrictMode remounts the same tab before the next microtask.
      queueMicrotask(() => {
        if (activeSessions.get(tabId) !== owner) return
        activeSessions.delete(tabId)
        sessions.get(tabId)?.forEach(releaseDraft)
        sessions.delete(tabId)
      })
    }
  }, [tabId])
  return view
}
