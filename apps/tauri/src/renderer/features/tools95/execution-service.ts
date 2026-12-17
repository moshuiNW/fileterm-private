import type { CommandExecutionOptions, FileTermDesktopApi, TransferTask, WorkspaceTab } from '@fileterm/core'
import type { SendScope, SessionSendTarget } from '../common/session-send-targets'
import {
  joinLocalPath,
  renderExecution,
  type ExecutionConfig,
  type ExecutionProject,
  type ExecutionStep
} from './execution-model'

export type ExecutionContext = {
  activeTab?: WorkspaceTab | null
  connected?: boolean
  isBusy?: boolean
  sendTargets?: SessionSendTarget[]
  onSendTerminalCommand?: (
    command: string,
    options: CommandExecutionOptions,
    scope: SendScope,
    tabIds: string[]
  ) => Promise<void>
}
type UploadApi = Pick<
  FileTermDesktopApi,
  'getSnapshot' | 'uploadFile' | 'createRemoteDirectory' | 'listRemoteDirectory'
>
type WaitOptions = { timeoutMs?: number; pollMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> }
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const normalizedPath = (path: string) => path.replace(/\\/g, '/')
const activeUploads = new Set<string>()
const activeRuns = new Set<string>()

export function resolveExecutionTargets(context: ExecutionContext, scope: SendScope, selected: string[]) {
  const { activeTab, connected, sendTargets = [] } = context
  if (activeTab?.sessionType !== 'ssh' && activeTab?.sessionType !== 'local' && activeTab?.sessionType !== 'adb')
    return []
  const available = new Set(sendTargets.map((target) => target.tabId))
  if (scope === 'current') return connected && !activeTab.isBackground ? [activeTab.id] : []
  if (scope === 'all-ssh') {
    return [...new Set(sendTargets.filter((target) => target.sessionType !== 'local').map((target) => target.tabId))]
  }
  return [...new Set(selected.filter((id) => available.has(id)))]
}

