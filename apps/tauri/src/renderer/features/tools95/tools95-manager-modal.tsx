import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ConfirmActionDialog } from '../common/confirm-action-dialog'
import { AppIcon } from '../common/app-icon'
import { DropdownSelect } from '../common/dropdown-select'
import { SelectionControl } from '../common/selection-control'
import { VerticalScrollbar } from '../common/vertical-scrollbar'
import { useNotebook } from './notes-store'
import { rememberDraft } from '../toolsets/toolset-store'
import { basename, templateFor, type ExecutionProject, type ExecutionStep } from './execution-model'
import {
  EMPTY_CONFIG,
  blankProject,
  canSaveDraft,
  cloneForEdit,
  createStepId,
  duplicateProject,
  prepareDraft,
  removeProject,
  type DraftProject
} from './project-draft'
import { ToolsetScroll } from '../toolsets/toolset-dialog'
import { ProjectImportDialog } from '../toolsets/project-import-dialog'
import { messageOf } from '../toolsets/toolset-library'
import { Button } from '../../components/common/button/button'
import { exportTools95Configuration } from './tools95-export'
import './tools95-manager-modal.css'

function ScrollArea({ children, label }: { children: ReactNode; label: string }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  return (
    <div className="n95-manager-scroll">
      <div ref={scrollRef} className="n95-manager-scroll-content scrollbar-scroll" role="region" aria-label={label}>
        {children}
      </div>
      <VerticalScrollbar scrollRef={scrollRef} ariaLabel={label} />
    </div>
  )
}

