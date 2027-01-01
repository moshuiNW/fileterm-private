import { useEffect, useRef, useState } from 'react'
import { AppIcon } from '../common/app-icon'
import { SelectionControl } from '../common/selection-control'
import { SessionSendTargetPicker } from '../common/session-send-target-picker'
import type { SendScope } from '../common/session-send-targets'
import { StableButtonContent } from '../common/stable-button-content'
import type { StepInfo } from './notes-model'
import {
  basename,
  joinLocalPath,
  renderExecution,
  stepKey,
  templateFor,
  type ExecutionConfig,
  type ExecutionProject,
  type ExecutionStep
} from './execution-model'
import { executeStep, resolveExecutionTargets, type ExecutionContext } from './execution-service'
import { handleExecutionShortcut } from './execution-shortcut'
import { useNotebook } from './notes-store'
import './execution-controls.css'

const NO_TARGETS: NonNullable<ExecutionContext['sendTargets']> = []

export function ExecutionControls({
  config,
  project,
  step,
  info,
  context,
  notify
}: {
  config: ExecutionConfig
  project: ExecutionProject
  step: ExecutionStep
  info: StepInfo
  context: ExecutionContext
  notify(message: string): void
}) {
  const { updateExecution } = useNotebook()
  const [scope, setScope] = useState<SendScope>('current')
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const locked = useRef(false)
  const [message, report] = useState('')
  const [failed, setFailed] = useState(false)
  const targets = context.sendTargets ?? NO_TARGETS
  const sshTargets = targets.filter((target) => target.sessionType !== 'local')
  const template = templateFor(config, project, step)
  const rendered = renderExecution(config, project, step, editing ? draft : template)
  const ids = resolveExecutionTargets(context, scope, selected)
  const hasSshTarget = ids.some((id) => {
    const target = targets.find((item) => item.tabId === id)
    if (target?.sessionType) return target.sessionType === 'ssh' || target.sessionType === 'adb'
    return context.activeTab?.id === id
      ? context.activeTab.sessionType === 'ssh' || context.activeTab.sessionType === 'adb'
      : true
  })
  const hasLocalTarget = ids.some((id) => {
    const target = targets.find((item) => item.tabId === id)
    if (target?.sessionType) return target.sessionType === 'local'
    return context.activeTab?.id === id && context.activeTab.sessionType === 'local'
  })
  const canSend =
    !sending &&
    !context.isBusy &&
    !editing &&
    !!context.onSendTerminalCommand &&
    !!ids.length &&
    !!rendered.command.trim() &&
    !rendered.missing.length
  const script = step.sourceScript
  const upload = hasSshTarget && !!script && config.autoUploadScript
  const params = config.paramValues[project.key] ?? {}
  const fields = new Map(project.fields.map((field) => [field.key, field]))
  const storageKey = stepKey(project.key, step.id)
  const configured = Object.hasOwn(config.customCommands, storageKey)

  async function run() {
    if (!canSend || locked.current) return
    locked.current = true
    setSending(true)
    setFailed(false)
    report('正在准备发送…')
    try {
      if (!window.fileterm) throw new Error('当前环境没有终端连接接口。')
      const result = await executeStep({
        config,
        project,
        step,
        context,
        scope,
        selected,
        api: window.fileterm,
        report
      })
      report(result)
      notify(result)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      setFailed(true)
      report(detail)
      notify(detail)
    } finally {
      locked.current = false
      setSending(false)
    }
  }

  const runRef = useRef(run)
  runRef.current = run

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      handleExecutionShortcut(
        event,
        () => void runRef.current(),
        Boolean(document.querySelector('[aria-modal="true"]'))
      )
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <section className="n95-execution" aria-label="步骤执行" onKeyDown={(event) => event.stopPropagation()}>
      <fieldset disabled={sending}>
        {info.fields.length > 0 && (
          <div className="n95-parameters">
            {info.fields.map((field) => (
              <label key={field.key} className="n95-param">
                <span>
                  <code>{`{${field.key}}`}</code>{' '}
                  <span className={field.status === '未声明' ? 'n95-warning' : 'n95-tag'}>{field.status}</span> ·{' '}
                  {field.label}
                </span>
                {field.key === 'REMOTE_RUN_DIR' ? (
                  <code className="n95-path">{rendered.remoteRunDir}</code>
                ) : (
                  <input
                    type="text"
                    aria-label={`参数 ${field.key}`}
                    aria-required={field.status === '必填' || field.status === '未声明'}
                    aria-invalid={rendered.missing.includes(field.key)}
                    value={params[field.key] ?? fields.get(field.key)?.defaultValue ?? ''}
                    placeholder={field.status === '选填' ? '可留空' : field.label}
                    spellCheck={false}
                    onChange={(e) => {
                      const value = e.currentTarget.value
                      updateExecution((current) => ({
                        ...current,
                        paramValues: {
                          ...current.paramValues,
                          [project.key]: { ...current.paramValues[project.key], [field.key]: value }
                        }
                      }))
                    }}
                  />
                )}
                {field.help && <small>{field.help}</small>}
              </label>
            ))}
          </div>
        )}
        <details className="n95-attachment">
          <summary>关联脚本{script ? ` · ${script.filename}` : ' · 未关联'}</summary>
          <label className="n95-param">
            <span>本地脚本相对路径或绝对路径</span>
            <input
              aria-label="关联脚本路径"
              type="text"
              spellCheck={false}
              value={script?.relativePath ?? ''}
              placeholder="例如 抓包认证/script.py，留空不上传"
              onChange={(e) => {
                const path = e.currentTarget.value
                updateExecution((current) => ({
                  ...current,
                  projects: current.projects.map((p) =>
                    p.key === project.key
                      ? {
                          ...p,
                          steps: p.steps.map((s) =>
                            s.id === step.id
                              ? {
                                  ...s,
                                  source_script: undefined,
                                  sourceScript: path ? { relativePath: path, filename: basename(path) } : undefined
                                }
                              : s
                          )
                        }
                      : p
                  )
                }))
              }}
            />
          </label>
          {script && (
            <p className="n95-path">
              {joinLocalPath(config.scriptsRoot, script.relativePath)}
              <br />→ {rendered.remoteRunDir}/{script.filename}
            </p>
          )}
        </details>
        <div className="n95-execution-row">
          <strong>{editing ? '编辑命令模板' : '命令预览'}</strong>
          {editing ? (
            <>
              <button
                type="button"
                className="n95-btn"
                onClick={() => {
                  updateExecution((current) => ({
                    ...current,
                    customCommands: { ...current.customCommands, [storageKey]: draft }
                  }))
                  setEditing(false)
                }}
              >
                保存命令
              </button>
              <button type="button" className="n95-btn" onClick={() => setEditing(false)}>
                取消
              </button>
            </>
          ) : (
            <button
              type="button"
              className="n95-btn"
              onClick={() => {
                setDraft(template)
                setEditing(true)
              }}
            >
              编辑命令
            </button>
          )}
          {configured && !editing && (
            <button
              type="button"
              className="n95-btn"
              onClick={() => {
                updateExecution((current) => {
                  const customCommands = { ...current.customCommands }
                  delete customCommands[storageKey]
                  return { ...current, customCommands }
                })
              }}
            >
              恢复原命令
            </button>
          )}
        </div>
        <textarea
          className="n95-command"
          aria-label={editing ? '命令模板' : '命令预览'}
          rows={4}
          spellCheck={false}
          value={editing ? draft : rendered.command}
          readOnly={!editing}
          onChange={(e) => setDraft(e.currentTarget.value)}
        />
        {editing && (
          <p className="n95-muted">模板中的 {'{字段名}'} 会在发送前替换。保存后可发送；参数与命令自动保存在本机。</p>
        )}
        {!!rendered.missing.length && <p className="n95-warning">待填写：{rendered.missing.join('、')}</p>}
        {!rendered.command.trim() && <p className="n95-muted">此步骤暂无命令，可编辑后发送。</p>}
        <div className="n95-execution-row">
          {hasSshTarget && script && (
            <label className="n95-review">
              <SelectionControl
                type="checkbox"
                checked={config.autoUploadScript}
                onChange={(e) => {
                  const autoUploadScript = e.currentTarget.checked
                  updateExecution((current) => ({ ...current, autoUploadScript }))
                }}
              />
              <span>自动上传脚本</span>
            </label>
          )}
          <label className="n95-review">
            <SelectionControl
              type="checkbox"
              checked={config.appendCarriageReturn}
              onChange={(e) => {
                const appendCarriageReturn = e.currentTarget.checked
                updateExecution((current) => ({ ...current, appendCarriageReturn }))
              }}
            />
            <span>追加回车</span>
          </label>
        </div>
        <SessionSendTargetPicker
          scope={scope}
          selectedTabIds={selected.filter((id) => targets.some((target) => target.tabId === id))}
          targets={targets}
          onScopeChange={setScope}
          onSelectedTabIdsChange={setSelected}
          popover
          currentLabel={`当前终端 · ${context.activeTab?.title ?? '未连接'}`}
          allLabel={`全部 SSH（${sshTargets.length}）`}
        />
        {hasLocalTarget && script && <p className="n95-muted">脚本上传仅用于 SSH 会话，本地终端将直接发送命令。</p>}
        {!ids.length && <p className="n95-muted">请选择已连接的终端。</p>}
        <div className="n95-execution-footer">
          <button
            type="button"
            className="primary-button compact"
            aria-busy={sending}
            disabled={!canSend}
            onClick={() => void run()}
          >
            <StableButtonContent busy={sending} label={upload ? '上传并发送' : '发送命令'} />
          </button>
          <span className="n95-muted">Ctrl+Enter</span>
          {script && (
            <span className="n95-tag">
              <AppIcon name="document" size={12} /> 关联脚本
            </span>
          )}
        </div>
      </fieldset>
      {message && (
        <p role={failed ? 'alert' : 'status'} className={failed ? 'n95-warning' : 'n95-run-status'}>
          {message}
        </p>
      )}
    </section>
  )
}