async function ensureDirectory(api: UploadApi, tabId: string, path: string) {
  if (!path.startsWith('/') || path.split('/').some((part) => part === '..' || part === '.') || /[\r\n\0]/.test(path))
    throw new Error('远端运行目录需要使用绝对路径，例如 /tmp/95tools。')
  let parent = '/'
  for (const part of path.split('/').filter(Boolean)) {
    const next = `${parent === '/' ? '' : parent}/${part}`
    try {
      await api.listRemoteDirectory(tabId, next)
    } catch {
      try {
        await api.createRemoteDirectory(tabId, parent, part)
      } catch (error) {
        // Only suppress a concurrent mkdir when the destination really is accessible.
        try {
          await api.listRemoteDirectory(tabId, next)
        } catch {
          throw new Error(`无法创建远端目录 ${next}：${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }
    parent = next
  }
}

export async function uploadScriptAndWait(
  api: UploadApi,
  tabId: string,
  localPath: string,
  remoteDir: string,
  filename: string,
  options: WaitOptions = {}
) {
  if (!filename || filename === '.' || filename === '..' || /[\\/\r\n\0]/.test(filename))
    throw new Error('脚本目标文件名无效。')
  const destination = `${remoteDir.replace(/\/+$/, '')}/${filename}`
  const lock = JSON.stringify([tabId, destination])
  if (activeUploads.has(lock)) throw new Error('此脚本正在上传，请等待当前任务完成。')
  activeUploads.add(lock)
  try {
    await ensureDirectory(api, tabId, remoteDir)
    const before = await api.getSnapshot()
    const sameTarget = (task: TransferTask) =>
      task.tabId === tabId && task.direction === 'upload' && task.destinationPath === destination
    if (before.transfers.some((task) => sameTarget(task) && !['done', 'failed', 'canceled'].includes(task.status)))
      throw new Error('远端同名文件已有未结束的上传任务，请先处理传输队列。')
    const previousIds = new Set(before.transfers.map((task) => task.id))
    const snapshot = await api.uploadFile(tabId, localPath, remoteDir, {
      conflictPolicy: 'replace',
      targetName: filename
    })
    const matches = snapshot.transfers.filter(
      (task) =>
        !previousIds.has(task.id) &&
        sameTarget(task) &&
        normalizedPath(task.sourcePath ?? '') === normalizedPath(localPath)
    )
    if (matches.length !== 1) throw new Error('无法确认本次脚本上传任务，命令未发送，请检查传输队列。')
    const id = matches[0].id
    const now = options.now ?? Date.now
    const deadline = now() + (options.timeoutMs ?? 120_000)
    let task: TransferTask | undefined = matches[0]
    while (true) {
      if (!task) throw new Error('本次上传任务已丢失，命令未发送。')
      if (task.status === 'done') return
      if (task.status === 'failed' || task.status === 'canceled')
        throw new Error(task.message || `脚本上传${task.status === 'canceled' ? '已取消' : '失败'}，命令未发送。`)
      if (task.status === 'paused') throw new Error('脚本上传已暂停，命令未发送。请在传输队列处理后重试。')
      if (now() >= deadline) throw new Error('等待脚本上传超时，命令未发送。请检查传输队列后重试。')
      await (options.sleep ?? delay)(options.pollMs ?? 250)
      task = (await api.getSnapshot()).transfers.find((item) => item.id === id)
    }
  } finally {
    activeUploads.delete(lock)
  }
}

export async function executeStep(input: {
  config: ExecutionConfig
  project: ExecutionProject
  step: ExecutionStep
  context: ExecutionContext
  scope: SendScope
  selected: string[]
  api: UploadApi
  report: (message: string) => void
  waitOptions?: WaitOptions
}) {
  const { config, project, step, context, scope, selected, api, report } = input
  const rendered = renderExecution(config, project, step)
  if (rendered.missing.length) throw new Error(`请填写参数：${rendered.missing.join('、')}`)
  if (!rendered.command.trim()) throw new Error('当前步骤没有可发送的命令。')
  if (!context.onSendTerminalCommand || context.isBusy) throw new Error('终端当前不可发送。')
  const ids = resolveExecutionTargets(context, scope, selected)
  if (!ids.length) throw new Error('请选择已连接的终端。')
  if (ids.some((id) => activeRuns.has(id))) throw new Error('目标终端已有 95 发送任务，请等待完成。')
  ids.forEach((id) => activeRuns.add(id))
  try {
    const assertConnected = async () => {
      const snapshot = await api.getSnapshot()
      if (ids.some((id) => !snapshot.sessions[id]?.connected)) throw new Error('目标终端已断开，命令未发送。')
      return snapshot
    }
    const beforeSnapshot = await assertConnected()
    const isSshTarget = (id: string) => {
      const target = context.sendTargets?.find((item) => item.tabId === id)
      if (target?.sessionType) return target.sessionType === 'ssh' || target.sessionType === 'adb'
      const tab = beforeSnapshot.tabs?.find((item) => item.id === id)
      if (tab?.sessionType) return tab.sessionType === 'ssh' || tab.sessionType === 'adb'
      if (context.activeTab?.id === id)
        return context.activeTab.sessionType === 'ssh' || context.activeTab.sessionType === 'adb'
      return true
    }
    const sshIds = ids.filter(isSshTarget)
    const upload = sshIds.length > 0 && config.autoUploadScript && step.sourceScript
    if (upload) {
      const localPath = joinLocalPath(config.scriptsRoot, upload.relativePath)
      for (const id of sshIds) {
        const target = context.sendTargets?.find((item) => item.tabId === id)?.title ?? id
        report(`正在上传 ${upload.filename} → ${target}`)
        await uploadScriptAndWait(api, id, localPath, rendered.remoteRunDir, upload.filename, input.waitOptions)
      }
    }
    await assertConnected()
    report(`正在向 ${ids.length} 个终端发送命令…`)
    // Multi-target sends use the IDs frozen before upload. The captured workspace callback
    // keeps current sends bound to the original pane, including a split leaf absent from the tab picker.
    await context.onSendTerminalCommand(
      rendered.command,
      { appendCarriageReturn: config.appendCarriageReturn },
      scope === 'current' ? 'current' : 'selected-ssh',
      ids
    )
    return `${upload ? '脚本已上传，' : ''}命令已发送至 ${ids.length} 个终端${config.appendCarriageReturn ? '（已追加回车）' : '（未追加回车）'}`
  } finally {
    ids.forEach((id) => activeRuns.delete(id))
  }
}