export function Tools95ManagerModal({
  entry,
  onClose,
  onSelectProject
}: {
  entry: 'new' | 'list' | 'import'
  onClose(): void
  onSelectProject(projectKey: string, stepId: string): void
}) {
  const {
    id,
    config: storedConfig,
    name: toolName,
    data,
    error: executionError,
    memos,
    saving,
    commit,
    memory
  } = useNotebook()
  const config = storedConfig ?? EMPTY_CONFIG
  const [query, setQuery] = useState('')
  const [importing, setImporting] = useState(entry === 'import')
  const [leave, setLeave] = useState<'close' | 'list' | null>(null)
  const [draft, setDraft] = useState<DraftProject | null>(
    () => memory.editor?.draft ?? (entry === 'new' ? blankProject(config.projects) : null)
  )
  const [original, setOriginal] = useState<DraftProject | null>(() => memory.editor?.original ?? draft)
  const [base, setBase] = useState(() => memory.editor?.base ?? data)
  const [editingOriginalKey, setEditingOriginalKey] = useState<string | null>(() => memory.editor?.key ?? null)
  const [activeStepId, setActiveStepId] = useState(() => memory.editor?.step ?? draft?.steps[0].id ?? '')
  const dirty = !!draft && draft !== original
  useLayoutEffect(() => {
    rememberDraft(
      id,
      memory,
      dirty && draft ? { draft, original, base, key: editingOriginalKey, step: activeStepId } : undefined
    )
  }, [dirty, draft, original, base, editingOriginalKey, activeStepId, memory, id])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<ExecutionProject | null>(null)
  const [pendingFieldDelete, setPendingFieldDelete] = useState<{ index: number; key: string } | null>(null)
  const [pendingStepDelete, setPendingStepDelete] = useState<ExecutionStep | null>(null)
  const [exporting, setExporting] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const projectNameRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const isEditing = draft !== null

  function exit(target: 'close' | 'list') {
    rememberDraft(id, memory)
    setLeave(null)
    setDraft(null)
    setEditingOriginalKey(null)
    setError('')
    if (target === 'close') onClose()
  }
  function requestExit(target: 'close' | 'list') {
    if (saving || importing || leave || pendingDelete || pendingFieldDelete || pendingStepDelete) return
    if (dirty) setLeave(target)
    else exit(target)
  }
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('.dropdown-select-menu:not([inert])')
      )
        return
      event.preventDefault()
      requestExit(draft ? 'list' : 'close')
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })
  useEffect(() => {
    if (isEditing) projectNameRef.current?.focus()
    else dialogRef.current?.focus()
  }, [isEditing])

  const visibleProjects = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return config.projects
    return config.projects.filter((project) => {
      if (`${project.name} ${project.category} ${project.key}`.toLowerCase().includes(needle)) return true
      return project.steps.some((step) =>
        `${step.title} ${step.commandTemplate} ${templateFor(config, project, step)} ${step.sourceScript?.relativePath ?? ''}`
          .toLowerCase()
          .includes(needle)
      )
    })
  }, [config, query])

  const step = draft?.steps.find((item) => item.id === activeStepId) ?? draft?.steps[0]
  const categoryOptions = useMemo(() => {
    const values = new Set(config.projects.map((project) => project.category).filter(Boolean))
    if (draft?.category) values.add(draft.category)
    if (!values.has('自定义')) values.add('自定义')
    return Array.from(values, (value) => ({ value, label: value }))
  }, [config.projects, draft?.category])

  function openCreate() {
    const next = blankProject(config.projects)
    setDraft(next)
    setOriginal(next)
    setBase(data)
    setEditingOriginalKey(null)
    setActiveStepId(next.steps[0].id)
    setError('')
    setNotice('')
  }

  function openEdit(project: ExecutionProject) {
    const next = cloneForEdit(config, project)
    setDraft(next)
    setOriginal(next)
    setBase(data)
    setEditingOriginalKey(project.key)
    setActiveStepId(next.steps[0]?.id ?? '')
    setError('')
    setNotice('')
  }

  function updateDraft(update: (current: DraftProject) => DraftProject) {
    setDraft((current) => (current ? update(current) : current))
  }

  function updateStep(update: (current: ExecutionStep) => ExecutionStep) {
    if (!step) return
    updateDraft((current) => ({
      ...current,
      steps: current.steps.map((item) => (item.id === step.id ? update(item) : item))
    }))
  }

  function addField() {
    updateDraft((current) => {
      const existing = new Set(current.fields.map((field) => field.key))
      let key = 'PARAM'
      let suffix = 2
      while (existing.has(key)) key = `PARAM_${suffix++}`
      return {
        ...current,
        fields: [...current.fields, { key, label: key, defaultValue: '', required: true, help: '' }]
      }
    })
  }

  function removeField(index: number) {
    updateDraft((current) => ({ ...current, fields: current.fields.filter((_, itemIndex) => itemIndex !== index) }))
  }

  function confirmRemoveField() {
    if (!pendingFieldDelete) return
    removeField(pendingFieldDelete.index)
    setPendingFieldDelete(null)
  }

  function addStep() {
    if (!draft) return
    const nextId = createStepId(draft.steps)
    const nextStep = { id: nextId, title: `执行步骤 ${draft.steps.length + 1}`, commandTemplate: '', notes: '' }
    updateDraft((current) => {
      return { ...current, steps: [...current.steps, nextStep] }
    })
    setActiveStepId(nextId)
  }

  function confirmRemoveStep() {
    if (!draft || !pendingStepDelete || draft.steps.length <= 1) return
    const index = draft.steps.findIndex((item) => item.id === pendingStepDelete.id)
    const nextSteps = draft.steps.filter((item) => item.id !== pendingStepDelete.id)
    setDraft({ ...draft, steps: nextSteps })
    setActiveStepId(nextSteps[Math.max(0, index - 1)].id)
    setPendingStepDelete(null)
  }

  async function saveDraft(target?: 'close' | 'list') {
    if (!draft || saving) return
    try {
      if (!canSaveDraft(base, data, editingOriginalKey, draft))
        throw new Error('项目内容已更新。请保留所需修改，返回列表后重新编辑。')
      const result = prepareDraft(draft, editingOriginalKey, config, memos)
      const saved = await commit({ ...data, config: result.config, memos: result.memos })
      const { key, steps, name } = result.project
      const selectedStepId = steps.find((item) => item.id === activeStepId)?.id ?? steps[0].id
      onSelectProject(key, selectedStepId)
      const refreshed = cloneForEdit(result.config, result.project)
      setOriginal(refreshed)
      setDraft(refreshed)
      setBase(saved)
      setEditingOriginalKey(key)
      setActiveStepId(selectedStepId)
      setNotice(`已保存项目：${name}`)
      setError('')
      if (target) exit(target)
    } catch (reason) {
      setError(messageOf(reason))
      setLeave(null)
    }
  }

  async function copyProject(project: ExecutionProject) {
    if (saving) return
    try {
      const copy = duplicateProject(config, project)
      await commit({ ...data, config: copy.config })
      setNotice(`已复制项目：${copy.project.name}`)
      setError('')
    } catch (reason) {
      setError(messageOf(reason))
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || saving) return
    try {
      if (!config.projects.includes(pendingDelete)) throw new Error('项目已改变，请重新确认。')
      await commit({ ...data, ...removeProject(config, pendingDelete, memos) })
      setPendingDelete(null)
      setError('')
      setNotice(`已删除项目：${pendingDelete.name}`)
    } catch (reason) {
      setError(messageOf(reason))
    }
  }

  async function exportConfig() {
    setExporting(true)
    try {
      const result = await exportTools95Configuration(JSON.stringify(config, null, 2), 'config', toolName)
      setNotice(
        result.kind === 'saved'
          ? `已导出：${result.path}`
          : result.kind === 'cancelled'
            ? '已取消导出'
            : '完整配置已下载'
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '配置导出失败。')
    } finally {
      setExporting(false)
    }
  }

  const modal = (
    <div
      className="modal-backdrop n95-manager-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestExit('close')
      }}
    >
      <section
        ref={dialogRef}
        className="modal-card n95-manager-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${toolName} 管理器`}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="n95-manager-header">
          <div className="connection-manager-title">
            <AppIcon name="folder" />
            <span title={`${toolName} 管理器`}>{toolName} 管理器</span>
          </div>
          {!draft ? (
            <>
              <label className="connection-manager-search n95-manager-search">
                <AppIcon name="search" />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label={`筛选 ${toolName} 项目`}
                  placeholder="筛选项目、步骤、命令或脚本"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                />
              </label>
              <div className="n95-manager-header-actions">
                <button type="button" className="n95-manager-primary" onClick={openCreate}>
                  <AppIcon name="plus" /> 新建项目
                </button>
                <button type="button" className="n95-manager-button" onClick={() => setImporting(true)}>
                  <AppIcon name="upload" /> 导入项目
                </button>
                <button
                  type="button"
                  className="n95-manager-button"
                  disabled={exporting || !storedConfig}
                  onClick={() => void exportConfig()}
                >
                  <AppIcon name="download" /> 导出配置
                </button>
              </div>
            </>
          ) : (
            <div className="n95-manager-header-actions">
              <span className="n95-manager-crumb">{editingOriginalKey ? '编辑项目' : '新建项目'}</span>
              <button type="button" className="n95-manager-button" onClick={() => requestExit('list')}>
                返回项目列表
              </button>
            </div>
          )}
          <button
            type="button"
            className="n95-manager-close"
            aria-label={`关闭 ${toolName} 管理器`}
            onClick={() => requestExit('close')}
          >
            <AppIcon name="close" />
          </button>
        </header>
        {draft ? (
          <div className="n95-manager-editor">
            <ScrollArea label={`${toolName} 项目编辑`}>
              <div className="n95-manager-form">
                <div className="n95-manager-project-fields">
                  <label className="n95-manager-field">
                    <span>项目名称 *</span>
                    <input
                      ref={projectNameRef}
                      aria-label="项目名称"
                      value={draft.name}
                      onChange={(event) => {
                        const name = event.currentTarget.value
                        updateDraft((current) => ({ ...current, name }))
                      }}
                    />
                  </label>
                  <label className="n95-manager-field">
                    <span>项目分类</span>
                    <DropdownSelect
                      ariaLabel="项目分类"
                      value={draft.category}
                      options={categoryOptions}
                      onChange={(category) => updateDraft((current) => ({ ...current, category }))}
                    />
                  </label>
                  <label className="n95-manager-field">
                    <span>项目标识 Key</span>
                    <input aria-label="项目标识 Key" value={draft.key} readOnly />
                    <small>标识用于关联参数、步骤命令和本地笔记，保存后保持稳定。</small>
                  </label>
                </div>
                <section className="n95-manager-section" aria-label="项目参数">
                  <div className="n95-manager-section-heading">
                    <div>
                      <strong>项目参数</strong>
                      <small>命令模板使用 {'{字段名}'} 引用参数。</small>
                    </div>
                    <button type="button" className="n95-manager-button" onClick={addField}>
                      <AppIcon name="plus" />
                      新增字段
                    </button>
                  </div>
                  {draft.fields.length ? (
                    <div className="n95-manager-fields">
                      {draft.fields.map((field, index) => (
                        <article className="n95-manager-field-card" key={`${field._95OriginalKey ?? 'new'}-${index}`}>
                          <label className="n95-manager-field">
                            <span>字段名</span>
                            <input
                              aria-label={`字段名 ${index + 1}`}
                              value={field.key}
                              onChange={(event) => {
                                const key = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, key } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>显示名称</span>
                            <input
                              aria-label={`字段说明 ${index + 1}`}
                              value={field.label}
                              onChange={(event) => {
                                const label = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, label } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>默认值</span>
                            <input
                              aria-label={`字段默认值 ${index + 1}`}
                              value={field.defaultValue}
                              onChange={(event) => {
                                const defaultValue = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, defaultValue } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-field">
                            <span>帮助说明</span>
                            <input
                              aria-label={`字段帮助 ${index + 1}`}
                              value={String(field.help ?? field.help_text ?? '')}
                              onChange={(event) => {
                                const help = event.currentTarget.value
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, help } : item
                                  )
                                }))
                              }}
                            />
                          </label>
                          <label className="n95-manager-required">
                            <SelectionControl
                              type="checkbox"
                              checked={field.required === true}
                              aria-label={`字段必填 ${index + 1}`}
                              onChange={(event) => {
                                const required = event.currentTarget.checked
                                updateDraft((current) => ({
                                  ...current,
                                  fields: current.fields.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, required } : item
                                  )
                                }))
                              }}
                            />
                            必填
                          </label>
                          <button
                            type="button"
                            className="n95-manager-button n95-manager-remove"
                            aria-label={`删除字段 ${index + 1}`}
                            onClick={() => setPendingFieldDelete({ index, key: field.key })}
                          >
                            <AppIcon name="trash" />
                            删除
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="n95-manager-empty-hint">暂无参数字段。</p>
                  )}
                </section>
                <section className="n95-manager-section" aria-label="执行步骤">
                  <div className="n95-manager-section-heading">
                    <div>
                      <strong>执行步骤（{draft.steps.length}）</strong>
                      <small>步骤标识用于保留独立笔记和核对状态。</small>
                    </div>
                    <button type="button" className="n95-manager-button" onClick={addStep}>
                      <AppIcon name="plus" />
                      新增步骤
                    </button>
                  </div>
                  <div className="n95-manager-step-tabs" role="tablist" aria-label="项目步骤">
                    {draft.steps.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={step?.id === item.id}
                        onClick={() => setActiveStepId(item.id)}
                      >
                        {String(index + 1).padStart(2, '0')} · {item.title || '未命名步骤'}
                      </button>
                    ))}
                  </div>
                  {step && (
                    <div className="n95-manager-step-editor">
                      <div className="n95-manager-section-heading">
                        <strong>步骤标识：{step.id}</strong>
                        <button
                          type="button"
                          className="n95-manager-button n95-manager-remove"
                          disabled={draft.steps.length <= 1}
                          onClick={() => setPendingStepDelete(step)}
                        >
                          <AppIcon name="trash" />
                          删除此步骤
                        </button>
                      </div>
                      <label className="n95-manager-field">
                        <span>步骤名称</span>
                        <input
                          aria-label="步骤名称"
                          value={step.title}
                          onChange={(event) => {
                            const title = event.currentTarget.value
                            updateStep((current) => ({ ...current, title }))
                          }}
                        />
                      </label>
                      <label className="n95-manager-field">
                        <span>命令模板</span>
                        <textarea
                          aria-label="管理器命令模板"
                          rows={4}
                          spellCheck={false}
                          value={step.commandTemplate}
                          onChange={(event) => {
                            const commandTemplate = event.currentTarget.value
                            updateStep((current) => ({ ...current, commandTemplate }))
                          }}
                        />
                        <small>保存会将当前有效模板（含此前自定义命令）写回步骤，并清除该项目旧的命令覆盖。</small>
                      </label>
                      <label className="n95-manager-field">
                        <span>步骤说明</span>
                        <textarea
                          aria-label="步骤说明"
                          rows={3}
                          value={step.notes}
                          onChange={(event) => {
                            const notes = event.currentTarget.value
                            updateStep((current) => ({ ...current, notes }))
                          }}
                        />
                      </label>
                      <label className="n95-manager-field">
                        <span>关联脚本路径</span>
                        <input
                          aria-label="关联脚本路径"
                          value={step.sourceScript?.relativePath ?? ''}
                          placeholder="例如 目录/script.py；留空表示不关联脚本"
                          onChange={(event) => {
                            const path = event.currentTarget.value
                            updateStep((current) => ({
                              ...current,
                              sourceScript: path ? { relativePath: path, filename: basename(path) } : undefined
                            }))
                          }}
                        />
                      </label>
                    </div>
                  )}
                </section>
              </div>
            </ScrollArea>
            <footer className="n95-manager-footer">
              <span role={error ? 'alert' : 'status'}>{error || notice || executionError}</span>
              <button type="button" className="n95-manager-button" onClick={() => requestExit('list')}>
                取消
              </button>
              <button type="button" className="n95-manager-primary" disabled={saving} onClick={() => void saveDraft()}>
                保存项目
              </button>
            </footer>
          </div>
        ) : (
          <>
            <div className="n95-manager-list-summary">
              <span>{config.projects.length} 个项目</span>
              <span>{notice || executionError || '创建并维护项目、执行步骤、参数和脚本关联。'}</span>
            </div>
            <ScrollArea label={`${toolName} 项目列表`}>
              {visibleProjects.length ? (
                <div className="n95-manager-list">
                  {visibleProjects.map((project) => (
                    <article className="n95-manager-project-row" key={project.key}>
                      <button
                        type="button"
                        className="n95-manager-project-name"
                        title={`${project.name} · ${project.key}`}
                        onClick={() => openEdit(project)}
                      >
                        <strong>{project.name}</strong>
                        <span>
                          {project.category} · {project.steps.length} 步骤 · {project.fields.length} 参数 ·{' '}
                          {project.key}
                        </span>
                      </button>
                      <div className="n95-manager-row-actions">
                        <button
                          type="button"
                          className="n95-manager-button"
                          aria-label={`编辑项目 ${project.name}`}
                          onClick={() => openEdit(project)}
                        >
                          <AppIcon name="square-pen" />
                          编辑
                        </button>
                        <button
                          type="button"
                          className="n95-manager-button"
                          aria-label={`复制项目 ${project.name}`}
                          onClick={() => copyProject(project)}
                        >
                          <AppIcon name="copy" />
                          复制
                        </button>
                        <button
                          type="button"
                          className="n95-manager-button n95-manager-remove"
                          aria-label={`删除项目 ${project.name}`}
                          onClick={() => {
                            setError('')
                            setPendingDelete(project)
                          }}
                        >
                          <AppIcon name="trash" />
                          删除
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="n95-manager-empty">
                  {config.projects.length ? '没有匹配的项目。' : '还没有项目，点击“新建项目”开始管理。'}
                </div>
              )}
            </ScrollArea>
            <footer className="n95-manager-footer">
              <span role={error ? 'alert' : 'status'}>{error || notice || executionError}</span>
              <button type="button" className="n95-manager-button" onClick={() => void searchRef.current?.focus()}>
                查找项目
              </button>
              <button type="button" className="n95-manager-button" onClick={() => requestExit('close')}>
                关闭
              </button>
            </footer>
          </>
        )}
      </section>
      {importing && (
        <ProjectImportDialog
          onClose={() => setImporting(false)}
          onImported={(message, project) => {
            setImporting(false)
            setQuery('')
            setNotice(message)
            setError('')
            if (project) onSelectProject(project.key, project.id)
          }}
        />
      )}
      {leave && (
        <ConfirmActionDialog
          backdropClassName="toolset-confirm"
          title="项目有未保存的修改"
          description="保存后离开，或放弃此次修改。"
          confirmLabel="放弃修改"
          onClose={() => setLeave(null)}
          onConfirm={() => exit(leave)}
          isSubmitting={saving}
          extraActions={
            <Button variant="primary" onClick={() => void saveDraft(leave)}>
              保存并离开
            </Button>
          }
        />
      )}
      {pendingDelete && (
        <ConfirmActionDialog
          backdropClassName="toolset-confirm"
          title="删除项目"
          errorMessage={error}
          isSubmitting={saving}
          description={
            <ToolsetScroll label="删除项目的影响">
              确定从「{toolName}」删除「{pendingDelete.name}」及其步骤、参数和本地笔记吗？此操作无法撤销。
            </ToolsetScroll>
          }
          confirmLabel="删除项目"
          onClose={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
        />
      )}
      {pendingFieldDelete && (
        <ConfirmActionDialog
          backdropClassName="toolset-confirm"
          title="删除参数字段"
          description={
            <ToolsetScroll label="删除字段的影响">
              确认删除字段「{pendingFieldDelete.key}」？保存项目后会移除对应字段定义和已保存值。
            </ToolsetScroll>
          }
          confirmLabel="删除字段"
          onClose={() => setPendingFieldDelete(null)}
          onConfirm={confirmRemoveField}
        />
      )}
      {pendingStepDelete && (
        <ConfirmActionDialog
          backdropClassName="toolset-confirm"
          title="删除执行步骤"
          description={
            <ToolsetScroll label="删除步骤的影响">
              确认删除步骤「{pendingStepDelete.title}」？保存项目后会一并删除该步骤的本地笔记和命令覆盖。
            </ToolsetScroll>
          }
          confirmLabel="删除步骤"
          onClose={() => setPendingStepDelete(null)}
          onConfirm={confirmRemoveStep}
        />
      )}
    </div>
  )

  return typeof document === 'undefined' ? modal : createPortal(modal, document.body)
}
